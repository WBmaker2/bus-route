import { useMemo, useState } from 'react';
import { ArrowLeft, Bus, Clock, MapPin, Search, ShieldCheck } from 'lucide-react';
import type { AnonymousSharedRoutePayload } from '../services/share/anonymousRouteShare';
import { MapsAttributionBlock } from './MapsAttributionBlock';

interface ParentReadOnlyViewProps {
  payload: AnonymousSharedRoutePayload;
  onExitReadOnly: () => void;
}

/**
 * 학부모가 QR 코드 또는 공유 링크(#view=...)로 진입했을 때 표시되는
 * 모바일 최적화 읽기 전용 시간표 뷰 (Zero-PII)
 */
export function ParentReadOnlyView({
  payload,
  onExitReadOnly,
}: ParentReadOnlyViewProps) {
  const [query, setQuery] = useState('');
  const isDismissal = payload.direction === 'from_school';

  const filteredBuses = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return payload.buses;
    return payload.buses
      .map((b) => ({
        ...b,
        stops: b.stops.filter(
          (s) =>
            s.name.toLowerCase().includes(q) ||
            (s.note && s.note.toLowerCase().includes(q))
        ),
      }))
      .filter((b) => b.stops.length > 0);
  }, [payload.buses, query]);

  return (
    <div
      className="min-h-screen bg-[#f4f6f9] pb-12 text-slate-900"
      data-testid="parent-readonly-view"
    >
      <header className="bg-slate-900 px-4 py-5 text-white shadow-sm">
        <div className="mx-auto max-w-2xl">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
              <Bus className="h-3.5 w-3.5" aria-hidden="true" />
              {payload.sessionLabel} · {payload.daysLabel}
            </span>
            <button
              type="button"
              onClick={onExitReadOnly}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
            >
              <ArrowLeft className="h-3 w-3" aria-hidden="true" />
              <span>관리자 모드</span>
            </button>
          </div>
          <h1 className="mt-2 text-lg font-extrabold">{payload.school} 통학차량 시간표 안내</h1>
          <p className="mt-1 text-xs text-slate-300">
            {isDismissal
              ? `학교 출발 ${payload.anchorTime} 기준 (하교 예정 시각)`
              : `학교 도착 ${payload.anchorTime} 기준 (등교 탑승 시각)`}{' '}
            · 도로 혼잡 {payload.trafficFactor.toFixed(1)}x 반영
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-4 px-4 pt-4">
        {/* 내 아이 정류장 빠른 검색 */}
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="우리 아이 정류장 이름으로 빠르게 찾기..."
            className="w-full rounded-2xl border border-slate-300 bg-white py-3 pl-10 pr-4 text-sm text-slate-900 shadow-xs focus:border-blue-500 focus:outline-none"
          />
        </div>

        {/* 호차별 시간표 카드 */}
        {filteredBuses.map((bus) => (
          <section
            key={bus.label}
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
                  {bus.label}
                </span>
                <span className="text-xs font-semibold tabular-nums text-slate-600">
                  {bus.firstTime} → {bus.endTime}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />약 {bus.totalMinutes}분
              </span>
            </div>

            <ul className="divide-y divide-slate-100">
              {bus.stops.map((stop, idx) => (
                <li
                  key={`${bus.label}-${stop.name}-${idx}`}
                  className="flex items-start justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
                      <span>{stop.name}</span>
                    </div>
                    {stop.note && (
                      <p className="mt-0.5 pl-5 text-xs text-slate-500">{stop.note}</p>
                    )}
                  </div>
                  <span className="shrink-0 rounded-lg bg-blue-50 px-2.5 py-1 text-sm font-extrabold tabular-nums text-blue-800">
                    {stop.time}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}

        {/* 승·하차 안전 수칙 */}
        {payload.safetyRules.length > 0 && (
          <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-950">
            <h2 className="mb-2 flex items-center gap-1.5 text-sm font-bold">
              <ShieldCheck className="h-4 w-4 text-amber-700" aria-hidden="true" />
              학부모·학생 승·하차 안전 수칙
            </h2>
            <ol className="list-decimal space-y-1.5 pl-4 leading-relaxed">
              {payload.safetyRules.map((rule, i) => (
                <li key={i}>{rule}</li>
              ))}
            </ol>
          </section>
        )}

        {/* 공식 Google Maps 출처 귀속 */}
        <MapsAttributionBlock placeCitations={payload.citations} compact />
      </main>
    </div>
  );
}
