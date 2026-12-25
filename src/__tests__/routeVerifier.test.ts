import { describe, expect, it } from 'vitest';
import {
  generateLocalCandidatePlans,
  getEffectiveCapacity,
  moveStopBetweenBuses,
  verifyBusAssignment,
} from '../services/verifier/routeVerifier';
import { sanitizeStopsForApi } from '../services/gemini/busRoutePipeline';
import type { BusConfig, StopInput } from '../types/busRoute';

const baseConfig: BusConfig = {
  schoolName: '한빛초등학교',
  schoolNameEn: 'Hanbit Elementary School',
  regionName: '경기도 화성시',
  regionNameEn: 'Hwaseong-si, Gyeonggi-do',
  schoolCoords: { lat: 37.2008, lng: 127.0956 },
  operationMode: 'commute',
  busCount: 2,
  seatCapacity: 45,
  escortSeats: 1,
  targetArrivalTime: '08:30',
  dwellMinutesPerStop: 2,
  trafficFactor: 1.0,
  maxRideMinutes: 45,
  emergencyContact: '031-000-1234',
};

const threeStops: StopInput[] = [
  {
    id: 's1',
    name: '정류장 A',
    nameEn: 'Stop A',
    areaHint: '북측',
    areaHintEn: 'North',
    riderCount: 15,
    estimatedMinutesToSchool: 24,
    legMinutesFromPrev: 8,
    boardingNote: '정문 앞',
  },
  {
    id: 's2',
    name: '정류장 B',
    nameEn: 'Stop B',
    areaHint: '중앙',
    areaHintEn: 'Center',
    riderCount: 15,
    estimatedMinutesToSchool: 16,
    legMinutesFromPrev: 6,
    boardingNote: '사거리',
  },
  {
    id: 's3',
    name: '정류장 C',
    nameEn: 'Stop C',
    areaHint: '남측',
    areaHintEn: 'South',
    riderCount: 15,
    estimatedMinutesToSchool: 10,
    legMinutesFromPrev: 10,
    boardingNote: '후문',
  },
];

describe('routeVerifier 결정론적 배차 및 시각 역산 검증', () => {
  it('45인승(안전도우미 1석 제외 실정원 44석) 차량에 45명 배정 시 즉시 정원 초과 경고를 띄운다', () => {
    expect(getEffectiveCapacity(baseConfig)).toBe(44);

    const stopMap = new Map(threeStops.map((s) => [s.id, s]));
    const result = verifyBusAssignment(
      {
        busNumber: 1,
        stops: [
          { stopId: 's1', baseLegMinutes: 8 },
          { stopId: 's2', baseLegMinutes: 6 },
          { stopId: 's3', baseLegMinutes: 10 },
        ],
      },
      stopMap,
      baseConfig
    );

    expect(result.totalRiders).toBe(45);
    expect(result.effectiveCapacity).toBe(44);
    expect(result.isOverCapacity).toBe(true);
    expect(result.overflowCount).toBe(1);
    expect(result.warningFlags.some((msg) => msg.includes('실정원(44명) 초과'))).toBe(true);
  });

  it('08:30 목표 도착에서 3개 정류장(구간 8분·6분·10분, 승차 각 2분) 역산 시 첫 정류장 출발(탑승) 시각이 정확히 08:00이다', () => {
    const stopMap = new Map(threeStops.map((s) => [s.id, s]));
    const result = verifyBusAssignment(
      {
        busNumber: 1,
        stops: [
          { stopId: 's1', baseLegMinutes: 8 },
          { stopId: 's2', baseLegMinutes: 6 },
          { stopId: 's3', baseLegMinutes: 10 },
        ],
      },
      stopMap,
      { ...baseConfig, trafficFactor: 1.0 }
    );

    // 08:30 - 10 = 08:20 (s3 출발), -2 = 08:18 (s3 탑승)
    // 08:18 - 6  = 08:12 (s2 출발), -2 = 08:10 (s2 탑승)
    // 08:10 - 8  = 08:02 (s1 출발), -2 = 08:00 (s1 탑승)
    expect(result.stops[2].boardingTime).toBe('08:18');
    expect(result.stops[2].departureTime).toBe('08:20');
    expect(result.stops[1].boardingTime).toBe('08:10');
    expect(result.stops[1].departureTime).toBe('08:12');
    expect(result.stops[0].boardingTime).toBe('08:00');
    expect(result.stops[0].departureTime).toBe('08:02');
    expect(result.firstBoardingTime).toBe('08:00');
    expect(result.totalRideMinutes).toBe(30);
    expect(result.longRideWarning).toBe(false);
  });

  it('혼잡 계수 1.2x 적용 시 구간 소요시간 증가와 함께 모든 정류장 탑승 시각이 정확히 앞당겨진다', () => {
    const stopMap = new Map(threeStops.map((s) => [s.id, s]));
    const result = verifyBusAssignment(
      {
        busNumber: 1,
        stops: [
          { stopId: 's1', baseLegMinutes: 8 }, // round(9.6)=10
          { stopId: 's2', baseLegMinutes: 6 }, // round(7.2)=7
          { stopId: 's3', baseLegMinutes: 10 }, // round(12)=12
        ],
      },
      stopMap,
      { ...baseConfig, trafficFactor: 1.2 }
    );

    // 주행 10+7+12=29분 + 승차 6분 = 35분 → 08:30 - 35 = 07:55
    expect(result.firstBoardingTime).toBe('07:55');
    expect(result.totalRideMinutes).toBe(35);
    expect(result.stops[0].adjustedLegMinutes).toBe(10);
    expect(result.stops[1].adjustedLegMinutes).toBe(7);
    expect(result.stops[2].adjustedLegMinutes).toBe(12);
  });

  it('1회전 최장 탑승 시간이 45분을 초과하면 longRideWarning 플래그가 켜진다', () => {
    const stopMap = new Map(threeStops.map((s) => [s.id, s]));
    const result = verifyBusAssignment(
      {
        busNumber: 1,
        stops: [
          { stopId: 's1', baseLegMinutes: 15 },
          { stopId: 's2', baseLegMinutes: 15 },
          { stopId: 's3', baseLegMinutes: 12 },
        ],
      },
      stopMap,
      baseConfig
    );

    // 주행 42분 + 승차 6분 = 48분 > 45분
    expect(result.totalRideMinutes).toBe(48);
    expect(result.longRideWarning).toBe(true);
    expect(result.warningFlags.some((msg) => msg.includes('최장 탑승 시간(45분) 초과'))).toBe(true);
  });

  it('호차 간 정류장 이동 시 실정원과 탑승 시각이 즉시 재계산된다', () => {
    const plans = generateLocalCandidatePlans(threeStops, baseConfig, {});
    const initialPlan = plans[0];
    expect(initialPlan.isValid).toBe(true);

    // 모든 정류장을 1호차로 몰아넣으면 45명이 되어 실정원(44석) 초과 발생
    let updated = moveStopBetweenBuses({
      plan: initialPlan,
      stopId: 's1',
      targetBusNumber: 1,
      allStops: threeStops,
      config: baseConfig,
      legOverrides: {},
    });
    updated = moveStopBetweenBuses({
      plan: updated,
      stopId: 's2',
      targetBusNumber: 1,
      allStops: threeStops,
      config: baseConfig,
      legOverrides: {},
    });
    updated = moveStopBetweenBuses({
      plan: updated,
      stopId: 's3',
      targetBusNumber: 1,
      allStops: threeStops,
      config: baseConfig,
      legOverrides: {},
    });

    expect(updated.buses[0].totalRiders).toBe(45);
    expect(updated.buses[0].isOverCapacity).toBe(true);
    expect(updated.overCapacityBusCount).toBe(1);
    expect(updated.isValid).toBe(false);
  });

  it('Zero-PII: API 전송 정류장 직렬화에는 학생 실명이나 연락처 필드가 포함되지 않는다', () => {
    const sanitized = sanitizeStopsForApi(threeStops);
    const serialized = JSON.stringify(sanitized);
    expect(serialized).not.toContain('studentName');
    expect(serialized).not.toContain('guardianPhone');
    expect(sanitized[0]).toEqual({
      stopId: 's1',
      name: '정류장 A',
      nameEn: 'Stop A',
      areaHint: '북측',
      areaHintEn: 'North',
      riderCount: 15,
      estimatedMinutesToSchool: 24,
      legMinutesFromPrev: 8,
    });
  });
});
