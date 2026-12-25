import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import Papa from 'papaparse';
import type {
  BusConfig,
  LocalRiderMap,
  MapsSnapshot,
  PersistedSessionMeta,
  RouteSessionKey,
  SavedRoutePreset,
  StopInput,
  WorkspaceBackupPayload,
} from '../../types/busRoute';

const DB_NAME = 'bus-route-planner-db';
const DB_VERSION = 1;

interface BusRouteDBSchema extends DBSchema {
  mapsSnapshots: {
    key: string;
    value: MapsSnapshot;
  };
  localRiders: {
    key: string;
    value: {
      scopeKey: string;
      updatedAt: string;
      riders: LocalRiderMap;
    };
  };
  savedPresets: {
    key: string;
    value: SavedRoutePreset;
  };
}

const API_KEY_STORAGE = 'bus_route_gemini_api_key';
const DRAFT_STATE_V1_STORAGE = 'bus_route_workspace_draft_v1';
const DRAFT_STATE_V2_STORAGE = 'bus_route_workspace_draft_v2';

let dbPromise: Promise<IDBPDatabase<BusRouteDBSchema>> | null = null;

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

async function getDb(): Promise<IDBPDatabase<BusRouteDBSchema> | null> {
  if (!isIndexedDbAvailable()) return null;
  if (!dbPromise) {
    dbPromise = openDB<BusRouteDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('mapsSnapshots')) {
          db.createObjectStore('mapsSnapshots', { keyPath: 'cacheKey' });
        }
        if (!db.objectStoreNames.contains('localRiders')) {
          db.createObjectStore('localRiders', { keyPath: 'scopeKey' });
        }
        if (!db.objectStoreNames.contains('savedPresets')) {
          db.createObjectStore('savedPresets', { keyPath: 'id' });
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

export function buildMapsCacheKey(config: BusConfig, stops: StopInput[]): string {
  const coordsPart = config.schoolCoords
    ? `${config.schoolCoords.lat.toFixed(4)},${config.schoolCoords.lng.toFixed(4)}`
    : 'nocoords';
  const stopsPart = stops
    .map((s) => `${s.id}:${(s.nameEn || s.name).trim().toLowerCase()}`)
    .sort()
    .join('|');
  return `${config.schoolNameEn.trim().toLowerCase()}::${coordsPart}::${stopsPart}`;
}

export async function getCachedMapsSnapshot(cacheKey: string): Promise<MapsSnapshot | null> {
  const db = await getDb();
  if (!db) return null;
  const item = await db.get('mapsSnapshots', cacheKey);
  return item ?? null;
}

export async function saveMapsSnapshot(snapshot: MapsSnapshot): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.put('mapsSnapshots', snapshot);
}

export async function clearMapsSnapshots(): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.clear('mapsSnapshots');
}

export async function listMapsSnapshots(): Promise<MapsSnapshot[]> {
  const db = await getDb();
  if (!db) return [];
  return db.getAll('mapsSnapshots');
}

export async function loadLocalRiderMap(scopeKey = 'default'): Promise<LocalRiderMap> {
  const db = await getDb();
  if (!db) return {};
  const record = await db.get('localRiders', scopeKey);
  return record?.riders ?? {};
}

export async function saveLocalRiderMap(
  riders: LocalRiderMap,
  scopeKey = 'default'
): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.put('localRiders', {
    scopeKey,
    updatedAt: new Date().toISOString(),
    riders,
  });
}

export async function saveUserPreset(preset: SavedRoutePreset): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.put('savedPresets', preset);
}

export async function listUserPresets(): Promise<SavedRoutePreset[]> {
  const db = await getDb();
  if (!db) return [];
  const all = await db.getAll('savedPresets');
  return all.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function deleteUserPreset(id: string): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete('savedPresets', id);
}

export function loadSavedApiKey(): string {
  try {
    return localStorage.getItem(API_KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

export function saveApiKey(apiKey: string): void {
  try {
    const trimmed = apiKey.trim();
    if (trimmed) {
      localStorage.setItem(API_KEY_STORAGE, trimmed);
    } else {
      localStorage.removeItem(API_KEY_STORAGE);
    }
  } catch {
    // ignore storage quota errors
  }
}

export type PersistedSessionDraft = PersistedSessionMeta;

export interface WorkspaceDraftV2 {
  config: BusConfig;
  sessions: Record<RouteSessionKey, PersistedSessionDraft>;
  sessionOrder?: RouteSessionKey[];
}

function normalizeSessionRecord(
  sessions: Record<RouteSessionKey, Partial<PersistedSessionDraft>>
): Record<RouteSessionKey, PersistedSessionDraft> {
  const out: Record<RouteSessionKey, PersistedSessionDraft> = {};
  for (const [k, v] of Object.entries(sessions)) {
    if (!v || !Array.isArray(v.stops)) continue;
    out[k] = {
      key: v.key || k,
      label: v.label || k,
      daysLabel: v.daysLabel || '월~금',
      direction: v.direction ?? (k === 'commute' ? 'to_school' : 'from_school'),
      anchorTime: v.anchorTime || (k === 'commute' ? '08:30' : '14:00'),
      stops: v.stops,
      legOverrides: v.legOverrides ?? {},
    };
  }
  return out;
}

export function loadWorkspaceDraftV2(): WorkspaceDraftV2 | null {
  try {
    const rawV2 = localStorage.getItem(DRAFT_STATE_V2_STORAGE);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<WorkspaceDraftV2>;
      if (parsed.config && parsed.sessions?.commute) {
        const normalized = normalizeSessionRecord(parsed.sessions);
        return {
          config: parsed.config,
          sessions: normalized,
          sessionOrder:
            parsed.sessionOrder?.filter((k) => Boolean(normalized[k])) ??
            Object.keys(normalized),
        };
      }
    }

    const rawV1 = localStorage.getItem(DRAFT_STATE_V1_STORAGE);
    if (rawV1) {
      const parsedV1 = JSON.parse(rawV1) as { config?: BusConfig; stops?: StopInput[] };
      if (parsedV1.config && Array.isArray(parsedV1.stops)) {
        const sessions = buildDefaultSessionsFromCommute(parsedV1.config, parsedV1.stops);
        return {
          config: parsedV1.config,
          sessions,
          sessionOrder: Object.keys(sessions),
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function saveWorkspaceDraftV2(draft: WorkspaceDraftV2): void {
  try {
    localStorage.setItem(DRAFT_STATE_V2_STORAGE, JSON.stringify(draft));
  } catch {
    // ignore
  }
}

export function buildDefaultSessionsFromCommute(
  config: BusConfig,
  commuteStops: StopInput[]
): Record<RouteSessionKey, PersistedSessionDraft> {
  const reversedForDismissal1: StopInput[] = [...commuteStops]
    .reverse()
    .map((s) => ({
      ...s,
      riderCount: Math.max(1, Math.round(s.riderCount * 0.55)),
    }));
  const reversedForDismissal2: StopInput[] = [...commuteStops]
    .reverse()
    .map((s) => ({
      ...s,
      riderCount: Math.max(1, s.riderCount - Math.max(1, Math.round(s.riderCount * 0.55))),
    }));

  return {
    commute: {
      key: 'commute',
      label: '등교',
      daysLabel: '월~금',
      direction: 'to_school',
      anchorTime: config.targetArrivalTime || '08:30',
      stops: commuteStops,
      legOverrides: {},
    },
    dismissal1: {
      key: 'dismissal1',
      label: '하교 1차 (저학년)',
      daysLabel: '월~금',
      direction: 'from_school',
      anchorTime: '13:40',
      stops: reversedForDismissal1,
      legOverrides: {},
    },
    dismissal2: {
      key: 'dismissal2',
      label: '하교 2차 (고학년/방과후)',
      daysLabel: '월~금',
      direction: 'from_school',
      anchorTime: '15:20',
      stops: reversedForDismissal2,
      legOverrides: {},
    },
  };
}

export function buildWorkspaceBackupJson(params: {
  config: BusConfig;
  sessions: Record<RouteSessionKey, PersistedSessionDraft>;
  sessionOrder: RouteSessionKey[];
  localRiderMap: LocalRiderMap;
  includeLocalRiders: boolean;
}): string {
  const payload: WorkspaceBackupPayload = {
    version: 3,
    exportedAt: new Date().toISOString(),
    includesLocalRiders: params.includeLocalRiders,
    config: params.config,
    sessions: params.sessions,
    sessionOrder: params.sessionOrder,
    ...(params.includeLocalRiders ? { localRiderMap: params.localRiderMap } : {}),
  };
  return JSON.stringify(payload, null, 2);
}

export function parseWorkspaceBackupJson(rawJson: string): WorkspaceBackupPayload {
  const parsed = JSON.parse(rawJson) as Partial<WorkspaceBackupPayload>;
  if ((parsed.version !== 2 && parsed.version !== 3) || !parsed.config || !parsed.sessions?.commute) {
    throw new Error('올바른 BusRoute 백업 JSON 파일(v2/v3)이 아닙니다.');
  }
  const normalized = normalizeSessionRecord(parsed.sessions);
  return {
    version: 3,
    exportedAt: parsed.exportedAt ?? new Date().toISOString(),
    includesLocalRiders: Boolean(parsed.includesLocalRiders),
    config: parsed.config,
    sessions: normalized,
    sessionOrder:
      parsed.sessionOrder?.filter((k) => Boolean(normalized[k])) ?? Object.keys(normalized),
    localRiderMap: parsed.localRiderMap,
  };
}

export function parseBulkStopsFromText(rawText: string): StopInput[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  const delimiter = trimmed.includes('\t') ? '\t' : ',';
  const parsed = Papa.parse<string[]>(trimmed, {
    delimiter,
    skipEmptyLines: true,
  });

  const rows = parsed.data;
  if (rows.length === 0) return [];

  const firstRowJoined = rows[0].join(' ').toLowerCase();
  const hasHeader =
    firstRowJoined.includes('정류장') ||
    firstRowJoined.includes('인원') ||
    firstRowJoined.includes('stop') ||
    firstRowJoined.includes('rider');

  const dataRows = hasHeader ? rows.slice(1) : rows;
  const baseTs = Date.now();
  const stops: StopInput[] = [];

  dataRows.forEach((cols, idx) => {
    const clean = cols.map((c) => String(c ?? '').trim());
    const name = clean[0];
    if (!name) return;

    const col1Num = Number(clean[1]?.replace(/[^\d]/g, ''));
    const col2Num = Number(clean[2]?.replace(/[^\d]/g, ''));
    const col3Num = Number(clean[3]?.replace(/[^\d]/g, ''));

    let riderCount = 8;
    let estimatedMinutesToSchool = 12;
    let areaHint = '주요 정류장';
    let boardingNote = '안전 대기선 정차';
    let nameEn = name;

    if (clean[1] && Number.isFinite(col1Num) && col1Num > 0 && /^\d+\s*명?$/.test(clean[1])) {
      riderCount = Math.min(45, col1Num);
      if (Number.isFinite(col2Num) && col2Num >= 2 && col2Num <= 90) {
        estimatedMinutesToSchool = col2Num;
      }
      if (clean[3]) areaHint = clean[3];
      if (clean[4]) boardingNote = clean[4];
      if (clean[5]) nameEn = clean[5];
    } else {
      if (clean[1]) areaHint = clean[1];
      if (Number.isFinite(col2Num) && col2Num > 0) riderCount = Math.min(45, col2Num);
      if (Number.isFinite(col3Num) && col3Num >= 2 && col3Num <= 90) {
        estimatedMinutesToSchool = col3Num;
      }
      if (clean[4]) boardingNote = clean[4];
    }

    stops.push({
      id: `bulk-stop-${baseTs}-${idx + 1}`,
      name,
      nameEn,
      areaHint,
      areaHintEn: areaHint,
      riderCount,
      estimatedMinutesToSchool,
      legMinutesFromPrev: 5,
      boardingNote,
    });
  });

  return stops;
}
