import { ExternalLink, MapPin } from 'lucide-react';
import type { PlaceCitation } from '../types/busRoute';

interface MapsAttributionBlockProps {
  placeCitations: PlaceCitation[];
  compact?: boolean;
  fromCache?: boolean;
  snapshotDate?: string;
}

/**
 * Google Maps Grounding 출처 귀속 필수 컴포넌트
 * - 귀속 텍스트는 변형·줄바꿈·번역 없이 `<span translate="no">Google Maps</span>`로 고정 렌더링
 * - 반환된 place_citation(name, url)을 1클릭 링크로 즉시 표시
 */
export function MapsAttributionBlock({
  placeCitations,
  compact = false,
  fromCache = false,
  snapshotDate,
}: MapsAttributionBlockProps) {
  return (
    <div
      className={`maps-attribution rounded-xl border border-slate-200 bg-slate-50/90 ${
        compact ? 'px-3.5 py-2.5 text-xs' : 'p-4 text-sm'
      }`}
      data-testid="maps-attribution-block"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-medium text-slate-700">
          <MapPin className="h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
          <span>
            출처:{' '}
            <span translate="no" className="whitespace-nowrap font-semibold text-slate-900">
              Google Maps
            </span>
          </span>
          {fromCache && (
            <span className="ml-1 inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
              로컬 캐시 활용 (API 한도 절약)
            </span>
          )}
        </div>
        {snapshotDate && (
          <span className="text-xs text-slate-500">
            조회 시각: {new Date(snapshotDate).toLocaleString('ko-KR')}
          </span>
        )}
      </div>

      {placeCitations.length > 0 ? (
        <ul className="mt-2.5 flex flex-wrap gap-2" aria-label="Google Maps 출처 링크 목록">
          {placeCitations.map((c) => (
            <li key={c.url}>
              <a
                href={c.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs font-medium text-blue-700 transition hover:border-blue-400 hover:bg-blue-50"
              >
                <span>{c.name}</span>
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-slate-500">
          아직 Google Maps Grounding 조회 전입니다. Stage 1을 실행하면 실제 정류장 근거 링크가 표시됩니다.
        </p>
      )}
    </div>
  );
}
