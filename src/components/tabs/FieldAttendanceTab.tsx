import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Download,
  Lock,
  ShieldCheck,
  UserCheck,
  UserX,
} from 'lucide-react';
import {
  buildAttendanceLogsCsv,
  listDailyAttendanceRecords,
  loadDailyAttendanceRecord,
  makeAttendanceLogId,
  saveDailyAttendanceRecord,
} from '../../services/storage/attendanceDb';
import type {
  AttendanceStatus,
  BusConfig,
  BusRoutePlan,
  DailyBusAttendanceRecord,
  LocalRiderMap,
  RouteSessionState,
} from '../../types/busRoute';

interface FieldAttendanceTabProps {
  config: BusConfig;
  session: RouteSessionState;
  plan: BusRoutePlan;
  localRiderMap: LocalRiderMap;
}

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function FieldAttendanceTab({
  config,
  session,
  plan,
  localRiderMap,
}: FieldAttendanceTabProps) {
  const [date, setDate] = useState<string>(() => getTodayIsoDate());
  const [busIdx, setBusIdx] = useState(0);
  const [record, setRecord] = useState<DailyBusAttendanceRecord | null>(null);
  const [escortNote, setEscortNote] = useState('');
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const bus = plan.buses[busIdx] ?? plan.buses[0];
  const logId = bus ? makeAttendanceLogId(date, session.key, bus.busNumber) : '';

  // 날짜/세션/호차 변경 시 IndexedDB에서 일일 출석 레코드 로드
  useEffect(() => {
    if (!bus || !logId) return;
    let cancelled = false;
    (async () => {
      const saved = await loadDailyAttendanceRecord(logId);
      if (cancelled) return;
      if (saved) {
        setRecord(saved);
        setEscortNote(saved.escortNote ?? '');
      } else {
        setRecord({
          id: logId,
          date,
          sessionKey: session.key,
          sessionLabel: session.label,
          busNumber: bus.busNumber,
          busLabel: bus.busLabel,
          entries: {},
          updatedAt: new Date().toISOString(),
        });
        setEscortNote('');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bus, logId, date, session.key, session.label]);

  const flatSlots = useMemo(() => {
    if (!bus) return [];
    const list: Array<{
      slotKey: string;
      stopId: string;
      stopName: string;
      time: string;
      studentName: string;
      gradeClass: string;
      guardianPhone: string;
      needsHandoff: boolean;
    }> = [];

    for (const stop of bus.stops) {
      const riders = localRiderMap[stop.stopId] ?? [];
      const count = Math.max(riders.length, stop.riderCount);
      for (let i = 0; i < count; i++) {
        const r = riders[i];
        list.push({
          slotKey: `${stop.stopId}::${i}`,
          stopId: stop.stopId,
          stopName: stop.stopName,
          time: stop.boardingTime,
          studentName: r?.studentName || `(미등록 학생 #${i + 1})`,
          gradeClass: r?.gradeClass || '-',
          guardianPhone: r?.guardianPhone || '',
          needsHandoff: Boolean(r?.careTags?.includes('guardian_handoff')),
        });
      }
    }
    return list;
  }, [bus, localRiderMap]);

  const setSlotStatus = (
    slotKey: string,
    studentName: string,
    stopName: string,
    status: AttendanceStatus
  ) => {
    if (!record) return;
    const nowTime = new Date().toLocaleTimeString('ko-KR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const next: DailyBusAttendanceRecord = {
      ...record,
      escortNote,
      entries: {
        ...record.entries,
        [slotKey]: {
          studentName,
          stopName,
          status,
          checkedAt: status === 'pending' ? undefined : nowTime,
        },
      },
      updatedAt: new Date().toISOString(),
    };
    setRecord(next);
    void saveDailyAttendanceRecord(next);
  };

  const confirmFinalEmptyBus = () => {
    if (!record) return;
    const nowStr = new Date().toLocaleString('ko-KR');
    const next: DailyBusAttendanceRecord = {
      ...record,
      escortNote,
      finalEmptyCheckAt: nowStr,
      updatedAt: new Date().toISOString(),
    };
    setRecord(next);
    void saveDailyAttendanceRecord(next);
  };

  const handleExportLogsCsv = async () => {
    const allLogs = await listDailyAttendanceRecords();
    const target = allLogs.length > 0 ? allLogs : record ? [record] : [];
    const csv = buildAttendanceLogsCsv(target);
    const { triggerBrowserDownload } = await import(
      '../../services/export/busRouteHwpxBuilder'
    );
    const safeSchool = config.schoolName.replace(/\s+/g, '_') || '학교';
    triggerBrowserDownload(
      `\uFEFF${csv}`,
      `${safeSchool}_동승자_현장운행일지_${date}.csv`,
      'text/csv;charset=utf-8'
    );
    setExportMsg(`누적 현장 운행 일지(${target.length}건) CSV가 다운로드되었습니다.`);
  };

  const counts = useMemo(() => {
    let boarded = 0;
    let absent = 0;
    let handedOff = 0;
    for (const s of flatSlots) {
      const st = record?.entries[s.slotKey]?.status ?? 'pending';
      if (st === 'boarded') boarded++;
      else if (st === 'absent') absent++;
      else if (st === 'handed_off') handedOff++;
    }
    return {
      total: flatSlots.length,
      boarded,
      absent,
      handedOff,
      pending: flatSlots.length - boarded - absent - handedOff,
    };
  }, [flatSlots, record]);

  return (
    <div className="space-y-4" data-testid="field-attendance-tab">
      {/* 상단 제어 & 오프라인 로컬 보안 안내 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ClipboardCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              <span>동승 안전도우미 모바일 현장 출석 체크 (오프라인 PWA)</span>
            </h2>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
              <Lock className="h-3 w-3 text-emerald-700" aria-hidden="true" />
              모든 출석 기록은 기기 내 IndexedDB에만 저장되며 외부 서버로 전송되지 않습니다.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              aria-label="운행 일자 선택"
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-900"
            />
            <button
              type="button"
              onClick={handleExportLogsCsv}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>운행 일지 CSV</span>
            </button>
          </div>
        </div>

        {/* 호차 선택 & 카운터 */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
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
                {b.busLabel}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 text-xs font-bold tabular-nums">
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800">
              승차 {counts.boarded}
            </span>
            <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-blue-800">
              인계 {counts.handedOff}
            </span>
            <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-rose-800">
              결석 {counts.absent}
            </span>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-700">
              미확인 {counts.pending}/{counts.total}
            </span>
          </div>
        </div>

        {exportMsg && (
          <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800">
            ✓ {exportMsg}
          </p>
        )}
      </section>

      {/* 터치 친화적 정류장별 학생 체크 카드 */}
      <section className="space-y-2.5">
        {flatSlots.map((slot) => {
          const entry = record?.entries[slot.slotKey];
          const status: AttendanceStatus = entry?.status ?? 'pending';
          return (
            <div
              key={slot.slotKey}
              className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white p-3.5 shadow-xs transition ${
                status === 'boarded'
                  ? 'border-emerald-300 bg-emerald-50/40'
                  : status === 'handed_off'
                    ? 'border-blue-300 bg-blue-50/40'
                    : status === 'absent'
                      ? 'border-rose-200 bg-rose-50/30 opacity-80'
                      : 'border-slate-200'
              }`}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-bold tabular-nums text-white">
                    {slot.time}
                  </span>
                  <span className="text-sm font-bold text-slate-900">{slot.studentName}</span>
                  {slot.gradeClass !== '-' && (
                    <span className="text-xs font-medium text-slate-500">{slot.gradeClass}</span>
                  )}
                  {slot.needsHandoff && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                      보호자 필수인계
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>{slot.stopName}</span>
                  {slot.guardianPhone && (
                    <a
                      href={`tel:${slot.guardianPhone}`}
                      className="font-semibold tabular-nums text-blue-700 underline"
                    >
                      {slot.guardianPhone}
                    </a>
                  )}
                  {entry?.checkedAt && (
                    <span className="text-[11px] text-emerald-700">({entry.checkedAt} 체크)</span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setSlotStatus(
                      slot.slotKey,
                      slot.studentName,
                      slot.stopName,
                      status === 'boarded' ? 'pending' : 'boarded'
                    )
                  }
                  className={`inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold transition ${
                    status === 'boarded'
                      ? 'bg-emerald-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-emerald-50'
                  }`}
                >
                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>승차</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSlotStatus(
                      slot.slotKey,
                      slot.studentName,
                      slot.stopName,
                      status === 'handed_off' ? 'pending' : 'handed_off'
                    )
                  }
                  className={`inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold transition ${
                    status === 'handed_off'
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-blue-50'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>인계</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSlotStatus(
                      slot.slotKey,
                      slot.studentName,
                      slot.stopName,
                      status === 'absent' ? 'pending' : 'absent'
                    )
                  }
                  className={`inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold transition ${
                    status === 'absent'
                      ? 'bg-rose-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-rose-50'
                  }`}
                >
                  <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>결석</span>
                </button>
              </div>
            </div>
          );
        })}
      </section>

      {/* 디지털 하차확인장치 (맨 뒷좌석 잔류 인원 0명 최종 확인) */}
      <section
        className={`rounded-2xl border p-4 shadow-xs ${
          record?.finalEmptyCheckAt
            ? 'border-emerald-400 bg-emerald-50'
            : 'border-amber-300 bg-amber-50/80'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <span>디지털 하차확인장치 — 차량 맨 뒷좌석 잔류 인원 0명 확인</span>
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              {record?.finalEmptyCheckAt
                ? `최종 점검 완료 시각: ${record.finalEmptyCheckAt}`
                : '모든 학생이 하차한 뒤 맨 뒷좌석까지 육안 점검 후 아래 확인 버튼을 눌러 기록하세요.'}
            </p>
          </div>
          <button
            type="button"
            onClick={confirmFinalEmptyBus}
            data-testid="confirm-empty-bus-btn"
            className={`rounded-xl px-4 py-2.5 text-xs font-extrabold text-white shadow-xs transition ${
              record?.finalEmptyCheckAt
                ? 'bg-emerald-700 hover:bg-emerald-800'
                : 'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            {record?.finalEmptyCheckAt ? '✓ 잔류 인원 0명 확인 완료' : '잔류 인원 0명 최종 확인'}
          </button>
        </div>
      </section>
    </div>
  );
}
