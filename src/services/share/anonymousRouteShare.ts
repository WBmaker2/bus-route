import type {
  BusConfig,
  BusRoutePlan,
  ParentNoticeAndManual,
  PlaceCitation,
  RouteSessionState,
} from '../../types/busRoute';

/**
 * 학부모 QR / URL 공유 전용 익명 페이로드 (Zero-PII)
 * - 학생 실명, 연락처, 차량번호, 운전원/동승자 성명, 개인 메모는 절대 포함하지 않는다.
 */
export interface AnonymousSharedRoutePayload {
  v: 1;
  school: string;
  region: string;
  sessionLabel: string;
  daysLabel: string;
  direction: 'to_school' | 'from_school';
  anchorTime: string;
  trafficFactor: number;
  buses: Array<{
    label: string;
    firstTime: string;
    endTime: string;
    totalMinutes: number;
    stops: Array<{
      name: string;
      time: string;
      note?: string;
    }>;
  }>;
  safetyRules: string[];
  citations: Array<{ name: string; url: string }>;
}

/**
 * 확정된 배차안에서 Zero-PII 익명 공유 페이로드만 추출
 */
export function buildAnonymousSharePayload(params: {
  config: BusConfig;
  session: Pick<RouteSessionState, 'label' | 'daysLabel' | 'direction' | 'anchorTime'>;
  plan: BusRoutePlan;
  notice: ParentNoticeAndManual;
  citations: PlaceCitation[];
}): AnonymousSharedRoutePayload {
  const { config, session, plan, notice, citations } = params;

  return {
    v: 1,
    school: config.schoolName,
    region: config.regionName,
    sessionLabel: session.label,
    daysLabel: session.daysLabel || '월~금',
    direction: plan.direction,
    anchorTime: session.anchorTime,
    trafficFactor: config.trafficFactor,
    buses: plan.buses.map((b) => ({
      // 호차 번호 기반 익명 라벨만 노출 (차량번호/기사/도우미 절대 제외)
      label: `${b.busNumber}호차`,
      firstTime: b.firstBoardingTime,
      endTime: b.schoolArrivalTime,
      totalMinutes: b.totalRideMinutes,
      stops: b.stops.map((s) => ({
        name: s.stopName,
        time: s.boardingTime,
        note: s.boardingNote || undefined,
      })),
    })),
    safetyRules: notice.parentSafetyRules.slice(0, 5),
    citations: citations.slice(0, 6).map((c) => ({ name: c.name, url: c.url })),
  };
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(encoded: string): Uint8Array {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeAnonymousSharePayload(payload: AnonymousSharedRoutePayload): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  return toBase64Url(bytes);
}

export function decodeAnonymousSharePayload(
  encoded: string
): AnonymousSharedRoutePayload | null {
  try {
    const bytes = fromBase64Url(encoded.trim());
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<AnonymousSharedRoutePayload>;
    if (parsed.v !== 1 || !parsed.school || !Array.isArray(parsed.buses)) {
      return null;
    }
    return parsed as AnonymousSharedRoutePayload;
  } catch {
    return null;
  }
}

export function buildAnonymousShareUrl(
  payload: AnonymousSharedRoutePayload,
  baseUrl?: string
): string {
  const originAndPath =
    baseUrl ??
    (typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://wbmaker2.github.io/bus-route/');
  const token = encodeAnonymousSharePayload(payload);
  return `${originAndPath}#view=${token}`;
}

export function parseSharedRouteFromHash(hash: string): AnonymousSharedRoutePayload | null {
  const match = /^#view=([A-Za-z0-9\-_]+)$/.exec(hash.trim());
  if (!match) return null;
  return decodeAnonymousSharePayload(match[1]);
}
