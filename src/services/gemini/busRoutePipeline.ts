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
 * Zero-PII 경계: Gemini API로 전송하는 정류장 데이터에는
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
 * Stage 1 텍스트에서 정류장별 추정 소요시간(분)을 보수적으로 파싱
 */
function parseStopEstimatesFromMapsText(
  rawText: string,
  stops: StopInput[]
): StopDriveTimeEstimate[] {
  const lines = rawText.split(/\r?\n/);

  return stops.map((stop, idx) => {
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

    // "12 min", "12-15 minutes", "약 14분" 등 매칭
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

  const englishPrompt = `Find factual location details and typical driving distances/times for a Korean school bus route ending at "${schoolNameEn}" (${regionEn}).
Stops to verify:
${safeStops
  .map(
    (s, i) =>
      `${i + 1}. ${s.nameEn} (Area hint: ${s.areaHintEn || 'nearby residential area'})`
  )
  .join('\n')}

Provide a concise structured English summary for each stop:
1) Verified landmark/bus stop location context and safe school bus boarding notes
2) Approximate morning driving duration (in minutes) from each stop to "${schoolNameEn}" and typical driving duration between neighboring stops.`;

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
 * Stage 2: Python Code Execution 기반 호차별 실정원 균형 배차 & 등교 시각 역산
 * - 반드시 결정론적 routeVerifier로 2차 검증 수행
 */
export async function runStage2CodeExecutionAllocation(params: {
  apiKey: string;
  config: BusConfig;
  stops: StopInput[];
  mapsSnapshot: MapsSnapshot | null;
  legOverrides?: LegDurationOverrides;
}): Promise<BusRoutePlan[]> {
  const { apiKey, config, stops, mapsSnapshot, legOverrides = {} } = params;
  const ai = createGeminiClient(apiKey);
  const effectiveCap = getEffectiveCapacity(config);
  const safeStops = sanitizeStopsForApi(stops);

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
    config: {
      busCount: config.busCount,
      seatCapacity: config.seatCapacity,
      escortSeats: config.escortSeats,
      effectiveCapacity: effectiveCap,
      targetArrivalTime: config.targetArrivalTime,
      dwellMinutesPerStop: config.dwellMinutesPerStop,
      trafficFactor: config.trafficFactor,
      maxRideMinutes: config.maxRideMinutes,
    },
  };

  const prompt = `반드시 Python code_execution으로 아래 정류장별 탑승 인원과 구간 소요시간을 바탕으로
차량 ${config.busCount}대(차량당 총 ${config.seatCapacity}석 중 동승 안전도우미 ${config.escortSeats}석 제외 실정원 ${effectiveCap}석)에
모든 정류장을 빠짐없이 1회씩 배정하는 후보안 2종(1안: 권역 인접·정원 균형 배차, 2안: 최장 탑승 시간 단축 우선)을 계산하고 JSON으로 반환해줘.

필수 Python assert 조건:
1. 모든 호차의 탑승 인원 합 <= ${effectiveCap} (단, 총 탑승 인원 > ${config.busCount * effectiveCap}인 경우 초과 최소화)
2. 입력의 모든 stopId가 정확히 1회만 배정될 것 (누락·중복 0건)
3. 각 호차 내부의 정류장은 학교에서 먼 정류장 → 가까운 정류장 순서로 배치할 것
4. 각 정류장의 baseLegMinutes는 다음 정류장까지의 기본 주행 시간(분), 호차의 마지막 정류장은 학교까지의 기본 주행 시간(분)으로 설정할 것
5. 학교 목표 도착 시각("${config.targetArrivalTime}")에서 정류장별 승차 시간(${config.dwellMinutesPerStop}분)과 구간 주행 시간(혼잡 계수 ${config.trafficFactor}배)을 역산해 1회전 최장 탑승 시간이 ${config.maxRideMinutes}분을 넘지 않도록 최적화할 것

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
    const verifiedPlans: BusRoutePlan[] = validated.candidates.map((cand, idx) => {
      // 혹시 누락된 정류장이 있으면 가장 여유로운 호차에 자동 보정
      const seen = new Set<string>();
      const cleanedDrafts = cand.buses.map((b, bIdx) => ({
        busNumber: b.busNumber || bIdx + 1,
        busLabel: b.busLabel || `${b.busNumber || bIdx + 1}호차`,
        stops: b.stops.filter((st) => {
          if (!stopIdSet.has(st.stopId) || seen.has(st.stopId)) return false;
          seen.add(st.stopId);
          return true;
        }),
      }));

      // 요청 차량 대수 맞추기
      while (cleanedDrafts.length < config.busCount) {
        const nextNum = cleanedDrafts.length + 1;
        cleanedDrafts.push({
          busNumber: nextNum,
          busLabel: `${nextNum}호차`,
          stops: [],
        });
      }

      // 누락 정류장 보정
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

    return verifiedPlans;
  } catch {
    // JSON 파싱 또는 스키마 검증 실패 시 결정론적 로컬 최적화로 안전 폴백
    return generateLocalCandidatePlans(stops, config, legOverrides).map((p) => ({
      ...p,
      pythonExecutionLog: pythonLog,
    }));
  }
}

/**
 * 오프라인/기본 가정통신문 & 동승자 안전 매뉴얼 생성기 (API 미사용 시에도 즉시 편집·HWPX 출력 가능)
 */
export function buildDefaultParentNotice(
  config: BusConfig,
  plan: BusRoutePlan
): ParentNoticeAndManual {
  const modeLabel =
    config.operationMode === 'fieldtrip'
      ? '현장체험학습 차량'
      : config.operationMode === 'afterschool'
        ? '방과후·늘봄 셔틀버스'
        : '통학버스';

  return {
    documentTitle: `${config.schoolName} ${modeLabel} 호차별 탑승 시간표 및 안전 이용 안내`,
    schoolGreeting: `학부모님 안녕하십니까? 학생들의 안전하고 쾌적한 등·하교를 위하여 ${config.schoolName} ${modeLabel} 호차별 운행 노선 및 탑승 시간표를 아래와 같이 안내드립니다. 모든 차량은 동승 안전도우미(${config.escortSeats}명)를 제외한 실정원(${plan.effectiveCapacityPerBus}석) 이내로 안전하게 배차되었습니다.`,
    operationPeriodNote: `목표 도착 시각 ${config.targetArrivalTime} 기준 (도로 혼잡 계수 ${config.trafficFactor.toFixed(1)}x, 정류장 승차 대기 ${config.dwellMinutesPerStop}분 반영). 실제 도로 사정에 따라 3~5분 내외의 오차가 발생할 수 있습니다.`,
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
      '학생은 지정된 정류장 탑승 시각 최소 5분 전까지 안전한 대기선 안에서 기다려 주시기 바랍니다.',
      '차량 탑승 즉시 전 좌석 안전벨트를 착용하고, 주행 중 자리 이동이나 창밖으로 손·머리를 내밀지 않도록 지도해 주세요.',
      '사전 연락 없이 지정되지 않은 정류장에서 임의 승·하차하거나 무단 하차하는 것은 안전상 엄격히 금지됩니다.',
      '저학년(1~2학년) 학생은 하교 시 정류장에 보호자 또는 지정 인계자가 반드시 마중 나와 주시기 바랍니다.',
      '당일 결석이나 미탑승 사유가 발생한 경우 출발 30분 전까지 동승 안전도우미 또는 학교 행정실로 꼭 연락해 주세요.',
    ],
    escortChecklistGuide: [
      '출발 전 정류장별 탑승 예정 명단을 확인하고, 승차 시 학생 실명 호명 후 출석 체크리스트에 즉시 표시합니다.',
      '모든 탑승 학생의 안전벨트 체결 상태를 직접 눈으로 확인한 뒤 운전기사님께 출발 신호를 전달합니다.',
      '학교(또는 최종 정류장) 도착 후 모든 학생이 하차하면 맨 뒷좌석까지 이동하여 잠든 어린이나 잔류 인원이 없는지 확인하고 하차확인장치를 작동합니다.',
      '폭우·폭설·교통사고 등으로 10분 이상 지연이 예상될 경우 즉시 학교 담당자에게 보고하고 학부모 비상 알림을 발송합니다.',
    ],
    emergencyProtocol: `차량 운행 중 지연(10분 이상), 돌발 기상 악화, 미탑승 확인 등 비상 상황 발생 시 즉시 학교 비상연락처(${config.emergencyContact || '학교 행정실'})로 연락해 주시기 바랍니다.`,
    closingNote: `안전한 통학 환경 조성을 위해 학부모님의 적극적인 협조를 부탁드립니다. 감사합니다. — ${config.schoolName}장`,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Stage 3: 확정된 익명 배차 시간표를 바탕으로 한국어 가정통신문 & 동승자 안전 매뉴얼 생성
 * (Zero-PII: 학생 실명·연락처는 일절 전송하지 않음)
 */
export async function runStage3ParentNotice(params: {
  apiKey: string;
  config: BusConfig;
  plan: BusRoutePlan;
}): Promise<ParentNoticeAndManual> {
  const { apiKey, config, plan } = params;
  const ai = createGeminiClient(apiKey);

  const anonymousSchedule = {
    schoolName: config.schoolName,
    regionName: config.regionName,
    operationMode: config.operationMode,
    targetArrivalTime: config.targetArrivalTime,
    trafficFactor: config.trafficFactor,
    dwellMinutesPerStop: config.dwellMinutesPerStop,
    effectiveCapacityPerBus: plan.effectiveCapacityPerBus,
    escortSeats: config.escortSeats,
    buses: plan.buses.map((b) => ({
      busLabel: b.busLabel,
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
아래 확정된 통학/체험 차량 호차별 시간표(익명 인원수 데이터)를 바탕으로,
학부모님께 배부할 격식 있고 친절한 한국어 가정통신문과 동승 안전도우미용 현장 안전 매뉴얼을 JSON으로 작성해주세요.
- 학부모 안전 수칙에는 반드시 "5분 전 정류장 대기", "전 좌석 안전벨트", "무단 하차 금지", "결원·지연 시 사전 연락" 내용을 포함하세요.
- 동승 안전도우미 매뉴얼에는 "승차 인원 호명 체크", "안전벨트 확인", "하차 후 차량 맨 뒷좌석 잔류 인원 확인(하차확인장치)" 절차를 포함하세요.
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

  // 로컬 비상연락처 플레이스홀더를 브라우저에서 치환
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
