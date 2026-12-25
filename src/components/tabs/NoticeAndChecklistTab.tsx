import { useState } from 'react';
import {
  Armchair,
  CloudSnow,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  Lock,
  MessageSquareText,
  Package,
  Printer,
  QrCode,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  formatSchoolMessengerText,
  formatWeatherEmergencySms,
} from '../../services/export/noticeTextFormatter';
import { buildRiderCsvString } from '../../services/export/riderCsvExporter';
import {
  buildAnonymousSharePayload,
  buildAnonymousShareUrl,
} from '../../services/share/anonymousRouteShare';
import type {
  BusConfig,
  BusRoutePlan,
  LocalRiderMap,
  ParentNoticeAndManual,
  PlaceCitation,
  RouteSessionState,
} from '../../types/busRoute';

interface NoticeAndChecklistTabProps {
  config: BusConfig;
  session: RouteSessionState;
  allSessions: RouteSessionState[];
  plan: BusRoutePlan;
  notice: ParentNoticeAndManual;
  localRiderMap: LocalRiderMap;
  citations: PlaceCitation[];
  isStage3Running: boolean;
  onRunStage3: () => void;
  onUpdateNoticeField: (patch: Partial<ParentNoticeAndManual>) => void;
  onOpenLocalRiderModal: () => void;
  onOpenSeatMap: () => void;
  onOpenQrShare: () => void;
}

export function NoticeAndChecklistTab({
  config,
  session,
  allSessions,
  plan,
  notice,
  localRiderMap,
  citations,
  isStage3Running,
  onRunStage3,
  onUpdateNoticeField,
  onOpenLocalRiderModal,
  onOpenSeatMap,
  onOpenQrShare,
}: NoticeAndChecklistTabProps) {
  const [selectedBusIdx, setSelectedBusIdx] = useState(0);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const sessionLabel = `${session.label} (${session.daysLabel})`;
  const isDismissal = plan.direction === 'from_school';
  const safeSchool = config.schoolName.replace(/\s+/g, '_') || '학교';
  const safeSession = session.label.replace(/[\s/()]+/g, '_');

  const exportInput = {
    config,
    plan,
    notice,
    localRiderMap,
    citations,
    sessionLabel,
    stops: session.stops,
  };

  /** 전 차수(등교 + 하교 1·2차 + 커스텀 차수) 통합 가정통신문 + 전체 폴더 ZIP */
  const handleExportIntegratedAllZip = async () => {
    setIsExporting(true);
    setExportStatus(null);
    try {
      const { buildIntegratedAllSessionsZip, triggerBrowserDownload } = await import(
        '../../services/export/busRouteHwpxBuilder'
      );
      const bytes = await buildIntegratedAllSessionsZip({
        config,
        sessions: allSessions,
        notice,
        localRiderMap,
        citations,
      });
      triggerBrowserDownload(
        bytes,
        `${safeSchool}_전차수통합_통학배차패키지.zip`,
        'application/zip'
      );
      setExportStatus(
        `전 차수(${allSessions.length}개 차수) 통합 가정통신문 및 차수별 5종 문서 ZIP을 다운로드했습니다.`
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyMessengerText = async (mode: 'messenger' | 'weather') => {
    const shareUrl = buildAnonymousShareUrl(
      buildAnonymousSharePayload({ config, session, plan, notice, citations })
    );
    const text =
      mode === 'weather'
        ? formatWeatherEmergencySms({ config, session, plan })
        : formatSchoolMessengerText({ config, session, plan, notice, shareUrl });
    try {
      await navigator.clipboard.writeText(text);
      setExportStatus(
        mode === 'weather'
          ? '기상특보 긴급 지연 학부모 문자(SMS) 템플릿을 클립보드에 복사했습니다.'
          : '알림장(하이클래스·e알리미) 학부모 안내문 + 모바일 링크를 클립보드에 복사했습니다.'
      );
    } catch {
      setExportStatus('클립보드 복사가 차단되었습니다. 브라우저 권한을 확인해 주세요.');
    }
  };

  /**
   * HWPX / JSZip / PapaParse 빌더를 동적 import로 지연 로드하여 초기 번들 크기를 크게 절감
   */
  const handleExportZip = async () => {
    setIsExporting(true);
    setExportStatus(null);
    try {
      const { buildBusRouteBundleZip, triggerBrowserDownload } = await import(
        '../../services/export/busRouteHwpxBuilder'
      );
      const bundle = await buildBusRouteBundleZip(exportInput);
      triggerBrowserDownload(
        bundle.bundleZipBytes,
        `${safeSchool}_${safeSession}_통학배차_3종패키지.zip`,
        'application/zip'
      );
      setExportStatus(
        `[${sessionLabel}] 배차 3종 .hwpx + 탑승명단 CSV 일괄 ZIP 파일이 다운로드되었습니다.`
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportSingle = async (
    kind: 'timetable' | 'notice' | 'checklist' | 'seatmap' | 'audit'
  ) => {
    setIsExporting(true);
    setExportStatus(null);
    try {
      const {
        buildTimetableHwpx,
        buildNoticeHwpx,
        buildChecklistHwpx,
        buildSeatMapHwpx,
        buildSafetyAuditHwpx,
        HWPX_MIMETYPE,
        triggerBrowserDownload,
      } = await import('../../services/export/busRouteHwpxBuilder');

      if (kind === 'timetable') {
        const bytes = await buildTimetableHwpx(exportInput);
        triggerBrowserDownload(
          bytes,
          `${safeSchool}_${safeSession}_1_호차별_운행시간표.hwpx`,
          HWPX_MIMETYPE
        );
        setExportStatus('1_호차별_운행시간표.hwpx가 다운로드되었습니다.');
      } else if (kind === 'notice') {
        const bytes = await buildNoticeHwpx(exportInput);
        triggerBrowserDownload(
          bytes,
          `${safeSchool}_${safeSession}_2_통학버스_가정통신문.hwpx`,
          HWPX_MIMETYPE
        );
        setExportStatus('2_통학버스_가정통신문.hwpx가 다운로드되었습니다.');
      } else if (kind === 'checklist') {
        const bytes = await buildChecklistHwpx(exportInput);
        triggerBrowserDownload(
          bytes,
          `${safeSchool}_${safeSession}_3_동승안전도우미_탑승체크리스트.hwpx`,
          HWPX_MIMETYPE
        );
        setExportStatus('3_동승안전도우미_탑승체크리스트.hwpx가 다운로드되었습니다.');
      } else if (kind === 'seatmap') {
        const bytes = await buildSeatMapHwpx(exportInput);
        triggerBrowserDownload(
          bytes,
          `${safeSchool}_${safeSession}_4_호차별_좌석배치도.hwpx`,
          HWPX_MIMETYPE
        );
        setExportStatus('4_호차별_좌석배치도.hwpx가 다운로드되었습니다.');
      } else {
        const bytes = await buildSafetyAuditHwpx(exportInput);
        triggerBrowserDownload(
          bytes,
          `${safeSchool}_${safeSession}_5_어린이통학버스_안전점검표.hwpx`,
          HWPX_MIMETYPE
        );
        setExportStatus('5_어린이통학버스_안전점검표.hwpx가 다운로드되었습니다.');
      }
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportCsv = async () => {
    const { triggerBrowserDownload } = await import(
      '../../services/export/busRouteHwpxBuilder'
    );
    const csv = buildRiderCsvString({ config, plan, localRiderMap });
    triggerBrowserDownload(
      `\uFEFF${csv}`,
      `${safeSchool}_${safeSession}_호차별_탑승명단.csv`,
      'text/csv;charset=utf-8'
    );
    setExportStatus('로컬 실명이 결합된 호차별 탑승 명단 CSV가 다운로드되었습니다.');
  };

  const previewBus = plan.buses[selectedBusIdx] ?? plan.buses[0];

  return (
    <div className="space-y-4">
      {/* 출력 및 Stage 3 액션 바 (화면 전용) */}
      <section className="no-print rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              [{sessionLabel}] 배차 3종 공문서 (.hwpx / ZIP) · CSV · A4 인쇄
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              운행시간표 · 학부모 가정통신문 · 동승자 탑승 체크리스트(로컬 실명·차량번호·기사/도우미 결합)를 한컴 한글 표준 HWPX로 출력합니다.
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
            onClick={handleExportIntegratedAllZip}
            data-testid="export-integrated-zip-btn"
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
          >
            <FolderArchive className="h-4 w-4" aria-hidden="true" />
            <span>전 차수({allSessions.length}개) 통합 패키지 ZIP</span>
          </button>

          <button
            type="button"
            disabled={isExporting}
            onClick={handleExportZip}
            data-testid="export-zip-btn"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            <Package className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <span>현재 차수 5종 .hwpx + CSV ZIP</span>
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
            disabled={isExporting}
            onClick={() => handleExportSingle('seatmap')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
          >
            <Armchair className="h-3.5 w-3.5" aria-hidden="true" />
            <span>4_좌석배치도.hwpx</span>
          </button>

          <button
            type="button"
            disabled={isExporting}
            onClick={() => handleExportSingle('audit')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-300 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-100"
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>5_안전점검표.hwpx</span>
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
            data-testid="print-a4-btn"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>A4 인쇄</span>
          </button>
        </div>

        {/* 학부모 알림장 · 기상 비상문자 · QR · 좌석표 원클릭 도구 */}
        <div className="mt-2.5 flex flex-wrap gap-2 border-t border-slate-100 pt-2.5">
          <button
            type="button"
            onClick={() => handleCopyMessengerText('messenger')}
            data-testid="copy-messenger-btn"
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100"
          >
            <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>알림장(하이클래스/e알리미) 복사</span>
            <Copy className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => handleCopyMessengerText('weather')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-800 hover:bg-rose-100"
          >
            <CloudSnow className="h-3.5 w-3.5" aria-hidden="true" />
            <span>기상 지연 긴급 문자 복사</span>
          </button>
          <button
            type="button"
            onClick={onOpenQrShare}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-50"
          >
            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
            <span>학부모 QR 노선 카드</span>
          </button>
          <button
            type="button"
            onClick={onOpenSeatMap}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-50"
          >
            <Armchair className="h-3.5 w-3.5" aria-hidden="true" />
            <span>좌석 배치도 미리보기</span>
          </button>
        </div>

        {exportStatus && (
          <div className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
            ✓ {exportStatus}
          </div>
        )}
      </section>

      {/* 학부모 가정통신문 인라인 편집 (화면 전용: 인쇄 시 아래 print-only 공문서 레이아웃으로 출력) */}
      <section className="no-print rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-sm font-bold text-slate-900">
            ✉️ 학부모 가정통신문 (인라인 편집 가능)
          </h3>
          <span className="text-[11px] text-slate-400">
            수정 내용은 .hwpx 및 A4 인쇄 전용 뷰에 즉시 반영됩니다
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

      {/* 동승 안전도우미 탑승 체크리스트 화면 미리보기 */}
      <section className="no-print rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              ✅ 동승 안전도우미 탑승 체크리스트 미리보기 (로컬 실명 결합)
            </h3>
            <p className="text-xs text-slate-500">
              실제 <code>.hwpx</code> 및 A4 인쇄 시 호차당 1페이지씩 자동 분절됩니다.
            </p>
          </div>
          <div className="flex items-center gap-2">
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
          <>
            {(previewBus.plateNumber || previewBus.driverName || previewBus.escortName) && (
              <div className="mb-2.5 flex flex-wrap gap-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                <span>차량번호: <strong>{previewBus.plateNumber || '-'}</strong></span>
                <span>운전원: <strong>{previewBus.driverName || '-'}</strong></span>
                <span>동승도우미: <strong>{previewBus.escortName || '-'}</strong></span>
              </div>
            )}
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
                            {i === 0
                              ? `${stop.stopName} (${stop.boardingTime})`
                              : `〃 (${stop.boardingTime})`}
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
          </>
        )}
      </section>

      {/* A4 인쇄 전용 공문서 레이아웃 (textarea 테두리 없이 깔끔한 가정통신문 + 호차별 1페이지 체크리스트) */}
      <div className="hidden print:block" data-testid="a4-print-view">
        {/* 페이지 1: 가정통신문 & 호차별 시간표 */}
        <article className="space-y-4 text-black">
          <div className="border-b-2 border-black pb-3 text-center">
            <p className="text-sm font-bold tracking-[0.4em]">가 정 통 신 문</p>
            <h1 className="mt-1 text-xl font-extrabold">{notice.documentTitle}</h1>
            <p className="mt-1 text-right text-xs text-slate-700">
              발신: {config.schoolName}장 | 구분: {sessionLabel} | 비상연락처:{' '}
              {config.emergencyContact || '학교 행정실'}
            </p>
          </div>

          <p className="whitespace-pre-line text-sm leading-relaxed">{notice.schoolGreeting}</p>
          <p className="text-xs text-slate-700">{notice.operationPeriodNote}</p>

          <div>
            <h2 className="mb-2 text-sm font-bold">
              1. 호차별 정류장 위치 및 {isDismissal ? '하차' : '탑승'} 시간표 ({sessionLabel})
            </h2>
            <table className="w-full border-collapse border border-slate-500 text-xs">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-500 px-2 py-1.5 text-center">호차</th>
                  <th className="border border-slate-500 px-2 py-1.5 text-center">순번</th>
                  <th className="border border-slate-500 px-2 py-1.5 text-left">정류장명</th>
                  <th className="border border-slate-500 px-2 py-1.5 text-center">
                    {isDismissal ? '하차 예정' : '탑승 시각'}
                  </th>
                  <th className="border border-slate-500 px-2 py-1.5 text-left">승·하차 위치 안내</th>
                </tr>
              </thead>
              <tbody>
                {plan.buses.flatMap((bus) =>
                  bus.stops.map((stop, sIdx) => (
                    <tr key={`print-notice-${bus.busNumber}-${stop.stopId}`}>
                      <td className="border border-slate-400 px-2 py-1 text-center font-semibold">
                        {bus.busLabel}
                      </td>
                      <td className="border border-slate-400 px-2 py-1 text-center">{sIdx + 1}</td>
                      <td className="border border-slate-400 px-2 py-1">{stop.stopName}</td>
                      <td className="border border-slate-400 px-2 py-1 text-center font-bold tabular-nums">
                        {stop.boardingTime}
                      </td>
                      <td className="border border-slate-400 px-2 py-1">
                        {stop.boardingNote || stop.areaHint || '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div>
            <h2 className="mb-1.5 text-sm font-bold">2. 통학차량 승·하차 안전 수칙</h2>
            <ol className="list-decimal space-y-1 pl-5 text-xs leading-relaxed">
              {notice.parentSafetyRules.map((rule, idx) => (
                <li key={idx}>{rule}</li>
              ))}
            </ol>
          </div>

          <div>
            <h2 className="mb-1 text-sm font-bold">3. 차량 지연·결원 시 비상 연락 절차</h2>
            <p className="text-xs leading-relaxed">{notice.emergencyProtocol}</p>
          </div>

          <p className="pt-2 text-center text-sm font-bold">{notice.closingNote}</p>
          <p className="text-[11px] text-slate-600">
            ※ 구간 이동 시간 참고 출처: <span translate="no">Google Maps</span>
          </p>
        </article>

        {/* 페이지 2~N: 호차별 1페이지 동승 안전도우미 체크리스트 */}
        {plan.buses.map((bus) => (
          <article key={`print-bus-${bus.busNumber}`} className="print-page-break space-y-3 text-black">
            <div className="border-b-2 border-black pb-2 text-center">
              <h2 className="text-lg font-extrabold">
                [{bus.busLabel} · {sessionLabel}] 동승 안전도우미 탑승 출석 체크리스트
              </h2>
              <p className="mt-1 text-xs">
                {config.schoolName} | {bus.seatCapacity}인승 (실정원 {bus.effectiveCapacity}석 · 배정{' '}
                {bus.totalRiders}명) | 운행: {bus.firstBoardingTime} ~ {bus.schoolArrivalTime}
              </p>
              <p className="mt-1 text-xs">
                차량번호: {bus.plateNumber || '__________'} | 운전원: {bus.driverName || '________'} |
                동승 안전도우미: {bus.escortName || '________'} (인)
              </p>
            </div>

            <table className="w-full border-collapse border border-slate-500 text-xs">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-500 px-2 py-1 text-left">정류장 (시각)</th>
                  <th className="border border-slate-500 px-1.5 py-1 text-center">학년/반</th>
                  <th className="border border-slate-500 px-2 py-1 text-center">학생 성명</th>
                  <th className="border border-slate-500 px-2 py-1 text-center">보호자 연락처</th>
                  <th className="border border-slate-500 px-1.5 py-1 text-center">월</th>
                  <th className="border border-slate-500 px-1.5 py-1 text-center">화</th>
                  <th className="border border-slate-500 px-1.5 py-1 text-center">수</th>
                  <th className="border border-slate-500 px-1.5 py-1 text-center">목</th>
                  <th className="border border-slate-500 px-1.5 py-1 text-center">금</th>
                </tr>
              </thead>
              <tbody>
                {bus.stops.flatMap((stop) => {
                  const riders = localRiderMap[stop.stopId] ?? [];
                  const count = Math.max(riders.length, stop.riderCount);
                  return Array.from({ length: count }).map((_, i) => {
                    const rider = riders[i];
                    return (
                      <tr key={`print-chk-${bus.busNumber}-${stop.stopId}-${i}`}>
                        <td className="border border-slate-400 px-2 py-1">
                          {i === 0 ? `${stop.stopName} (${stop.boardingTime})` : `〃 (${stop.boardingTime})`}
                        </td>
                        <td className="border border-slate-400 px-1.5 py-1 text-center">
                          {rider?.gradeClass || '-'}
                        </td>
                        <td className="border border-slate-400 px-2 py-1 text-center font-semibold">
                          {rider?.studentName || `(미등록 #${i + 1})`}
                        </td>
                        <td className="border border-slate-400 px-2 py-1 text-center tabular-nums">
                          {rider?.guardianPhone || '-'}
                        </td>
                        <td className="border border-slate-400 px-1.5 py-1 text-center">□</td>
                        <td className="border border-slate-400 px-1.5 py-1 text-center">□</td>
                        <td className="border border-slate-400 px-1.5 py-1 text-center">□</td>
                        <td className="border border-slate-400 px-1.5 py-1 text-center">□</td>
                        <td className="border border-slate-400 px-1.5 py-1 text-center">□</td>
                      </tr>
                    );
                  });
                })}
              </tbody>
            </table>

            <div className="text-[11px]">
              <p className="font-bold">■ 하차확인장치(맨 뒷좌석 잔류 인원 최종 확인): 월 □ 화 □ 수 □ 목 □ 금 □</p>
              <p className="mt-1">비상 연락처: {config.emergencyContact || '학교 행정실'}</p>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
