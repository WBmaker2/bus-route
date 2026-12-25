import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import Papa from 'papaparse';
import type { DailyBusAttendanceRecord } from '../../types/busRoute';

const ATTENDANCE_DB_NAME = 'bus-route-attendance-db';
const ATTENDANCE_DB_VERSION = 1;

interface AttendanceDBSchema extends DBSchema {
  dailyLogs: {
    key: string;
    value: DailyBusAttendanceRecord;
  };
}

let dbPromise: Promise<IDBPDatabase<AttendanceDBSchema>> | null = null;

async function getDb(): Promise<IDBPDatabase<AttendanceDBSchema> | null> {
  if (typeof indexedDB === 'undefined') return null;
  if (!dbPromise) {
    dbPromise = openDB<AttendanceDBSchema>(ATTENDANCE_DB_NAME, ATTENDANCE_DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('dailyLogs')) {
          db.createObjectStore('dailyLogs', { keyPath: 'id' });
        }
      },
    });
  }
  try {
    return await dbPromise;
  } catch {
    return null;
  }
}

export function makeAttendanceLogId(
  date: string,
  sessionKey: string,
  busNumber: number
): string {
  return `${date}__${sessionKey}__bus${busNumber}`;
}

export async function loadDailyAttendanceRecord(
  id: string
): Promise<DailyBusAttendanceRecord | null> {
  const db = await getDb();
  if (!db) return null;
  return (await db.get('dailyLogs', id)) ?? null;
}

export async function saveDailyAttendanceRecord(
  record: DailyBusAttendanceRecord
): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.put('dailyLogs', record);
}

export async function listDailyAttendanceRecords(): Promise<DailyBusAttendanceRecord[]> {
  const db = await getDb();
  if (!db) return [];
  const all = await db.getAll('dailyLogs');
  return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

const STATUS_KO: Record<string, string> = {
  pending: '미확인',
  boarded: '승차완료',
  absent: '결석/미탑승',
  handed_off: '보호자인계완료',
};

/**
 * 일일/누적 현장 출석 운행 일지를 CSV 문자열로 변환 (브라우저 로컬 전용)
 */
export function buildAttendanceLogsCsv(records: DailyBusAttendanceRecord[]): string {
  const rows: Array<Record<string, string>> = [];

  for (const rec of records) {
    for (const entry of Object.values(rec.entries)) {
      rows.push({
        운행일자: rec.date,
        차수: rec.sessionLabel,
        호차: rec.busLabel,
        정류장명: entry.stopName,
        학생성명: entry.studentName,
        출석상태: STATUS_KO[entry.status] ?? entry.status,
        체크시각: entry.checkedAt || '',
        하차확인장치완료: rec.finalEmptyCheckAt || '미확인',
        비고: rec.escortNote || '',
      });
    }
  }

  return Papa.unparse(rows, { newline: '\r\n' });
}
