import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bus,
  CheckCircle2,
  Clock,
  Code2,
  GripVertical,
  School,
  Users,
} from 'lucide-react';
import type { BusConfig, BusRoutePlan, PlaceCitation } from '../../types/busRoute';
import { MapsAttributionBlock } from '../MapsAttributionBlock';

interface BusAllocationBoardTabProps {
  config: BusConfig;
  plan: BusRoutePlan;
  citations: PlaceCitation[];
  mapsFromCache: boolean;
  onMoveStop: (stopId: string, targetBusNumber: number, targetIndex?: number) => void;
}

export function BusAllocationBoardTab({
  config,
  plan,
  citations,
  mapsFromCache,
  onMoveStop,
}: BusAllocationBoardTabProps) {
  const [draggingStopId, setDraggingStopId] = useState<string | null>(null);
  const [dragOverBus, setDragOverBus] = useState<number | null>(null);
  const [showPythonLog, setShowPythonLog] = useState(false);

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
      {/* 안내 배너 */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
        <span>
          정류장 카드를 <strong>다른 호차로 드래그</strong>하거나 호차 선택 메뉴로 옮기면{' '}
          <strong>실정원({plan.effectiveCapacityPerBus}석) 초과 여부와 모든 정류장 탑승 시각</strong>이 즉시 재계산됩니다.
        </span>
        <span className="font-semibold tabular-nums text-slate-800">
          목표 도착 {config.targetArrivalTime} · 혼잡 {config.trafficFactor.toFixed(1)}x · 승차대기 {config.dwellMinutesPerStop}분
        </span>
      </div>

      {/* 호차별 카드 그리드 */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {plan.buses.map((bus) => {
          const fillPercent = Math.min(
            100,
            Math.round((bus.totalRiders / Math.max(1, bus.effectiveCapacity)) * 100)
          );
          const isDropActive = dragOverBus === bus.busNumber;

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
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold text-white ${
                        bus.isOverCapacity ? 'bg-rose-600' : 'bg-slate-900'
                      }`}
                    >
                      <Bus className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{bus.busLabel}</h3>
                      <p className="text-[11px] tabular-nums text-slate-500">
                        첫 탑승 <strong className="text-slate-800">{bus.firstBoardingTime}</strong>{' '}
                        → 도착 <strong className="text-slate-800">{bus.schoolArrivalTime}</strong>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    {bus.longRideWarning && (
                      <span
                        data-testid={`bus-${bus.busNumber}-long-ride-warning`}
                        className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900"
                      >
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        {bus.totalRideMinutes}분 (45분 초과)
                      </span>
                    )}
                    {!bus.longRideWarning && bus.stops.length > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700">
                        <Clock className="h-3 w-3" aria-hidden="true" />총 {bus.totalRideMinutes}분
                      </span>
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
                        잔여 좌석 {bus.remainingSeats}석 (안전도우미 {config.escortSeats}석 확보)
                      </span>
                    )}
                    <span className="tabular-nums text-slate-500">{bus.stops.length}개 정류장</span>
                  </div>
                </div>
              </div>

              {/* 타임라인 정류장 칩 리스트 */}
              <div className="flex-1 space-y-2 p-3.5">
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
                          출발 {stop.departureTime}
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
                            다음 구간 {stop.adjustedLegMinutes}분
                            {config.trafficFactor !== 1 && (
                              <span className="text-slate-400">
                                (기본 {stop.baseLegMinutes}분)
                              </span>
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

                {/* 학교 최종 도착 푸터 */}
                <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs">
                  <span className="flex items-center gap-1.5 font-bold text-amber-950">
                    <School className="h-4 w-4 text-amber-700" aria-hidden="true" />
                    {config.schoolName} 최종 도착
                  </span>
                  <span className="font-bold tabular-nums text-amber-950">
                    {bus.schoolArrivalTime}
                  </span>
                </div>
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
      <MapsAttributionBlock
        placeCitations={citations}
        compact
        fromCache={mapsFromCache}
      />
    </div>
  );
}
