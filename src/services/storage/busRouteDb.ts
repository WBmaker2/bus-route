import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { BusConfig, LocalRiderMap, MapsSnapshot, StopInput } from '../../types/busRoute';

const DB_NAME = 'bus-route-planner-db';
const DB_VERSION = 1;

interface SavedRoutePreset {
  id: string;
  name: string;
  savedAt: string;
  config: BusConfig;
  stops: StopInput[];
}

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
const DRAFT_STATE_STORAGE = 'bus_route_workspace_draft_v1';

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

/**
 * 정류장 목록과 학교 위치 기반 Maps 스냅샷 캐시 키 생성
 * (차량 대수·도착 시각·혼잡 계수 변경 시에도 캐시가 유지되어 무료 Maps 한도를 보호)
 */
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
  return db.getAll('savedPresets');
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
    // ignore storage quota / privacy mode errors
  }
}

export function loadWorkspaceDraft(): { config: BusConfig; stops: StopInput[] } | null {
  try {
    const raw = localStorage.getItem(DRAFT_STATE_STORAGE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { config?: BusConfig; stops?: StopInput[] };
    if (!parsed.config || !Array.isArray(parsed.stops)) return null;
    return { config: parsed.config, stops: parsed.stops };
  } catch {
    return null;
  }
}

export function saveWorkspaceDraft(config: BusConfig, stops: StopInput[]): void {
  try {
    localStorage.setItem(DRAFT_STATE_STORAGE, JSON.stringify({ config, stops }));
  } catch {
    // ignore
  }
}
