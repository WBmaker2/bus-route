import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Lock, Plus, ShieldCheck, Trash2, Upload, X } from 'lucide-react';
import { parseLocalRidersFromCsv } from '../services/export/riderCsvExporter';
import type {
  LocalRiderMap,
  LocalRiderRecord,
  RiderCareTag,
  StopInput,
} from '../types/busRoute';

interface LocalRiderModalProps {
  isOpen: boolean;
  onClose: () => void;
  stops: StopInput[];
  localRiderMap: LocalRiderMap;
  onUpdateStopRiders: (stopId: string, riders: LocalRiderRecord[]) => void;
  onBulkMergeRiders: (records: LocalRiderRecord[]) => void;
  onClearAll: () => void;
}

export function LocalRiderModal({
  isOpen,
  onClose,
  stops,
  localRiderMap,
  onUpdateStopRiders,
  onBulkMergeRiders,
  onClearAll,
}: LocalRiderModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [selectedStopId, setSelectedStopId] = useState<string>(stops[0]?.id ?? '');
  const [studentName, setStudentName] = useState('');
  const [gradeClass, setGradeClass] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [memo, setMemo] = useState('');
  const [siblingGroup, setSiblingGroup] = useState('');
  const [careTags, setCareTags] = useState<RiderCareTag[]>([]);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!stops.some((s) => s.id === selectedStopId) && stops[0]) {
      setSelectedStopId(stops[0].id);
    }
  }, [stops, selectedStopId]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Backdrop click light-dismiss fallback (Modern Web Guidance pointerdown/pointerup)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };

    const handlePointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        onClose();
      }
      pressedOutside = false;
    };
    const handleCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };

    dialog.addEventListener('pointerdown', handlePointerDown);
    dialog.addEventListener('pointerup', handlePointerUp);
    dialog.addEventListener('cancel', handleCancel);
    return () => {
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('pointerup', handlePointerUp);
      dialog.removeEventListener('cancel', handleCancel);
    };
  }, [onClose]);

  const currentRiders = localRiderMap[selectedStopId] ?? [];
  const selectedStop = stops.find((s) => s.id === selectedStopId);

  const stopNameToId = useMemo(
    () => new Map(stops.map((s) => [s.name.trim(), s.id])),
    [stops]
  );

  const toggleCareTag = (tag: RiderCareTag) => {
    setCareTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleAddRider = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStopId || !studentName.trim()) return;
    const nextRecord: LocalRiderRecord = {
      id: `rider-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      stopId: selectedStopId,
      studentName: studentName.trim(),
      gradeClass: gradeClass.trim(),
      guardianPhone: guardianPhone.trim(),
      memo: memo.trim() || undefined,
      careTags: careTags.length > 0 ? careTags : undefined,
      siblingGroup: siblingGroup.trim() || undefined,
    };
    onUpdateStopRiders(selectedStopId, [...currentRiders, nextRecord]);
    setStudentName('');
    setGradeClass('');
    setGuardianPhone('');
    setMemo('');
    setSiblingGroup('');
    setCareTags([]);
  };

  const handleRemoveRider = (riderId: string) => {
    if (!selectedStopId) return;
    onUpdateStopRiders(
      selectedStopId,
      currentRiders.filter((r) => r.id !== riderId)
    );
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const { imported, skippedCount } = parseLocalRidersFromCsv(text, stopNameToId);
    if (imported.length > 0) {
      onBulkMergeRiders(imported);
    }
    setImportNotice(
      `CSV 불러오기 완료: ${imported.length}명 등록${skippedCount > 0 ? ` (정류장 미일치/빈 행 ${skippedCount}건 제외)` : ''}`
    );
    e.target.value = '';
  };

  const totalRegistered = Object.values(localRiderMap).reduce(
    (sum, list) => sum + list.length,
    0
  );

  return (
    <dialog
      ref={dialogRef}
      className="bus-modal"
      aria-labelledby={titleId}
      data-testid="local-rider-modal"
    >
      <div className="flex max-h-[88dvh] flex-col">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-900 px-6 py-4 text-white">
          <div>
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <h1 id={titleId} className="text-base font-bold">
                로컬 탑승자 명단 관리 (브라우저 전용 · Zero-PII)
              </h1>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              등록된 학생 실명과 보호자 연락처는 이 브라우저(IndexedDB)에만 저장되며 Gemini API로 절대 전송되지 않습니다.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="모달 닫기"
            className="rounded-lg p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Security Banner + CSV Upload */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-200 bg-emerald-50/80 px-6 py-3 text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <span>
              <strong>출력 시 로컬 재결합:</strong> 동승 안전도우미 체크리스트(<code>.hwpx</code>) 및 CSV 다운로드 시에만 실명이 결합됩니다. (현재 총 <strong>{totalRegistered}명</strong> 등록)
            </span>
          </div>
          <div className="flex items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 font-semibold text-emerald-800 transition hover:bg-emerald-100">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>CSV 일괄 불러오기</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvUpload}
                className="sr-only"
              />
            </label>
            {totalRegistered > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 font-medium text-rose-700 transition hover:bg-rose-50"
              >
                전체 비우기
              </button>
            )}
          </div>
        </div>

        {importNotice && (
          <div className="border-b border-blue-200 bg-blue-50 px-6 py-2 text-xs font-medium text-blue-800">
            {importNotice} (CSV 헤더 예시: <code>정류장명,학생성명,학년반,보호자연락처,비고</code>)
          </div>
        )}

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-6 md:grid-cols-12">
          {/* Stop selector sidebar */}
          <div className="md:col-span-4">
            <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
              정류장 선택 ({stops.length}곳)
            </h2>
            <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
              {stops.map((stop) => {
                const count = (localRiderMap[stop.id] ?? []).length;
                const active = stop.id === selectedStopId;
                return (
                  <button
                    key={stop.id}
                    type="button"
                    onClick={() => setSelectedStopId(stop.id)}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                      active
                        ? 'border-blue-600 bg-blue-50 font-semibold text-blue-950 shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate pr-2">{stop.name}</span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] tabular-nums ${
                        count >= stop.riderCount
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {count}/{stop.riderCount}명
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Rider add form + list */}
          <div className="flex flex-col gap-4 md:col-span-8">
            {selectedStop ? (
              <>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-900">
                      {selectedStop.name}{' '}
                      <span className="font-normal text-slate-500">
                        (예정 {selectedStop.riderCount}명 · 실명 등록 {currentRiders.length}명)
                      </span>
                    </h2>
                  </div>

                  <form
                    onSubmit={handleAddRider}
                    className="grid grid-cols-1 gap-2.5 sm:grid-cols-12"
                  >
                    <input
                      type="text"
                      placeholder="학생 성명 *"
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      required
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none sm:col-span-3"
                    />
                    <input
                      type="text"
                      placeholder="학년-반 (예: 2-3)"
                      value={gradeClass}
                      onChange={(e) => setGradeClass(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none sm:col-span-2"
                    />
                    <input
                      type="tel"
                      placeholder="보호자 연락처"
                      value={guardianPhone}
                      onChange={(e) => setGuardianPhone(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none sm:col-span-4"
                    />
                    <input
                      type="text"
                      placeholder="특이사항"
                      value={memo}
                      onChange={(e) => setMemo(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none sm:col-span-3"
                    />
                    <input
                      type="text"
                      placeholder="형제·자매 그룹명 (예: 김씨남매)"
                      value={siblingGroup}
                      onChange={(e) => setSiblingGroup(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none sm:col-span-5"
                    />
                    <div className="flex flex-wrap items-center gap-2 sm:col-span-7">
                      {(
                        [
                          { id: 'motion_sickness', label: '멀미(앞좌석)' },
                          { id: 'front_seat', label: '앞좌석 배려' },
                          { id: 'guardian_handoff', label: '보호자 필수인계' },
                        ] as Array<{ id: RiderCareTag; label: string }>
                      ).map((tag) => (
                        <label
                          key={tag.id}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700"
                        >
                          <input
                            type="checkbox"
                            checked={careTags.includes(tag.id)}
                            onChange={() => toggleCareTag(tag.id)}
                            className="accent-blue-600"
                          />
                          <span>{tag.label}</span>
                        </label>
                      ))}
                    </div>
                    <button
                      type="submit"
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 sm:col-span-12"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>이 정류장에 로컬 명단 추가</span>
                    </button>
                  </form>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <th scope="col" className="px-3 py-2.5 font-semibold">학생 성명</th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">학년/반</th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">보호자 연락처</th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">비고</th>
                        <th scope="col" className="px-3 py-2.5 text-right font-semibold">삭제</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {currentRiders.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-8 text-center text-slate-400">
                            등록된 실명 명단이 없습니다. 미등록 인원은 체크리스트 출력 시 빈 기입란으로 자동 생성됩니다.
                          </td>
                        </tr>
                      ) : (
                        currentRiders.map((rider) => (
                          <tr key={rider.id} className="hover:bg-slate-50/70">
                            <td className="px-3 py-2 font-semibold text-slate-900">
                              <div className="flex flex-wrap items-center gap-1">
                                <span>{rider.studentName}</span>
                                {rider.siblingGroup && (
                                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                    {rider.siblingGroup}
                                  </span>
                                )}
                                {rider.careTags?.map((t) => (
                                  <span
                                    key={t}
                                    className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-800"
                                  >
                                    {t === 'motion_sickness'
                                      ? '멀미'
                                      : t === 'front_seat'
                                        ? '앞좌석'
                                        : t === 'guardian_handoff'
                                          ? '보호자인계'
                                          : '보조'}
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-slate-700">{rider.gradeClass || '-'}</td>
                            <td className="px-3 py-2 tabular-nums text-slate-700">
                              {rider.guardianPhone || '-'}
                            </td>
                            <td className="px-3 py-2 text-slate-500">{rider.memo || '-'}</td>
                            <td className="px-3 py-2 text-right">
                              <button
                                type="button"
                                onClick={() => handleRemoveRider(rider.id)}
                                aria-label={`${rider.studentName} 삭제`}
                                className="rounded p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <p className="text-sm text-slate-500">정류장을 먼저 추가해 주세요.</p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-slate-200 bg-slate-50 px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
          >
            확인 및 닫기
          </button>
        </div>
      </div>
    </dialog>
  );
}
