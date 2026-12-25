import type {
  BusConfig,
  BusRoutePlan,
  ParentNoticeAndManual,
  RouteSessionState,
} from '../../types/busRoute';

/**
 * 학부모 알림장(하이클래스·e알리미·카카오톡) 1클릭 복사용 텍스트 생성
 * - Zero-PII: 학생 실명, 차량번호, 기사/도우미 개인 연락처 제외
 */
export function formatSchoolMessengerText(params: {
  config: BusConfig;
  session: Pick<RouteSessionState, 'label' | 'daysLabel' | 'direction' | 'anchorTime'>;
  plan: BusRoutePlan;
  notice: ParentNoticeAndManual;
  shareUrl?: string;
}): string {
  const { config, session, plan, notice, shareUrl } = params;
  const isDismissal = plan.direction === 'from_school';

  const routeLines = plan.buses
    .filter((b) => b.stops.length > 0)
    .map((b) => {
      const stopChain = b.stops.map((s) => `${s.stopName}(${s.boardingTime})`).join(' → ');
      const header = isDismissal
        ? `🚌 [${b.busNumber}호차] 학교 ${b.firstBoardingTime} 출발 → ${b.schoolArrivalTime} 최종하차`
        : `🚌 [${b.busNumber}호차] 첫 탑승 ${b.firstBoardingTime} → 학교 ${b.schoolArrivalTime} 도착`;
      return `${header}\n   ${stopChain}`;
    })
    .join('\n\n');

  const rules = notice.parentSafetyRules
    .slice(0, 4)
    .map((r, i) => `${i + 1}. ${r}`)
    .join('\n');

  const lines = [
    `[🚌 ${config.schoolName} ${session.label}(${session.daysLabel}) 차량 운행 안내]`,
    '',
    notice.schoolGreeting,
    '',
    '■ 호차별 정류장 시간표',
    routeLines,
    '',
    '■ 승·하차 안전 협조 사항',
    rules,
    '',
    `📞 비상연락처: ${config.emergencyContact || '학교 행정실'}`,
  ];

  if (shareUrl) {
    lines.push('', `🔗 모바일 시간표 바로보기: ${shareUrl}`);
  }

  return lines.join('\n');
}

/**
 * 기상특보(폭우·폭설) 긴급 지연·비상 운행 학부모 문자(SMS/알림장) 템플릿 생성
 */
export function formatWeatherEmergencySms(params: {
  config: BusConfig;
  session: Pick<RouteSessionState, 'label' | 'anchorTime'>;
  plan: BusRoutePlan;
}): string {
  const { config, session, plan } = params;
  const weatherLabel =
    config.weatherAlert === 'heavy_snow'
      ? '폭설·결빙 주의보'
      : config.weatherAlert === 'rain'
        ? '호우·우천 혼잡'
        : '도로 정체';

  const busSummary = plan.buses
    .filter((b) => b.stops.length > 0)
    .map((b) => `- ${b.busNumber}호차: 첫 출발 ${b.firstBoardingTime} / 소요 약 ${b.totalRideMinutes}분`)
    .join('\n');

  return `[긴급 안내] ${config.schoolName} ${session.label} 통학버스 지연·안전 운행 안내
금일 ${weatherLabel}으로 인해 도로 안전 서행 운행(혼잡 계수 ${Math.max(
    config.trafficFactor,
    config.weatherAlert === 'heavy_snow' ? 1.4 : config.weatherAlert === 'rain' ? 1.2 : 1.0
  ).toFixed(1)}x 반영)을 실시합니다.

${busSummary}

학생은 평소보다 5~10분 여유 있게 정류장 안전지대에서 대기해 주시기 바랍니다.
문의: ${config.emergencyContact || '학교 행정실'}`;
}
