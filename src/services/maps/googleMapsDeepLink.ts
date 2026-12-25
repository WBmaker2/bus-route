import type { BusAssignment, BusConfig } from '../../types/busRoute';

/**
 * 호차별 Google Maps 다중 경유지 길찾기 딥링크 생성 (API 비용 0원, Zero-Key)
 * - 등교(to_school): 첫 정류장(origin) → 중간 정류장들(waypoints) → 학교(destination)
 * - 하교(from_school): 학교(origin) → 중간 정류장들(waypoints) → 마지막 정류장(destination)
 */
export function buildBusGoogleMapsDirectionsUrl(
  bus: BusAssignment,
  config: BusConfig
): string | null {
  if (bus.stops.length === 0) return null;

  const regionPrefix = config.regionName?.trim() ? `${config.regionName.trim()} ` : '';
  const schoolQuery = config.schoolCoords
    ? `${config.schoolCoords.lat},${config.schoolCoords.lng}`
    : `${regionPrefix}${config.schoolName}`.trim();

  const stopQueries = bus.stops.map((s) => `${regionPrefix}${s.stopName}`.trim());

  let origin: string;
  let destination: string;
  let waypoints: string[];

  if (bus.direction === 'from_school') {
    origin = schoolQuery;
    destination = stopQueries[stopQueries.length - 1];
    waypoints = stopQueries.slice(0, -1);
  } else {
    origin = stopQueries[0];
    destination = schoolQuery;
    waypoints = stopQueries.slice(1);
  }

  const params = new URLSearchParams({
    api: '1',
    origin,
    destination,
    travelmode: 'driving',
  });

  if (waypoints.length > 0) {
    // Google Maps URL 공식 최대 경유지 9개 안전 제한
    params.set('waypoints', waypoints.slice(0, 9).join('|'));
  }

  return `https://www.google.com/maps/dir/?${params.toString()}`;
}
