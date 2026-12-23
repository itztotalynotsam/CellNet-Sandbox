// Spatial index and obstruction tests for persistent building footprints.
// Used by the radio engine in both the main thread and the coverage Web Worker.

export interface BuildingLite {
  id: string;
  lat: number;
  lng: number;
  ring: [number, number][]; // [lng, lat] outer ring (closed or open)
  bbox: [number, number, number, number]; // minLng, minLat, maxLng, maxLat
  groundElevM: number;
  heightM: number;
}

function pointInRing(lng: number, lat: number, ring: [number, number][]): boolean {
  let inside = false;
  const n = ring.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInBBox(lng: number, lat: number, b: [number, number, number, number]): boolean {
  return lng >= b[0] && lng <= b[2] && lat >= b[1] && lat <= b[3];
}

const CELL_DEG = 0.004;

export class BuildingIndex {
  private grid = new Map<string, number[]>();
  private list: BuildingLite[];

  constructor(buildings: BuildingLite[]) {
    this.list = buildings;
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      const x0 = Math.floor(b.bbox[0] / CELL_DEG);
      const x1 = Math.floor(b.bbox[2] / CELL_DEG);
      const y0 = Math.floor(b.bbox[1] / CELL_DEG);
      const y1 = Math.floor(b.bbox[3] / CELL_DEG);
      if (x1 - x0 > 30 || y1 - y0 > 30) continue; // ignore absurdly large multipolygons
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          const k = `${x}:${y}`;
          let arr = this.grid.get(k);
          if (!arr) {
            arr = [];
            this.grid.set(k, arr);
          }
          arr.push(i);
        }
      }
    }
  }

  get size(): number {
    return this.list.length;
  }

  private candidates(lng: number, lat: number): number[] {
    return this.grid.get(`${Math.floor(lng / CELL_DEG)}:${Math.floor(lat / CELL_DEG)}`) ?? [];
  }

  /** Return the building containing the point, or null. If several, the tallest wins. */
  pointInBuilding(lng: number, lat: number): BuildingLite | null {
    const cand = this.candidates(lng, lat);
    let best: BuildingLite | null = null;
    for (const i of cand) {
      const b = this.list[i];
      if (!pointInBBox(lng, lat, b.bbox)) continue;
      if (pointInRing(lng, lat, b.ring)) {
        if (!best || b.heightM > best.heightM) best = b;
      }
    }
    return best;
  }

  /** Buildings crossed by a sampled path at a given 3D line (for obstruction loss). */
  pathHits(aLat: number, aLng: number, aElev: number, bLat: number, bLng: number, bElev: number, samples = 10): { hits: number; lossDb: number } {
    if (this.list.length === 0) return { hits: 0, lossDb: 0 };
    const seen = new Set<string>();
    let hits = 0;
    for (let s = 1; s < samples; s++) {
      const t = s / samples;
      const lat = aLat + (bLat - aLat) * t;
      const lng = aLng + (bLng - aLng) * t;
      const lineZ = aElev + (bElev - aElev) * t;
      const cand = this.candidates(lng, lat);
      for (const i of cand) {
        const b = this.list[i];
        if (seen.has(b.id)) continue;
        if (!pointInBBox(lng, lat, b.bbox)) continue;
        if (b.groundElevM + b.heightM < lineZ) continue;
        if (pointInRing(lng, lat, b.ring)) {
          seen.add(b.id);
          hits++;
          if (seen.size >= 4) break;
        }
      }
    }
    return { hits, lossDb: Math.min(18, hits * 6) };
  }
}

export function buildingsNear(index: BuildingIndex | null | undefined, lng: number, lat: number): BuildingLite | null {
  return index ? index.pointInBuilding(lng, lat) : null;
}
