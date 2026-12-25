import { Database, MapPinned, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import type {
  BusConfig,
  BusRoutePlan,
  LegDurationOverrides,
  MapsSnapshot,
  PlaceCitation,
} from '../../types/busRoute';
import { makeLegKey } from '../../services/verifier/routeVerifier';
import { MapsAttributionBlock } from '../MapsAttributionBlock';

interface StopVerificationTabProps {
  config: BusConfig;
  plan: BusRoutePlan;
  mapsSnapshot: MapsSnapshot | null;
  mapsFromCache: boolean;
  cachedSnapshotsCount: number;
  citations: PlaceCitation[];
  legOverrides: LegDurationOverrides;
  isStage1Running: boolean;
  onRunStage1: (forceRefresh?: boolean) => void;
  onClearMapsCache: () => void;
  onSetLegOverride: (
    fromId: string | 'SCHOOL',
    toId: string | 'SCHOOL',
    minutes: number
  ) => void;
  onResetLegOverrides: () => void;
}

export function StopVerificationTab({
  config,
  plan,
  mapsSnapshot,
  mapsFromCache,
  cachedSnapshotsCount,
  citations,
  legOverrides,
  isStage1Running,
  onRunStage1,
  onClearMapsCache,
  onSetLegOverride,
  onResetLegOverrides,
}: StopVerificationTabProps) {
  const overrideCount = Object.keys(legOverrides).length;
  const isDismissal = plan.direction === 'from_school';

  return (
    <div className="space-y-4">
      {/* Stage 1 제어 및 공식 Google Maps 출처 블록 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <MapPinned className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <span>정류장 실제 위치 근거 &amp; 구간 소요시간 검증</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Stage 1 영문 Google Maps Grounding 결과는 IndexedDB에 자동 캐시되어 호차·혼잡도 시뮬레이션 시 무료 쿼리를 소모하지 않습니다.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700">
              <Database className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              캐시 {cachedSnapshotsCount}건
            </span>
            <button
              type="button"
              disabled={isStage1Running}
              onClick={() => onRunStage1(false)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
            >
              <MapPinned className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isStage1Running ? 'Maps 조회 중...' : 'Stage 1 Maps 조회'}</span>
            </button>
            <button
              type="button"
              disabled={isStage1Running}
              onClick={() => onRunStage1(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              title="캐시를 무시하고 Google Maps를 새로 조회합니다"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>강제 재조회</span>
            </button>
            {(mapsSnapshot || cachedSnapshotsCount > 0) && (
              <button
                type="button"
                onClick={onClearMapsCache}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>캐시 비우기</span>
              </button>
            )}
          </div>
        </div>

        <MapsAttributionBlock
          placeCitations={citations}
          fromCache={mapsFromCache}
          snapshotDate={mapsSnapshot?.createdAt}
        />

        {mapsSnapshot?.rawSummaryText && (
          <details className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
            <summary className="cursor-pointer font-semibold text-slate-700">
              Stage 1 영문 Google Maps Grounding 상세 응답 보기
            </summary>
            <p className="mt-2 whitespace-pre-wrap leading-relaxed text-slate-600">
              {mapsSnapshot.rawSummaryText}
            </p>
          </details>
        )}
      </section>

      {/* 구간 소요시간 수동 미세조정 테이블 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              구간별 주행 시간 수동 미세조정
            </h3>
            <p className="text-xs text-slate-500">
              현장 신호 대기·좌회전 정체 구간을 교사가 직접 보정하면 혼잡 계수({config.trafficFactor.toFixed(1)}x)가 곱해져 전체 시간표가 즉시 갱신됩니다.
            </p>
          </div>
          {overrideCount > 0 && (
            <button
              type="button"
              onClick={onResetLegOverrides}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>수동 보정 {overrideCount}건 초기화</span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th scope="col" className="px-3 py-2.5 font-semibold">호차</th>
                <th scope="col" className="px-3 py-2.5 font-semibold">구간 (출발 → 도착)</th>
                <th scope="col" className="px-3 py-2.5 text-center font-semibold">기본 주행(분)</th>
                <th scope="col" className="px-3 py-2.5 text-center font-semibold">
                  혼잡 반영({config.trafficFactor.toFixed(1)}x)
                </th>
                <th scope="col" className="px-3 py-2.5 text-center font-semibold">
                  {isDismissal ? '하차 도착' : '탑승 시각'}
                </th>
                <th scope="col" className="px-3 py-2.5 text-center font-semibold">출발 시각</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {plan.buses.flatMap((bus) =>
                bus.stops.map((stop, idx) => {
                  const fromId: string | 'SCHOOL' = isDismissal
                    ? idx === 0
                      ? 'SCHOOL'
                      : bus.stops[idx - 1].stopId
                    : stop.stopId;
                  const toId: string | 'SCHOOL' = isDismissal
                    ? stop.stopId
                    : idx === bus.stops.length - 1
                      ? 'SCHOOL'
                      : bus.stops[idx + 1].stopId;

                  const fromLabel = isDismissal
                    ? idx === 0
                      ? `${config.schoolName} (학교)`
                      : bus.stops[idx - 1].stopName
                    : stop.stopName;
                  const toLabel = isDismissal
                    ? stop.stopName
                    : idx === bus.stops.length - 1
                      ? `${config.schoolName} (학교)`
                      : bus.stops[idx + 1].stopName;

                  const key = makeLegKey(fromId, toId);
                  const isOverridden = legOverrides[key] !== undefined;

                  return (
                    <tr
                      key={`${bus.busNumber}-${stop.stopId}`}
                      className={isOverridden ? 'bg-blue-50/40' : 'hover:bg-slate-50/70'}
                    >
                      <td className="px-3 py-2 font-bold text-slate-800">{bus.busLabel}</td>
                      <td className="px-3 py-2 text-slate-700">
                        <span className="font-semibold text-slate-900">{fromLabel}</span>
                        <span className="mx-1.5 text-slate-400">→</span>
                        <span>{toLabel}</span>
                      </td>
                      <td className="px-3 py-2 text-center">
                        <input
                          type="number"
                          min={1}
                          max={90}
                          value={stop.baseLegMinutes}
                          aria-label={`${fromLabel}에서 ${toLabel}까지 기본 주행 시간(분)`}
                          onChange={(e) =>
                            onSetLegOverride(
                              fromId,
                              toId,
                              Math.max(1, Number(e.target.value) || 1)
                            )
                          }
                          className={`w-16 rounded-lg border px-2 py-1 text-center font-bold tabular-nums ${
                            isOverridden
                              ? 'border-blue-500 bg-white text-blue-800'
                              : 'border-slate-300 bg-white text-slate-900'
                          }`}
                        />
                      </td>
                      <td className="px-3 py-2 text-center font-semibold tabular-nums text-blue-700">
                        {stop.adjustedLegMinutes}분
                      </td>
                      <td className="px-3 py-2 text-center font-bold tabular-nums text-slate-900">
                        {stop.boardingTime}
                      </td>
                      <td className="px-3 py-2 text-center tabular-nums text-slate-600">
                        {stop.departureTime}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
