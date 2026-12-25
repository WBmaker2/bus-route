import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { ROUTE_PRESETS } from '../data/samplePresets';
import {
  generateLocalCandidatePlans,
  sortStopsByGeographicSector,
  verifyBusRoutePlan,
} from '../services/verifier/routeVerifier';
import {
  buildBusSeatMap,
  checkSiblingSplits,
} from '../services/verifier/seatAllocator';
import {
  buildAnonymousSharePayload,
  buildAnonymousShareUrl,
  parseSharedRouteFromHash,
} from '../services/share/anonymousRouteShare';
import {
  buildIntegratedAllSessionsZip,
  HWPX_MIMETYPE,
} from '../services/export/busRouteHwpxBuilder';
import {
  formatSchoolMessengerText,
  formatWeatherEmergencySms,
} from '../services/export/noticeTextFormatter';
import { buildDefaultParentNotice } from '../services/gemini/busRoutePipeline';
import type { BusConfig, LocalRiderMap, RouteSessionState, StopInput } from '../types/busRoute';

describe('BusRoute v3 (Track 1·2·3) 핵심 기능 통합 검증', () => {
  it('방위각 섹터 클러스터링은 정류장 좌표가 있을 때 학교 기준 각도 순으로 정렬한다', () => {
    const schoolCoords = { lat: 37.2, lng: 127.1 };
    const stops: StopInput[] = [
      {
        id: 'north',
        name: '북측 정류장',
        nameEn: 'North',
        areaHint: '북',
        areaHintEn: 'N',
        riderCount: 10,
        estimatedMinutesToSchool: 15,
        legMinutesFromPrev: 5,
        boardingNote: '',
        coords: { lat: 37.25, lng: 127.1 }, // +90 deg
      },
      {
        id: 'south',
        name: '남측 정류장',
        nameEn: 'South',
        areaHint: '남',
        areaHintEn: 'S',
        riderCount: 10,
        estimatedMinutesToSchool: 15,
        legMinutesFromPrev: 5,
        boardingNote: '',
        coords: { lat: 37.15, lng: 127.1 }, // -90 deg
      },
      {
        id: 'east',
        name: '동측 정류장',
        nameEn: 'East',
        areaHint: '동',
        areaHintEn: 'E',
        riderCount: 10,
        estimatedMinutesToSchool: 15,
        legMinutesFromPrev: 5,
        boardingNote: '',
        coords: { lat: 37.2, lng: 127.15 }, // 0 deg
      },
    ];

    const { ordered, usedSectorClustering } = sortStopsByGeographicSector(stops, schoolCoords);
    expect(usedSectorClustering).toBe(true);
    expect(ordered.map((s) => s.id)).toEqual(['south', 'east', 'north']);
  });

  it('다회전(1·2회전) 동일 차량 회차 충돌이 5분 미만이면 turnaroundConflicts 경고를 생성한다', () => {
    const preset = ROUTE_PRESETS[0];
    const config: BusConfig = {
      ...preset.config,
      busCount: 2,
      targetArrivalTime: '08:30',
      vehicles: [
        {
          busNumber: 1,
          label: '1호차 (1회전)',
          seatCapacity: 45,
          escortSeats: 1,
          tripRound: 1,
          plateNumber: '72어1234',
        },
        {
          busNumber: 2,
          label: '1호차 (2회전)',
          seatCapacity: 45,
          escortSeats: 1,
          tripRound: 2,
          turnaroundMinutes: 5,
          plateNumber: '72어1234',
        },
      ],
    };

    const plan = verifyBusRoutePlan({
      id: 'multi-round-test',
      planName: '다회전 테스트',
      strategySummary: '테스트',
      busDrafts: [
        { busNumber: 1, stops: [{ stopId: preset.stops[0].id, baseLegMinutes: 10 }] },
        { busNumber: 2, stops: [{ stopId: preset.stops[1].id, baseLegMinutes: 10 }] },
      ],
      allStops: preset.stops.slice(0, 2),
      config,
      source: 'local_balanced',
    });

    // 두 회전 모두 08:30 도착이므로 1회전 종료(08:30) > 2회전 시작(08:18) → 충돌 감지!
    expect(plan.turnaroundConflicts?.length).toBe(1);
    expect(plan.isValid).toBe(false);
  });

  it('좌석 배치도는 멀미 앞좌석 학생을 앞열 우선 배치하고, 형제 분리 시 경고를 탐지한다', () => {
    const preset = ROUTE_PRESETS[0];
    const plans = generateLocalCandidatePlans(preset.stops, preset.config, {});
    const plan = plans[0];

    const bus1StopId = plan.buses[0].stops[0].stopId;
    const bus2StopId = plan.buses[1].stops[0].stopId;

    const riders: LocalRiderMap = {
      [bus1StopId]: [
        {
          id: 'r1',
          stopId: bus1StopId,
          studentName: '일반학생',
          gradeClass: '5-1',
          guardianPhone: '010-1111-1111',
        },
        {
          id: 'r2',
          stopId: bus1StopId,
          studentName: '멀미학생',
          gradeClass: '4-2',
          guardianPhone: '010-2222-2222',
          careTags: ['motion_sickness'],
          siblingGroup: '김씨남매',
        },
      ],
      [bus2StopId]: [
        {
          id: 'r3',
          stopId: bus2StopId,
          studentName: '동생학생',
          gradeClass: '1-1',
          guardianPhone: '010-2222-2222',
          siblingGroup: '김씨남매',
        },
      ],
    };

    const seatMap = buildBusSeatMap(plan.buses[0], riders);
    // 1열 우측 안전도우미 지정석 확인
    expect(seatMap.rows[0].right[0].role).toBe('escort');
    // 1열 좌측 첫 번째(1A)에 멀미 배려 학생이 최우선 배치되었는지 확인
    expect(seatMap.rows[0].left[0].studentName).toBe('멀미학생');

    // 서로 다른 호차에 배정된 형제 그룹 경고 확인
    const warnings = checkSiblingSplits(plan, riders);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].siblingGroup).toBe('김씨남매');
  });

  it('학부모 익명 QR 공유 URL 인코딩/디코딩은 Zero-PII를 준수한다 (실명·연락처·차량번호·기사/도우미 0건)', () => {
    const preset = ROUTE_PRESETS[0];
    const configWithPii: BusConfig = {
      ...preset.config,
      emergencyContact: '010-9999-7777',
      vehicles: [
        {
          busNumber: 1,
          label: '1호차',
          seatCapacity: 45,
          escortSeats: 1,
          plateNumber: '72어9876',
          driverName: '김운전기사',
          escortName: '이안전도우미',
        },
        { busNumber: 2, label: '2호차', seatCapacity: 45, escortSeats: 1 },
        { busNumber: 3, label: '3호차', seatCapacity: 45, escortSeats: 1 },
      ],
    };
    const plan = generateLocalCandidatePlans(preset.stops, configWithPii, {})[0];
    const notice = buildDefaultParentNotice(configWithPii, plan, '등교');

    const payload = buildAnonymousSharePayload({
      config: configWithPii,
      session: {
        label: '등교',
        daysLabel: '월~금',
        direction: 'to_school',
        anchorTime: '08:30',
      },
      plan,
      notice,
      citations: preset.sampleCitations,
    });

    const url = buildAnonymousShareUrl(payload, 'https://wbmaker2.github.io/bus-route/');
    const hash = url.slice(url.indexOf('#'));
    const decoded = parseSharedRouteFromHash(hash);

    expect(decoded).not.toBeNull();
    expect(decoded?.school).toBe(preset.config.schoolName);
    expect(decoded?.buses).toHaveLength(3);

    const serialized = JSON.stringify(decoded);
    expect(serialized).not.toContain('김민준');
    expect(serialized).not.toContain('72어9876');
    expect(serialized).not.toContain('김운전기사');
    expect(serialized).not.toContain('이안전도우미');
    expect(serialized).not.toContain('010-9999-7777');

    // 알림장·기상 문자 포맷터 검증
    const msg = formatSchoolMessengerText({
      config: configWithPii,
      session: { label: '등교', daysLabel: '월~금', direction: 'to_school', anchorTime: '08:30' },
      plan,
      notice,
      shareUrl: url,
    });
    expect(msg).toContain('모바일 시간표 바로보기');
    const sms = formatWeatherEmergencySms({
      config: { ...configWithPii, weatherAlert: 'heavy_snow' },
      session: { label: '등교', anchorTime: '08:30' },
      plan,
    });
    expect(sms).toContain('폭설·결빙 주의보');
  });

  it('전 차수 통합 ZIP 패키지는 루트 통합 가정통신문과 차수별 4종 HWPX + CSV를 정상 생성한다', async () => {
    const preset = ROUTE_PRESETS[0];
    const commutePlan = generateLocalCandidatePlans(preset.stops, preset.config, {})[0];
    const dismissalCfg: BusConfig = {
      ...preset.config,
      direction: 'from_school',
      targetArrivalTime: '14:00',
    };
    const dismissalPlan = generateLocalCandidatePlans(preset.stops, dismissalCfg, {})[0];

    const sessions: RouteSessionState[] = [
      {
        key: 'commute',
        label: '등교',
        daysLabel: '월~금',
        direction: 'to_school',
        anchorTime: '08:30',
        stops: preset.stops,
        legOverrides: {},
        candidatePlans: [commutePlan],
        activePlanIndex: 0,
      },
      {
        key: 'dismissal1',
        label: '하교 1차',
        daysLabel: '월~금',
        direction: 'from_school',
        anchorTime: '14:00',
        stops: preset.stops,
        legOverrides: {},
        candidatePlans: [dismissalPlan],
        activePlanIndex: 0,
      },
    ];

    const notice = buildDefaultParentNotice(preset.config, commutePlan, '등교');
    const zipBytes = await buildIntegratedAllSessionsZip({
      config: preset.config,
      sessions,
      notice,
      localRiderMap: preset.sampleLocalRiders,
      citations: preset.sampleCitations,
    });

    const outer = await JSZip.loadAsync(zipBytes);
    const integratedNoticeFile = outer.file('0_전차수_통합_가정통신문.hwpx');
    expect(integratedNoticeFile).not.toBeNull();

    const innerHwpx = await JSZip.loadAsync(await integratedNoticeFile!.async('uint8array'));
    expect(await innerHwpx.file('mimetype')?.async('string')).toBe(HWPX_MIMETYPE);
    const sectionXml = await innerHwpx.file('Contents/section0.xml')!.async('string');
    expect(sectionXml).toContain('등교');
    expect(sectionXml).toContain('하교 1차');

    expect(outer.file('1_등교/3_호차별_좌석배치도.hwpx')).not.toBeNull();
    expect(outer.file('1_등교/4_어린이통학버스_안전점검표.hwpx')).not.toBeNull();
    expect(outer.file('2_하교_1차/1_호차별_운행시간표.hwpx')).not.toBeNull();
  });
});
