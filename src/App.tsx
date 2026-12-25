import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bus,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileText,
  KeyRound,
  LayoutGrid,
  MapPin,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Sunrise,
  Sunset,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ROUTE_PRESETS } from './data/samplePresets';
import { useBusRoutePlanner } from './hooks/useBusRoutePlanner';
import {
  parseSharedRouteFromHash,
  type AnonymousSharedRoutePayload,
} from './services/share/anonymousRouteShare';
import { RouteSetupPanel } from './components/RouteSetupPanel';
import { LocalRiderModal } from './components/LocalRiderModal';
import { BulkStopImportModal } from './components/BulkStopImportModal';
import { ParentQrShareModal } from './components/ParentQrShareModal';
import { ParentReadOnlyView } from './components/ParentReadOnlyView';
import { SeatMapModal } from './components/SeatMapModal';
import { BusAllocationBoardTab } from './components/tabs/BusAllocationBoardTab';
import { StopVerificationTab } from './components/tabs/StopVerificationTab';
import { NoticeAndChecklistTab } from './components/tabs/NoticeAndChecklistTab';
import { FieldAttendanceTab } from './components/tabs/FieldAttendanceTab';
import type { ScheduleDirection } from './types/busRoute';

type ActiveTab = 'board' | 'maps' | 'notice' | 'attendance';

export default function App() {
  const [sharedViewPayload, setSharedViewPayload] =
    useState<AnonymousSharedRoutePayload | null>(() =>
      typeof window !== 'undefined' ? parseSharedRouteFromHash(window.location.hash) : null
    );

  useEffect(() => {
    const onHashChange = () => {
      setSharedViewPayload(parseSharedRouteFromHash(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  if (sharedViewPayload) {
    return (
      <ParentReadOnlyView
        payload={sharedViewPayload}
        onExitReadOnly={() => {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
          setSharedViewPayload(null);
        }}
      />
    );
  }

  return <BusRouteWorkspace />;
}

function BusRouteWorkspace() {
  const planner = useBusRoutePlanner();
  const [activeTab, setActiveTab] = useState<ActiveTab>('board');
  const [isRiderModalOpen, setIsRiderModalOpen] = useState(false);
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [isSeatMapOpen, setIsSeatMapOpen] = useState(false);
  const [showApiKeyInput, setShowApiKeyInput] = useState(false);
  const [showPresetTools, setShowPresetTools] = useState(false);
  const [showAddSessionBar, setShowAddSessionBar] = useState(false);

  const [newPresetName, setNewPresetName] = useState('');
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const backupFileRef = useRef<HTMLInputElement>(null);

  // 커스텀 차수 추가 폼 상태
  const [customSessionLabel, setCustomSessionLabel] = useState('방과후 셔틀');
  const [customSessionDays, setCustomSessionDays] = useState('월·수·금');
  const [customSessionDir, setCustomSessionDir] = useState<ScheduleDirection>('from_school');
  const [customSessionTime, setCustomSessionTime] = useState('16:10');

  const isRunningPipeline =
    planner.progress.stage1 === 'running' || planner.progress.stage2 === 'running';

  const handleSavePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetName = newPresetName.trim() || `${planner.config.schoolName} 노선`;
    await planner.saveCurrentAsUserPreset(targetName);
    setNewPresetName('');
  };

  const handleCreateCustomSession = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customSessionLabel.trim()) return;
    planner.addCustomSession({
      label: customSessionLabel.trim(),
      daysLabel: customSessionDays.trim() || '월·수·금',
      direction: customSessionDir,
      anchorTime: customSessionTime,
      cloneFromActive: true,
    });
    setShowAddSessionBar(false);
  };

  const handleExportJsonBackup = async (includeRiders: boolean) => {
    const json = planner.exportBackupJson(includeRiders);
    const { triggerBrowserDownload } = await import(
      './services/export/busRouteHwpxBuilder'
    );
    const safeSchool = planner.config.schoolName.replace(/\s+/g, '_') || 'bus_route';
    triggerBrowserDownload(
      json,
      `${safeSchool}_백업_${includeRiders ? '실명포함' : '익명'}.json`,
      'application/json;charset=utf-8'
    );
    setBackupNotice(
      includeRiders
        ? '전체 차수 + 로컬 실명 명단 JSON 백업을 다운로드했습니다.'
        : '익명 노선 설정 JSON 백업을 다운로드했습니다.'
    );
  };

  const handleImportJsonBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      planner.importBackupJson(text);
      setBackupNotice(`"${file.name}" 백업 파일을 성공적으로 복원했습니다.`);
    } catch (err) {
      setBackupNotice(
        `백업 복원 실패: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f6f9] text-slate-900">
      {/* Top App Bar */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-800 bg-slate-900 text-white shadow-sm">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-slate-950 shadow-xs">
              <Bus className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-extrabold tracking-tight">BusRoute</h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300 ring-1 ring-emerald-500/40">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  Zero-PII PWA
                </span>
              </div>
              <p className="text-[11px] text-slate-300">
                등·하교 통학버스·체험학습 정류장별 시간표 · 좌석배치 · 현장 출석 체크
              </p>
            </div>
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Preset Selector */}
            <select
              aria-label="샘플 및 내 학교 노선 프리셋 선택"
              value={planner.selectedPresetId}
              onChange={(e) => planner.applyPreset(e.target.value)}
              className="max-w-[240px] rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 focus:border-amber-400 focus:outline-none"
            >
              <optgroup label="기본 샘플 프리셋">
                {ROUTE_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    [{preset.badge}] {preset.label}
                  </option>
                ))}
              </optgroup>
              {planner.userPresets.length > 0 && (
                <optgroup label="내 학교 저장 프리셋 (IndexedDB)">
                  {planner.userPresets.map((up) => (
                    <option key={up.id} value={up.id}>
                      ★ {up.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>

            {/* Quick QR Share */}
            <button
              type="button"
              onClick={() => setIsQrModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
            >
              <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              <span>QR 공유</span>
            </button>

            {/* Preset Save / JSON Backup Toggle */}
            <button
              type="button"
              onClick={() => setShowPresetTools((v) => !v)}
              data-testid="toggle-preset-tools-btn"
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                showPresetTools
                  ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                  : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              <span>저장·백업</span>
            </button>

            {/* API Key Toggle */}
            <button
              type="button"
              onClick={() => setShowApiKeyInput((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                planner.apiKey
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                  : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{planner.apiKey ? 'API 키 연결됨' : 'Gemini API 키'}</span>
            </button>

            {/* Run 3-Stage AI Pipeline */}
            <button
              type="button"
              disabled={isRunningPipeline}
              onClick={() => planner.runFullAllocationPipeline(false)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isRunningPipeline ? 'AI 배차 최적화 실행 중...' : 'AI 3단계 자동 배차'}
              </span>
            </button>
          </div>
        </div>

        {/* 등교 / 하교 1차 / 하교 2차 / 커스텀 차수 독립 노선 바 */}
        <div className="border-t border-slate-800 bg-slate-950/60">
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
            <div
              role="tablist"
              aria-label="등교 및 하교 차수 독립 노선 선택"
              className="flex flex-wrap items-center gap-1.5"
            >
              {planner.orderedSessions.map((sess) => {
                const isSelected = planner.activeSessionKey === sess.key;
                const riderTotal = sess.stops.reduce((s, st) => s + st.riderCount, 0);
                const isCustom = sess.key.startsWith('custom-');
                return (
                  <div key={sess.key} className="inline-flex items-center">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      data-testid={`session-tab-${sess.key}`}
                      onClick={() => planner.switchSession(sess.key)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold transition ${
                        isCustom ? 'rounded-l-lg' : 'rounded-lg'
                      } ${
                        isSelected
                          ? 'bg-white text-slate-950 shadow-xs'
                          : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      {sess.direction === 'to_school' ? (
                        <Sunrise className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                      ) : (
                        <Sunset className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                      )}
                      <span>{sess.label}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] tabular-nums ${
                          isSelected
                            ? 'bg-slate-200 text-slate-800'
                            : 'bg-slate-900/80 text-slate-400'
                        }`}
                      >
                        {sess.daysLabel} · {sess.direction === 'to_school' ? '도착' : '출발'}{' '}
                        {sess.anchorTime} · {riderTotal}명
                      </span>
                    </button>
                    {isCustom && (
                      <button
                        type="button"
                        onClick={() => planner.removeCustomSession(sess.key)}
                        aria-label={`${sess.label} 차수 삭제`}
                        className="rounded-r-lg border-l border-slate-700 bg-slate-800 px-1.5 py-1.5 text-slate-400 hover:bg-rose-600 hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => setShowAddSessionBar((v) => !v)}
                data-testid="open-add-session-btn"
                className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-600 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:border-amber-400 hover:text-amber-300"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>차수 추가 (월수금/화목)</span>
              </button>
            </div>
          </div>
        </div>

        {/* 커스텀 차수 추가 폼 바 */}
        {showAddSessionBar && (
          <div className="border-t border-slate-800 bg-slate-950 px-4 py-3 sm:px-6">
            <form
              onSubmit={handleCreateCustomSession}
              className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-2 text-xs"
            >
              <span className="font-bold text-amber-300">새 운행 차수 추가:</span>
              <input
                type="text"
                value={customSessionLabel}
                onChange={(e) => setCustomSessionLabel(e.target.value)}
                placeholder="차수명 (예: 방과후 월수금)"
                required
                data-testid="custom-session-label-input"
                className="w-40 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
              />
              <input
                type="text"
                value={customSessionDays}
                onChange={(e) => setCustomSessionDays(e.target.value)}
                placeholder="요일 (예: 월·수·금)"
                className="w-28 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
              />
              <select
                value={customSessionDir}
                onChange={(e) => setCustomSessionDir(e.target.value as ScheduleDirection)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
              >
                <option value="from_school">하교 (학교 출발 정방향)</option>
                <option value="to_school">등교 (학교 도착 역산)</option>
              </select>
              <input
                type="time"
                value={customSessionTime}
                onChange={(e) => setCustomSessionTime(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 tabular-nums text-white"
              />
              <button
                type="submit"
                data-testid="confirm-add-session-btn"
                className="rounded-lg bg-amber-400 px-3 py-1.5 font-bold text-slate-950 hover:bg-amber-300"
              >
                차수 생성
              </button>
              <button
                type="button"
                onClick={() => setShowAddSessionBar(false)}
                className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800"
              >
                취소
              </button>
            </form>
          </div>
        )}

        {/* Preset Save & JSON Backup Bar */}
        {showPresetTools && (
          <div className="border-t border-slate-800 bg-slate-950/95 px-4 py-3 sm:px-6">
            <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 text-xs">
              <form onSubmit={handleSavePreset} className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  placeholder={`${planner.config.schoolName} 2026-1학기`}
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  className="w-56 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-3 py-1.5 font-bold text-slate-950 hover:bg-amber-300"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>내 학교 노선 저장</span>
                </button>
                {planner.userPresets.some((p) => p.id === planner.selectedPresetId) && (
                  <button
                    type="button"
                    onClick={() => planner.removeUserPresetById(planner.selectedPresetId)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/50 bg-rose-500/10 px-2.5 py-1.5 text-rose-200 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>현재 프리셋 삭제</span>
                  </button>
                )}
              </form>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExportJsonBackup(false)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 font-semibold text-slate-200 hover:bg-slate-700"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>익명 JSON 백업</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportJsonBackup(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 font-semibold text-emerald-200 hover:bg-emerald-500/25"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>실명 포함 JSON 백업</span>
                </button>
                <button
                  type="button"
                  onClick={() => backupFileRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-400/50 bg-blue-500/20 px-2.5 py-1.5 font-semibold text-blue-200 hover:bg-blue-500/30"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>JSON 복원</span>
                </button>
                <input
                  ref={backupFileRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportJsonBackup}
                  className="sr-only"
                />
              </div>

              {backupNotice && (
                <p className="w-full text-[11px] font-medium text-amber-300">{backupNotice}</p>
              )}
            </div>
          </div>
        )}

        {/* API Key Bar + Key Connection Test */}
        {showApiKeyInput && (
          <div className="border-t border-slate-800 bg-slate-950/90 px-4 py-3 sm:px-6">
            <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-1 flex-wrap items-center gap-2">
                <label htmlFor="gemini-api-key-input" className="font-semibold text-slate-200">
                  Google AI Studio API Key (<code>gemini-3.5-flash-lite</code>):
                </label>
                <input
                  id="gemini-api-key-input"
                  type="password"
                  placeholder="AIza..."
                  value={planner.apiKey}
                  onChange={(e) => planner.setApiKey(e.target.value)}
                  className="w-72 max-w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={planner.apiKeyTestResult.status === 'testing'}
                  onClick={planner.runApiKeyTest}
                  className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-1.5 font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-50"
                >
                  {planner.apiKeyTestResult.status === 'testing' ? '테스트 중...' : '연결 테스트'}
                </button>
                {planner.apiKeyTestResult.message && (
                  <span
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                      planner.apiKeyTestResult.status === 'ok'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {planner.apiKeyTestResult.message}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                키는 브라우저 <code>localStorage</code>에만 저장됩니다. 학생 실명·차량번호·기사/도우미 성명은 API로 절대 전송되지 않습니다.
              </p>
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1600px] px-4 py-5 sm:px-6">
        {(planner.progress.message || planner.progress.error) && (
          <div
            className={`no-print mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${
              planner.progress.error
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : 'border-blue-200 bg-blue-50/70 text-blue-950'
            }`}
          >
            <span className="font-medium">
              {planner.progress.error || planner.progress.message}
            </span>
            <div className="flex items-center gap-2 text-[11px] font-semibold">
              <StagePill label="S1 Maps" status={planner.progress.stage1} />
              <StagePill label="S2 배차" status={planner.progress.stage2} />
              <StagePill label="S3 안내문" status={planner.progress.stage3} />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Panel */}
          <div className="lg:col-span-4">
            <RouteSetupPanel
              config={planner.config}
              activeSession={planner.activeSession}
              stops={planner.stops}
              totalLocalRidersCount={planner.totalLocalRidersCount}
              onUpdateConfig={planner.updateConfig}
              onSetWeatherAlert={planner.setWeatherAlert}
              onUpdateVehicleSpec={planner.updateVehicleSpec}
              onCloneCommuteToSession={planner.cloneCommuteToCurrentSession}
              onAddStop={planner.addStop}
              onUpdateStop={planner.updateStop}
              onRemoveStop={planner.removeStop}
              onOpenLocalRiderModal={() => setIsRiderModalOpen(true)}
              onOpenBulkImportModal={() => setIsBulkImportOpen(true)}
            />
          </div>

          {/* Right Workspace */}
          <div className="space-y-4 lg:col-span-8">
            {planner.activePlan && (
              <section className="no-print rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    <div className="rounded-xl bg-slate-100 px-3 py-1.5">
                      <span className="text-slate-500">
                        [{planner.activeSession.label}] 총 배정 / 총 실정원
                      </span>{' '}
                      <strong className="ml-1 tabular-nums text-slate-900">
                        {planner.activePlan.totalRiders} / {planner.activePlan.totalCapacity}석
                      </strong>
                    </div>

                    {planner.activePlan.overCapacityBusCount === 0 ? (
                      <div className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 px-3 py-1.5 font-bold text-emerald-800">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>실정원 초과 0건</span>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1 rounded-xl bg-rose-100 px-3 py-1.5 font-bold text-rose-800">
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>실정원 초과 {planner.activePlan.overCapacityBusCount}대</span>
                      </div>
                    )}

                    {planner.activePlan.longRideBusCount > 0 && (
                      <div className="inline-flex items-center gap-1 rounded-xl bg-amber-100 px-3 py-1.5 font-bold text-amber-900">
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {planner.config.maxRideMinutes}분 초과 {planner.activePlan.longRideBusCount}대
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex rounded-xl border border-slate-200 bg-slate-100 p-0.5">
                      {planner.candidatePlans.map((cand, idx) => (
                        <button
                          key={cand.id}
                          type="button"
                          onClick={() => planner.setActivePlanIndex(idx)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                            planner.activePlanIndex === idx
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {idx + 1}안
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={planner.rebalanceLocally}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>로컬 재균형</span>
                    </button>
                  </div>
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  <strong className="text-slate-700">{planner.activePlan.planName}</strong> —{' '}
                  {planner.activePlan.strategySummary}
                </p>
              </section>
            )}

            {/* 4-Tab Navigation */}
            <div
              role="tablist"
              aria-label="통학 배차 워크스페이스 탭"
              className="no-print flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs"
            >
              <TabButton
                id="tab-board"
                active={activeTab === 'board'}
                onClick={() => setActiveTab('board')}
                icon={<LayoutGrid className="h-4 w-4" aria-hidden="true" />}
                label="호차별 배차 보드"
              />
              <TabButton
                id="tab-maps"
                active={activeTab === 'maps'}
                onClick={() => setActiveTab('maps')}
                icon={<MapPin className="h-4 w-4" aria-hidden="true" />}
                label="정류장 검증 & Maps"
              />
              <TabButton
                id="tab-notice"
                active={activeTab === 'notice'}
                onClick={() => setActiveTab('notice')}
                icon={<FileText className="h-4 w-4" aria-hidden="true" />}
                label="안내문·공문서 (.hwpx)"
              />
              <TabButton
                id="tab-attendance"
                active={activeTab === 'attendance'}
                onClick={() => setActiveTab('attendance')}
                icon={<ClipboardCheck className="h-4 w-4" aria-hidden="true" />}
                label="현장 출석 체크 (PWA)"
              />
            </div>

            {planner.activePlan && (
              <div role="tabpanel" aria-labelledby={`tab-${activeTab}`}>
                {activeTab === 'board' && (
                  <BusAllocationBoardTab
                    config={planner.config}
                    sessionLabel={planner.activeSession.label}
                    candidatePlans={planner.candidatePlans}
                    activePlanIndex={planner.activePlanIndex}
                    plan={planner.activePlan}
                    citations={planner.activeCitations}
                    mapsFromCache={planner.mapsFromCache}
                    siblingSplitWarnings={planner.siblingSplitWarnings}
                    canUndo={planner.canUndo}
                    canRedo={planner.canRedo}
                    onUndo={planner.undo}
                    onRedo={planner.redo}
                    onSelectPlan={planner.setActivePlanIndex}
                    onMoveStop={planner.moveStop}
                    onOpenSeatMap={() => setIsSeatMapOpen(true)}
                    onOpenQrShare={() => setIsQrModalOpen(true)}
                  />
                )}

                {activeTab === 'maps' && (
                  <StopVerificationTab
                    config={planner.config}
                    plan={planner.activePlan}
                    mapsSnapshot={planner.mapsSnapshot}
                    mapsFromCache={planner.mapsFromCache}
                    cachedSnapshotsCount={planner.cachedSnapshotsCount}
                    citations={planner.activeCitations}
                    legOverrides={planner.legOverrides}
                    isStage1Running={planner.progress.stage1 === 'running'}
                    onRunStage1={planner.executeStage1Only}
                    onClearMapsCache={planner.clearMapsCache}
                    onSetLegOverride={planner.setLegDurationOverride}
                    onResetLegOverrides={planner.resetLegOverrides}
                  />
                )}

                {activeTab === 'notice' && (
                  <NoticeAndChecklistTab
                    config={planner.config}
                    session={planner.activeSession}
                    allSessions={planner.orderedSessions}
                    plan={planner.activePlan}
                    notice={planner.notice}
                    localRiderMap={planner.localRiderMap}
                    citations={planner.activeCitations}
                    isStage3Running={planner.progress.stage3 === 'running'}
                    onRunStage3={planner.executeStage3Notice}
                    onUpdateNoticeField={planner.updateNoticeField}
                    onOpenLocalRiderModal={() => setIsRiderModalOpen(true)}
                    onOpenSeatMap={() => setIsSeatMapOpen(true)}
                    onOpenQrShare={() => setIsQrModalOpen(true)}
                  />
                )}

                {activeTab === 'attendance' && (
                  <FieldAttendanceTab
                    config={planner.config}
                    session={planner.activeSession}
                    plan={planner.activePlan}
                    localRiderMap={planner.localRiderMap}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Modals */}
      <LocalRiderModal
        isOpen={isRiderModalOpen}
        onClose={() => setIsRiderModalOpen(false)}
        stops={planner.stops}
        localRiderMap={planner.localRiderMap}
        onUpdateStopRiders={planner.updateLocalRidersForStop}
        onBulkMergeRiders={planner.bulkMergeLocalRiders}
        onClearAll={planner.clearAllLocalRiders}
      />

      <BulkStopImportModal
        isOpen={isBulkImportOpen}
        sessionLabel={planner.activeSession.label}
        onClose={() => setIsBulkImportOpen(false)}
        onImport={planner.bulkImportStops}
      />

      {planner.activePlan && (
        <>
          <ParentQrShareModal
            isOpen={isQrModalOpen}
            onClose={() => setIsQrModalOpen(false)}
            config={planner.config}
            session={planner.activeSession}
            plan={planner.activePlan}
            notice={planner.notice}
            citations={planner.activeCitations}
          />
          <SeatMapModal
            isOpen={isSeatMapOpen}
            onClose={() => setIsSeatMapOpen(false)}
            config={planner.config}
            sessionLabel={planner.activeSession.label}
            plan={planner.activePlan}
            localRiderMap={planner.localRiderMap}
            notice={planner.notice}
            citations={planner.activeCitations}
          />
        </>
      )}
    </div>
  );
}

function TabButton({
  id,
  active,
  onClick,
  icon,
  label,
}: {
  id: string;
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-2.5 py-2.5 text-xs font-bold transition ${
        active
          ? 'bg-slate-900 text-white shadow-xs'
          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
      }`}
    >
      {icon}
      <span className="truncate">{label}</span>
    </button>
  );
}

function StagePill({
  label,
  status,
}: {
  label: string;
  status: 'idle' | 'running' | 'done' | 'cached' | 'error';
}) {
  const styles: Record<typeof status, string> = {
    idle: 'bg-slate-200/80 text-slate-600',
    running: 'bg-amber-200 text-amber-950 animate-pulse',
    done: 'bg-emerald-200 text-emerald-900',
    cached: 'bg-teal-200 text-teal-900',
    error: 'bg-rose-200 text-rose-900',
  };
  const suffix: Record<typeof status, string> = {
    idle: '',
    running: ' · 진행',
    done: ' · 완료',
    cached: ' · 캐시',
    error: ' · 오류',
  };
  return (
    <span className={`rounded-full px-2 py-0.5 ${styles[status]}`}>
      {label}
      {suffix[status]}
    </span>
  );
}
