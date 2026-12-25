import type {
  BusAssignment,
  BusConfig,
  BusRoutePlan,
  LegDurationOverrides,
  ScheduledStop,
  StopInput,
} from '../../types/busRoute';

export interface BusStopDraft {
  stopId: string;
  baseLegMinutes?: number;
}

export interface BusDraft {
  busNumber: number;
  busLabel?: string;
  stops: BusStopDraft[];
}

/**
 * 실정원 계산 (차량 총 정원 - 동승 안전도우미/인솔교사 좌석)
 */
export function getEffectiveCapacity(config: Pick<BusConfig, 'seatCapacity' | 'escortSeats'>): number {
  return Math.max(1, config.seatCapacity - config.escortSeats);
}

/**
 * "HH:MM" → 하루 기준 분(minute) 변환
 */
export function parseTimeToMinutes(timeStr: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return 8 * 60 + 30;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours * 60 + minutes;
}

/**
 * 분(minute) → "HH:MM" 변환 (자정 넘김 안전 처리)
 */
export function formatMinutesToTime(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hours = Math.floor(normalized / 60);
  const mins = normalized % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

/**
 * 구간 오버라이드 키 생성 ("stopA->stopB" 또는 "stopA->SCHOOL")
 */
export function makeLegKey(fromStopId: string, toStopId: string | 'SCHOOL'): string {
  return `${fromStopId}->${toStopId}`;
}

/**
 * 호차 내 정류장 목록에 대해 목표 도착 시각으로부터 각 정류장 탑승/출발 시각을 결정론적으로 역산하고
 * 실정원 초과 및 최장 탑승 시간(기본 45분) 경고를 검증한다.
 */
export function verifyBusAssignment(
  draft: BusDraft,
  stopMap: Map<string, StopInput>,
  config: BusConfig,
  legOverrides: LegDurationOverrides = {}
): BusAssignment {
  const effectiveCapacity = getEffectiveCapacity(config);
  const targetMinutes = parseTimeToMinutes(config.targetArrivalTime);
  const dwell = Math.max(0, config.dwellMinutesPerStop);
  const factor = Math.max(0.5, config.trafficFactor);

  const validDraftStops = draft.stops.filter((item) => stopMap.has(item.stopId));
  const stopCount = validDraftStops.length;

  const scheduled: ScheduledStop[] = new Array(stopCount);
  let cursorMinutes = targetMinutes;

  // 마지막 정류장(학교 직전)부터 첫 정류장까지 역산
  for (let i = stopCount - 1; i >= 0; i--) {
    const item = validDraftStops[i];
    const stop = stopMap.get(item.stopId)!;
    const nextId: string | 'SCHOOL' = i === stopCount - 1 ? 'SCHOOL' : validDraftStops[i + 1].stopId;
    const overrideKey = makeLegKey(stop.id, nextId);

    const defaultBaseLeg =
      item.baseLegMinutes !== undefined
        ? item.baseLegMinutes
        : nextId === 'SCHOOL'
          ? Math.max(1, stop.estimatedMinutesToSchool)
          : Math.max(1, stopMap.get(nextId)?.legMinutesFromPrev ?? stop.legMinutesFromPrev ?? 5);

    const baseLegMinutes =
      legOverrides[overrideKey] !== undefined ? Math.max(1, legOverrides[overrideKey]) : Math.max(1, defaultBaseLeg);

    const adjustedLegMinutes = Math.max(1, Math.round(baseLegMinutes * factor));
    const departureMinutes = cursorMinutes - adjustedLegMinutes;
    const boardingMinutes = departureMinutes - dwell;
    const rideMinutesToSchool = targetMinutes - boardingMinutes;

    scheduled[i] = {
      stopId: stop.id,
      stopName: stop.name,
      areaHint: stop.areaHint,
      riderCount: stop.riderCount,
      boardingTime: formatMinutesToTime(boardingMinutes),
      departureTime: formatMinutesToTime(departureMinutes),
      dwellMinutes: dwell,
      baseLegMinutes,
      adjustedLegMinutes,
      rideMinutesToSchool,
      boardingNote: stop.boardingNote,
    };

    cursorMinutes = boardingMinutes;
  }

  const totalRiders = scheduled.reduce((sum, s) => sum + s.riderCount, 0);
  const remainingSeats = effectiveCapacity - totalRiders;
  const isOverCapacity = totalRiders > effectiveCapacity;
  const overflowCount = isOverCapacity ? totalRiders - effectiveCapacity : 0;

  const firstBoardingTime =
    scheduled.length > 0 ? scheduled[0].boardingTime : config.targetArrivalTime;
  const totalRideMinutes =
    scheduled.length > 0 ? scheduled[0].rideMinutesToSchool : 0;
  const longRideWarning = totalRideMinutes > config.maxRideMinutes;

  const warningFlags: string[] = [];
  if (isOverCapacity) {
    warningFlags.push(
      `실정원(${effectiveCapacity}명) 초과: ${overflowCount}명 초과 배정 (안전도우미 ${config.escortSeats}석 제외)`
    );
  }
  if (longRideWarning) {
    warningFlags.push(
      `최장 탑승 시간(${config.maxRideMinutes}분) 초과: 첫 정류장 기준 ${totalRideMinutes}분 소요`
    );
  }
  if (scheduled.length === 0) {
    warningFlags.push('배정된 정류장이 없습니다.');
  }

  return {
    busNumber: draft.busNumber,
    busLabel: draft.busLabel || `${draft.busNumber}호차`,
    stops: scheduled,
    totalRiders,
    effectiveCapacity,
    remainingSeats,
    isOverCapacity,
    overflowCount,
    firstBoardingTime,
    schoolArrivalTime: config.targetArrivalTime,
    totalRideMinutes,
    longRideWarning,
    warningFlags,
  };
}

/**
 * 전체 배차안 결정론적 검증 및 시각 재계산
 */
export function verifyBusRoutePlan(params: {
  id: string;
  planName: string;
  strategySummary: string;
  busDrafts: BusDraft[];
  allStops: StopInput[];
  config: BusConfig;
  legOverrides?: LegDurationOverrides;
  source: BusRoutePlan['source'];
  pythonExecutionLog?: string;
}): BusRoutePlan {
  const {
    id,
    planName,
    strategySummary,
    busDrafts,
    allStops,
    config,
    legOverrides = {},
    source,
    pythonExecutionLog,
  } = params;

  const stopMap = new Map(allStops.map((s) => [s.id, s]));
  const assignedIds = new Set<string>();
  const duplicateIds: string[] = [];

  for (const bus of busDrafts) {
    for (const s of bus.stops) {
      if (assignedIds.has(s.stopId)) {
        duplicateIds.push(s.stopId);
      } else {
        assignedIds.add(s.stopId);
      }
    }
  }

  const buses = busDrafts.map((draft) =>
    verifyBusAssignment(draft, stopMap, config, legOverrides)
  );

  const effectiveCapacityPerBus = getEffectiveCapacity(config);
  const totalRiders = buses.reduce((sum, b) => sum + b.totalRiders, 0);
  const totalCapacity = buses.length * effectiveCapacityPerBus;
  const overCapacityBusCount = buses.filter((b) => b.isOverCapacity).length;
  const longRideBusCount = buses.filter((b) => b.longRideWarning).length;
  const unassignedStopIds = allStops
    .filter((s) => !assignedIds.has(s.id))
    .map((s) => s.id);

  const validationMessages: string[] = [];
  if (overCapacityBusCount > 0) {
    validationMessages.push(
      `${overCapacityBusCount}대 차량이 실정원(${effectiveCapacityPerBus}석)을 초과했습니다.`
    );
  }
  if (longRideBusCount > 0) {
    validationMessages.push(
      `${longRideBusCount}대 차량의 최장 탑승 시간이 ${config.maxRideMinutes}분을 초과했습니다.`
    );
  }
  if (unassignedStopIds.length > 0) {
    validationMessages.push(
      `미배정 정류장 ${unassignedStopIds.length}곳이 있습니다.`
    );
  }
  if (duplicateIds.length > 0) {
    validationMessages.push(
      `중복 배정된 정류장 ${duplicateIds.length}곳이 발견되었습니다.`
    );
  }

  const isValid =
    overCapacityBusCount === 0 &&
    unassignedStopIds.length === 0 &&
    duplicateIds.length === 0;

  return {
    id,
    planName,
    strategySummary,
    buses,
    totalRiders,
    totalCapacity,
    effectiveCapacityPerBus,
    overCapacityBusCount,
    longRideBusCount,
    unassignedStopIds,
    isValid,
    validationMessages,
    source,
    pythonExecutionLog,
  };
}

/**
 * 로컬 결정론적 균형 배차 알고리즘 (오프라인/초기 로드/즉시 시뮬레이션용)
 * 2종 후보안(1안: 정원 균형 배차, 2안: 원거리 분리·탑승시간 단축 배차)을 생성한다.
 */
export function generateLocalCandidatePlans(
  stops: StopInput[],
  config: BusConfig,
  legOverrides: LegDurationOverrides = {}
): BusRoutePlan[] {
  const busCount = Math.max(1, config.busCount);
  const effectiveCap = getEffectiveCapacity(config);

  // 전략 1: 권역/순서 기반 연속 분할 + 실정원 균형 (LPT + 원거리 우선 정렬)
  const bucketsA: StopInput[][] = Array.from({ length: busCount }, () => []);
  const loadsA = new Array<number>(busCount).fill(0);

  // 입력 순서(인접 정류장)를 최대한 유지하면서 목표 정원(평균) 기준으로 분할하되, 실정원 초과 방지
  const totalStudents = stops.reduce((sum, s) => sum + s.riderCount, 0);
  const targetPerBus = Math.min(effectiveCap, Math.ceil(totalStudents / busCount));

  let currentBus = 0;
  for (const stop of stops) {
    if (
      currentBus < busCount - 1 &&
      bucketsA[currentBus].length > 0 &&
      loadsA[currentBus] + stop.riderCount > targetPerBus
    ) {
      currentBus += 1;
    }

    // 만약 현재 호차에 넣으면 실정원 초과 시 가장 여유로운 호차 탐색
    if (loadsA[currentBus] + stop.riderCount > effectiveCap) {
      let bestIdx = currentBus;
      let minLoad = Infinity;
      for (let i = 0; i < busCount; i++) {
        if (loadsA[i] < minLoad) {
          minLoad = loadsA[i];
          bestIdx = i;
        }
      }
      bucketsA[bestIdx].push(stop);
      loadsA[bestIdx] += stop.riderCount;
    } else {
      bucketsA[currentBus].push(stop);
      loadsA[currentBus] += stop.riderCount;
    }
  }

  // 각 호차 내부는 학교에서 먼 정류장 → 가까운 정류장 순으로 정렬
  const draftsA: BusDraft[] = bucketsA.map((bucket, idx) => {
    const ordered = [...bucket].sort(
      (a, b) => b.estimatedMinutesToSchool - a.estimatedMinutesToSchool
    );
    return {
      busNumber: idx + 1,
      busLabel: `${idx + 1}호차`,
      stops: ordered.map((s, sIdx) => ({
        stopId: s.id,
        baseLegMinutes:
          sIdx === ordered.length - 1
            ? s.estimatedMinutesToSchool
            : Math.max(
                3,
                Math.min(
                  12,
                  ordered[sIdx + 1]?.legMinutesFromPrev ??
                    Math.abs(s.estimatedMinutesToSchool - ordered[sIdx + 1].estimatedMinutesToSchool) + 2
                )
              ),
      })),
    };
  });

  // 전략 2: 최장 탑승시간 단축 우선 (정류장 수와 거리 균등 라운드로빈 + 용량 체크)
  const sortedByDist = [...stops].sort(
    (a, b) => b.estimatedMinutesToSchool - a.estimatedMinutesToSchool
  );
  const bucketsB: StopInput[][] = Array.from({ length: busCount }, () => []);
  const loadsB = new Array<number>(busCount).fill(0);

  for (const stop of sortedByDist) {
    // 정류장 수가 적고 여유 좌석이 충분한 호차 우선
    let bestIdx = 0;
    let bestScore = Infinity;
    for (let i = 0; i < busCount; i++) {
      const wouldOverflow = loadsB[i] + stop.riderCount > effectiveCap ? 10000 : 0;
      const score = wouldOverflow + bucketsB[i].length * 25 + loadsB[i];
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    bucketsB[bestIdx].push(stop);
    loadsB[bestIdx] += stop.riderCount;
  }

  const draftsB: BusDraft[] = bucketsB.map((bucket, idx) => {
    const ordered = [...bucket].sort(
      (a, b) => b.estimatedMinutesToSchool - a.estimatedMinutesToSchool
    );
    return {
      busNumber: idx + 1,
      busLabel: `${idx + 1}호차`,
      stops: ordered.map((s, sIdx) => ({
        stopId: s.id,
        baseLegMinutes:
          sIdx === ordered.length - 1
            ? s.estimatedMinutesToSchool
            : Math.max(
                3,
                Math.min(
                  12,
                  Math.abs(s.estimatedMinutesToSchool - ordered[sIdx + 1].estimatedMinutesToSchool) + 3
                )
              ),
      })),
    };
  });

  return [
    verifyBusRoutePlan({
      id: 'local-plan-a',
      planName: '1안 · 권역 인접·정원 균형 배차',
      strategySummary: `인접 정류장을 우선 묶어 이동 동선을 줄이고, 호차별 실정원(${effectiveCap}석) 이내로 균형 배차합니다.`,
      busDrafts: draftsA,
      allStops: stops,
      config,
      legOverrides,
      source: 'local_balanced',
    }),
    verifyBusRoutePlan({
      id: 'local-plan-b',
      planName: '2안 · 정류장 수 균등·최장 탑승시간 단축',
      strategySummary: `호차별 경유 정류장 수를 고르게 분산하여 첫 정류장 학생의 총 탑승 시간을 최소화합니다.`,
      busDrafts: draftsB,
      allStops: stops,
      config,
      legOverrides,
      source: 'local_balanced',
    }),
  ];
}

/**
 * 드래그 앤 드롭 등으로 특정 정류장을 다른 호차(또는 같은 호차 내 다른 위치)로 이동 후 즉시 재검증
 */
export function moveStopBetweenBuses(params: {
  plan: BusRoutePlan;
  stopId: string;
  targetBusNumber: number;
  targetIndex?: number;
  allStops: StopInput[];
  config: BusConfig;
  legOverrides: LegDurationOverrides;
}): BusRoutePlan {
  const { plan, stopId, targetBusNumber, targetIndex, allStops, config, legOverrides } = params;

  const busDrafts: BusDraft[] = plan.buses.map((bus) => ({
    busNumber: bus.busNumber,
    busLabel: bus.busLabel,
    stops: bus.stops
      .filter((s) => s.stopId !== stopId)
      .map((s) => ({
        stopId: s.stopId,
        baseLegMinutes: s.baseLegMinutes,
      })),
  }));

  const targetBus = busDrafts.find((b) => b.busNumber === targetBusNumber);
  if (targetBus) {
    const insertAt =
      targetIndex === undefined
        ? targetBus.stops.length
        : Math.max(0, Math.min(targetIndex, targetBus.stops.length));
    targetBus.stops.splice(insertAt, 0, { stopId });
  }

  return verifyBusRoutePlan({
    id: plan.id,
    planName: plan.planName,
    strategySummary: plan.strategySummary,
    busDrafts,
    allStops,
    config,
    legOverrides,
    source: 'manual_adjusted',
    pythonExecutionLog: plan.pythonExecutionLog,
  });
}

/**
 * 혼잡 계수, 도착 시각, 정원, 구간 소요시간 등 설정 변경 시 현재 배차안 즉시 재계산
 */
export function recalculatePlan(params: {
  plan: BusRoutePlan;
  allStops: StopInput[];
  config: BusConfig;
  legOverrides: LegDurationOverrides;
}): BusRoutePlan {
  const { plan, allStops, config, legOverrides } = params;

  // 차량 대수가 늘거나 줄었을 때 안전하게 보정
  const busDrafts: BusDraft[] = [];
  for (let i = 1; i <= Math.max(1, config.busCount); i++) {
    const existing = plan.buses.find((b) => b.busNumber === i);
    busDrafts.push({
      busNumber: i,
      busLabel: existing?.busLabel || `${i}호차`,
      stops: existing
        ? existing.stops
            .filter((s) => allStops.some((st) => st.id === s.stopId))
            .map((s) => ({ stopId: s.stopId, baseLegMinutes: s.baseLegMinutes }))
        : [],
    });
  }

  // 기존에 더 많은 호차에 있던 정류장들이 차량 축소로 떨어져 나갔으면 마지막 호차에 붙임
  const kept = new Set(busDrafts.flatMap((b) => b.stops.map((s) => s.stopId)));
  for (const stop of allStops) {
    if (!kept.has(stop.id)) {
      busDrafts[busDrafts.length - 1].stops.push({ stopId: stop.id });
    }
  }

  return verifyBusRoutePlan({
    id: plan.id,
    planName: plan.planName,
    strategySummary: plan.strategySummary,
    busDrafts,
    allStops,
    config,
    legOverrides,
    source: plan.source,
    pythonExecutionLog: plan.pythonExecutionLog,
  });
}
