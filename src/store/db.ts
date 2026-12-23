// IndexedDB persistence: worlds and their persistent building footprints/heights.

import type { WorldState } from '../sim/types';
import type { BuildingRecord } from '../map/buildingTypes';
import { validateAndMigrateWorld } from '../sim/world';
import { getCountry } from '../data/countries';

const DB_NAME = 'cellnet-sandbox';
const DB_VERSION = 1;

export interface WorldSummary {
  id: string;
  name: string;
  countryCode: string;
  countryName: string;
  companyName: string;
  companyType: string;
  simDate: number;
  cash: number;
  subscribers: number;
  updatedAt: number;
  savedAt: number;
}

export interface LoadedWorld {
  world: WorldState;
  buildings: BuildingRecord[];
}

export interface WorldExportFile {
  app: 'cellnet-sandbox';
  format: 'world-export';
  exportedAt: string;
  world: WorldState;
  buildings: BuildingRecord[];
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    try {
      if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB is not available in this browser'));
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('worlds')) db.createObjectStore('worlds', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('buildings')) db.createObjectStore('buildings', { keyPath: 'worldId' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Could not open IndexedDB'));
    } catch (e) {
      reject(e instanceof Error ? e : new Error(String(e)));
    }
  });
  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function summarize(rec: { id: string; world: WorldState; savedAt: number }): WorldSummary {
  const w = rec.world;
  const player = w.operators.find((o) => o.id === w.companyId);
  return {
    id: rec.id,
    name: w.name,
    countryCode: w.countryCode,
    countryName: getCountry(w.countryCode).name,
    companyName: player?.name ?? '—',
    companyType: player?.type ?? 'mno',
    simDate: w.date,
    cash: player?.cash ?? 0,
    subscribers: player?.subscribers ?? 0,
    updatedAt: w.updatedAt ?? rec.savedAt,
    savedAt: rec.savedAt,
  };
}

export async function listWorldSummaries(): Promise<WorldSummary[]> {
  try {
    const db = await openDb();
    const tx = db.transaction('worlds', 'readonly');
    const all = await reqToPromise(tx.objectStore('worlds').getAll() as IDBRequest<{ id: string; world: WorldState; savedAt: number }[]>);
    return all.map(summarize).sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export async function saveWorldToDb(world: WorldState, buildings: BuildingRecord[]): Promise<void> {
  const db = await openDb();
  const savedAt = Date.now();
  const snapshot = structuredClone(world);
  snapshot.updatedAt = savedAt;
  const tx = db.transaction(['worlds', 'buildings'], 'readwrite');
  tx.objectStore('worlds').put({ id: world.id, world: snapshot, savedAt });
  tx.objectStore('buildings').put({ worldId: world.id, records: buildings });
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Could not save world'));
    tx.onabort = () => reject(tx.error ?? new Error('Save aborted'));
  });
}

export async function loadWorldFromDb(id: string): Promise<LoadedWorld | null> {
  try {
    const db = await openDb();
    const tx = db.transaction(['worlds', 'buildings'], 'readonly');
    const rec = await reqToPromise(tx.objectStore('worlds').get(id) as IDBRequest<{ id: string; world: WorldState } | undefined>);
    if (!rec) return null;
    const brec = await reqToPromise(tx.objectStore('buildings').get(id) as IDBRequest<{ worldId: string; records: BuildingRecord[] } | undefined>);
    return { world: rec.world, buildings: Array.isArray(brec?.records) ? brec!.records : [] };
  } catch {
    return null;
  }
}

export async function deleteWorldFromDb(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(['worlds', 'buildings'], 'readwrite');
  tx.objectStore('worlds').delete(id);
  tx.objectStore('buildings').delete(id);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Delete failed'));
  });
}

export function getLastWorldId(): string | null {
  try {
    return localStorage.getItem('cellnet.lastWorld');
  } catch {
    return null;
  }
}

export function setLastWorldId(id: string): void {
  try {
    localStorage.setItem('cellnet.lastWorld', id);
  } catch {
    /* ignore */
  }
}

export function parseWorldImport(text: string): { ok: boolean; errors: string[]; world?: WorldState; buildings?: BuildingRecord[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    return { ok: false, errors: [`Invalid JSON: ${e instanceof Error ? e.message : String(e)}`] };
  }
  if (typeof parsed !== 'object' || parsed === null) return { ok: false, errors: ['File is not a world export'] };
  const obj = parsed as Record<string, unknown>;
  const worldRaw = obj.world ?? parsed;
  const v = validateAndMigrateWorld(worldRaw);
  if (!v.ok || !v.world) return { ok: false, errors: v.errors };
  const buildings: BuildingRecord[] = [];
  if (Array.isArray(obj.buildings)) {
    for (const b of obj.buildings as unknown[]) {
      if (typeof b !== 'object' || b === null) continue;
      const r = b as Partial<BuildingRecord>;
      if (
        typeof r.id === 'string' && typeof r.heightM === 'number' && isFinite(r.heightM) && r.heightM > 0 &&
        Array.isArray(r.ring) && r.ring.length >= 4 && typeof r.lat === 'number' && typeof r.lng === 'number' &&
        Array.isArray(r.bbox) && r.bbox.length === 4
      ) {
        buildings.push({
          id: r.id, lng: r.lng, lat: r.lat, ring: r.ring, bbox: r.bbox as [number, number, number, number],
          groundElevM: typeof r.groundElevM === 'number' ? r.groundElevM : 0,
          groundElevSource: r.groundElevSource === 'terrarium' ? 'terrarium' : 'unknown',
          heightM: Math.min(400, r.heightM),
          heightSource: ['osm-height', 'osm-levels', 'type-estimate', 'procedural', 'manual'].includes(String(r.heightSource)) ? (r.heightSource as BuildingRecord['heightSource']) : 'procedural',
          levels: typeof r.levels === 'number' ? r.levels : undefined,
          type: typeof r.type === 'string' ? r.type : 'yes',
          roof: typeof r.roof === 'string' ? r.roof : undefined,
          updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : Date.now(),
        });
      }
    }
  }
  return { ok: true, errors: [], world: v.world, buildings };
}
