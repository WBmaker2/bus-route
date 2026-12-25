import {
  busAllocationJsonSchema,
  parentNoticeJsonSchema,
  Stage2AllocationResponseSchema,
  Stage3NoticeResponseSchema,
} from '../../schemas/busRouteSchemas';
import type {
  BusConfig,
  BusRoutePlan,
  LegDurationOverrides,
  MapsSnapshot,
  ParentNoticeAndManual,
  StopDriveTimeEstimate,
  StopInput,
} from '../../types/busRoute';
import {
  buildMapsCacheKey,
  getCachedMapsSnapshot,
  saveMapsSnapshot,
} from '../storage/busRouteDb';
import {
  generateLocalCandidatePlans,
  getEffectiveCapacity,
  resolveBusVehicles,
  verifyBusRoutePlan,
} from '../verifier/routeVerifier';
import {
  createGeminiClient,
  extractCodeExecutionLog,
  extractInteractionText,
  extractPlaceCitations,
  GEMINI_MODEL,
  type InteractionLike,
} from './geminiClient';

/**
 * Zero-PII 경계 1: Gemini API로 전송하는 정류장 데이터에는
 * 학생 실명, 상세 주소, 보호자 연락처가 절대 포함되지 않도록 명시적 화이트리스트 필터링
 */
export function sanitizeStopsForApi(stops: StopInput[]) {
  return stops.map((s) => ({
    stopId: s.id,
    name: s.name,
    nameEn: s.nameEn || s.name,
    areaHint: s.areaHint,
    areaHintEn: s.areaHintEn || s.areaHint,
    riderCount: s.riderCount,
    estimatedMinutesToSchool: s.estimatedMinutesToSchool,
    legMinutesFromPrev: s.legMinutesFromPrev,
  }));
}

/**
 * Zero-PII 경계 2: 차량 설정에서 기사/동승자 실명, 차량번호, 비상연락처를 제거하고
 * 호차별 정원/실정원 숫자 스펙만 반환
 */
export function sanitizeConfigForApi(config: BusConfig) {
  const vehicles = resolveBusVehicles(config).map((v) => ({
    busNumber: v.busNumber,
    label: `${v.busNumber}호차`,
    seatCapacity: v.seatCapacity,
    escortSeats: v.escortSeats,
    effectiveCapacity: getEffectiveCapacity(v),
  }));

  return {
    schoolName: config.schoolName,
    regionName: config.regionName,
    operationMode: config.operationMode,
    direction: config.direction ?? 'to_school',
    busCount: vehicles.length,
    vehicles,
    targetArrivalTime: config.targetArrivalTime,
    dwellMinutesPerStop: config.dwellMinutesPerStop,
    trafficFactor: config.trafficFactor,
    maxRideMinutes: config.maxRideMinutes,
  };
}

/**
 * Google AI Studio API 키 경량 연결 테스트 (thinking_level: minimal)
 */
export async function testGeminiApiKey(apiKey: string): Promise<{ ok: boolean; message: string }> {
  try {
    const ai = createGeminiClient(apiKey);
    const res = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: 'Reply with OK only.',
      generation_config: { thinking_level: 'minimal' },
    });
    const text = extractInteractionText(res as unknown as InteractionLike);
    return {
      ok: true,
      message: `연결 성공 (${GEMINI_MODEL} 응답 확인: ${text.slice(0, 24) || 'OK'})`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, message: `연결 실패: ${msg}` };
  }
}

/**
 * Stage 1 영문 Maps 응답에서 정류장별 소요시간 및 안전 승차 노트를 정밀 파싱
 * 1순위: 구조화 라인 `[STOP id=stop-1] to_school_min=18 | to_next_min=5 | boarding_note=...`
 * 2순위: 자연어 라인 매칭 (`12 min`, `12-15 minutes`) 폴백
 */
export function parseStopEstimatesFromMapsText(
  rawText: string,
  stops: StopInput[]
): StopDriveTimeEstimate[] {
  const lines = rawText.split(/\r?\n/);

  return stops.map((stop, idx) => {
    // 1순위: 구조화 태그 매칭
    const structuredLine = lines.find((line) =>
      new RegExp(`\\[STOP\\s+id\\s*=\\s*${stop.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\]`, 'i').test(
        line
      )
    );

    if (structuredLine) {
      const toSchoolMatch = /to_school_min\s*=\s*(\d{1,2})/i.exec(structuredLine);
      const toNextMatch = /to_next_min\s*=\s*(\d{1,2})/i.exec(structuredLine);
      const noteMatch = /boarding_note\s*=\s*([^|\n]+)/i.exec(structuredLine);

      const parsedToSchool = toSchoolMatch ? Number(toSchoolMatch[1]) : NaN;
      const parsedToNext = toNextMatch ? Number(toNextMatch[1]) : NaN;
      const parsedNote = noteMatch ? noteMatch[1].trim() : '';

      return {
        stopId: stop.id,
        stopName: stop.name,
        verifiedContext: structuredLine.trim(),
        safeBoardingNote:
          parsedNote || stop.boardingNote || '어린이 보호구역 및 안전한 승하차 구역 확인 권장',
        minutesToSchool:
          Number.isFinite(parsedToSchool) && parsedToSchool >= 2 && parsedToSchool <= 90
            ? parsedToSchool
            : stop.estimatedMinutesToSchool,
        minutesToNextDefault:
          Number.isFinite(parsedToNext) && parsedToNext >= 1 && parsedToNext <= 60
            ? parsedToNext
            : Math.max(2, stop.legMinutesFromPrev || 5),
      };
    }

    // 2순위: 자연어 라인 폴백
    const searchTokens = [
      stop.nameEn.toLowerCase(),
      stop.name.toLowerCase(),
      `${idx + 1}.`,
    ].filter(Boolean);

    const matchedLine =
      lines.find((line) => {
        const lower = line.toLowerCase();
        return searchTokens.some((tok) => tok.length >= 3 && lower.includes(tok));
      }) ?? '';

    const minMatch = /(\d{1,2})\s*(?:[-~]\s*(\d{1,2}))?\s*(?:min|minutes|mins|분)/i.exec(
      matchedLine
    );

    let minutesToSchool = stop.estimatedMinutesToSchool;
    if (minMatch) {
      const a = Number(minMatch[1]);
      const b = minMatch[2] ? Number(minMatch[2]) : a;
      const avg = Math.round((a + b) / 2);
      if (avg >= 2 && avg <= 90) {
        minutesToSchool = avg;
      }
    }

    return {
      stopId: stop.id,
      stopName: stop.name,
      verifiedContext: matchedLine.trim() || `${stop.areaHint} 인근 정류장 확인`,
      safeBoardingNote: stop.boardingNote || '어린이 보호구역 및 안전한 승하차 구역 확인 권장',
      minutesToSchool,
      minutesToNextDefault: Math.max(2, stop.legMinutesFromPrev || 5),
    };
  });
}

/**
 * Stage 1: Google Maps Grounding 영문 질의 (thinking_level: minimal, response_format 미결합)
 * - IndexedDB 스냅샷 캐싱으로 무료 Maps 쿼리 한도(월 5,000건) 보호
 */
export async function runStage1MapsGrounding(params: {
  apiKey: string;
  config: BusConfig;
  stops: StopInput[];
  forceRefresh?: boolean;
}): Promise<{ snapshot: MapsSnapshot; fromCache: boolean }> {
  const { apiKey, config, stops, forceRefresh = false } = params;
  const cacheKey = buildMapsCacheKey(config, stops);

  if (!forceRefresh) {
    const cached = await getCachedMapsSnapshot(cacheKey);
    if (cached) {
      return { snapshot: cached, fromCache: true };
    }
  }

  const ai = createGeminiClient(apiKey);
  const safeStops = sanitizeStopsForApi(stops);
  const schoolNameEn = config.schoolNameEn.trim() || config.schoolName;
  const regionEn = config.regionNameEn.trim() || config.regionName || 'South Korea';

  const englishPrompt = `Find factual location details and typical driving distances/times for a Korean school bus route connected to "${schoolNameEn}" (${regionEn}).
Stops to verify:
${safeStops
  .map(
    (s, i) =>
      `${i + 1}. [id=${s.stopId}] ${s.nameEn} (Area hint: ${s.areaHintEn || 'nearby residential area'})`
  )
  .join('\n')}

Respond in English. For EACH stop, include one clearly formatted line following this exact pattern:
[STOP id=<stopId>] to_school_min=<integer minutes> | to_next_min=<integer minutes to neighboring stop> | boarding_note=<short safe school bus boarding point context>

Then provide a brief 2-sentence overall traffic and road safety note for morning/afternoon school bus operation.`;

  const googleMapsTool = config.schoolCoords
    ? {
        type: 'google_maps' as const,
        latitude: config.schoolCoords.lat,
        longitude: config.schoolCoords.lng,
      }
    : { type: 'google_maps' as const };

  const response = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: englishPrompt,
    tools: [googleMapsTool],
    generation_config: { thinking_level: 'minimal' },
  });

  const interaction = response as unknown as InteractionLike;
  const rawSummaryText = extractInteractionText(interaction);
  const placeCitations = extractPlaceCitations(interaction);
  const stopEstimates = parseStopEstimatesFromMapsText(rawSummaryText, stops);

  const snapshot: MapsSnapshot = {
    cacheKey,
    createdAt: new Date().toISOString(),
    schoolName: config.schoolName,
    rawSummaryText,
    placeCitations,
    stopEstimates,
  };

  await saveMapsSnapshot(snapshot);
  return { snapshot, fromCache: false };
}

/**
 * JSON 문자열에서 순수 JSON 객체 추출 (마크다운 펜스 방어)
 */
function parseJsonSafely(text: string): unknown {
  const trimmed = text.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const target = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(target);
}

/**
 * Stage 2: Python Code Execution 기반 호차별 실정원(이종 차량 포함) 균형 배차 & 등·하교 시각 계산
 * - 반드시 결정론적 routeVerifier로 2차 검증 수행
 * - 파싱/스키마 실패 시 로컬 최적화 폴백 및 투명한 fallbackReason 반환
 */
export async function runStage2CodeExecutionAllocation(params: {
  apiKey: string;
  config: BusConfig;
  stops: StopInput[];
  mapsSnapshot: MapsSnapshot | null;
  legOverrides?: LegDurationOverrides;
}): Promise<{ plans: BusRoutePlan[]; usedFallback: boolean; fallbackReason?: string }> {
  const { apiKey, config, stops, mapsSnapshot, legOverrides = {} } = params;
  const ai = createGeminiClient(apiKey);
  const safeStops = sanitizeStopsForApi(stops);
  const safeConfig = sanitizeConfigForApi(config);
  const direction = safeConfig.direction;

  const payload = {
    stops: safeStops.map((s) => {
      const est = mapsSnapshot?.stopEstimates.find((e) => e.stopId === s.stopId);
      return {
        stopId: s.stopId,
        name: s.name,
        areaHint: s.areaHint,
        riderCount: s.riderCount,
        minutesToSchool: est?.minutesToSchool ?? s.estimatedMinutesToSchool,
        legMinutesFromPrev: est?.minutesToNextDefault ?? s.legMinutesFromPrev,
      };
    }),
    mapsContextSummary: mapsSnapshot?.rawSummaryText?.slice(0, 1800) ?? '',
    config: safeConfig,
  };

  const vehicleRules = safeConfig.vehicles
    .map(
      (v) =>
        `- ${v.label}: 총 ${v.seatCapacity}석 중 안전도우미 ${v.escortSeats}석 제외 실정원 ${v.effectiveCapacity}석`
    )
    .join('\n');

  const directionPrompt =
    direction === 'from_school'
      ? `운행 방향은 하교(학교 출발 → 정류장 순차 하차)입니다. 각 호차 내부 정류장은 학교에서 가까운 정류장 → 먼 정류장 순으로 배치하고, 첫 정류장의 baseLegMinutes는 학교→첫 정류장 주행시간, 이후 정류장은 이전 정류장→현재 정류장 주행시간(분)으로 설정해 학교 출발 시각("${safeConfig.targetArrivalTime}")에서 정방향 가산하세요.`
      : `운행 방향은 등교(정류장 순차 승차 → 학교 도착)입니다. 각 호차 내부 정류장은 학교에서 먼 정류장 → 가까운 정류장 순으로 배치하고, 각 정류장의 baseLegMinutes는 다음 정류장(마지막 정류장이면 학교)까지 기본 주행 시간(분)으로 설정해 목표 도착 시각("${safeConfig.targetArrivalTime}")에서 역산하세요.`;

  const prompt = `반드시 Python code_execution으로 아래 정류장별 탑승 인원과 구간 소요시간을 바탕으로
차량 ${safeConfig.busCount}대에 모든 정류장을 빠짐없이 1회씩 배정하는 후보안 2종(1안: 권역 인접·정원 균형 배차, 2안: 최장 탑승 시간 단축 우선)을 계산하고 JSON으로 반환해줘.

호차별 실정원 조건(이종 차량 정원 준수 필수):
${vehicleRules}

${directionPrompt}

필수 Python assert 조건:
1. 모든 호차의 탑승 인원 합 <= 해당 호차의 effectiveCapacity (총 인원이 총 실정원을 초과하는 경우에만 초과 최소화)
2. 입력의 모든 stopId가 정확히 1회만 배정될 것 (누락·중복 0건)
3. 혼잡 계수 ${safeConfig.trafficFactor}배, 정류장 승하차 대기 ${safeConfig.dwellMinutesPerStop}분 반영 시 최장 탑승 시간이 ${safeConfig.maxRideMinutes}분을 넘지 않도록 최적화할 것

입력 데이터(익명 인원수 전용):
${JSON.stringify(payload, null, 2)}`;

  const response = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: prompt,
    tools: [{ type: 'code_execution' }],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: busAllocationJsonSchema,
    },
    generation_config: { thinking_level: 'medium' },
  });

  const interaction = response as unknown as InteractionLike;
  const rawText = extractInteractionText(interaction);
  const pythonLog = extractCodeExecutionLog(interaction);

  try {
    const parsedJson = parseJsonSafely(rawText);
    const validated = Stage2AllocationResponseSchema.parse(parsedJson);

    const stopIdSet = new Set(stops.map((s) => s.id));
    const vehicles = resolveBusVehicles(config);

    const verifiedPlans: BusRoutePlan[] = validated.candidates.map((cand, idx) => {
      const seen = new Set<string>();
      const cleanedDrafts = vehicles.map((vehicle) => {
        const matched = cand.buses.find((b) => b.busNumber === vehicle.busNumber);
        return {
          busNumber: vehicle.busNumber,
          busLabel: vehicle.label,
          stops: (matched?.stops ?? []).filter((st) => {
            if (!stopIdSet.has(st.stopId) || seen.has(st.stopId)) return false;
            seen.add(st.stopId);
            return true;
          }),
        };
      });

      // 혹시 누락된 정류장이 있으면 가장 여유로운 호차에 자동 보정
      for (const stop of stops) {
        if (!seen.has(stop.id)) {
          cleanedDrafts[cleanedDrafts.length - 1].stops.push({
            stopId: stop.id,
            baseLegMinutes: stop.estimatedMinutesToSchool,
          });
        }
      }

      return verifyBusRoutePlan({
        id: `gemini-plan-${idx + 1}`,
        planName: cand.planName,
        strategySummary: cand.strategySummary,
        busDrafts: cleanedDrafts,
        allStops: stops,
        config,
        legOverrides,
        source: 'gemini_code_execution',
        pythonExecutionLog: pythonLog,
      });
    });

    return { plans: verifiedPlans, usedFallback: false };
  } catch (err) {
    const reason = err instanceof Error ? err.message : '응답 JSON 스키마 불일치';
    const fallbackNotice = `Stage 2 AI 응답 파싱 오류(${reason})로 결정론적 로컬 최적화 배차안으로 자동 복구되었습니다.`;
    const fallbackPlans = generateLocalCandidatePlans(stops, config, legOverrides).map((p) => ({
      ...p,
      pythonExecutionLog: pythonLog,
      fallbackNotice,
    }));
    return { plans: fallbackPlans, usedFallback: true, fallbackReason: fallbackNotice };
  }
}

/**
 * 오프라인/기본 가정통신문 & 동승자 안전 매뉴얼 생성기 (등교/하교 분기 지원)
 */
export function buildDefaultParentNotice(
  config: BusConfig,
  plan: BusRoutePlan,
  sessionLabel = '등교'
): ParentNoticeAndManual {
  const modeLabel =
    config.operationMode === 'fieldtrip'
      ? '현장체험학습 차량'
      : config.operationMode === 'afterschool'
        ? '방과후·늘봄 셔틀버스'
        : '통학버스';
  const isDismissal = plan.direction === 'from_school';
  const anchorLabel = isDismissal
    ? `학교 출발 시각 ${config.targetArrivalTime} 기준 (${sessionLabel} 순방향)`
    : `학교 목표 도착 시각 ${config.targetArrivalTime} 기준 (${sessionLabel} 역산)`;

  const fleetSummary = plan.buses
    .map((b) => `${b.busLabel}(실정원 ${b.effectiveCapacity}석)`)
    .join(', ');

  return {
    documentTitle: `${config.schoolName} ${modeLabel} [${sessionLabel}] 호차별 운행 시간표 및 안전 이용 안내`,
    schoolGreeting: `학부모님 안녕하십니까? 학생들의 안전하고 쾌적한 등·하교를 위하여 ${config.schoolName} ${modeLabel} [${sessionLabel}] 호차별 운행 노선 및 시간표를 아래와 같이 안내드립니다. 모든 차량은 동승 안전도우미 좌석을 제외한 실정원(${fleetSummary}) 이내로 안전하게 배차되었습니다.`,
    operationPeriodNote: `${anchorLabel} · 도로 혼잡 계수 ${config.trafficFactor.toFixed(1)}x, 정류장 승·하차 대기 ${config.dwellMinutesPerStop}분 반영. 실제 도로 사정에 따라 3~5분 내외의 오차가 발생할 수 있습니다.`,
    routeSummaries: plan.buses.map((bus) => ({
      busLabel: bus.busLabel,
      firstStopTime: bus.firstBoardingTime,
      schoolArrivalTime: bus.schoolArrivalTime,
      stopHighlights:
        bus.stops.length > 0
          ? bus.stops.map((s) => `${s.stopName}(${s.boardingTime})`).join(' → ')
          : '배정 정류장 없음',
    })),
    parentSafetyRules: [
      '학생은 지정된 정류장 예정 시각 최소 5분 전까지 안전한 대기선 안에서 기다려 주시기 바랍니다.',
      '차량 탑승 즉시 전 좌석 안전벨트를 착용하고, 주행 중 자리 이동이나 창밖으로 손·머리를 내밀지 않도록 지도해 주세요.',
      '사전 연락 없이 지정되지 않은 정류장에서 임의 승·하차하거나 무단 하차하는 것은 안전상 엄격히 금지됩니다.',
      '저학년(1~2학년) 학생은 하교 시 정류장에 보호자 또는 지정 인계자가 반드시 마중 나와 주시기 바랍니다.',
      '당일 결석이나 미탑승 사유가 발생한 경우 출발 30분 전까지 동승 안전도우미 또는 학교 행정실로 꼭 연락해 주세요.',
    ],
    escortChecklistGuide: [
      '출발 전 정류장별 탑승 예정 명단을 확인하고, 승·하차 시 학생 실명 호명 후 출석 체크리스트에 즉시 표시합니다.',
      '모든 탑승 학생의 안전벨트 체결 상태를 직접 눈으로 확인한 뒤 운전기사님께 출발 신호를 전달합니다.',
      '최종 도착 후 모든 학생이 하차하면 맨 뒷좌석까지 이동하여 잠든 어린이나 잔류 인원이 없는지 확인하고 하차확인장치를 작동합니다.',
      '폭우·폭설·교통사고 등으로 10분 이상 지연이 예상될 경우 즉시 학교 담당자에게 보고하고 학부모 비상 알림을 발송합니다.',
    ],
    emergencyProtocol: `차량 운행 중 지연(10분 이상), 돌발 기상 악화, 미탑승 확인 등 비상 상황 발생 시 즉시 학교 비상연락처(${config.emergencyContact || '학교 행정실'})로 연락해 주시기 바랍니다.`,
    closingNote: `안전한 통학 환경 조성을 위해 학부모님의 적극적인 협조를 부탁드립니다. 감사합니다. — ${config.schoolName}장`,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Stage 3: 확정된 익명 배차 시간표를 바탕으로 한국어 가정통신문 & 동승자 안전 매뉴얼 생성
 * (Zero-PII: 학생 실명·기사/도우미 성명·차량번호·연락처는 일절 전송하지 않음)
 */
export async function runStage3ParentNotice(params: {
  apiKey: string;
  config: BusConfig;
  plan: BusRoutePlan;
  sessionLabel?: string;
}): Promise<ParentNoticeAndManual> {
  const { apiKey, config, plan, sessionLabel = '등교' } = params;
  const ai = createGeminiClient(apiKey);
  const safeConfig = sanitizeConfigForApi(config);

  const anonymousSchedule = {
    schoolName: safeConfig.schoolName,
    regionName: safeConfig.regionName,
    operationMode: safeConfig.operationMode,
    sessionLabel,
    direction: plan.direction,
    anchorTime: safeConfig.targetArrivalTime,
    trafficFactor: safeConfig.trafficFactor,
    dwellMinutesPerStop: safeConfig.dwellMinutesPerStop,
    buses: plan.buses.map((b) => ({
      busLabel: `${b.busNumber}호차`,
      totalRiders: b.totalRiders,
      effectiveCapacity: b.effectiveCapacity,
      firstBoardingTime: b.firstBoardingTime,
      schoolArrivalTime: b.schoolArrivalTime,
      totalRideMinutes: b.totalRideMinutes,
      stops: b.stops.map((s) => ({
        stopName: s.stopName,
        boardingTime: s.boardingTime,
        riderCount: s.riderCount,
        boardingNote: s.boardingNote,
      })),
    })),
  };

  const prompt = `당신은 대한민국 초·중등학교 행정실 및 생활안전 담당 교사입니다.
아래 확정된 [${sessionLabel}] 통학/체험 차량 호차별 시간표(익명 인원수 데이터)를 바탕으로,
학부모님께 배부할 격식 있고 친절한 한국어 가정통신문과 동승 안전도우미용 현장 안전 매뉴얼을 JSON으로 작성해주세요.
- 학부모 안전 수칙에는 반드시 "5분 전 정류장 대기", "전 좌석 안전벨트", "무단 하차 금지", "결원·지연 시 사전 연락" 내용을 포함하세요.
- 동승 안전도우미 매뉴얼에는 "승·하차 인원 호명 체크", "안전벨트 확인", "하차 후 차량 맨 뒷좌석 잔류 인원 확인(하차확인장치)" 절차를 포함하세요.
- 학교 비상 연락처가 필요한 자리에는 "[학교 행정실 비상연락처]" 표기를 사용하세요.

확정 배차 데이터:
${JSON.stringify(anonymousSchedule, null, 2)}`;

  const response = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: prompt,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: parentNoticeJsonSchema,
    },
    generation_config: { thinking_level: 'medium' },
  });

  const interaction = response as unknown as InteractionLike;
  const rawText = extractInteractionText(interaction);
  const parsed = Stage3NoticeResponseSchema.parse(parseJsonSafely(rawText));

  const contact = config.emergencyContact?.trim() || '학교 행정실';
  return {
    ...parsed,
    emergencyProtocol: parsed.emergencyProtocol.replace(
      /\[학교 행정실 비상연락처\]/g,
      contact
    ),
    generatedAt: new Date().toISOString(),
  };
}
