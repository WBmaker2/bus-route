import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ClipboardPaste, FileSpreadsheet, Sparkles, X } from 'lucide-react';
import { parseBulkStopsFromText } from '../services/storage/busRouteDb';
import type { StopInput } from '../types/busRoute';

interface BulkStopImportModalProps {
  isOpen: boolean;
  sessionLabel: string;
  onClose: () => void;
  onImport: (stops: StopInput[], mode: 'replace' | 'append') => void;
}

const SAMPLE_TSV = `정류장명\t탑승인원\t학교소요(분)\t위치참고\t승차메모
푸르지오 1차 정문\t12\t18\t북측 사거리\t정문 버스 베이 정차
래미안 중앙광장\t9\t14\t중앙공원 옆\t어린이 승하차 존
힐스테이트 후문\t11\t10\t상가 앞\t횡단보도 10m 전방
자이 아파트 입구\t8\t7\t남측 대로변\t맘스스테이션 대기`;

export function BulkStopImportModal({
  isOpen,
  sessionLabel,
  onClose,
  onImport,
}: BulkStopImportModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [rawText, setRawText] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) onClose();
      pressedOutside = false;
    };
    const onCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };

    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    dialog.addEventListener('cancel', onCancel);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
      dialog.removeEventListener('cancel', onCancel);
    };
  }, [onClose]);

  const parsedStops = useMemo(() => parseBulkStopsFromText(rawText), [rawText]);
  const totalParsedRiders = useMemo(
    () => parsedStops.reduce((s, item) => s + item.riderCount, 0),
    [parsedStops]
  );

  const handleApply = (mode: 'replace' | 'append') => {
    if (parsedStops.length === 0) return;
    onImport(parsedStops, mode);
    setRawText('');
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="bus-modal"
      aria-labelledby={titleId}
      data-testid="bulk-stop-import-modal"
    >
      <div className="flex max-h-[88dvh] flex-col">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-900 px-6 py-4 text-white">
          <div>
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <h1 id={titleId} className="text-base font-bold">
                [{sessionLabel}] 엑셀·CSV 정류장 일괄 붙여넣기
              </h1>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              엑셀·구글 시트에서 열을 복사(Ctrl+C)해 그대로 붙여넣으면 정류장과 익명 인원수를 1초 만에 일괄 등록합니다.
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
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 text-blue-950">
            <span>
              <strong>권장 열 순서:</strong>{' '}
              <code>정류장명 | 탑승인원 | 학교소요(분) | 위치참고 | 승차메모</code> (탭 또는 쉼표 구분)
            </span>
            <button
              type="button"
              onClick={() => setRawText(SAMPLE_TSV)}
              className="inline-flex items-center gap-1 rounded-lg border border-blue-300 bg-white px-2.5 py-1 font-semibold text-blue-700 hover:bg-blue-50"
            >
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              <span>예시 데이터 채우기</span>
            </button>
          </div>

          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 font-bold text-slate-700">
              <ClipboardPaste className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              붙여넣기 입력 영역
            </span>
            <textarea
              rows={6}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={`예:\n동탄역 롯데캐슬 정문\t11\t18\t청계동 북측\n호수공원 자이\t12\t20\t송동 남측`}
              className="w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </label>

          {/* 실시간 파싱 미리보기 */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="font-bold text-slate-800">
                실시간 인식 미리보기 ({parsedStops.length}개 정류장 · 총 {totalParsedRiders}명)
              </span>
            </div>
            <div className="max-h-52 overflow-auto rounded-xl border border-slate-200">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th scope="col" className="px-3 py-2 font-semibold">#</th>
                    <th scope="col" className="px-3 py-2 font-semibold">정류장명</th>
                    <th scope="col" className="px-3 py-2 text-center font-semibold">인원</th>
                    <th scope="col" className="px-3 py-2 text-center font-semibold">학교(분)</th>
                    <th scope="col" className="px-3 py-2 font-semibold">위치 참고</th>
                    <th scope="col" className="px-3 py-2 font-semibold">승차 메모</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {parsedStops.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-slate-400">
                        위 입력창에 엑셀 행이나 CSV 텍스트를 붙여넣으면 여기에 미리보기가 표시됩니다.
                      </td>
                    </tr>
                  ) : (
                    parsedStops.map((s, idx) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="px-3 py-1.5 tabular-nums text-slate-500">{idx + 1}</td>
                        <td className="px-3 py-1.5 font-semibold text-slate-900">{s.name}</td>
                        <td className="px-3 py-1.5 text-center font-bold tabular-nums text-blue-700">
                          {s.riderCount}명
                        </td>
                        <td className="px-3 py-1.5 text-center tabular-nums text-slate-700">
                          {s.estimatedMinutesToSchool}분
                        </td>
                        <td className="px-3 py-1.5 text-slate-600">{s.areaHint}</td>
                        <td className="px-3 py-1.5 text-slate-500">{s.boardingNote}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            취소
          </button>
          <button
            type="button"
            disabled={parsedStops.length === 0}
            onClick={() => handleApply('append')}
            className="rounded-lg border border-blue-300 bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-800 hover:bg-blue-100 disabled:opacity-40"
          >
            기존 목록에 추가 ({parsedStops.length}곳)
          </button>
          <button
            type="button"
            disabled={parsedStops.length === 0}
            onClick={() => handleApply('replace')}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-40"
          >
            기존 목록 교체 후 자동 배차
          </button>
        </div>
      </div>
    </dialog>
  );
}
