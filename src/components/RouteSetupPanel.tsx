import { useState } from 'react';
import {
  Bus,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Clock,
  Copy,
  Gauge,
  Lock,
  MapPin,
  Plus,
  ShieldAlert,
  Trash2,
  Users,
} from 'lucide-react';
import {
  getEffectiveCapacity,
  resolveBusVehicles,
} from '../services/verifier/routeVerifier';
import type {
  BusConfig,
  BusVehicleSpec,
  OperationMode,
  RouteSessionState,
  StopInput,
  WeatherAlertMode,
} from '../types/busRoute';

interface RouteSetupPanelProps {
  config: BusConfig;
  activeSession: RouteSessionState;
  stops: StopInput[];
  totalLocalRidersCount: number;
  onUpdateConfig: (patch: Partial<BusConfig>) => void;
  onSetWeatherAlert: (mode: WeatherAlertMode) => void;
  onUpdateVehicleSpec: (busNumber: number, patch: Partial<BusVehicleSpec>) => void;
  onCloneCommuteToSession: () => void;
  onAddStop: (stop: Omit<StopInput, 'id'>) => void;
  onUpdateStop: (stopId: string, patch: Partial<StopInput>) => void;
  onRemoveStop: (stopId: string) => void;
  onOpenLocalRiderModal: () => void;
  onOpenBulkImportModal: () => void;
}

const MODE_OPTIONS: Array<{ value: OperationMode; label: string }> = [
  { value: 'commute', label: '등교 통학버스' },
  { value: 'afterschool', label: '방과후·늘봄' },
  { value: 'fieldtrip', label: '체험학습' },
];

export function RouteSetupPanel({
  config,
  activeSession,
  stops,
  totalLocalRidersCount,
  onUpdateConfig,
  onSetWeatherAlert,
  onUpdateVehicleSpec,
  onCloneCommuteToSession,
  onAddStop,
  onUpdateStop,
  onRemoveStop,
  onOpenLocalRiderModal,
  onOpenBulkImportModal,
}: RouteSetupPanelProps) {
  const [newStopName, setNewStopName] = useState('');
  const [newStopNameEn, setNewStopNameEn] = useState('');
  const [newStopArea, setNewStopArea] = useState('');
  const [newStopRiders, setNewStopRiders] = useState(8);
  const [newStopMinutes, setNewStopMinutes] = useState(12);
  const [showFleetEditor, setShowFleetEditor] = useState(false);

  const vehicles = resolveBusVehicles(config);
  const totalEffectiveCap = vehicles.reduce(
    (sum, v) => sum + getEffectiveCapacity(v),
    0
  );
  const totalRiders = stops.reduce((sum, s) => sum + s.riderCount, 0);
  const capacityShortfall = totalRiders > totalEffectiveCap;
  const isDismissal = activeSession.direction === 'from_school';

  const handleAddStop = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStopName.trim()) return;
    onAddStop({
      name: newStopName.trim(),
      nameEn: newStopNameEn.trim() || newStopName.trim(),
      areaHint: newStopArea.trim() || '주요 정류장',
      areaHintEn: newStopArea.trim() || 'Bus Stop',
      riderCount: Math.max(1, Number(newStopRiders) || 1),
      estimatedMinutesToSchool: Math.max(2, Number(newStopMinutes) || 10),
      legMinutesFromPrev: 5,
      boardingNote: '안전 대기선 정차',
    });
    setNewStopName('');
    setNewStopNameEn('');
    setNewStopArea('');
    setNewStopRiders(8);
    setNewStopMinutes(12);
  };

  return (
    <aside className="no-print flex flex-col gap-4" aria-label="노선 및 차량 조건 설정">
      {/* 1. 학교 및 차량 조건 카드 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Bus className="h-4 w-4 text-amber-600" aria-hidden="true" />
            <span>학교 위치 · 차량 배차 조건</span>
          </h2>
          <div className="flex gap-1">
            {MODE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onUpdateConfig({ operationMode: opt.value })}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                  config.operationMode === opt.value
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <label className="col-span-1 flex flex-col gap-1">
            <span className="font-semibold text-slate-600">학교(목적지)명</span>
            <input
              type="text"
              value={config.schoolName}
              onChange={(e) => onUpdateConfig({ schoolName: e.target.value })}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </label>
          <label className="col-span-1 flex flex-col gap-1">
            <span className="font-semibold text-slate-600">영문명 (Maps 질의용)</span>
            <input
              type="text"
              value={config.schoolNameEn}
              onChange={(e) => onUpdateConfig({ schoolNameEn: e.target.value })}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </label>
          <label className="col-span-1 flex flex-col gap-1">
            <span className="font-semibold text-slate-600">학교 위도 (Lat)</span>
            <input
              type="number"
              step="0.0001"
              value={config.schoolCoords?.lat ?? ''}
              onChange={(e) => {
                const lat = parseFloat(e.target.value);
                onUpdateConfig({
                  schoolCoords: Number.isFinite(lat)
                    ? { lat, lng: config.schoolCoords?.lng ?? 127.0 }
                    : null,
                });
              }}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </label>
          <label className="col-span-1 flex flex-col gap-1">
            <span className="font-semibold text-slate-600">학교 경도 (Lng)</span>
            <input
              type="number"
              step="0.0001"
              value={config.schoolCoords?.lng ?? ''}
              onChange={(e) => {
                const lng = parseFloat(e.target.value);
                onUpdateConfig({
                  schoolCoords: Number.isFinite(lng)
                    ? { lat: config.schoolCoords?.lat ?? 37.5, lng }
                    : null,
                });
              }}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </label>
        </div>

        {/* 차량 수 / 기본 총정원 / 동승자 좌석 / 이종 차량 편집 아코디언 */}
        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600">차량 대수</span>
              <input
                type="number"
                min={1}
                max={15}
                value={config.busCount}
                onChange={(e) =>
                  onUpdateConfig({ busCount: Math.max(1, Number(e.target.value) || 1) })
                }
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-center font-bold tabular-nums text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600">기본 총정원</span>
              <input
                type="number"
                min={12}
                max={60}
                value={config.seatCapacity}
                onChange={(e) =>
                  onUpdateConfig({
                    seatCapacity: Math.max(12, Number(e.target.value) || 45),
                  })
                }
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-center font-bold tabular-nums text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-600">동승자 좌석</span>
              <input
                type="number"
                min={0}
                max={5}
                value={config.escortSeats}
                onChange={(e) =>
                  onUpdateConfig({
                    escortSeats: Math.max(0, Math.min(5, Number(e.target.value) || 0)),
                  })
                }
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-center font-bold tabular-nums text-slate-900"
              />
            </label>
          </div>

          <div className="mt-2.5 flex items-center justify-between border-t border-slate-200 pt-2 text-[11px]">
            <span className="text-slate-600">
              전체 <strong>실정원</strong> 합계 ({vehicles.length}대):
            </span>
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-bold tabular-nums text-amber-900">
              총 {totalEffectiveCap}석
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowFleetEditor((v) => !v)}
            data-testid="toggle-fleet-editor-btn"
            className="mt-2 flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
          >
            <span>호차별 이종 정원 (45/35/25인승) · 차량번호·기사/도우미 설정</span>
            {showFleetEditor ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          {showFleetEditor && (
            <div className="mt-2 space-y-2 border-t border-slate-200 pt-2">
              <p className="text-[10px] text-emerald-700">
                ※ 차량번호·운전원·동승자 성명은 브라우저 로컬 전용이며 API로 전송되지 않습니다.
              </p>
              {vehicles.map((v) => (
                <div
                  key={v.busNumber}
                  className="rounded-lg border border-slate-200 bg-white p-2 text-[11px]"
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={v.label}
                      aria-label={`${v.busNumber}호차 표시 이름`}
                      onChange={(e) =>
                        onUpdateVehicleSpec(v.busNumber, { label: e.target.value })
                      }
                      className="w-28 rounded border border-slate-200 px-1.5 py-0.5 font-bold text-slate-900"
                    />
                    <div className="flex items-center gap-1.5">
                      <label className="flex items-center gap-1">
                        <span className="text-slate-500">정원</span>
                        <input
                          type="number"
                          min={12}
                          max={60}
                          value={v.seatCapacity}
                          aria-label={`${v.busNumber}호차 총정원`}
                          onChange={(e) =>
                            onUpdateVehicleSpec(v.busNumber, {
                              seatCapacity: Math.max(12, Number(e.target.value) || 25),
                            })
                          }
                          className="w-12 rounded border border-slate-300 px-1 py-0.5 text-center font-bold tabular-nums"
                        />
                      </label>
                      <label className="flex items-center gap-1">
                        <span className="text-slate-500">동승</span>
                        <input
                          type="number"
                          min={0}
                          max={5}
                          value={v.escortSeats}
                          aria-label={`${v.busNumber}호차 동승자석`}
                          onChange={(e) =>
                            onUpdateVehicleSpec(v.busNumber, {
                              escortSeats: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-10 rounded border border-slate-300 px-1 py-0.5 text-center font-bold tabular-nums"
                        />
                      </label>
                      <span className="rounded bg-amber-50 px-1.5 py-0.5 font-bold tabular-nums text-amber-800">
                        실{getEffectiveCapacity(v)}석
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <input
                      type="text"
                      placeholder="차량번호 (예: 72어1234)"
                      value={v.plateNumber ?? ''}
                      onChange={(e) =>
                        onUpdateVehicleSpec(v.busNumber, { plateNumber: e.target.value })
                      }
                      className="rounded border border-slate-200 px-1.5 py-1 text-[11px]"
                    />
                    <input
                      type="text"
                      placeholder="운전원 성명"
                      value={v.driverName ?? ''}
                      onChange={(e) =>
                        onUpdateVehicleSpec(v.busNumber, { driverName: e.target.value })
                      }
                      className="rounded border border-slate-200 px-1.5 py-1 text-[11px]"
                    />
                    <input
                      type="text"
                      placeholder="동승도우미 성명"
                      value={v.escortName ?? ''}
                      onChange={(e) =>
                        onUpdateVehicleSpec(v.busNumber, { escortName: e.target.value })
                      }
                      className="rounded border border-slate-200 px-1.5 py-1 text-[11px]"
                    />
                    <select
                      aria-label={`${v.busNumber}호차 회전 구분`}
                      value={v.tripRound ?? 1}
                      onChange={(e) =>
                        onUpdateVehicleSpec(v.busNumber, {
                          tripRound: Number(e.target.value) as 1 | 2,
                        })
                      }
                      className="rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px] font-semibold text-slate-700"
                    >
                      <option value={1}>1회전 운행</option>
                      <option value={2}>2회전(다회전)</option>
                    </select>
                    <input
                      type="date"
                      title="안전교육 이수일 (법정 점검표용)"
                      value={v.safetyEducationDate ?? ''}
                      onChange={(e) =>
                        onUpdateVehicleSpec(v.busNumber, {
                          safetyEducationDate: e.target.value,
                        })
                      }
                      className="col-span-2 rounded border border-slate-200 px-1.5 py-1 text-[11px] text-slate-600"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 기준 시각 (등교: 목표 도착 / 하교: 학교 출발) + 승차 대기 + 경고 기준 */}
        <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
          <label className="flex flex-col gap-1">
            <span className="flex items-center gap-1 font-semibold text-slate-600">
              <Clock className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
              {isDismissal ? '학교 출발' : '목표 도착'}
            </span>
            <input
              type="time"
              value={config.targetArrivalTime}
              onChange={(e) => onUpdateConfig({ targetArrivalTime: e.target.value })}
              className="rounded-lg border border-slate-300 px-2 py-1.5 font-semibold tabular-nums text-slate-900"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-slate-600">
              {isDismissal ? '하차 대기(분)' : '승차 대기(분)'}
            </span>
            <input
              type="number"
              min={0}
              max={10}
              value={config.dwellMinutesPerStop}
              onChange={(e) =>
                onUpdateConfig({
                  dwellMinutesPerStop: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="rounded-lg border border-slate-300 px-2 py-1.5 text-center font-semibold tabular-nums text-slate-900"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-slate-600">경고 기준(분)</span>
            <input
              type="number"
              min={20}
              max={90}
              value={config.maxRideMinutes}
              onChange={(e) =>
                onUpdateConfig({
                  maxRideMinutes: Math.max(20, Number(e.target.value) || 45),
                })
              }
              className="rounded-lg border border-slate-300 px-2 py-1.5 text-center font-semibold tabular-nums text-slate-900"
            />
          </label>
        </div>

        {/* 도로 혼잡 계수 슬라이더 */}
        <div className="mt-3 rounded-xl border border-blue-100 bg-blue-50/70 p-3">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <label
              htmlFor="traffic-factor-slider"
              className="flex items-center gap-1.5 font-bold text-blue-950"
            >
              <Gauge className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
              <span>도로 혼잡 계수 ({activeSession.label})</span>
            </label>
            <span
              className="rounded-md bg-blue-600 px-2 py-0.5 font-bold tabular-nums text-white"
              data-testid="traffic-factor-value"
            >
              {config.trafficFactor.toFixed(1)}x
            </span>
          </div>
          <input
            id="traffic-factor-slider"
            type="range"
            min={1.0}
            max={1.5}
            step={0.1}
            value={config.trafficFactor}
            onChange={(e) =>
              onUpdateConfig({ trafficFactor: parseFloat(e.target.value) })
            }
            className="w-full accent-blue-600"
          />
          <div className="mt-1 flex justify-between text-[10px] font-medium text-blue-800/80">
            <span>1.0x 원활</span>
            <span>1.2x 보통 혼잡</span>
            <span>1.5x 우천·정체</span>
          </div>
          {/* 기상특보 1클릭 비상 시나리오 토글 */}
          <div className="mt-2.5 flex items-center gap-1 border-t border-blue-200/70 pt-2">
            {(
              [
                { id: 'normal', label: '☀ 정상' },
                { id: 'rain', label: '🌧 우천 (1.2x)' },
                { id: 'heavy_snow', label: '❄ 폭설·결빙 (1.4x)' },
              ] as Array<{ id: WeatherAlertMode; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`weather-btn-${opt.id}`}
                onClick={() => onSetWeatherAlert(opt.id)}
                className={`flex-1 rounded-lg px-1.5 py-1 text-[10px] font-bold transition ${
                  (config.weatherAlert ?? 'normal') === opt.id
                    ? opt.id === 'heavy_snow'
                      ? 'bg-rose-600 text-white'
                      : opt.id === 'rain'
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 hover:bg-blue-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* 비상 연락처 (로컬 출력 전용) */}
        <label className="mt-3 flex flex-col gap-1 text-xs">
          <span className="font-semibold text-slate-600">
            학교 비상연락처 (안내문·체크리스트 로컬 표기용)
          </span>
          <input
            type="text"
            value={config.emergencyContact}
            onChange={(e) => onUpdateConfig({ emergencyContact: e.target.value })}
            placeholder="예: 031-000-1234 (학교 행정실)"
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-slate-900 focus:border-blue-500 focus:outline-none"
          />
        </label>
      </section>

      {/* 2. 로컬 실명 탑승자 명단 (Zero-PII) */}
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
              <Lock className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              <span>로컬 탑승자 실명 명단 (선택)</span>
            </h2>
            <p className="mt-0.5 text-[11px] text-emerald-800/90">
              API 전송 0건 · 체크리스트 출력 시에만 브라우저에서 결합
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenLocalRiderModal}
            className="shrink-0 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800"
          >
            명단 관리 ({totalLocalRidersCount}명)
          </button>
        </div>
      </section>

      {/* 3. 정류장 목록 & 인원수 입력 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <MapPin className="h-4 w-4 text-blue-600" aria-hidden="true" />
            <span>[{activeSession.label}] 정류장 &amp; 인원</span>
          </h2>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
              capacityShortfall
                ? 'bg-rose-100 text-rose-800'
                : 'bg-slate-100 text-slate-700'
            }`}
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            {totalRiders}명 / {stops.length}곳
          </span>
        </div>

        {/* 일괄 붙여넣기 & 등교 역순 복제 툴바 */}
        <div className="mb-3 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={onOpenBulkImportModal}
            data-testid="open-bulk-import-btn"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1.5 text-[11px] font-bold text-blue-800 hover:bg-blue-100"
          >
            <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
            <span>엑셀/CSV 붙여넣기</span>
          </button>
          {isDismissal && (
            <button
              type="button"
              onClick={onCloneCommuteToSession}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              title="등교 세션의 정류장 목록을 역순으로 복제합니다"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>등교 역순 복제</span>
            </button>
          )}
        </div>

        {capacityShortfall && (
          <div className="mb-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
            <span>
              총 탑승 인원({totalRiders}명)이 전체 실정원({totalEffectiveCap}석)을{' '}
              <strong>{totalRiders - totalEffectiveCap}명 초과</strong>합니다. 차량 대수 또는 호차별 정원을 조정하세요.
            </span>
          </div>
        )}

        {/* 정류장 리스트 */}
        <div className="max-h-[320px] space-y-2 overflow-y-auto pr-1">
          {stops.map((stop, index) => (
            <div
              key={stop.id}
              className="group rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs transition hover:border-slate-300 hover:bg-white"
            >
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-200 text-[11px] font-bold tabular-nums text-slate-700">
                  {index + 1}
                </span>
                <input
                  type="text"
                  value={stop.name}
                  onChange={(e) => onUpdateStop(stop.id, { name: e.target.value })}
                  aria-label={`${index + 1}번 정류장명`}
                  className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 py-0.5 font-semibold text-slate-900 focus:border-blue-400 focus:bg-white focus:outline-none"
                />
                <div className="flex shrink-0 items-center gap-1">
                  <input
                    type="number"
                    min={1}
                    max={45}
                    value={stop.riderCount}
                    onChange={(e) =>
                      onUpdateStop(stop.id, {
                        riderCount: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    aria-label={`${stop.name} 탑승 인원수`}
                    className="w-12 rounded-md border border-slate-300 bg-white px-1.5 py-0.5 text-center font-bold tabular-nums text-slate-900"
                  />
                  <span className="text-[11px] text-slate-500">명</span>
                  <button
                    type="button"
                    onClick={() => onRemoveStop(stop.id)}
                    aria-label={`${stop.name} 삭제`}
                    className="ml-1 rounded p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2 pl-7 text-[11px] text-slate-500">
                <span className="truncate">{stop.areaHint}</span>
                <span className="shrink-0 tabular-nums text-slate-600">
                  학교 ↔ 약 {stop.estimatedMinutesToSchool}분
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* 정류장 개별 추가 폼 */}
        <form
          onSubmit={handleAddStop}
          className="mt-3 space-y-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3 text-xs"
        >
          <div className="font-semibold text-slate-700">새 정류장 추가</div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="정류장명 (예: 중앙아파트 정문) *"
              value={newStopName}
              onChange={(e) => setNewStopName(e.target.value)}
              className="col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
            />
            <input
              type="text"
              placeholder="영문명 (선택)"
              value={newStopNameEn}
              onChange={(e) => setNewStopNameEn(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
            />
            <input
              type="text"
              placeholder="위치 참고 (예: 정문 앞)"
              value={newStopArea}
              onChange={(e) => setNewStopArea(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
            />
            <label className="flex items-center justify-between gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1">
              <span className="text-slate-500">탑승 인원</span>
              <input
                type="number"
                min={1}
                max={45}
                value={newStopRiders}
                onChange={(e) => setNewStopRiders(Number(e.target.value))}
                className="w-12 text-right font-bold tabular-nums text-slate-900 focus:outline-none"
              />
            </label>
            <label className="flex items-center justify-between gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1">
              <span className="text-slate-500">학교(분)</span>
              <input
                type="number"
                min={2}
                max={60}
                value={newStopMinutes}
                onChange={(e) => setNewStopMinutes(Number(e.target.value))}
                className="w-12 text-right font-bold tabular-nums text-slate-900 focus:outline-none"
              />
            </label>
          </div>
          <button
            type="submit"
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 font-semibold text-white transition hover:bg-slate-900"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>정류장 추가</span>
          </button>
        </form>
      </section>
    </aside>
  );
}
