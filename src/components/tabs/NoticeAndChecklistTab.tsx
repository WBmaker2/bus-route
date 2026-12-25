import { useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  Package,
  Printer,
  Sparkles,
} from 'lucide-react';
import {
  buildBusRouteBundleZip,
  buildChecklistHwpx,
  buildNoticeHwpx,
  buildTimetableHwpx,
  HWPX_MIMETYPE,
  triggerBrowserDownload,
} from '../../services/export/busRouteHwpxBuilder';
import { buildRiderCsvString } from '../../services/export/riderCsvExporter';
import type {
  BusConfig,
  BusRoutePlan,
  LocalRiderMap,
  ParentNoticeAndManual,
  PlaceCitation,
} from '../../types/busRoute';

interface NoticeAndChecklistTabProps {
  config: BusConfig;
  plan: BusRoutePlan;
  notice: ParentNoticeAndManual;
  localRiderMap: LocalRiderMap;
  citations: PlaceCitation[];
  isStage3Running: boolean;
  onRunStage3: () => void;
  onUpdateNoticeField: (patch: Partial<ParentNoticeAndManual>) => void;
  onOpenLocalRiderModal: () => void;
}

export function NoticeAndChecklistTab({
  config,
  plan,
  notice,
  localRiderMap,
  citations,
  isStage3Running,
  onRunStage3,
  onUpdateNoticeField,
  onOpenLocalRiderModal,
}: NoticeAndChecklistTabProps) {
  const [selectedBusIdx, setSelectedBusIdx] = useState(0);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const exportInput = {
    config,
    plan,
    notice,
    localRiderMap,
    citations,
  };

  const safeSchool = config.schoolName.replace(/\s+/g, '_') || '학교';

  const handleExportZip = async () => {
    setIsExporting(true);
    setExportStatus(null);
    try {
      const bundle = await buildBusRouteBundleZip(exportInput);
      triggerBrowserDownload(
        bundle.bundleZipBytes,
        `${safeSchool}_통학배차_3종패키지.zip`,
        'application/zip'
      );
      setExportStatus('배차 3종 .hwpx + 탑승명단 CSV 일괄 ZIP 파일이 다운로드되었습니다.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportSingle = async (kind: 'timetable' | 'notice' | 'checklist') => {
    setIsExporting(true);
    setExportStatus(null);
    try {
      if (kind === 'timetable') {
        const bytes = await buildTimetableHwpx(exportInput);
        triggerBrowserDownload(bytes, `${safeSchool}_1_호차별_운행시간표.hwpx`, HWPX_MIMETYPE);
        setExportStatus('1_호차별_운행시간표.hwpx가 다운로드되었습니다.');
      } else if (kind === 'notice') {
        const bytes = await buildNoticeHwpx(exportInput);
        triggerBrowserDownload(bytes, `${safeSchool}_2_통학버스_가정통신문.hwpx`, HWPX_MIMETYPE);
        setExportStatus('2_통학버스_가정통신문.hwpx가 다운로드되었습니다.');
      } else {
        const bytes = await buildChecklistHwpx(exportInput);
        triggerBrowserDownload(
          bytes,
          `${safeSchool}_3_동승안전도우미_탑승체크리스트.hwpx`,
          HWPX_MIMETYPE
        );
        setExportStatus('3_동승안전도우미_탑승체크리스트.hwpx가 다운로드되었습니다.');
      }
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportCsv = () => {
    const csv = buildRiderCsvString({ config, plan, localRiderMap });
    triggerBrowserDownload(
      `\uFEFF${csv}`,
      `${safeSchool}_호차별_탑승명단.csv`,
      'text/csv;charset=utf-8'
    );
    setExportStatus('로컬 실명이 결합된 호차별 탑승 명단 CSV가 다운로드되었습니다.');
  };

  const previewBus = plan.buses[selectedBusIdx] ?? plan.buses[0];

  return (
    <div className="space-y-4">
      {/* 출력 및 Stage 3 액션 바 */}
      <section className="no-print rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              배차 3종 공문서 (.hwpx / ZIP) · CSV · A4 인쇄
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              운행시간표 · 학부모 가정통신문 · 동승자 탑승 체크리스트(로컬 실명 결합)를 한컴 한글 표준 HWPX로 출력합니다.
            </p>
          </div>
          <button
            type="button"
            disabled={isStage3Running}
            onClick={onRunStage3}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isStage3Running ? 'AI 안내문 생성 중...' : 'AI 가정통신문 생성 (Stage 3)'}</span>
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isExporting}
            onClick={handleExportZip}
            data-testid="export-zip-btn"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            <Package className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <span>배차 3종 .hwpx + CSV 일괄 ZIP</span>
          </button>

          <button
            type="button"
            disabled={isExporting}
            onClick={() => handleExportSingle('timetable')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>1_운행시간표.hwpx</span>
          </button>

          <button
            type="button"
            disabled={isExporting}
            onClick={() => handleExportSingle('notice')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>2_가정통신문.hwpx</span>
          </button>

          <button
            type="button"
            disabled={isExporting}
            onClick={() => handleExportSingle('checklist')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
          >
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>3_동승자체크리스트.hwpx</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            <span>탑승 명단 CSV</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>A4 인쇄</span>
          </button>
        </div>

        {exportStatus && (
          <div className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
            ✓ {exportStatus}
          </div>
        )}
      </section>

      {/* 학부모 가정통신문 인라인 편집 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-sm font-bold text-slate-900">
            ✉️ 학부모 가정통신문 (인라인 편집 가능)
          </h3>
          <span className="text-[11px] text-slate-400">
            수정 내용은 .hwpx 및 인쇄에 즉시 반영됩니다
          </span>
        </div>

        <div className="space-y-3 text-xs">
          <label className="block">
            <span className="mb-1 block font-semibold text-slate-600">통신문 제목</span>
            <input
              type="text"
              value={notice.documentTitle}
              onChange={(e) => onUpdateNoticeField({ documentTitle: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="mb-1 block font-semibold text-slate-600">인사말 및 운영 안내</span>
            <textarea
              rows={3}
              value={notice.schoolGreeting}
              onChange={(e) => onUpdateNoticeField({ schoolGreeting: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 leading-relaxed text-slate-800 focus:border-blue-500 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="mb-1 block font-semibold text-slate-600">
              승·하차 안전 수칙 (줄바꿈으로 항목 구분)
            </span>
            <textarea
              rows={5}
              value={notice.parentSafetyRules.join('\n')}
              onChange={(e) =>
                onUpdateNoticeField({
                  parentSafetyRules: e.target.value
                    .split('\n')
                    .map((line) => line.trim())
                    .filter(Boolean),
                })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 leading-relaxed text-slate-800 focus:border-blue-500 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="mb-1 block font-semibold text-slate-600">지연·결원 시 비상 연락 절차</span>
            <textarea
              rows={2}
              value={notice.emergencyProtocol}
              onChange={(e) => onUpdateNoticeField({ emergencyProtocol: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 leading-relaxed text-slate-800 focus:border-blue-500 focus:outline-none"
            />
          </label>
        </div>
      </section>

      {/* 동승 안전도우미 탑승 체크리스트 미리보기 */}
      <section className="print-page-break rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              ✅ 동승 안전도우미 탑승 체크리스트 미리보기 (로컬 실명 결합)
            </h3>
            <p className="text-xs text-slate-500">
              실제 <code>.hwpx</code> 출력 시 호차당 1페이지씩 자동 분절됩니다.
            </p>
          </div>
          <div className="no-print flex items-center gap-2">
            <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {plan.buses.map((bus, idx) => (
                <button
                  key={bus.busNumber}
                  type="button"
                  onClick={() => setSelectedBusIdx(idx)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                    selectedBusIdx === idx
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {bus.busLabel}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onOpenLocalRiderModal}
              className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              실명 명단 편집
            </button>
          </div>
        </div>

        {previewBus && (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                  <th scope="col" className="px-3 py-2 font-semibold">정류장 (시각)</th>
                  <th scope="col" className="px-2 py-2 text-center font-semibold">학년/반</th>
                  <th scope="col" className="px-3 py-2 font-semibold">학생 성명</th>
                  <th scope="col" className="px-3 py-2 font-semibold">보호자 연락처</th>
                  <th scope="col" className="px-2 py-2 text-center font-semibold">월</th>
                  <th scope="col" className="px-2 py-2 text-center font-semibold">화</th>
                  <th scope="col" className="px-2 py-2 text-center font-semibold">수</th>
                  <th scope="col" className="px-2 py-2 text-center font-semibold">목</th>
                  <th scope="col" className="px-2 py-2 text-center font-semibold">금</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {previewBus.stops.flatMap((stop) => {
                  const riders = localRiderMap[stop.stopId] ?? [];
                  const count = Math.max(riders.length, stop.riderCount);
                  return Array.from({ length: count }).map((_, i) => {
                    const rider = riders[i];
                    return (
                      <tr key={`${stop.stopId}-${i}`} className="hover:bg-slate-50/60">
                        <td className="px-3 py-1.5 font-medium text-slate-800">
                          {i === 0 ? `${stop.stopName} (${stop.boardingTime})` : `〃 (${stop.boardingTime})`}
                        </td>
                        <td className="px-2 py-1.5 text-center text-slate-600">
                          {rider?.gradeClass || '-'}
                        </td>
                        <td className="px-3 py-1.5 font-semibold text-slate-900">
                          {rider ? (
                            rider.studentName
                          ) : (
                            <span className="font-normal text-slate-400">
                              (미등록 #{i + 1})
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-1.5 tabular-nums text-slate-600">
                          {rider?.guardianPhone || '-'}
                        </td>
                        <td className="px-2 py-1.5 text-center text-slate-400">□</td>
                        <td className="px-2 py-1.5 text-center text-slate-400">□</td>
                        <td className="px-2 py-1.5 text-center text-slate-400">□</td>
                        <td className="px-2 py-1.5 text-center text-slate-400">□</td>
                        <td className="px-2 py-1.5 text-center text-slate-400">□</td>
                      </tr>
                    );
                  });
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
