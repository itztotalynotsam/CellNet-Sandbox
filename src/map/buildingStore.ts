// Persistent building store: the single source of truth for building footprints and heights.
// Both the 2D (MapLibre) and 3D (Cesium) views and the radio engine read from this store.
// Records are persisted in IndexedDB with the world save and survive mode switches, zooms,
// reloads and save/load cycles. Once a height is stored it is never randomly regenerated.

import type { Feature, FeatureCollection } from 'geojson';
import type { BuildingLite } from '../sim/buildings-index';
import type { BuildingRecord, HeightSource } from './buildingTypes';
import { HEIGHT_SOURCE_RANK } from './buildingTypes';
import { hashNoise } from '../sim/geo';

export const BUILDING_STORE_LIMIT = 9000;

type Sampler = (lat: number, lng: number) => { value: number; source: 'terrarium' | 'synthetic' };

interface StoreState {
  worldId: string | null;
  floorHeightM: number;
  records: Map<string, BuildingRecord>;
  version: number;
}

const state: StoreState = { worldId: null, floorHeightM: 3.2, records: new Map(), version: 0 };
const listeners = new Set<() => void>();
let notifyScheduled = false;

function notify() {
  if (notifyScheduled) return;
  notifyScheduled = true;
  queueMicrotask(() => {
    notifyScheduled = false;
    state.version++;
    for (const l of listeners) {
      try {
        l();
      } catch {
        /* listener error must not break ingestion */
      }
    }
  });
}

export function subscribeBuildings(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function initBuildingStore(worldId: string | null, records: BuildingRecord[], floorHeightM: number): void {
  state.worldId = worldId;
  state.floorHeightM = floorHeightM;
  state.records = new Map();
  for (const r of records) {
    if (r && typeof r.id === 'string') state.records.set(r.id, r);
  }
  notify();
}

export function setBuildingFloorHeight(m: number): void {
  state.floorHeightM = Math.max(2, Math.min(6, m));
}

export function getBuildingStoreMeta(): { worldId: string | null; count: number; version: number } {
  return { worldId: state.worldId, count: state.records.size, version: state.version };
}

export function allBuildingRecords(): BuildingRecord[] {
  return [...state.records.values()];
}

export function getBuildingById(id: string): BuildingRecord | null {
  return state.records.get(id) ?? null;
}

export function findBuildingAt(lng: number, lat: number): BuildingRecord | null {
  let best: BuildingRecord | null = null;
  for (const b of state.records.values()) {
    if (lng < b.bbox[0] || lng > b.bbox[2] || lat < b.bbox[1] || lat > b.bbox[3]) continue;
    if (pointInRing(lng, lat, b.ring)) {
      if (!best || b.heightM > best.heightM) best = b;
    }
  }
  return best;
}

function pointInRing(lng: number, lat: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function toBuildingLite(limit = 6000): BuildingLite[] {
  const out: BuildingLite[] = [];
  for (const b of state.records.values()) {
    out.push({ id: b.id, lat: b.lat, lng: b.lng, ring: b.ring, bbox: b.bbox, groundElevM: b.groundElevM, heightM: b.heightM });
    if (out.length >= limit) break;
  }
  return out;
}

/** GeoJSON FeatureCollection for the map renderers (extruded footprints). */
export function buildingsGeoJSON(maxFeatures = 6000): FeatureCollection {
  const features: Feature[] = [];
  for (const b of state.records.values()) {
    if (features.length >= maxFeatures) break;
    features.push({
      type: 'Feature',
      id: hashId(b.id),
      properties: { id: b.id, heightM: b.heightM, groundElevM: b.groundElevM, heightSource: b.heightSource, type: b.type },
      geometry: { type: 'Polygon', coordinates: [b.ring] },
    });
  }
  return { type: 'FeatureCollection', features };
}

function hashId(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function estimateHeight(
  props: Record<string, unknown>, lat: number, lng: number, id: string, floorHeightM: number,
): { heightM: number; heightSource: HeightSource; levels?: number; type: string } {
  const type = String(props.building ?? 'yes').toLowerCase();
  const levelsRaw = props['building:levels'];
  let levels: number | undefined;
  if (levelsRaw !== undefined && levelsRaw !== null && levelsRaw !== '') {
    const m = String(levelsRaw).replace(',', '.').match(/-?\d+(\.\d+)?/);
    if (m) {
      const v = parseFloat(m[0]);
      if (isFinite(v) && v > 0 && v < 200) levels = v;
    }
  }
  // 1. height tag
  const hRaw = props.height;
  if (hRaw !== undefined && hRaw !== null && hRaw !== '') {
    const m = String(hRaw).replace(',', '.').match(/\d+(\.\d+)?/);
    if (m) {
      const v = parseFloat(m[0]);
      if (isFinite(v) && v >= 2 && v <= 700) {
        return { heightM: Math.round(v * 10) / 10, heightSource: 'osm-height', levels, type };
      }
    }
  }
  // 2. levels × floor height (+ 1 m roof/parapet)
  if (levels !== undefined) {
    return { heightM: Math.round((levels * floorHeightM + 1) * 10) / 10, heightSource: 'osm-levels', levels, type };
  }
  // 2b. tile render_height: OpenMapTiles/OpenFreeMap vector tiles carry a precomputed
  // building height derived from OSM height / building:levels tags (no raw tags available
  // in the vector tiles). Kept below raw OSM height/levels and above type guesses.
  const rh = props.render_height;
  if (rh !== undefined && rh !== null && rh !== '') {
    const v = typeof rh === 'number' ? rh : parseFloat(String(rh));
    if (isFinite(v) && v >= 2 && v <= 700) {
      return { heightM: Math.round(v * 10) / 10, heightSource: 'render-height', levels, type };
    }
  }
  // 3. building type estimate
  const typeHeights: [RegExp, number][] = [
    [/^(garage|garages|carport|parking)$/, 3.5],
    [/^(shed|hut|roof|kiosk|toilets|transformer|container|bus_stop|shelter)$/, 3],
    [/^(house|detached|bungalow|semidetached_house|semi|cottage|farm|static_caravan)$/, 7],
    [/^(terrace|residential|dormitory|apartments|apartment)$/, 13],
    [/^(retail|shop|supermarket|kiosk_mall|mall)$/, 9],
    [/^(commercial|office|offices)$/, 20],
    [/^(industrial|warehouse|factory|manufacture|hangar|storage)$/, 11],
    [/^(school|university|college|kindergarten)$/, 10],
    [/^(hospital|clinic)$/, 22],
    [/^(church|cathedral|chapel|mosque|synagogue|temple|monastery)$/, 18],
    [/^(hotel|hostel)$/, 20],
    [/^(civic|public|government|townhall|courthouse|library|museum)$/, 14],
    [/^(sports_hall|stadium|sports_centre)$/, 14],
    [/^(greenhouse|glasshouse)$/, 5],
  ];
  for (const [re, h] of typeHeights) {
    if (re.test(type)) return { heightM: h, heightSource: 'type-estimate', levels: Math.max(1, Math.round(h / floorHeightM)), type };
  }
  // 4. procedural deterministic estimate from coordinates + id
  const h = Math.round((5 + hashNoise(lat, lng, id + ':bh') * 13) * 10) / 10;
  return { heightM: h, heightSource: 'procedural', type };
}

function makeRecord(
  id: string, ring: [number, number][], props: Record<string, unknown>, floorHeightM: number, sampler?: Sampler | null,
): BuildingRecord | null {
  if (ring.length < 3) return null;
  const closed: [number, number][] = ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring : [...ring, ring[0]];
  let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity, sLng = 0, sLat = 0;
  const n = closed.length - 1;
  for (let i = 0; i < n; i++) {
    const [lo, la] = closed[i];
    if (!isFinite(lo) || !isFinite(la)) return null;
    if (lo < minLng) minLng = lo;
    if (lo > maxLng) maxLng = lo;
    if (la < minLat) minLat = la;
    if (la > maxLat) maxLat = la;
    sLng += lo;
    sLat += la;
  }
  const lng = sLng / n;
  const lat = sLat / n;
  // skip giant polygons (e.g. campus multipolygons) — they are not single buildings
  if (maxLng - minLng > 0.02 || maxLat - minLat > 0.02) return null;
  const est = estimateHeight(props, lat, lng, id, floorHeightM);
  let groundElevM = 0;
  let groundElevSource: BuildingRecord['groundElevSource'] = 'unknown';
  if (sampler) {
    const s = sampler(lat, lng);
    if (s.source === 'terrarium') {
      groundElevM = s.value;
      groundElevSource = 'terrarium';
    }
  }
  const roof = props['roof:shape'] ? String(props['roof:shape']) : undefined;
  return {
    id, lng, lat, ring: closed, bbox: [minLng, minLat, maxLng, maxLat],
    groundElevM, groundElevSource, heightM: est.heightM, heightSource: est.heightSource, levels: est.levels,
    type: est.type, roof, updatedAt: Date.now(),
  };
}

function ringFromGeometry(geometry: { type: string; coordinates: unknown } | null | undefined): [number, number][] | null {
  if (!geometry) return null;
  const coords = geometry.coordinates as unknown;
  if (geometry.type === 'Polygon' && Array.isArray(coords) && Array.isArray(coords[0])) {
    return coords[0] as [number, number][];
  }
  if (geometry.type === 'MultiPolygon' && Array.isArray(coords)) {
    let best: [number, number][] | null = null;
    let bestArea = -1;
    for (const poly of coords) {
      if (!Array.isArray(poly) || !Array.isArray(poly[0])) continue;
      const ring = poly[0] as [number, number][];
      let area = 0;
      for (let i = 0; i < ring.length - 1; i++) area += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
      area = Math.abs(area);
      if (area > bestArea) {
        bestArea = area;
        best = ring;
      }
    }
    return best;
  }
  return null;
}

export interface IngestResult {
  added: number;
  updated: number;
}

/** Merge map features into the persistent store. Existing heights are preserved unless the new source is better. */
export function ingestFeatures(features: { id?: string | number; geometry?: unknown; properties?: Record<string, unknown> | null }[], sampler?: Sampler | null): IngestResult {
  let added = 0, updated = 0;
  const floor = state.floorHeightM;
  for (const f of features) {
    if (state.records.size >= BUILDING_STORE_LIMIT) break;
    const geom = f.geometry as { type: string; coordinates: unknown } | undefined;
    const ring = ringFromGeometry(geom);
    if (!ring) continue;
    const props = (f.properties ?? {}) as Record<string, unknown>;
    let id: string;
    if (f.id !== undefined && f.id !== null && String(f.id).length > 0) id = 'osm-' + String(f.id);
    else {
      let s = '';
      for (let i = 0; i < Math.min(ring.length, 6); i++) s += ring[i][0].toFixed(6) + ',' + ring[i][1].toFixed(6) + ';';
      id = 'w-' + hashId(s).toString(36);
    }
    const existing = state.records.get(id);
    if (existing) {
      // persist: only upgrade heights from a weaker source, never overwrite manual or equal/better data
      const newEst = estimateHeight(props, existing.lat, existing.lng, id, floor);
      let changed = false;
      const copy: BuildingRecord = { ...existing };
      if (existing.heightSource !== 'manual' && HEIGHT_SOURCE_RANK[newEst.heightSource] > HEIGHT_SOURCE_RANK[existing.heightSource]) {
        copy.heightM = newEst.heightM;
        copy.heightSource = newEst.heightSource;
        copy.levels = newEst.levels;
        copy.type = newEst.type || existing.type;
        changed = true;
      }
      if (sampler && existing.groundElevSource !== 'terrarium') {
        const s = sampler(existing.lat, existing.lng);
        if (s.source === 'terrarium') {
          copy.groundElevM = s.value;
          copy.groundElevSource = 'terrarium';
          changed = true;
        }
      } else if (existing.groundElevSource === 'terrarium' && sampler) {
        const s = sampler(existing.lat, existing.lng);
        if (s.source === 'terrarium' && Math.abs(s.value - existing.groundElevM) > 0.5) {
          copy.groundElevM = s.value;
          changed = true;
        }
      }
      if (changed) {
        copy.updatedAt = Date.now();
        state.records.set(id, copy);
        updated++;
      }
      continue;
    }
    const rec = makeRecord(id, ring, props, floor, sampler);
    if (!rec) continue;
    state.records.set(id, rec);
    added++;
  }
  if (added > 0 || updated > 0) notify();
  return { added, updated };
}

/** Refresh ground elevations of stored buildings from a new terrain grid. */
export function refreshBuildingGroundElevations(sampler: Sampler, bounds?: { minLat: number; maxLat: number; minLng: number; maxLng: number }): number {
  let changed = 0;
  for (const [id, b] of state.records) {
    if (bounds && (b.lat < bounds.minLat || b.lat > bounds.maxLat || b.lng < bounds.minLng || b.lng > bounds.maxLng)) continue;
    const s = sampler(b.lat, b.lng);
    if (s.source !== 'terrarium') continue;
    if (b.groundElevSource !== 'terrarium' || Math.abs(b.groundElevM - s.value) > 0.5) {
      state.records.set(id, { ...b, groundElevM: s.value, groundElevSource: 'terrarium', updatedAt: Date.now() });
      changed++;
    }
  }
  if (changed > 0) notify();
  return changed;
}

/** Manual height override (persisted, source = 'manual'). Antennas cannot be placed below the roof. */
export function setBuildingHeightManual(id: string, heightM: number): BuildingRecord | null {
  const b = state.records.get(id);
  if (!b) return null;
  const h = Math.max(2, Math.min(500, heightM));
  const rec: BuildingRecord = { ...b, heightM: Math.round(h * 10) / 10, heightSource: 'manual', updatedAt: Date.now() };
  state.records.set(id, rec);
  notify();
  return rec;
}

export function replaceAllBuildings(records: BuildingRecord[]): void {
  state.records = new Map();
  for (const r of records) state.records.set(r.id, r);
  notify();
}

export function clearBuildings(): void {
  state.records = new Map();
  notify();
}

// ---------------------------------------------------------------------------
// Overpass fallback fetch (OSM buildings that are not yet in the persistent store)
// ---------------------------------------------------------------------------

let lastOverpassAt = 0;
const OVERPASS_ENDPOINT = 'https://overpass-api.de/api/interpreter';

export async function fetchBuildingsFromOverpass(
  centerLat: number, centerLng: number, radiusM: number, sampler?: Sampler | null,
): Promise<{ ok: boolean; added: number; message: string }> {
  const now = Date.now();
  if (now - lastOverpassAt < 4000) return { ok: false, added: 0, message: 'Please wait a few seconds before the next OSM download' };
  lastOverpassAt = now;
  const r = Math.min(radiusM, 900);
  const dLat = r / 111320;
  const dLng = r / (111320 * Math.max(0.2, Math.cos((centerLat * Math.PI) / 180)));
  const south = centerLat - dLat, north = centerLat + dLat, west = centerLng - dLng, east = centerLng + dLng;
  const query = `[out:json][timeout:15];way["building"](${south.toFixed(6)},${west.toFixed(6)},${north.toFixed(6)},${east.toFixed(6)});out geom;`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 18000);
  try {
    const res = await fetch(OVERPASS_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'data=' + encodeURIComponent(query),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`Overpass HTTP ${res.status}`);
    const json = (await res.json()) as { elements?: { type: string; id: number; geometry?: { lat: number; lon: number }[]; tags?: Record<string, unknown> }[] };
    const features = [];
    for (const el of json.elements ?? []) {
      if (el.type !== 'way' || !Array.isArray(el.geometry) || el.geometry.length < 3) continue;
      const ring = el.geometry.map((g) => [g.lon, g.lat] as [number, number]);
      const tags = el.tags ?? {};
      features.push({
        id: `way/${el.id}`,
        geometry: { type: 'Polygon', coordinates: [ring] },
        properties: { ...tags, __overpassId: el.id },
      });
    }
    // Overpass ids are already prefixed to avoid clashing with vector tile feature ids
    const remapped = features.map((f) => ({ ...f, id: f.id }));
    const result = ingestFeatures(remapped, sampler);
    return { ok: true, added: result.added, message: `OSM buildings loaded: ${result.added} new, ${result.updated} updated` };
  } catch (e) {
    clearTimeout(timer);
    return { ok: false, added: 0, message: `OSM building download failed: ${e instanceof Error ? e.message : String(e)}` };
  }
}
