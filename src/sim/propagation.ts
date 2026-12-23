// Radio propagation models (simplified but grounded in standard, documented formulas).
//
// Models implemented:
//  - Free Space Path Loss (FSPL)
//  - Okumura-Hata (150–1500 MHz, macro, 1–20 km) with urban / suburban / rural corrections
//  - COST-231 Hata (1500–2000 MHz, macro)
//  - 3GPP TR 38.901 UMi (urban micro), UMa (urban macro), RMa (rural macro) LOS / NLOS
//  - Simplified knife-edge diffraction and Fresnel-zone obstruction from terrain profiles
//  - Simplified indoor penetration loss and building-footprint obstruction
//
// These are engineering approximations for a game, not certified planning tools.

import type { Band, Tech } from './types';
import { clamp, haversineKm } from './geo';

export type Environment = 'urban' | 'suburban' | 'rural';

export interface PropagationParams {
  tech: Tech;
  band: Band;
  freqMHz: number;
  hbM: number;            // antenna height above ground (m)
  hmM: number;            // receiver height above ground (m)
  distKm: number;
  environment: Environment;
  los: boolean;           // terrain line-of-sight state
  terrainLossDb: number;  // diffraction / Fresnel loss from terrain profile
  buildingLossDb: number; // simplified building obstruction loss
  indoorLossDb: number;   // extra penetration loss if the receiver is indoors
}

export interface PropagationResult {
  model: string;
  pathLossDb: number;
  notes: string[];
}

export interface LosResult {
  los: boolean;
  strictLos: boolean;
  terrainLossDb: number;
  minClearanceRatio: number; // min (line height - terrain) / first Fresnel radius
  worstSample: number;
}

export function fsplDb(freqMHz: number, distKm: number): number {
  const d = Math.max(distKm, 0.001);
  return 32.45 + 20 * Math.log10(freqMHz) + 20 * Math.log10(d);
}

/** Okumura-Hata path loss (dB). Valid 150–1500 MHz, 30–200 m BS, 1–10 m MS, 1–20 km. */
export function okumuraHataDb(freqMHz: number, hb: number, hm: number, dKm: number, env: Environment): number {
  const f = clamp(freqMHz, 150, 1500);
  const hbC = clamp(hb, 30, 200);
  const hmC = clamp(hm, 1, 10);
  const d = clamp(dKm, 1, 20);
  let aHm: number;
  const lf = Math.log10(f);
  if (f <= 300) {
    aHm = (1.1 * lf - 0.7) * hmC - (1.56 * lf - 0.8);
  } else {
    // small/medium city (TS formula). Large-city factor is not used.
    aHm = (1.1 * lf - 0.7) * hmC - (1.56 * lf - 0.8);
  }
  const slope = 44.9 - 6.55 * Math.log10(hbC);
  let pl = 69.55 + 26.16 * lf - 13.82 * Math.log10(hbC) - aHm + slope * Math.log10(d);
  if (dKm > 20) pl += slope * Math.log10(dKm / 20); // extrapolate beyond the 20 km validity limit
  if (env === 'suburban') {
    pl += -2 * (Math.log10(f / 28)) ** 2 - 5.4;
  } else if (env === 'rural') {
    pl += -4.78 * lf * lf + 18.33 * lf - 40.94;
  }
  return pl;
}

/** COST-231 Hata path loss (dB). Valid 1500–2000 MHz. */
export function cost231HataDb(freqMHz: number, hb: number, hm: number, dKm: number, env: Environment): number {
  const f = clamp(freqMHz, 1500, 2000);
  const hbC = clamp(hb, 30, 200);
  const hmC = clamp(hm, 1, 10);
  const d = clamp(dKm, 1, 20);
  const cm = env === 'urban' ? 3 : 0;
  const aHm = (1.1 * Math.log10(f) - 0.7) * hmC - (1.56 * Math.log10(f) - 0.8);
  const slope = 44.9 - 6.55 * Math.log10(hbC);
  let pl = 46.3 + 33.9 * Math.log10(f) - 13.82 * Math.log10(hbC) - aHm + slope * Math.log10(d) + cm;
  if (dKm > 20) pl += slope * Math.log10(dKm / 20); // extrapolate beyond the 20 km validity limit
  return pl;
}

// 3GPP TR 38.901 Table 7.4.1-1 (simplified, d in metres, f in GHz).
function umaDb(freqMHz: number, hb: number, hm: number, dKm: number, los: boolean): number {
  const f = freqMHz / 1000;
  const d2 = dKm * 1000;
  const d3 = Math.sqrt(d2 * d2 + Math.max(0, hb - hm) ** 2);
  const hbP = hb - 1;
  const hmP = hm - 1;
  const dBp = (4 * hbP * hmP * f * 1e9) / 299792458; // f in GHz -> Hz; breakpoint distance in metres
  let plLos: number;
  if (d3 <= Math.max(dBp, 10)) {
    plLos = 28 + 22 * Math.log10(d3) + 20 * Math.log10(f);
  } else {
    plLos = 28 + 40 * Math.log10(d3) + 20 * Math.log10(f) - 9 * Math.log10(dBp * dBp + (hb - hm) ** 2);
  }
  plLos = Math.max(plLos, 7.5); // 3D distance minimum clamp (TR 38.901 note)
  if (los) return plLos;
  const plNlos = Math.max(plLos, 13.54 + 39.08 * Math.log10(d3) + 20 * Math.log10(f) - 0.6 * (hm - 1.5));
  return plNlos;
}

function umiDb(freqMHz: number, hb: number, hm: number, dKm: number, los: boolean): number {
  const f = freqMHz / 1000;
  const d2 = dKm * 1000;
  const d3 = Math.sqrt(d2 * d2 + Math.max(0, hb - hm) ** 2);
  const d3c = Math.max(d3, 10);
  const hbP = hb - 1;
  const hmP = hm - 1;
  const dBp = (4 * hbP * hmP * f * 1e9) / 299792458; // f in GHz -> Hz; breakpoint distance in metres
  let plLos: number;
  if (d3c <= Math.max(dBp, 10)) {
    plLos = 32.4 + 21 * Math.log10(d3c) + 20 * Math.log10(f);
  } else {
    plLos = 32.4 + 40 * Math.log10(d3c) + 20 * Math.log10(f) - 9.5 * Math.log10(dBp * dBp + (hb - hm) ** 2);
  }
  if (los) return plLos;
  const plNlos = Math.max(plLos, 35.3 * Math.log10(Math.max(d3, 1)) + 22.4 + 21.3 * Math.log10(f) - 0.3 * (hm - 1.5));
  return plNlos;
}

function rmaDb(freqMHz: number, hb: number, hm: number, dKm: number, los: boolean): number {
  const f = freqMHz / 1000;
  const d2 = dKm * 1000;
  const d3 = Math.max(Math.sqrt(d2 * d2 + (hb - hm) ** 2), 10);
  const h = 5; // average building height (m) default
  const W = 20; // average street width (m) default
  const plLos =
    20 * Math.log10((40 * Math.PI * d3 * f) / 3) +
    Math.min(0.03 * h ** 1.72, 10) * Math.log10(d3) -
    Math.min(0.044 * h ** 1.72, 14.77) +
    0.002 * Math.log10(h) * d3;
  if (los) return Math.max(plLos, fsplDb(freqMHz, dKm) + 2);
  const plNlos = Math.max(
    plLos,
    161.04 -
      7.1 * Math.log10(W) +
      7.5 * Math.log10(h) -
      (24.37 - 3.7 * (h / hb) ** 2) * Math.log10(hb) +
      (43.42 - 3.1 * Math.log10(hb)) * (Math.log10(d3) - 3) +
      20 * Math.log10(f) -
      (3.2 * (Math.log10(11.75 * hm)) ** 2 - 4.97),
  );
  return plNlos;
}

/** Select and apply a propagation model for the given environment. */
export function computePropagation(p: PropagationParams): PropagationResult {
  const notes: string[] = [];
  const d = Math.max(p.distKm, 0.02);
  const f = p.freqMHz;
  let model: string;
  let pl: number;

  // Model choice follows the site type and the environment:
  //  - low antennas (small cells, indoor, DAS) and sub-1 km links use the urban micro model
  //  - rural macro cells use the rural macro model at every distance (no switch at 1.2 km)
  //  - clear line-of-sight macro links use UMa LOS for every band (same model for 2G..5G)
  //  - urban/suburban macro NLOS links use Hata type models below 2 GHz and UMa above 2 GHz, from 1 km
  if (p.environment === 'rural' && p.hbM >= 10) {
    model = p.los ? '3GPP TR 38.901 RMa (LOS)' : '3GPP TR 38.901 RMa (NLOS)';
    pl = rmaDb(f, p.hbM, p.hmM, d, p.los);
  } else if (p.hbM < 10 || d < 1) {
    model = p.los ? '3GPP TR 38.901 UMi (LOS)' : '3GPP TR 38.901 UMi (NLOS)';
    pl = umiDb(f, Math.max(p.hbM, 2), Math.max(p.hmM, 1), d, p.los);
  } else if (p.los) {
    model = '3GPP TR 38.901 UMa (LOS)';
    pl = umaDb(f, Math.max(p.hbM, 25), Math.max(p.hmM, 1.5), d, true);
  } else if (f >= 150 && f <= 1500) {
    model = `Okumura-Hata (${p.environment})`;
    pl = okumuraHataDb(f, p.hbM, p.hmM, d, p.environment);
  } else if (f > 1500 && f <= 2000) {
    model = `COST-231 Hata (${p.environment})`;
    pl = cost231HataDb(f, p.hbM, p.hmM, d, p.environment);
  } else {
    model = '3GPP TR 38.901 UMa (NLOS)';
    pl = umaDb(f, Math.max(p.hbM, 25), Math.max(p.hmM, 1.5), d, false);
  }

  // Never allow a path loss below free space.
  const fs = fsplDb(f, d);
  if (pl < fs) {
    notes.push('model floor: raised to free-space path loss');
    pl = fs;
  }

  pl += p.terrainLossDb + p.buildingLossDb + p.indoorLossDb;
  if (p.terrainLossDb > 0.05) notes.push(`terrain diffraction/Fresnel loss +${p.terrainLossDb.toFixed(1)} dB`);
  if (p.buildingLossDb > 0.05) notes.push(`building footprint obstruction +${p.buildingLossDb.toFixed(1)} dB`);
  if (p.indoorLossDb > 0.05) notes.push(`indoor penetration +${p.indoorLossDb.toFixed(1)} dB`);
  return { model, pathLossDb: pl, notes };
}

/**
 * Line-of-sight check with a simplified Fresnel-zone / knife-edge terrain model.
 * profile: terrain heights (m ASL) at uniform spacing from transmitter to receiver,
 * including both endpoints. txAbs / rxAbs are antenna elevations (m ASL).
 */
export function losWithFresnel(profile: Float32Array, txAbs: number, rxAbs: number, freqMHz: number, distKm: number): LosResult {
  const n = profile.length;
  if (n < 3 || distKm < 0.05) return { los: true, strictLos: true, terrainLossDb: 0, minClearanceRatio: 99, worstSample: -1 };
  const lambdaM = 300 / freqMHz;
  const dM = distKm * 1000;
  let minRatio = 99;
  let worst = -1;
  let worstV = 0;
  let worstLoss = 0;
  for (let i = 1; i < n - 1; i++) {
    const t = i / (n - 1);
    const line = txAbs + (rxAbs - txAbs) * t;
    const h = line - profile[i]; // positive = clear
    const d1 = t * dM;
    const d2 = (1 - t) * dM;
    const r1 = 17.32 * Math.sqrt((d1 * d2) / Math.max(1e-6, dM * (freqMHz / 1000))); // first Fresnel radius (m)
    const ratio = r1 > 0.01 ? h / r1 : (h > 0 ? 99 : -99);
    if (ratio < minRatio) {
      minRatio = ratio;
      worst = i;
    }
    if (h < 0) {
      // knife-edge diffraction parameter v (ITU-R P.526 simplified)
      const v = -h * Math.sqrt((2 * dM) / (lambdaM * Math.max(1, d1 * d2)));
      const vc = Math.min(v, 6);
      const loss = 6.9 + 20 * Math.log10(Math.sqrt((vc + 0.1) ** 2 + 1) + vc + 0.1);
      if (loss > worstLoss) {
        worstLoss = loss;
        worstV = vc;
      }
    }
  }
  void worstV;
  if (minRatio < 0) {
    return { los: false, strictLos: false, terrainLossDb: clamp(worstLoss, 6.9, 42), minClearanceRatio: minRatio, worstSample: worst };
  }
  if (minRatio < 0.6) {
    // grazing LOS: part of the Fresnel zone is blocked
    return { los: true, strictLos: false, terrainLossDb: clamp(6 * (0.6 - minRatio) / 0.6, 0, 6), minClearanceRatio: minRatio, worstSample: worst };
  }
  return { los: true, strictLos: true, terrainLossDb: 0, minClearanceRatio: minRatio, worstSample: worst };
}

/** Deterministic slow-fading (shadowing) term in dB, approx. ±6 dB, stable per location. */
export function slowFadeDb(lat: number, lng: number, salt = 'sf'): number {
  const a = Math.sin(lat * 127.1 + lng * 311.7 + salt.length * 17.13) * 43758.5453;
  const b = Math.sin(lng * 269.5 - lat * 183.3 + 13.7) * 24634.6345;
  const n = (a - Math.floor(a)) + (b - Math.floor(b)) - 1; // triangular-ish, -1..1
  return n * 6;
}

export function indoorPenetrationDb(freqMHz: number, tech: Tech): number {
  const base = tech === 'gsm' ? 12 : 14;
  const highBand = Math.max(0, (freqMHz - 1800) * 0.006);
  return clamp(base + highBand, 10, 30);
}

export interface PathProfileResult {
  profile: Float32Array;
  hasProfile: boolean;
  source: 'terrarium' | 'synthetic';
}

/** Sample a terrain profile between two points with the given elevation sampler. */
export function buildTerrainProfile(
  sampler: (lat: number, lng: number) => { value: number; source: 'terrarium' | 'synthetic' },
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number,
  samples = 16,
): PathProfileResult {
  const n = Math.max(4, samples);
  const profile = new Float32Array(n);
  let source: 'terrarium' | 'synthetic' = 'terrarium';
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const s = sampler(aLat + (bLat - aLat) * t, aLng + (bLng - aLng) * t);
    profile[i] = s.value;
    if (s.source === 'synthetic') source = 'synthetic';
  }
  return { profile, hasProfile: true, source };
}

export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  return haversineKm(lat1, lng1, lat2, lng2);
}
