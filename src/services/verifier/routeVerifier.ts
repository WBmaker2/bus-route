import type {
  BusAssignment,
  BusConfig,
  BusRoutePlan,
  BusVehicleSpec,
  Coordinates,
  LegDurationOverrides,
  MultiRoundTurnaroundConflict,
  ScheduledStop,
  ScheduleDirection,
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
 * 차량 스펙 배열 정규화 (config.busCount에 맞춰 이종 정원 및 다회전 리스트 동기화)
 */
export function resolveBusVehicles(config: BusConfig): BusVehicleSpec[] {
  const count = Math.max(1, config.busCount);
  const existing = config.vehicles ?? [];
  const result: BusVehicleSpec[] = [];

  for (let i = 1; i <= count; i++) {
    const found = existing.find((v) => v.busNumber === i);
    if (found) {
      result.push({
        ...found,
        busNumber: i,
        label: found.label?.trim() || `${i}호차`,
        seatCapacity: Math.max(10, found.seatCapacity || config.seatCapacity),
        escortSeats: Math.max(0, found.escortSeats ?? config.escortSeats),
        tripRound: found.tripRound ?? 1,
        turnaroundMinutes: Math.max(0, found.turnaroundMinutes ?? 5),
      });
    } else {
      result.push({
        busNumber: i,
        label: `${i}호차`,
        seatCapacity: Math.max(10, config.seatCapacity),
        escortSeats: Math.max(0, config.escortSeats),
        tripRound: 1,
        turnaroundMinutes: 5,
      });
    }
  }
  return result;
}

export function getEffectiveCapacity(
  spec: Pick<BusConfig, 'seatCapacity' | 'escortSeats'>
): number {
  return Math.max(1, spec.seatCapacity - spec.escortSeats);
}

export function getVehicleSpecForBus(config: BusConfig, busNumber: number): BusVehicleSpec {
  const vehicles = resolveBusVehicles(config);
  return (
    vehicles.find((v) => v.busNumber === busNumber) ?? {
      busNumber,
      label: `${busNumber}호차`,
      seatCapacity: config.seatCapacity,
      escortSeats: config.escortSeats,
      tripRound: 1,
      turnaroundMinutes: 5,
    }
  );
}

export function parseTimeToMinutes(timeStr: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return 8 * 60 + 30;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function formatMinutesToTime(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hours = Math.floor(normalized / 60);
  const mins = normalized % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function makeLegKey(fromId: string | 'SCHOOL', toId: string | 'SCHOOL'): string {
  return `${fromId}->${toId}`;
}

/**
 * 기상특보 모드 반영 실효 혼잡 계수 및 승하차 대기시간 계산
 */
export function resolveWeatherAdjustedParams(config: BusConfig): {
  trafficFactor: number;
  dwellMinutes: number;
} {
  const mode = config.weatherAlert ?? 'normal';
  if (mode === 'heavy_snow') {
    return {
      trafficFactor: Math.max(config.trafficFactor, 1.4),
      dwellMinutes: config.dwellMinutesPerStop + 1,
    };
  }
  if (mode === 'rain') {
    return {
      trafficFactor: Math.max(config.trafficFactor, 1.2),
      dwellMinutes: config.dwellMinutesPerStop,
    };
  }
  return {
    trafficFactor: Math.max(0.5, config.trafficFactor),
    dwellMinutes: Math.max(0, config.dwellMinutesPerStop),
  };
}

/**
 * 학교 좌표 기준 방위각(Sector) 정렬:
 * 정류장 좌표(`coords`)가 절반 이상 존재할 때 학교 중심 방위각(`atan2`) 순으로 정렬하여
 * 동·서·남·북 지리적 권역이 자연스럽게 묶이도록 지원한다.
 */
export function sortStopsByGeographicSector(
  stops: StopInput[],
  schoolCoords: Coordinates | null
): { ordered: StopInput[]; usedSectorClustering: boolean } {
  if (!schoolCoords) return { ordered: stops, usedSectorClustering: false };
  const withCoordsCount = stops.filter((s) => s.coords).length;
  if (withCoordsCount < Math.max(2, Math.ceil(stops.length * 0.5))) {
    return { ordered: stops, usedSectorClustering: false };
  }

  const ordered = [...stops].sort((a, b) => {
    const angleA = a.coords
      ? Math.atan2(a.coords.lat - schoolCoords.lat, a.coords.lng - schoolCoords.lng)
      : Math.PI * 2;
    const angleB = b.coords
      ? Math.atan2(b.coords.lat - schoolCoords.lat, b.coords.lng - schoolCoords.lng)
      : Math.PI * 2;
    return angleA - angleB;
  });

  return { ordered, usedSectorClustering: true };
}

/**
 * 동일 차량(같은 plateNumber)이 1회전 + 2회전을 연달아 운행할 때 회차 여유 시간 충돌 검증
 */
export function verifyMultiRoundTurnaround(
  buses: BusAssignment[],
  config: BusConfig
): MultiRoundTurnaroundConflict[] {
  const conflicts: MultiRoundTurnaroundConflict[] = [];
  const vehicles = resolveBusVehicles(config);
  const byPlate = new Map<string, BusAssignment[]>();

  for (const bus of buses) {
    const plate = bus.plateNumber?.trim();
    if (!plate || bus.stops.length === 0) continue;
    const list = byPlate.get(plate) ?? [];
    list.push(bus);
    byPlate.set(plate, list);
  }

  for (const [plateNumber, group] of byPlate.entries()) {
    const round1 = group.find((b) => b.tripRound === 1);
    const round2 = group.find((b) => b.tripRound === 2);
    if (!round1 || !round2) continue;

    const v2 = vehicles.find((v) => v.busNumber === round2.busNumber);
    const requiredBuffer = Math.max(0, v2?.turnaroundMinutes ?? 5);

    // 1회전 종료 시각(등교면 학교 도착, 하교면 최종 하차) vs 2회전 시작 시각
    const round1EndMin = parseTimeToMinutes(round1.schoolArrivalTime);
    const round2StartMin = parseTimeToMinutes(round2.firstBoardingTime);
    const actualGap = round2StartMin - round1EndMin;

    if (actualGap < requiredBuffer) {
      conflicts.push({
        plateNumber,
        round1BusLabel: round1.busLabel,
        round2BusLabel: round2.busLabel,
        round1EndTime: round1.schoolArrivalTime,
        round2StartTime: round2.firstBoardingTime,
        requiredBufferMinutes: requiredBuffer,
        actualGapMinutes: actualGap,
        message: `차량(${plateNumber}) 다회전 회차 충돌: ${round1.busLabel} 종료(${round1.schoolArrivalTime}) 후 ${round2.busLabel} 시작(${round2.firstBoardingTime})까지 여유 ${actualGap}분 (최소 ${requiredBuffer}분 필요)`,
      });
    }
  }

  return conflicts;
}

/**
 * 호차 내 정류장 목록에 대해:
 * - direction === 'to_school' (등교): 목표 도착 시각에서 역산
 * - direction === 'from_school' (하교): 학교 출발 시각에서 정방향 가산
 * 동시에 호차별 이종 실정원 초과 및 최장 탑승 시간 경고를 결정론적으로 검증한다.
 */
export function verifyBusAssignment(
  draft: BusDraft,
  stopMap: Map<string, StopInput>,
  config: BusConfig,
  legOverrides: LegDurationOverrides = {}
): BusAssignment {
  const vehicle = getVehicleSpecForBus(config, draft.busNumber);
  const effectiveCapacity = getEffectiveCapacity(vehicle);
  const direction: ScheduleDirection = config.direction ?? 'to_school';
  const anchorMinutes = parseTimeToMinutes(config.targetArrivalTime);
  const { trafficFactor: factor, dwellMinutes: dwell } = resolveWeatherAdjustedParams(config);

  const validDraftStops = draft.stops.filter((item) => stopMap.has(item.stopId));
  const stopCount = validDraftStops.length;
  const scheduled: ScheduledStop[] = new Array(stopCount);

  if (direction === 'from_school') {
    let cursorMinutes = anchorMinutes;
    for (let i = 0; i < stopCount; i++) {
      const item = validDraftStops[i];
      const stop = stopMap.get(item.stopId)!;
      const prevId: string | 'SCHOOL' = i === 0 ? 'SCHOOL' : validDraftStops[i - 1].stopId;
      const overrideKey = makeLegKey(prevId, stop.id);

      const defaultBaseLeg =
        item.baseLegMinutes !== undefined
          ? item.baseLegMinutes
          : prevId === 'SCHOOL'
            ? Math.max(1, stop.estimatedMinutesToSchool)
            : Math.max(1, stop.legMinutesFromPrev ?? 5);

      const baseLegMinutes =
        legOverrides[overrideKey] !== undefined
          ? Math.max(1, legOverrides[overrideKey])
          : Math.max(1, defaultBaseLeg);

      const adjustedLegMinutes = Math.max(1, Math.round(baseLegMinutes * factor));
      const arrivalAtStopMinutes = cursorMinutes + adjustedLegMinutes;
      const departureMinutes = arrivalAtStopMinutes + dwell;
      const rideMinutesFromSchool = arrivalAtStopMinutes - anchorMinutes;

      scheduled[i] = {
        stopId: stop.id,
        stopName: stop.name,
        areaHint: stop.areaHint,
        riderCount: stop.riderCount,
        boardingTime: formatMinutesToTime(arrivalAtStopMinutes),
        departureTime: formatMinutesToTime(departureMinutes),
        dwellMinutes: dwell,
        baseLegMinutes,
        adjustedLegMinutes,
        rideMinutesToSchool: rideMinutesFromSchool,
        boardingNote: stop.boardingNote,
      };

      cursorMinutes = departureMinutes;
    }
  } else {
    let cursorMinutes = anchorMinutes;
    for (let i = stopCount - 1; i >= 0; i--) {
      const item = validDraftStops[i];
      const stop = stopMap.get(item.stopId)!;
      const nextId: string | 'SCHOOL' =
        i === stopCount - 1 ? 'SCHOOL' : validDraftStops[i + 1].stopId;
      const overrideKey = makeLegKey(stop.id, nextId);

      const defaultBaseLeg =
        item.baseLegMinutes !== undefined
          ? item.baseLegMinutes
          : nextId === 'SCHOOL'
            ? Math.max(1, stop.estimatedMinutesToSchool)
            : Math.max(
                1,
                stopMap.get(nextId)?.legMinutesFromPrev ?? stop.legMinutesFromPrev ?? 5
              );

      const baseLegMinutes =
        legOverrides[overrideKey] !== undefined
          ? Math.max(1, legOverrides[overrideKey])
          : Math.max(1, defaultBaseLeg);

      const adjustedLegMinutes = Math.max(1, Math.round(baseLegMinutes * factor));
      const departureMinutes = cursorMinutes - adjustedLegMinutes;
      const boardingMinutes = departureMinutes - dwell;
      const rideMinutesToSchool = anchorMinutes - boardingMinutes;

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
  }

  const totalRiders = scheduled.reduce((sum, s) => sum + s.riderCount, 0);
  const remainingSeats = effectiveCapacity - totalRiders;
  const isOverCapacity = totalRiders > effectiveCapacity;
  const overflowCount = isOverCapacity ? totalRiders - effectiveCapacity : 0;

  const firstBoardingTime =
    direction === 'from_school'
      ? config.targetArrivalTime
      : scheduled.length > 0
        ? scheduled[0].boardingTime
        : config.targetArrivalTime;

  const schoolArrivalTime =
    direction === 'from_school'
      ? scheduled.length > 0
        ? scheduled[scheduled.length - 1].boardingTime
        : config.targetArrivalTime
      : config.targetArrivalTime;

  const totalRideMinutes =
    scheduled.length === 0
      ? 0
      : direction === 'from_school'
        ? scheduled[scheduled.length - 1].rideMinutesToSchool
        : scheduled[0].rideMinutesToSchool;

  const longRideWarning = totalRideMinutes > config.maxRideMinutes;

  const warningFlags: string[] = [];
  if (isOverCapacity) {
    warningFlags.push(
      `실정원(${effectiveCapacity}명) 초과: ${overflowCount}명 초과 배정 (안전도우미 ${vehicle.escortSeats}석 제외)`
    );
  }
  if (longRideWarning) {
    warningFlags.push(
      `최장 탑승 시간(${config.maxRideMinutes}분) 초과: ${
        direction === 'from_school' ? '마지막 하차' : '첫 정류장'
      } 기준 ${totalRideMinutes}분 소요`
    );
  }
  if (scheduled.length === 0) {
    warningFlags.push('배정된 정류장이 없습니다.');
  }

  return {
    busNumber: draft.busNumber,
    busLabel: draft.busLabel || vehicle.label || `${draft.busNumber}호차`,
    seatCapacity: vehicle.seatCapacity,
    escortSeats: vehicle.escortSeats,
    tripRound: vehicle.tripRound ?? 1,
    plateNumber: vehicle.plateNumber,
    driverName: vehicle.driverName,
    escortName: vehicle.escortName,
    safetyEducationDate: vehicle.safetyEducationDate,
    direction,
    stops: scheduled,
    totalRiders,
    effectiveCapacity,
    remainingSeats,
    isOverCapacity,
    overflowCount,
    firstBoardingTime,
    schoolArrivalTime,
    totalRideMinutes,
    longRideWarning,
    warningFlags,
  };
}

/**
 * 전체 배차안 결정론적 검증 및 시각 재계산 (+ 다회전 회차 충돌 검증)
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
  fallbackNotice?: string;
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
    fallbackNotice,
  } = params;

  const direction: ScheduleDirection = config.direction ?? 'to_school';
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
  const turnaroundConflicts = verifyMultiRoundTurnaround(buses, config);

  const effectiveCapacityPerBus = getEffectiveCapacity(config);
  const totalRiders = buses.reduce((sum, b) => sum + b.totalRiders, 0);
  const totalCapacity = buses.reduce((sum, b) => sum + b.effectiveCapacity, 0);
  const overCapacityBusCount = buses.filter((b) => b.isOverCapacity).length;
  const longRideBusCount = buses.filter((b) => b.longRideWarning).length;
  const unassignedStopIds = allStops
    .filter((s) => !assignedIds.has(s.id))
    .map((s) => s.id);

  const validationMessages: string[] = [];
  if (overCapacityBusCount > 0) {
    validationMessages.push(`${overCapacityBusCount}대 차량이 호차 실정원을 초과했습니다.`);
  }
  if (longRideBusCount > 0) {
    validationMessages.push(
      `${longRideBusCount}대 차량의 최장 탑승 시간이 ${config.maxRideMinutes}분을 초과했습니다.`
    );
  }
  if (unassignedStopIds.length > 0) {
    validationMessages.push(`미배정 정류장 ${unassignedStopIds.length}곳이 있습니다.`);
  }
  if (duplicateIds.length > 0) {
    validationMessages.push(`중복 배정된 정류장 ${duplicateIds.length}곳이 발견되었습니다.`);
  }
  for (const conflict of turnaroundConflicts) {
    validationMessages.push(conflict.message);
  }

  const isValid =
    overCapacityBusCount === 0 &&
    unassignedStopIds.length === 0 &&
    duplicateIds.length === 0 &&
    turnaroundConflicts.length === 0;

  return {
    id,
    planName,
    strategySummary,
    direction,
    buses,
    totalRiders,
    totalCapacity,
    effectiveCapacityPerBus,
    overCapacityBusCount,
    longRideBusCount,
    unassignedStopIds,
    turnaroundConflicts,
    isValid,
    validationMessages,
    source,
    pythonExecutionLog,
    fallbackNotice,
  };
}

function buildOrderedStopsForBus(
  bucket: StopInput[],
  direction: ScheduleDirection
): BusStopDraft[] {
  const ordered = [...bucket].sort((a, b) =>
    direction === 'from_school'
      ? a.estimatedMinutesToSchool - b.estimatedMinutesToSchool
      : b.estimatedMinutesToSchool - a.estimatedMinutesToSchool
  );

  return ordered.map((s, sIdx) => {
    if (direction === 'from_school') {
      return {
        stopId: s.id,
        baseLegMinutes:
          sIdx === 0
            ? Math.max(2, s.estimatedMinutesToSchool)
            : Math.max(
                3,
                Math.min(
                  12,
                  s.legMinutesFromPrev ??
                    Math.abs(
                      s.estimatedMinutesToSchool - ordered[sIdx - 1].estimatedMinutesToSchool
                    ) + 2
                )
              ),
      };
    }

    return {
      stopId: s.id,
      baseLegMinutes:
        sIdx === ordered.length - 1
          ? Math.max(2, s.estimatedMinutesToSchool)
          : Math.max(
              3,
              Math.min(
                12,
                ordered[sIdx + 1]?.legMinutesFromPrev ??
                  Math.abs(
                    s.estimatedMinutesToSchool - ordered[sIdx + 1].estimatedMinutesToSchool
                  ) + 2
              )
            ),
    };
  });
}

/**
 * 로컬 결정론적 균형 배차 알고리즘
 * - 정류장 좌표가 있으면 학교 기준 방위각(Sector) 클러스터링을 자동 적용해 동선 꼬임을 최소화
 * - 이종 차량 실정원 및 등·하교 방향 모두 지원
 */
export function generateLocalCandidatePlans(
  stops: StopInput[],
  config: BusConfig,
  legOverrides: LegDurationOverrides = {}
): BusRoutePlan[] {
  const vehicles = resolveBusVehicles(config);
  const busCount = vehicles.length;
  const capacities = vehicles.map((v) => getEffectiveCapacity(v));
  const totalCap = capacities.reduce((a, b) => a + b, 0) || 1;
  const direction: ScheduleDirection = config.direction ?? 'to_school';

  const { ordered: sectorOrderedStops, usedSectorClustering } =
    sortStopsByGeographicSector(stops, config.schoolCoords);

  // 전략 1: 방위각 섹터/순서 기반 연속 분할 + 이종 실정원 비례 배정
  const bucketsA: StopInput[][] = Array.from({ length: busCount }, () => []);
  const loadsA = new Array<number>(busCount).fill(0);
  const totalStudents = sectorOrderedStops.reduce((sum, s) => sum + s.riderCount, 0);

  const proportionalTargets = capacities.map((cap) =>
    Math.min(cap, Math.ceil((totalStudents * cap) / totalCap))
  );

  let currentBus = 0;
  for (const stop of sectorOrderedStops) {
    if (
      currentBus < busCount - 1 &&
      bucketsA[currentBus].length > 0 &&
      loadsA[currentBus] + stop.riderCount > proportionalTargets[currentBus]
    ) {
      currentBus += 1;
    }

    if (loadsA[currentBus] + stop.riderCount > capacities[currentBus]) {
      let bestIdx = currentBus;
      let maxRemaining = -Infinity;
      for (let i = 0; i < busCount; i++) {
        const rem = capacities[i] - (loadsA[i] + stop.riderCount);
        if (rem > maxRemaining) {
          maxRemaining = rem;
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

  const draftsA: BusDraft[] = bucketsA.map((bucket, idx) => ({
    busNumber: vehicles[idx].busNumber,
    busLabel: vehicles[idx].label,
    stops: buildOrderedStopsForBus(bucket, direction),
  }));

  // 전략 2: 정류장 수 균등·최장 탑승시간 단축
  const sortedByDist = [...stops].sort((a, b) =>
    direction === 'from_school'
      ? a.estimatedMinutesToSchool - b.estimatedMinutesToSchool
      : b.estimatedMinutesToSchool - a.estimatedMinutesToSchool
  );
  const bucketsB: StopInput[][] = Array.from({ length: busCount }, () => []);
  const loadsB = new Array<number>(busCount).fill(0);

  for (const stop of sortedByDist) {
    let bestIdx = 0;
    let bestScore = Infinity;
    for (let i = 0; i < busCount; i++) {
      const cap = capacities[i];
      const wouldOverflow = loadsB[i] + stop.riderCount > cap ? 10000 : 0;
      const utilization = (loadsB[i] + stop.riderCount) / cap;
      const score = wouldOverflow + bucketsB[i].length * 25 + utilization * 40;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    bucketsB[bestIdx].push(stop);
    loadsB[bestIdx] += stop.riderCount;
  }

  const draftsB: BusDraft[] = bucketsB.map((bucket, idx) => ({
    busNumber: vehicles[idx].busNumber,
    busLabel: vehicles[idx].label,
    stops: buildOrderedStopsForBus(bucket, direction),
  }));

  return [
    verifyBusRoutePlan({
      id: `local-plan-a-${direction}`,
      planName: usedSectorClustering
        ? '1안 · 방위각 권역(Sector)·정원 균형 배차'
        : '1안 · 권역 인접·정원 균형 배차',
      strategySummary: usedSectorClustering
        ? `학교 기준 방위각 섹터 클러스터링으로 동선 교차를 줄이고, 호차별 실정원(총 ${totalCap}석) 이내로 균형 배차합니다.`
        : `인접 정류장을 우선 묶어 이동 동선을 줄이고, 호차별 실정원(총 ${totalCap}석) 이내로 비례 균형 배차합니다.`,
      busDrafts: draftsA,
      allStops: stops,
      config,
      legOverrides,
      source: 'local_balanced',
    }),
    verifyBusRoutePlan({
      id: `local-plan-b-${direction}`,
      planName: '2안 · 정류장 수 균등·최장 탑승시간 단축',
      strategySummary: `호차별 경유 정류장 수를 고르게 분산하여 최장 탑승 학생의 이동 시간을 최소화합니다.`,
      busDrafts: draftsB,
      allStops: stops,
      config,
      legOverrides,
      source: 'local_balanced',
    }),
  ];
}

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
  const stopMap = new Map(allStops.map((s) => [s.id, s]));
  const direction: ScheduleDirection = config.direction ?? 'to_school';

  const busDrafts: BusDraft[] = plan.buses.map((bus) => {
    const filtered = bus.stops.filter((s) => s.stopId !== stopId);
    const wasModified = filtered.length !== bus.stops.length;
    return {
      busNumber: bus.busNumber,
      busLabel: bus.busLabel,
      stops: filtered.map((s, idx) => {
        const isBoundaryChanged =
          wasModified &&
          ((direction === 'to_school' && idx === filtered.length - 1) ||
            (direction === 'from_school' && idx === 0));
        return {
          stopId: s.stopId,
          baseLegMinutes: isBoundaryChanged ? undefined : s.baseLegMinutes,
        };
      }),
    };
  });

  const targetBus = busDrafts.find((b) => b.busNumber === targetBusNumber);
  if (targetBus) {
    const insertAt =
      targetIndex === undefined
        ? targetBus.stops.length
        : Math.max(0, Math.min(targetIndex, targetBus.stops.length));
    targetBus.stops.splice(insertAt, 0, { stopId });

    if (insertAt > 0 && targetBus.stops[insertAt - 1]) {
      const prevStop = stopMap.get(targetBus.stops[insertAt - 1].stopId);
      const currStop = stopMap.get(stopId);
      if (prevStop && currStop && direction === 'to_school') {
        targetBus.stops[insertAt - 1].baseLegMinutes = Math.max(
          3,
          Math.min(
            12,
            Math.abs(prevStop.estimatedMinutesToSchool - currStop.estimatedMinutesToSchool) + 2
          )
        );
      }
    }
    if (insertAt < targetBus.stops.length - 1 && targetBus.stops[insertAt + 1]) {
      const currStop = stopMap.get(stopId);
      const nextStop = stopMap.get(targetBus.stops[insertAt + 1].stopId);
      if (currStop && nextStop) {
        if (direction === 'to_school') {
          targetBus.stops[insertAt].baseLegMinutes = Math.max(
            3,
            Math.min(
              12,
              Math.abs(currStop.estimatedMinutesToSchool - nextStop.estimatedMinutesToSchool) + 2
            )
          );
        } else {
          targetBus.stops[insertAt + 1].baseLegMinutes = Math.max(
            3,
            Math.min(
              12,
              Math.abs(nextStop.estimatedMinutesToSchool - currStop.estimatedMinutesToSchool) + 2
            )
          );
        }
      }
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
    source: 'manual_adjusted',
    pythonExecutionLog: plan.pythonExecutionLog,
    fallbackNotice: plan.fallbackNotice,
  });
}

export function recalculatePlan(params: {
  plan: BusRoutePlan;
  allStops: StopInput[];
  config: BusConfig;
  legOverrides: LegDurationOverrides;
}): BusRoutePlan {
  const { plan, allStops, config, legOverrides } = params;
  const vehicles = resolveBusVehicles(config);

  const busDrafts: BusDraft[] = vehicles.map((vehicle) => {
    const existing = plan.buses.find((b) => b.busNumber === vehicle.busNumber);
    return {
      busNumber: vehicle.busNumber,
      busLabel: vehicle.label,
      stops: existing
        ? existing.stops
            .filter((s) => allStops.some((st) => st.id === s.stopId))
            .map((s) => ({ stopId: s.stopId, baseLegMinutes: s.baseLegMinutes }))
        : [],
    };
  });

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
    fallbackNotice: plan.fallbackNotice,
  });
}

export interface PlanComparisonMetrics {
  planId: string;
  planName: string;
  maxRideMinutes: number;
  avgRideMinutes: number;
  minRemainingSeats: number;
  loadStdDev: number;
  overCapacityCount: number;
  longRideCount: number;
}

export function computePlanMetrics(plan: BusRoutePlan): PlanComparisonMetrics {
  const activeBuses = plan.buses.filter((b) => b.stops.length > 0);
  const maxRideMinutes =
    activeBuses.length > 0 ? Math.max(...activeBuses.map((b) => b.totalRideMinutes)) : 0;
  const avgRideMinutes =
    activeBuses.length > 0
      ? Math.round(
          activeBuses.reduce((s, b) => s + b.totalRideMinutes, 0) / activeBuses.length
        )
      : 0;
  const minRemainingSeats =
    plan.buses.length > 0 ? Math.min(...plan.buses.map((b) => b.remainingSeats)) : 0;

  const ratios = plan.buses.map((b) => (b.totalRiders / Math.max(1, b.effectiveCapacity)) * 100);
  const mean = ratios.reduce((a, b) => a + b, 0) / Math.max(1, ratios.length);
  const variance =
    ratios.reduce((sum, r) => sum + (r - mean) ** 2, 0) / Math.max(1, ratios.length);
  const loadStdDev = Math.round(Math.sqrt(variance) * 10) / 10;

  return {
    planId: plan.id,
    planName: plan.planName,
    maxRideMinutes,
    avgRideMinutes,
    minRemainingSeats,
    loadStdDev,
    overCapacityCount: plan.overCapacityBusCount,
    longRideCount: plan.longRideBusCount,
  };
}
