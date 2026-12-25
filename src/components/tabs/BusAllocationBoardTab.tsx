import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Armchair,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BarChart3,
  Bus,
  CheckCircle2,
  Clock,
  Code2,
  ExternalLink,
  GripVertical,
  Map,
  QrCode,
  Redo2,
  School,
  Undo2,
  Users,
} from 'lucide-react';
import { buildBusGoogleMapsDirectionsUrl } from '../../services/maps/googleMapsDeepLink';
import { computePlanMetrics } from '../../services/verifier/routeVerifier';
import type { SiblingSplitWarning } from '../../services/verifier/seatAllocator';
import type { BusConfig, BusRoutePlan, PlaceCitation } from '../../types/busRoute';
import { BusRouteSvgTimeline } from '../BusRouteSvgTimeline';
import { MapsAttributionBlock } from '../MapsAttributionBlock';

interface BusAllocationBoardTabProps {
  config: BusConfig;
  sessionLabel: string;
  candidatePlans: BusRoutePlan[];
  activePlanIndex: number;
  plan: BusRoutePlan;
  citations: PlaceCitation[];
  mapsFromCache: boolean;
  siblingSplitWarnings: SiblingSplitWarning[];
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSelectPlan: (idx: number) => void;
  onMoveStop: (stopId: string, targetBusNumber: number, targetIndex?: number) => void;
  onOpenSeatMap: () => void;
  onOpenQrShare: () => void;
}

export function BusAllocationBoardTab({
  config,
  sessionLabel,
  candidatePlans,
  activePlanIndex,
  plan,
  citations,
  mapsFromCache,
  siblingSplitWarnings,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSelectPlan,
  onMoveStop,
  onOpenSeatMap,
  onOpenQrShare,
}: BusAllocationBoardTabProps) {
  const [draggingStopId, setDraggingStopId] = useState<string | null>(null);
  const [dragOverBus, setDragOverBus] = useState<number | null>(null);
  const [showPythonLog, setShowPythonLog] = useState(false);
  const [showCompareTable, setShowCompareTable] = useState(false);

  const isDismissal = plan.direction === 'from_school';
  const metricsList = useMemo(
    () => candidatePlans.map((p) => computePlanMetrics(p)),
    [candidatePlans]
  );

  const handleDragStart = (e: React.DragEvent, stopId: string) => {
    setDraggingStopId(stopId);
    e.dataTransfer.setData('text/plain', stopId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragEnd = () => {
    setDraggingStopId(null);
    setDragOverBus(null);
  };

  const handleDropOnBus = (e: React.DragEvent, targetBusNumber: number) => {
    e.preventDefault();
    const stopId = e.dataTransfer.getData('text/plain') || draggingStopId;
    if (stopId) {
      onMoveStop(stopId, targetBusNumber);
    }
    setDraggingStopId(null);
    setDragOverBus(null);
  };

  const handleDropBeforeStop = (
    e: React.DragEvent,
    targetBusNumber: number,
    targetIndex: number
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const stopId = e.dataTransfer.getData('text/plain') || draggingStopId;
    if (stopId) {
      onMoveStop(stopId, targetBusNumber, targetIndex);
    }
    setDraggingStopId(null);
    setDragOverBus(null);
  };

  return (
    <div className="space-y-4">
      {/* 상단 안내 + Undo/Redo + 후보안 비교 토글 바 */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-2">
          <span>
            <strong>[{sessionLabel}]</strong> 정류장을 드래그해 호차·순서를 조정하면{' '}
            <strong>실정원 초과 여부와 {isDismissal ? '하차' : '탑승'} 시각</strong>이 즉시 재계산됩니다.
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            data-testid="undo-btn"
            title="실행 취소 (Ctrl/Cmd+Z)"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-35"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>되돌리기</span>
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            data-testid="redo-btn"
            title="다시 실행 (Ctrl/Cmd+Shift+Z)"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-35"
          >
            <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>다시실행</span>
          </button>
          {candidatePlans.length > 1 && (
            <button
              type="button"
              onClick={() => setShowCompareTable((v) => !v)}
              data-testid="toggle-compare-plans-btn"
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                showCompareTable
                  ? 'border-blue-500 bg-blue-600 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>1안 vs 2안 비교</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSeatMap}
            data-testid="open-seat-map-btn"
            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
          >
            <Armchair className="h-3.5 w-3.5" aria-hidden="true" />
            <span>좌석 배치도</span>
          </button>
          <button
            type="button"
            onClick={onOpenQrShare}
            data-testid="open-qr-share-btn"
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100"
          >
            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
            <span>학부모 QR 공유</span>
          </button>
        </div>
      </div>

      {/* 형제·자매 분리 경고 및 다회전 회차 충돌 경고 */}
      {siblingSplitWarnings.length > 0 && (
        <div
          className="space-y-1 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900"
          data-testid="sibling-split-warning"
        >
          <div className="flex items-center gap-1.5 font-bold">
            <AlertTriangle className="h-4 w-4 text-rose-600" aria-hidden="true" />
            <span>형제·자매 호차 분리 경고 ({siblingSplitWarnings.length}건)</span>
          </div>
          {siblingSplitWarnings.map((w) => (
            <p key={w.siblingGroup}>{w.message}</p>
          ))}
        </div>
      )}

      {plan.turnaroundConflicts && plan.turnaroundConflicts.length > 0 && (
        <div
          className="space-y-1 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950"
          data-testid="turnaround-conflict-warning"
        >
          <div className="flex items-center gap-1.5 font-bold">
            <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
            <span>다회전(1·2회전) 회차 시간 충돌 경고</span>
          </div>
          {plan.turnaroundConflicts.map((c) => (
            <p key={`${c.plateNumber}-${c.round2BusLabel}`}>{c.message}</p>
          ))}
        </div>
      )}

      {/* Stage 2 폴백 투명성 배너 */}
      {plan.fallbackNotice && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          <span>{plan.fallbackNotice}</span>
        </div>
      )}

      {/* 1안 vs 2안 KPI 비교 테이블 */}
      {showCompareTable && candidatePlans.length > 1 && (
        <div
          className="overflow-x-auto rounded-2xl border border-blue-200 bg-white p-3.5 shadow-xs"
          data-testid="plan-comparison-table"
        >
          <h3 className="mb-2 text-xs font-bold text-slate-900">
            후보안 정량 지표 비교 (클릭하여 즉시 전환)
          </h3>
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th scope="col" className="px-3 py-2 font-semibold">후보안</th>
                <th scope="col" className="px-3 py-2 text-center font-semibold">최장 탑승</th>
                <th scope="col" className="px-3 py-2 text-center font-semibold">평균 탑승</th>
                <th scope="col" className="px-3 py-2 text-center font-semibold">최소 잔여석</th>
                <th scope="col" className="px-3 py-2 text-center font-semibold">탑승률 편차(낮을수록 균형)</th>
                <th scope="col" className="px-3 py-2 text-center font-semibold">초과/경고</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {metricsList.map((m, idx) => {
                const selected = idx === activePlanIndex;
                return (
                  <tr
                    key={m.planId}
                    onClick={() => onSelectPlan(idx)}
                    className={`cursor-pointer transition ${
                      selected ? 'bg-blue-50/70 font-semibold' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="px-3 py-2 text-slate-900">
                      {selected && (
                        <span className="mr-1.5 rounded bg-blue-600 px-1.5 py-0.5 text-[10px] text-white">
                          선택됨
                        </span>
                      )}
                      {m.planName}
                    </td>
                    <td className="px-3 py-2 text-center tabular-nums">{m.maxRideMinutes}분</td>
                    <td className="px-3 py-2 text-center tabular-nums">{m.avgRideMinutes}분</td>
                    <td className="px-3 py-2 text-center tabular-nums">{m.minRemainingSeats}석</td>
                    <td className="px-3 py-2 text-center tabular-nums">{m.loadStdDev}%p</td>
                    <td className="px-3 py-2 text-center tabular-nums">
                      {m.overCapacityCount === 0 && m.longRideCount === 0 ? (
                        <span className="text-emerald-700">정상</span>
                      ) : (
                        <span className="text-rose-700">
                          초과 {m.overCapacityCount} / 장시간 {m.longRideCount}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* 호차별 카드 그리드 */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {plan.buses.map((bus) => {
          const fillPercent = Math.min(
            100,
            Math.round((bus.totalRiders / Math.max(1, bus.effectiveCapacity)) * 100)
          );
          const isDropActive = dragOverBus === bus.busNumber;
          const mapsDirectionsUrl = buildBusGoogleMapsDirectionsUrl(bus, config);

          return (
            <article
              key={bus.busNumber}
              data-testid={`bus-card-${bus.busNumber}`}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverBus !== bus.busNumber) setDragOverBus(bus.busNumber);
              }}
              onDragLeave={() => {
                if (dragOverBus === bus.busNumber) setDragOverBus(null);
              }}
              onDrop={(e) => handleDropOnBus(e, bus.busNumber)}
              className={`flex flex-col rounded-2xl border bg-white shadow-xs transition ${
                bus.isOverCapacity
                  ? 'border-rose-400 ring-2 ring-rose-100'
                  : isDropActive
                    ? 'dropzone-active border-blue-500'
                    : 'border-slate-200'
              }`}
            >
              {/* 호차 헤더 */}
              <div
                className={`rounded-t-2xl border-b px-4 py-3 ${
                  bus.isOverCapacity
                    ? 'border-rose-200 bg-rose-50/80'
                    : 'border-slate-100 bg-slate-50/70'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white ${
                        bus.isOverCapacity ? 'bg-rose-600' : 'bg-slate-900'
                      }`}
                    >
                      <Bus className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-bold text-slate-900">{bus.busLabel}</h3>
                        <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                          {bus.seatCapacity}인승
                        </span>
                        {bus.plateNumber && (
                          <span className="text-[10px] font-medium text-slate-500">
                            {bus.plateNumber}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] tabular-nums text-slate-500">
                        {isDismissal ? '학교 출발' : '첫 탑승'}{' '}
                        <strong className="text-slate-800">{bus.firstBoardingTime}</strong> →{' '}
                        {isDismissal ? '최종 하차' : '학교 도착'}{' '}
                        <strong className="text-slate-800">{bus.schoolArrivalTime}</strong>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    {mapsDirectionsUrl && (
                      <a
                        href={mapsDirectionsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid={`bus-${bus.busNumber}-maps-route-link`}
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-blue-700 transition hover:border-blue-400 hover:bg-blue-50"
                        title="Google Maps에서 이 호차의 전체 경유지 도로 경로를 바로 확인합니다"
                      >
                        <Map className="h-3 w-3" aria-hidden="true" />
                        <span>경로 지도</span>
                        <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                      </a>
                    )}
                    {bus.longRideWarning ? (
                      <span
                        data-testid={`bus-${bus.busNumber}-long-ride-warning`}
                        className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900"
                      >
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        {bus.totalRideMinutes}분 ({config.maxRideMinutes}분 초과)
                      </span>
                    ) : (
                      bus.stops.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700">
                          <Clock className="h-3 w-3" aria-hidden="true" />총 {bus.totalRideMinutes}분
                        </span>
                      )
                    )}
                    <span
                      data-testid={`bus-${bus.busNumber}-capacity-badge`}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                        bus.isOverCapacity
                          ? 'bg-rose-600 text-white'
                          : bus.remainingSeats <= 4
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      <Users className="h-3.5 w-3.5" aria-hidden="true" />
                      {bus.totalRiders}/{bus.effectiveCapacity}석
                    </span>
                  </div>
                </div>

                {/* 실정원 게이지 바 */}
                <div className="mt-2.5">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        bus.isOverCapacity
                          ? 'bg-rose-600'
                          : fillPercent >= 90
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                      }`}
                      style={{ width: `${fillPercent}%` }}
                    />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px]">
                    {bus.isOverCapacity ? (
                      <span
                        data-testid={`bus-${bus.busNumber}-overcapacity-alert`}
                        className="font-bold text-rose-700"
                      >
                        ⚠ 실정원 {bus.overflowCount}명 초과! 다른 호차로 정류장을 이동하세요.
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        잔여 좌석 {bus.remainingSeats}석 (동승 {bus.escortSeats}석 확보)
                      </span>
                    )}
                    <span className="tabular-nums text-slate-500">{bus.stops.length}개 정류장</span>
                  </div>
                </div>
              </div>

              {/* SVG 가로 노선 타임라인 */}
              {bus.stops.length > 0 && (
                <div className="px-3.5 pt-3">
                  <BusRouteSvgTimeline bus={bus} schoolName={config.schoolName} />
                </div>
              )}

              {/* 타임라인 정류장 칩 리스트 */}
              <div className="flex-1 space-y-2 p-3.5">
                {isDismissal && (
                  <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs">
                    <span className="flex items-center gap-1.5 font-bold text-amber-950">
                      <School className="h-4 w-4 text-amber-700" aria-hidden="true" />
                      {config.schoolName} 출발 ({sessionLabel})
                    </span>
                    <span className="font-bold tabular-nums text-amber-950">
                      {bus.firstBoardingTime}
                    </span>
                  </div>
                )}

                {bus.stops.length === 0 ? (
                  <div className="flex h-28 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-400">
                    여기로 정류장 카드를 드래그하여 배정하세요
                  </div>
                ) : (
                  bus.stops.map((stop, sIdx) => (
                    <div
                      key={stop.stopId}
                      draggable
                      onDragStart={(e) => handleDragStart(e, stop.stopId)}
                      onDragEnd={handleDragEnd}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => handleDropBeforeStop(e, bus.busNumber, sIdx)}
                      data-testid={`stop-chip-${stop.stopId}`}
                      className={`group flex items-start gap-2.5 rounded-xl border p-2.5 text-xs transition ${
                        draggingStopId === stop.stopId
                          ? 'border-blue-400 bg-blue-50 opacity-60'
                          : 'border-slate-200 bg-white hover:border-blue-300 hover:shadow-xs'
                      }`}
                    >
                      <div
                        className="mt-0.5 cursor-grab text-slate-400 active:cursor-grabbing group-hover:text-slate-600"
                        title="드래그하여 다른 호차나 순서로 이동"
                      >
                        <GripVertical className="h-4 w-4" aria-hidden="true" />
                      </div>

                      {/* 시간 뱃지 */}
                      <div className="flex w-14 shrink-0 flex-col items-center rounded-lg bg-slate-900 px-1.5 py-1 text-white">
                        <span
                          data-testid={`stop-time-${stop.stopId}`}
                          className="text-xs font-bold tabular-nums"
                        >
                          {stop.boardingTime}
                        </span>
                        <span className="text-[10px] tabular-nums text-slate-300">
                          {isDismissal ? '하차후' : '출발'} {stop.departureTime}
                        </span>
                      </div>

                      {/* 정류장 정보 */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-bold text-slate-900">
                            {sIdx + 1}. {stop.stopName}
                          </span>
                          <span className="shrink-0 rounded-md bg-blue-50 px-2 py-0.5 font-bold tabular-nums text-blue-800">
                            {stop.riderCount}명
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                          <span>{stop.areaHint}</span>
                          <span className="inline-flex items-center gap-0.5 tabular-nums text-slate-600">
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                            {isDismissal ? '이동' : '다음 구간'} {stop.adjustedLegMinutes}분
                            {config.trafficFactor !== 1 && (
                              <span className="text-slate-400">(기본 {stop.baseLegMinutes}분)</span>
                            )}
                          </span>
                        </div>
                      </div>

                      {/* 접근성·모바일용 순서/호차 이동 컨트롤 */}
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            disabled={sIdx === 0}
                            onClick={() => onMoveStop(stop.stopId, bus.busNumber, sIdx - 1)}
                            aria-label={`${stop.stopName} 위로 이동`}
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={sIdx === bus.stops.length - 1}
                            onClick={() => onMoveStop(stop.stopId, bus.busNumber, sIdx + 1)}
                            aria-label={`${stop.stopName} 아래로 이동`}
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <select
                          aria-label={`${stop.stopName} 호차 변경`}
                          value={bus.busNumber}
                          onChange={(e) => onMoveStop(stop.stopId, Number(e.target.value))}
                          className="rounded border border-slate-200 bg-slate-50 px-1 py-0.5 text-[10px] font-semibold text-slate-700"
                        >
                          {plan.buses.map((optBus) => (
                            <option key={optBus.busNumber} value={optBus.busNumber}>
                              {optBus.busLabel}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ))
                )}

                {!isDismissal && (
                  <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs">
                    <span className="flex items-center gap-1.5 font-bold text-amber-950">
                      <School className="h-4 w-4 text-amber-700" aria-hidden="true" />
                      {config.schoolName} 최종 도착
                    </span>
                    <span className="font-bold tabular-nums text-amber-950">
                      {bus.schoolArrivalTime}
                    </span>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Python Code Execution 검증 로그 (Stage 2 사용 시) */}
      {plan.pythonExecutionLog && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <button
            type="button"
            onClick={() => setShowPythonLog((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <span className="flex items-center gap-1.5">
              <Code2 className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              Stage 2 Python Code Execution 실행 검증 로그 보기
            </span>
            <span className="text-slate-400">{showPythonLog ? '접기' : '펼치기'}</span>
          </button>
          {showPythonLog && (
            <pre className="max-h-72 overflow-auto border-t border-slate-200 bg-slate-950 p-4 text-[11px] leading-relaxed text-emerald-300">
              {plan.pythonExecutionLog}
            </pre>
          )}
        </div>
      )}

      {/* 공식 Google Maps 출처 귀속 블록 */}
      <MapsAttributionBlock placeCitations={citations} compact fromCache={mapsFromCache} />
    </div>
  );
}
