import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Armchair, Download, ShieldCheck, X } from 'lucide-react';
import {
  buildBusSeatMap,
  checkSiblingSplits,
  type SeatSlot,
} from '../services/verifier/seatAllocator';
import type {
  BusConfig,
  BusRoutePlan,
  LocalRiderMap,
  ParentNoticeAndManual,
  PlaceCitation,
} from '../types/busRoute';

interface SeatMapModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: BusConfig;
  sessionLabel: string;
  plan: BusRoutePlan;
  localRiderMap: LocalRiderMap;
  notice: ParentNoticeAndManual;
  citations: PlaceCitation[];
}

export function SeatMapModal({
  isOpen,
  onClose,
  config,
  sessionLabel,
  plan,
  localRiderMap,
  notice,
  citations,
}: SeatMapModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [busIdx, setBusIdx] = useState(0);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) dialog.showModal();
    else if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    dialog.addEventListener('cancel', onCancel);
    return () => dialog.removeEventListener('cancel', onCancel);
  }, [onClose]);

  const currentBus = plan.buses[busIdx] ?? plan.buses[0];
  const seatMap = useMemo(
    () => (currentBus ? buildBusSeatMap(currentBus, localRiderMap) : null),
    [currentBus, localRiderMap]
  );
  const siblingWarnings = useMemo(
    () => checkSiblingSplits(plan, localRiderMap),
    [plan, localRiderMap]
  );

  const handleDownloadSeatHwpx = async () => {
    setDownloading(true);
    try {
      const { buildSeatMapHwpx, HWPX_MIMETYPE, triggerBrowserDownload } = await import(
        '../services/export/busRouteHwpxBuilder'
      );
      const bytes = await buildSeatMapHwpx({
        config,
        plan,
        notice,
        localRiderMap,
        citations,
        sessionLabel,
      });
      const safeSchool = config.schoolName.replace(/\s+/g, '_') || '학교';
      triggerBrowserDownload(bytes, `${safeSchool}_4_호차별_좌석배치도.hwpx`, HWPX_MIMETYPE);
    } finally {
      setDownloading(false);
    }
  };

  const renderSeatCard = (slot: SeatSlot) => {
    const isEscort = slot.role === 'escort';
    const isEmpty = slot.role === 'empty';
    const hasCare = (slot.careTags?.length ?? 0) > 0;

    return (
      <div
        key={slot.seatCode}
        className={`flex min-h-[58px] flex-col justify-between rounded-xl border p-2 text-[11px] ${
          isEscort
            ? 'border-amber-400 bg-amber-50 text-amber-950'
            : isEmpty
              ? 'border-dashed border-slate-200 bg-slate-50/70 text-slate-400'
              : hasCare
                ? 'border-blue-400 bg-blue-50/80 text-blue-950'
                : 'border-slate-200 bg-white text-slate-900'
        }`}
      >
        <div className="flex items-center justify-between gap-1">
          <span className="font-mono text-[10px] font-bold text-slate-500">{slot.seatCode}</span>
          {isEscort && (
            <span className="rounded bg-amber-200 px-1 py-0.5 text-[9px] font-bold text-amber-950">
              동승석
            </span>
          )}
          {hasCare && (
            <span className="rounded bg-blue-600 px-1 py-0.5 text-[9px] font-bold text-white">
              앞좌석배려
            </span>
          )}
          {slot.siblingGroup && (
            <span className="rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-bold text-emerald-800">
              {slot.siblingGroup}
            </span>
          )}
        </div>
        <div className="mt-1 truncate font-bold">
          {isEmpty ? '빈 좌석' : slot.studentName}
        </div>
        {!isEmpty && !isEscort && (
          <div className="truncate text-[10px] text-slate-500">
            {slot.gradeClass !== '-' ? `${slot.gradeClass} · ` : ''}
            {slot.stopName}
          </div>
        )}
      </div>
    );
  };

  return (
    <dialog
      ref={dialogRef}
      className="bus-modal"
      aria-labelledby={titleId}
      data-testid="seat-map-modal"
    >
      <div className="flex max-h-[88dvh] flex-col">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-900 px-6 py-4 text-white">
          <div>
            <div className="flex items-center gap-2">
              <Armchair className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <h1 id={titleId} className="text-base font-bold">
                호차별 좌석 배치도 ({sessionLabel} · 로컬 전용 Zero-PII)
              </h1>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              멀미·앞좌석 배려 및 저학년 학생은 앞열 우선 배치, 형제·자매 그룹은 인접 좌석에 자동 배치됩니다.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="모달 닫기"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-6 text-xs">
          {/* 형제 분리 경고 */}
          {siblingWarnings.length > 0 && (
            <div className="space-y-1 rounded-xl border border-rose-300 bg-rose-50 p-3 text-rose-900">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-4 w-4 text-rose-600" aria-hidden="true" />
                <span>형제·자매 호차 분리 경고</span>
              </div>
              {siblingWarnings.map((w) => (
                <p key={w.siblingGroup}>{w.message}</p>
              ))}
            </div>
          )}

          {/* 호차 선택 탭 & HWPX 다운로드 */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {plan.buses.map((b, i) => (
                <button
                  key={b.busNumber}
                  type="button"
                  onClick={() => setBusIdx(i)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    busIdx === i
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {b.busLabel} ({b.seatCapacity}인승)
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={downloading}
              onClick={handleDownloadSeatHwpx}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 font-bold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>4_호차별_좌석배치도.hwpx 다운로드</span>
            </button>
          </div>

          {seatMap && currentBus && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                <span className="font-bold text-slate-900">
                  ▲ 차량 앞쪽 (운전석 · 출입문) — {seatMap.busLabel} ({seatMap.layoutType} 배열)
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-800">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  배정 {seatMap.assignedStudentCount}명 / 실정원 {currentBus.effectiveCapacity}석
                  {seatMap.unassignedOverflowCount > 0 && (
                    <strong className="ml-1 text-rose-700">
                      (미배정 초과 {seatMap.unassignedOverflowCount}명)
                    </strong>
                  )}
                </span>
              </div>

              <div className="space-y-2">
                {seatMap.rows.map((row) =>
                  row.rear ? (
                    <div
                      key={row.rowNumber}
                      className="grid grid-cols-5 gap-2 border-t border-slate-200 pt-2"
                    >
                      {row.rear.map((slot) => renderSeatCard(slot))}
                    </div>
                  ) : (
                    <div
                      key={row.rowNumber}
                      className={`grid items-center gap-2 ${
                        seatMap.layoutType === '2+1'
                          ? 'grid-cols-[1fr_1fr_28px_1fr]'
                          : 'grid-cols-[1fr_1fr_28px_1fr_1fr]'
                      }`}
                    >
                      {row.left.map((slot) => renderSeatCard(slot))}
                      <div className="text-center text-[10px] font-bold text-slate-400">
                        {row.rowNumber}열
                      </div>
                      {row.right.map((slot) => renderSeatCard(slot))}
                    </div>
                  )
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            닫기
          </button>
        </div>
      </div>
    </dialog>
  );
}
