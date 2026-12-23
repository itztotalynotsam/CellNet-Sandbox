// Real-world terrain elevation service.
//
// Primary source: AWS Open Data "Terrain Tiles" (Mapzen terrarium encoding, derived from
// SRTM / GMTED / ETOPO and other open elevation datasets), served as PNG tiles:
//   https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png
// Encoding: height_m = (R * 256 + G + B / 256) - 32768.
// The same tile set is used by the Cesium terrain provider and by the radio propagation
// engine, so the rendered 3D terrain and the radio calculations agree.
//
// FALLBACK (documented, never silent): if a tile cannot be loaded (offline, blocked,
// provider unavailable), a deterministic synthetic elevation field is used for the
// affected area. It is NOT real terrain. Grids and sample results carry a `source`
// tag ('terrarium' | 'mixed' | 'synthetic') which the UI shows to the player.
//
// Tiles are cached in memory and in IndexedDB to keep requests to the public tile
// server low.

import { clamp } from './geo';

const TERRARIUM_BASE = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
const MAX_LAT = 85.0511;

export type ElevSource = 'terrarium' | 'synthetic';

export interface ElevationGrid {
  minLat: number;
  minLng: number;
  maxLat: number;
  maxLng: number;
  rows: number;
  cols: number;
  data: Float32Array;       // metres, row 0 = north edge, col 0 = west edge
  source: 'terrarium' | 'mixed' | 'synthetic';
  tilesOk: number;
  tilesTotal: number;
  createdAt: number;
}

export const terrainTelemetry = {
  requests: 0,
  fetched: 0,
  failures: 0,
  memHits: 0,
  idbHits: 0,
  lastError: '',
};

// --- tile math -------------------------------------------------------------

export function lngToTileX(lng: number, z: number): number {
  return ((lng + 180) / 360) * 2 ** z;
}

export function latToTileY(lat: number, z: number): number {
  const r = (clamp(lat, -MAX_LAT, MAX_LAT) * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z;
}

export function tileXToLng(x: number, z: number): number {
  return (x / 2 ** z) * 360 - 180;
}

export function tileYToLat(y: number, z: number): number {
  const n = Math.PI - (2 * Math.PI * y) / 2 ** z;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

// --- deterministic synthetic fallback ---------------------------------------

/** Documented fallback terrain: deterministic value-noise, 0–~500 m. Not real earth. */
export function syntheticElevation(lat: number, lng: number): number {
  const latR = (lat * Math.PI) / 180;
  const x = lng * 111.32 * Math.cos(latR);
  const y = lat * 110.57;
  const h =
    170 +
    150 * Math.sin(x * 0.011 + 1.3) * Math.cos(y * 0.015 - 0.7) +
    80 * Math.sin(x * 0.047 + y * 0.031) +
    40 * Math.cos(y * 0.083 - x * 0.061) +
    18 * Math.sin(x * 0.19 + 0.5) * Math.sin(y * 0.17);
  return Math.max(0, h);
}

// --- terrarium tile decoding ------------------------------------------------

const memTiles = new Map<string, Float32Array | null>();
const MAX_MEM_TILES = 160;
let idbPromise: Promise<IDBDatabase | null> | null = null;

function openTerrainDb(): Promise<IDBDatabase | null> {
  if (idbPromise) return idbPromise;
  idbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open('cellnet-terrain', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('tiles')) {
          const st = db.createObjectStore('tiles', { keyPath: 'key' });
          st.createIndex('t', 't');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbPromise;
}

async function idbGetTile(key: string): Promise<Float32Array | null> {
  const db = await openTerrainDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('tiles', 'readonly');
      const req = tx.objectStore('tiles').get(key);
      req.onsuccess = () => {
        const rec = req.result as { heights?: Float32Array } | undefined;
        if (rec?.heights && rec.heights.length === 65536) resolve(rec.heights);
        else resolve(null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

let idbWrites = 0;
async function idbPutTile(key: string, heights: Int16Array): Promise<void> {
  if (idbWrites > 600) return; // hard cap on persistent cache growth
  const db = await openTerrainDb();
  if (!db) return;
  idbWrites++;
  try {
    const tx = db.transaction('tiles', 'readwrite');
    tx.objectStore('tiles').put({ key, t: Date.now(), heights });
  } catch {
    /* cache write failure is not fatal */
  }
}

function decodeTerrarium(data: Uint8ClampedArray): Float32Array {
  const out = new Float32Array(256 * 256);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    out[i] = data[p] * 256 + data[p + 1] + data[p + 2] / 256 - 32768;
  }
  return out;
}

function rememberTile(key: string, value: Float32Array | null) {
  if (memTiles.size >= MAX_MEM_TILES) {
    const first = memTiles.keys().next().value;
    if (first !== undefined) memTiles.delete(first);
  }
  memTiles.set(key, value);
}

/**
 * Load a terrarium tile (256x256 heights in metres, row 0 = north).
 * Returns null on any failure; callers must use the documented fallback.
 */
export async function getTerrariumTile(z: number, x: number, y: number): Promise<Float32Array | null> {
  const n = 2 ** z;
  if (x < 0 || y < 0 || x >= n || y >= n || z < 0 || z > 15) return null;
  const key = `${z}/${x}/${y}`;
  if (memTiles.has(key)) {
    terrainTelemetry.memHits++;
    return memTiles.get(key) ?? null;
  }
  const cached = await idbGetTile(key);
  if (cached) {
    terrainTelemetry.idbHits++;
    const f = new Float32Array(cached); // heights are integers in metres
    rememberTile(key, f);
    return f;
  }
  terrainTelemetry.requests++;
  try {
    const res = await fetch(`${TERRARIUM_BASE}/${key}.png`, { mode: 'cors' });
    if (!res.ok) throw new Error(`terrain tile HTTP ${res.status}`);
    const blob = await res.blob();
    const bmp = await createImageBitmap(blob);
    const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(256, 256) : document.createElement('canvas');
    if (!(canvas instanceof OffscreenCanvas)) {
      canvas.width = 256;
      canvas.height = 256;
    }
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!ctx) throw new Error('2D canvas unavailable for terrain decode');
    ctx.drawImage(bmp as CanvasImageSource, 0, 0);
    const img = ctx.getImageData(0, 0, 256, 256);
    const heights = decodeTerrarium(img.data);
    bmp.close?.();
    rememberTile(key, heights);
    terrainTelemetry.fetched++;
    const ints = new Int16Array(65536);
    for (let i = 0; i < 65536; i++) ints[i] = clamp(Math.round(heights[i]), -32768, 32767);
    void idbPutTile(key, ints);
    return heights;
  } catch (e) {
    terrainTelemetry.failures++;
    terrainTelemetry.lastError = e instanceof Error ? e.message : String(e);
    rememberTile(key, null);
    return null;
  }
}

function tilePixelHeight(tile: Float32Array | null, fx: number, fy: number, z: number, tx: number, ty: number, lat: number, lng: number): { h: number; ok: boolean } {
  if (!tile) return { h: syntheticElevation(lat, lng), ok: false };
  const px = clamp(Math.floor(fx * 256), 0, 255);
  const py = clamp(Math.floor(fy * 256), 0, 255);
  return { h: tile[py * 256 + px], ok: true };
}

// --- elevation grid ----------------------------------------------------------

/**
 * Build a regular lat/lng elevation grid for a bounding box.
 * Row 0 = north (maxLat), col 0 = west (minLng).
 */
export async function buildElevationGrid(minLng: number, minLat: number, maxLng: number, maxLat: number, rows = 48, cols = 64): Promise<ElevationGrid> {
  const lngSpan = Math.max(1e-5, maxLng - minLng);
  const latSpan = Math.max(1e-5, maxLat - minLat);
  let z = Math.floor(Math.log2(3 / Math.max(lngSpan / 360, latSpan / 170)));
  z = clamp(z, 5, 13);
  const n = 2 ** z;
  const x0 = clamp(Math.floor(lngToTileX(minLng, z)), 0, n - 1);
  const x1 = clamp(Math.floor(lngToTileX(maxLng, z)), 0, n - 1);
  const y0 = clamp(Math.floor(latToTileY(maxLat, z)), 0, n - 1);
  const y1 = clamp(Math.floor(latToTileY(minLat, z)), 0, n - 1);

  const keys: [number, number][] = [];
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) keys.push([tx, ty]);
  // limit requests: if too many tiles, lower zoom and recompute once
  if (keys.length > 30) {
    return buildElevationGrid(minLng, minLat, maxLng, maxLat, rows, cols);
  }

  const tileMap = new Map<string, Float32Array | null>();
  const CONCURRENCY = 4;
  let idx = 0;
  async function worker() {
    while (idx < keys.length) {
      const [tx, ty] = keys[idx++];
      const t = await getTerrariumTile(z, tx, ty);
      tileMap.set(`${tx}/${ty}`, t);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, keys.length) }, () => worker()));

  const data = new Float32Array(rows * cols);
  let okTiles = 0;
  for (const [, t] of tileMap) if (t) okTiles++;
  for (let r = 0; r < rows; r++) {
    const lat = maxLat - (r / (rows - 1)) * latSpan;
    const tyF = latToTileY(lat, z);
    for (let cI = 0; cI < cols; cI++) {
      const lng = minLng + (cI / (cols - 1)) * lngSpan;
      const txF = lngToTileX(lng, z);
      const tx = Math.floor(txF);
      const ty = Math.floor(tyF);
      const tile = tileMap.get(`${tx}/${ty}`) ?? null;
      const res = tilePixelHeight(tile, txF - tx, tyF - ty, z, tx, ty, lat, lng);
      data[r * cols + cI] = res.h;
    }
  }
  return {
    minLat, minLng, maxLat, maxLng, rows, cols, data,
    source: okTiles === keys.length ? 'terrarium' : okTiles === 0 ? 'synthetic' : 'mixed',
    tilesOk: okTiles, tilesTotal: keys.length, createdAt: Date.now(),
  };
}

export function sampleElevation(grid: ElevationGrid | null | undefined, lat: number, lng: number): { value: number; source: ElevSource } {
  if (!grid) return { value: syntheticElevation(lat, lng), source: 'synthetic' };
  const { minLat, maxLat, minLng, maxLng, rows, cols, data, source } = grid;
  const rF = ((maxLat - lat) / (maxLat - minLat)) * (rows - 1);
  const cF = ((lng - minLng) / (maxLng - minLng)) * (cols - 1);
  if (rF < -0.5 || rF > rows - 0.5 || cF < -0.5 || cF > cols - 0.5) {
    return { value: syntheticElevation(lat, lng), source: 'synthetic' };
  }
  const r0 = clamp(Math.floor(rF), 0, rows - 1);
  const r1 = clamp(r0 + 1, 0, rows - 1);
  const c0 = clamp(Math.floor(cF), 0, cols - 1);
  const c1 = clamp(c0 + 1, 0, cols - 1);
  const fr = clamp(rF - r0, 0, 1);
  const fc = clamp(cF - c0, 0, 1);
  const v =
    data[r0 * cols + c0] * (1 - fr) * (1 - fc) +
    data[r0 * cols + c1] * (1 - fr) * fc +
    data[r1 * cols + c0] * fr * (1 - fc) +
    data[r1 * cols + c1] * fr * fc;
  return { value: v, source: source === 'synthetic' ? 'synthetic' : 'terrarium' };
}

export function gridBoundsForView(center: [number, number], zoom: number): [number, number, number, number] {
  // Returns [west, south, east, north] around a center for a ~1280x800 map viewport.
  const lngSpan = 360 / 2 ** zoom * 1.6;
  const latSpan = lngSpan * 0.62 * Math.cos((center[1] * Math.PI) / 180) + 0.02;
  return [center[0] - lngSpan / 2, center[1] - latSpan / 2, center[0] + lngSpan / 2, center[1] + latSpan / 2];
}
