// Radio access + link performance simulation.
//
// Flow for one location:
//  1. Build the list of cells the subscriber operator can access (own cells + sharing agreements).
//  2. Evaluate every cell's signal at the point (path loss model + terrain LOS/Fresnel +
//     building obstruction + antenna pattern + deterministic slow fading).
//  3. Select the serving cell (device + core capability aware; SA > NSA > LTE > UMTS > GSM).
//  4. Compute SINR from co-channel interference of all other cells (frequency overlap weighted).
//  5. Compute spectral efficiency, modulation, MIMO layers, carrier aggregation, congestion,
//     capacity share and backhaul limits -> user throughput, latency and voice services.
//
// Simplifications are explicit and reported in the result notes. This is not a certified
// radio planning tool.

import { getBand, defaultCenterFreq, type Band } from '../data/bands';
import { getDevice } from '../data/devices';
import { getCountry } from '../data/countries';
import type {
  Cell, CellTech, DeviceProfile, Operator, Site, WorldState, Agreement, BackhaulLink, SpectrumLicense, ResearchEffects,
} from './types';
import { clamp, haversineKm, bearingDeg, angleDiffDeg } from './geo';
import { sampleElevation, type ElevationGrid } from './elevation';
import {
  computePropagation, losWithFresnel, slowFadeDb, indoorPenetrationDb, buildTerrainProfile,
  type Environment,
} from './propagation';
import { BuildingIndex, type BuildingLite } from './buildings-index';
import { describeServices, coreSupportsTech, resolveCore, getOperator } from './core';
import { licenseCovers } from './spectrum';
import { researchEffectsFor } from './research';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type AccessType = 'own' | 'moran' | 'mocn' | 'roaming' | 'mvno';

export interface AccessCell {
  cell: Cell;
  site: Site;
  hostId: string;          // operator whose radio equipment this is
  accessType: AccessType;
  band: Band;
  license: SpectrumLicense | null;
  capacityShare: number;   // 1 for own, <1 when shared
}

export interface SiteBackhaulInfo {
  capacityMbps: number;
  latencyMs: number;
  linkIds: string[];
  type: BackhaulLink['type'];
  operatorId: string;
}

export interface RadioContext {
  world: WorldState;
  elevation?: ElevationGrid | null;
  buildings?: BuildingLite[] | null;
  backhaulBySite: Record<string, SiteBackhaulInfo>; // key `${operatorId}:${siteId}`
  cellLoad?: Record<string, number>;
  cellUsers?: Record<string, number>;
  envOverride?: Environment | null;
}

export interface ServingInfo {
  siteId: string;
  siteName: string;
  cellId: string;
  cellName: string;
  operatorId: string;      // subscriber operator
  hostOperatorId: string;
  tech: CellTech;
  nrMode?: 'nsa' | 'sa';
  bandId: string;
  bandName: string;
  accessType: AccessType;
  sector: number;
  distanceKm: number;
  metricName: string;      // RSRP / RSCP / RSSI / SS-RSRP
  rsrp: number;
  rsrq?: number;
  sinr: number;
  rssi?: number;
  pathLossDb: number;
  model: string;
  los: boolean;
  strictLos: boolean;
  terrainLossDb: number;
  buildingLossDb: number;
  indoorLossDb: number;
  indoor: boolean;
  shadowDb: number;
  antennaElevationM: number;
  antennaGainDb: number;
  noiseDbm: number;
  interferenceDbm: number;
  dlCenterMHz: number;
  bandwidthMHz: number;
  environment: Environment;
}

export interface CarrierInfo {
  cellId: string;
  siteId: string;
  bandId: string;
  bandwidthMHz: number;
  usedBandwidthMHz: number;
  rsrpDbm: number;
  sinrDb: number;
  layers: number;
  modulation: string;
  effBpsHz: number;
  dlMbps: number;
  role: 'PCC' | 'SCC' | 'NR-NSA';
}

export interface PointResult {
  lat: number;
  lng: number;
  operatorId: string;
  found: boolean;
  reason?: string;
  serving?: ServingInfo;
  carriers: CarrierInfo[];
  tech?: CellTech;
  nrMode?: 'nsa' | 'sa';
  rsrp?: number;
  rsrq?: number;
  sinr?: number;
  rssi?: number;
  dlMbps?: number;
  ulMbps?: number;
  latencyMs?: number;
  load?: number;
  backhaulCapacityMbps?: number;
  backhaulLatencyMs?: number;
  backhaulBottleneck?: boolean;
  cellTheoreticalPeakMbps?: number;
  cellUserPeakMbps?: number;
  modulation?: string;
  layers?: number;
  usedBandwidthMHz?: number;
  voice?: string;
  services?: string[];
  notes: string[];
  env: Environment;
}

// ---------------------------------------------------------------------------
// Bandwidth / efficiency helpers
// ---------------------------------------------------------------------------

const LTE_RB_TABLE: Record<string, number> = { '1.4': 6, '3': 15, '5': 25, '10': 50, '15': 75, '20': 100 };

export function lteRBs(bwMHz: number): number {
  return LTE_RB_TABLE[String(bwMHz)] ?? Math.max(1, Math.round(bwMHz * 5));
}

export function nrRBs(bwMHz: number, scsKhz: number): number {
  // Approximate resource blocks for NR given channel bandwidth + subcarrier spacing.
  return Math.max(1, Math.floor((bwMHz * 1000 * 0.96) / (12 * scsKhz)));
}

export function scsForNr(band: Band, freqMHz: number): number {
  if (band.fr === 'FR2' || freqMHz >= 24000) return 120;
  if (freqMHz > 3000) return 30;
  return 15;
}

function overheadFor(tech: CellTech): number {
  switch (tech) {
    case 'gsm': return 0.72;
    case 'umts': return 0.78;
    case 'lte': return 0.86;
    case 'nr': return 0.88;
  }
}

function maxEffForBits(bits: number, tech: CellTech): number {
  if (tech === 'gsm') return bits >= 4 ? 2.2 : 0.95;
  if (bits >= 8) return 7.2;
  if (bits >= 6) return 5.0;
  if (bits >= 4) return 3.4;
  return 1.7;
}

function bitsCap(device: DeviceProfile, tech: CellTech): number {
  if (tech === 'gsm') return device.maxModulationBits >= 4 ? 4 : 2;
  if (tech === 'umts') return Math.min(device.maxModulationBits, 6);
  return device.maxModulationBits;
}

const LAYER_THRESHOLDS = [0, 6, 12, 18, 24, 29, 32, 35];

function layersForSinr(sinrDb: number, cap: number): number {
  let n = 1;
  for (let i = 1; i < cap && i < LAYER_THRESHOLDS.length; i++) {
    if (sinrDb >= LAYER_THRESHOLDS[i]) n = i + 1;
  }
  return n;
}

function effForLayer(sinrDb: number, layerIndex: number, bits: number, tech: CellTech): number {
  const s = sinrDb - 3 * layerIndex;
  const raw = 0.75 * Math.log2(1 + Math.pow(10, s / 10));
  return Math.max(0.02, Math.min(raw, maxEffForBits(bits, tech)));
}

function modulationName(effFirstLayer: number, bitsCapValue: number, tech: CellTech): string {
  let bits: number;
  if (effFirstLayer <= 1.2) bits = 2;
  else if (effFirstLayer <= 2.6) bits = 4;
  else if (effFirstLayer <= 4.2) bits = 6;
  else bits = 8;
  bits = Math.min(bits, bitsCapValue);
  if (tech === 'gsm') return bitsCapValue >= 4 && effFirstLayer > 0.95 ? 'EDGE (8PSK)' : 'GPRS (GMSK)';
  switch (bits) {
    case 2: return 'QPSK';
    case 4: return '16QAM';
    case 6: return '64QAM';
    default: return '256QAM';
  }
}

interface CarrierPerf {
  eff: number;        // total bps/Hz across layers
  layers: number;
  modulation: string;
  usedBwMHz: number;
  peakMbps: number;
}

function carrierPerf(cell: Cell, sinrDb: number, device: DeviceProfile): CarrierPerf | null {
  const tech = cell.tech;
  if (!device.techs.includes(tech)) return null;
  const maxBw = tech === 'lte' ? device.maxBandwidthLteMHz : tech === 'nr' ? device.maxBandwidthNrMHz : cell.bandwidthMHz;
  const usedBw = Math.min(cell.bandwidthMHz, maxBw || 0);
  if (usedBw <= 0) return null;
  const bits = bitsCap(device, tech);
  const layerCap = Math.min(device.mimoLayers, cell.mimoLayers, tech === 'gsm' ? 1 : tech === 'umts' ? 2 : 8);
  const layers = layersForSinr(sinrDb, Math.max(1, layerCap));
  let effSum = 0;
  for (let i = 0; i < layers; i++) effSum += effForLayer(sinrDb, i, bits, tech);
  const firstEff = effForLayer(sinrDb, 0, bits, tech);
  return {
    eff: effSum,
    layers,
    modulation: modulationName(firstEff, bits, tech),
    usedBwMHz: usedBw,
    peakMbps: effSum * usedBw * overheadFor(tech),
  };
}

/** Theoretical sector peak capacity (full bandwidth, 20 dB SINR, cell max MIMO layers). */
export function cellTheoreticalPeakMbps(cell: Cell): number {
  const bits = cell.tech === 'gsm' ? 4 : cell.tech === 'umts' ? 6 : 8;
  const layerCap = Math.min(cell.mimoLayers, cell.tech === 'gsm' ? 1 : cell.tech === 'umts' ? 2 : 8);
  const layers = layersForSinr(20, Math.max(1, layerCap));
  let effSum = 0;
  for (let i = 0; i < layers; i++) effSum += effForLayer(20, i, bits, cell.tech);
  return effSum * cell.bandwidthMHz * overheadFor(cell.tech);
}

// ---------------------------------------------------------------------------
// Backhaul graph
// ---------------------------------------------------------------------------

/**
 * Compute the best backhaul path for every (operator, site) pair.
 * Links owned by the operator or leased to it are usable. A path ends at the
 * operator's core PoP (link.toPopOf === operatorId). Relay links go site -> site.
 */
export function computeBackhaul(world: WorldState): Record<string, SiteBackhaulInfo> {
  const out: Record<string, SiteBackhaulInfo> = {};
  const operators = world.operators;
  for (const op of operators) {
    // best reachable path per site: maximize bottleneck capacity, then minimize latency
    const reached = new Map<string, SiteBackhaulInfo>();
    let changed = true;
    let iter = 0;
    while (changed && iter < 8) {
      changed = false;
      iter++;
      for (const l of world.backhaul) {
        if (!l.active) continue;
        if (l.ownerId !== op.id && l.leasedTo !== op.id) continue;
        if (l.obstructed) continue;
        if (l.toPopOf === op.id) {
          const cand: SiteBackhaulInfo = { capacityMbps: l.capacityMbps, latencyMs: l.latencyMs, linkIds: [l.id], type: l.type, operatorId: op.id };
          if (better(cand, reached.get(l.fromSiteId))) {
            reached.set(l.fromSiteId, cand);
            changed = true;
          }
        } else if (l.toSiteId) {
          const upstream = reached.get(l.toSiteId);
          if (!upstream) continue;
          const cand: SiteBackhaulInfo = {
            capacityMbps: Math.min(l.capacityMbps, upstream.capacityMbps),
            latencyMs: l.latencyMs + upstream.latencyMs,
            linkIds: [l.id, ...upstream.linkIds],
            type: l.type === 'fibre' && upstream.type === 'fibre' ? 'fibre' : l.type,
            operatorId: op.id,
          };
          if (better(cand, reached.get(l.fromSiteId))) {
            reached.set(l.fromSiteId, cand);
            changed = true;
          }
        }
      }
    }
    for (const [siteId, info] of reached) out[`${op.id}:${siteId}`] = info;
  }
  return out;
}

function better(a: SiteBackhaulInfo, b: SiteBackhaulInfo | undefined): boolean {
  if (!b) return true;
  if (a.capacityMbps !== b.capacityMbps) return a.capacityMbps > b.capacityMbps;
  if (Math.abs(a.latencyMs - b.latencyMs) > 0.01) return a.latencyMs < b.latencyMs;
  return a.linkIds.length < b.linkIds.length;
}

export function buildRadioContext(world: WorldState, elevation?: ElevationGrid | null, buildings?: BuildingLite[] | null): RadioContext {
  return {
    world,
    elevation: elevation ?? null,
    buildings: buildings ?? null,
    backhaulBySite: computeBackhaul(world),
    cellLoad: world.cellLoad,
    cellUsers: world.cellUsers,
  };
}

// ---------------------------------------------------------------------------
// Access control (own cells + agreements)
// ---------------------------------------------------------------------------

function licenseUsable(world: WorldState, license: SpectrumLicense): boolean {
  if (license.expiresAt !== null && license.expiresAt < world.date) return false;
  return true;
}

function activeAgreementsOf(world: WorldState, tenantId: string): Agreement[] {
  return world.agreements.filter(
    (a) => a.tenantId === tenantId && a.status === 'active' && a.active &&
      (a.startDate + a.durationMonths * 30.44 * 86400000 > world.date),
  );
}

/**
 * All cells a subscriber of `operatorId` can use at all, with how they are accessed.
 * The same host cell is only included once (own > moran > mocn > roaming > mvno).
 */
export function getAccessibleCells(world: WorldState, operatorId: string): AccessCell[] {
  const subOp = getOperator(world, operatorId);
  if (!subOp) return [];
  const bySite = new Map<string, Site>();
  for (const s of world.sites) bySite.set(s.id, s);
  const out = new Map<string, AccessCell>();
  const add = (access: AccessCell) => {
    if (access.site.status !== 'active' || !access.cell.active) return;
    if (!out.has(access.cell.id)) out.set(access.cell.id, access);
  };

  // 1. Own cells
  if (subOp.type === 'mno') {
    const licenses = new Map(world.licenses.map((l) => [l.id, l]));
    const exp = world.settings.experimentalMode;
    for (const cell of world.cells) {
      if (cell.operatorId !== operatorId) continue;
      const site = bySite.get(cell.siteId);
      const band = getBand(cell.bandId);
      if (!site || !band) continue;
      const lic = licenses.get(cell.licenseId) ?? null;
      const licOk = !!lic && lic.operatorId === operatorId && licenseUsable(world, lic) && licenseCovers(lic, band, cell.bandwidthMHz);
      // Experimental mode lets you deploy without a valid license; keep that cell on air.
      if (!licOk && !exp) continue; // cell without a valid license is not on air
      if (!exp && !coreSupportsTech(world, operatorId, cell.tech, cell.nrMode, 'own', operatorId)) continue;
      add({ cell, site, hostId: operatorId, accessType: 'own', band, license: licOk ? lic : null, capacityShare: 1 });
    }
  }

  // 2. Agreements where the subscriber operator is the tenant
  const agreements = activeAgreementsOf(world, operatorId);
  if (agreements.length === 0) return [...out.values()];

  const ownLicenses = world.licenses.filter((l) => l.operatorId === operatorId && licenseUsable(world, l));
  const sitesById = bySite;
  const typePriority: Record<AccessType, number> = { own: 5, moran: 4, mocn: 3, roaming: 2, mvno: 1 };

  for (const cell of world.cells) {
    if (cell.operatorId === operatorId) continue;
    const site = sitesById.get(cell.siteId);
    const band = getBand(cell.bandId);
    if (!site || !band) continue;
    if (site.status !== 'active' || !cell.active) continue;
    const hostLic = world.licenses.find((l) => l.id === cell.licenseId);
    if (!hostLic || !licenseUsable(world, hostLic)) continue;

    for (const ag of agreements) {
      if (ag.hostId !== cell.operatorId) continue;
      if (ag.technologies.length > 0 && !ag.technologies.includes(cell.tech)) continue;
      let accessType: AccessType | null = null;
      let share = 1;
      if (ag.type === 'moran') {
        if (ag.siteIds.length > 0 && !ag.siteIds.includes(site.id)) continue;
        // MORAN: tenant uses its own spectrum on the shared RAN
        const own = ownLicenses.find((l) => licenseCovers(l, band, cell.bandwidthMHz));
        if (!own) continue;
        if (!coreSupportsTech(world, operatorId, cell.tech, cell.nrMode, 'moran', ag.hostId)) continue;
        accessType = 'moran';
        share = 0.5;
      } else if (ag.type === 'mocn') {
        if (!coreSupportsTech(world, operatorId, cell.tech, cell.nrMode, 'mocn', ag.hostId)) continue;
        accessType = 'mocn';
        share = 0.5;
      } else if (ag.type === 'roaming') {
        if (!coreSupportsTech(world, operatorId, cell.tech, cell.nrMode, 'roaming', ag.hostId)) continue;
        accessType = 'roaming';
        share = 0.6;
      } else if (ag.type === 'mvno_wholesale') {
        accessType = 'mvno';
        share = 0.5;
      }
      if (!accessType) continue;
      const existing = out.get(cell.id);
      if (existing && typePriority[existing.accessType] >= typePriority[accessType]) continue;
      out.set(cell.id, {
        cell, site, hostId: cell.operatorId, accessType, band,
        license: accessType === 'moran' ? ownLicenses.find((l) => licenseCovers(l, band, cell.bandwidthMHz)) ?? null : hostLic,
        capacityShare: share,
      });
    }
  }
  return [...out.values()];
}

// ---------------------------------------------------------------------------
// Point evaluation helpers
// ---------------------------------------------------------------------------

const buildingIndexCache = new WeakMap<BuildingLite[], BuildingIndex>();

function getBuildingIndex(buildings?: BuildingLite[] | null): BuildingIndex | null {
  if (!buildings || buildings.length === 0) return null;
  let idx = buildingIndexCache.get(buildings);
  if (!idx) {
    idx = new BuildingIndex(buildings);
    buildingIndexCache.set(buildings, idx);
  }
  return idx;
}

export function environmentAt(world: WorldState, lat: number, lng: number): Environment {
  const cities = getCountry(world.countryCode).cities;
  let bestD = Infinity;
  let pop = 0;
  for (const c of cities) {
    const d = haversineKm(lat, lng, c.lat, c.lng);
    if (d < bestD) {
      bestD = d;
      pop = c.population;
    }
  }
  if ((pop >= 100000 && bestD <= 3.0) || (pop >= 30000 && bestD <= 2.0) || (pop >= 500000 && bestD <= 6.5)) return 'urban';
  if (bestD <= 13) return 'suburban';
  return 'rural';
}

/**
 * Hard distance limit for evaluating a cell. It uses the radio horizon from the
 * antenna height above ground (4/3 Earth radius: 4.12 * (sqrt(hb) + sqrt(hm)) km)
 * plus a small allowance for diffraction beyond the horizon. Higher masts reach
 * farther. The frequency-dependent path loss still decides the real coverage edge.
 */
export function maxRangeKm(cell: Cell, site: Site, band: Band, freqMHz: number, env: Environment = 'urban'): number {
  if (site.type === 'indoor' || site.type === 'das') return 0.4;
  if (band.fr === 'FR2' || freqMHz >= 24000) return 2.5;
  if (site.type === 'smallcell') return 2.0;
  const hb = Math.max(3, site.towerHeightM + (site.buildingHeightM ?? 0));
  const horizonKm = 4.12 * (Math.sqrt(hb) + Math.sqrt(1.5));
  // Dense urban clutter and higher bands fade faster: keep a tighter hard limit.
  const envFactor = env === 'urban' ? 0.8 : env === 'suburban' ? 1.0 : 1.25;
  const freqFactor = freqMHz < 1000 ? 1.0 : freqMHz < 2000 ? 0.9 : freqMHz < 6000 ? 0.75 : 0.5;
  return Math.min(60, Math.max(1, horizonKm * 1.2 * envFactor * freqFactor));
}

function noiseDbmFor(tech: CellTech, band: Band, freqMHz: number): number {
  switch (tech) {
    case 'gsm': return -174 + 7 + 10 * Math.log10(2e5);
    case 'umts': return -174 + 5 + 10 * Math.log10(3.84e6);
    case 'lte': return -174 + 4 + 10 * Math.log10(12 * 15000);
    case 'nr': {
      const scs = scsForNr(band, freqMHz);
      return -174 + 5 + 10 * Math.log10(12 * scs * 1000);
    }
  }
}

function thresholdFor(tech: CellTech): number {
  switch (tech) {
    case 'gsm': return -98;
    case 'umts': return -105;
    case 'lte': return -108;
    case 'nr': return -106;
  }
}

interface RawEval {
  cell: Cell;
  site: Site;
  band: Band;
  freqMHz: number;
  dlLow: number;
  dlHigh: number;
  rxDbm: number;
  sector: number;
  antennaGainDb: number;
  distanceKm: number;
  bearing: number;
  pathLossDb: number;
  model: string;
  los: boolean;
  strictLos: boolean;
  terrainLossDb: number;
  buildingLossDb: number;
  indoorLossDb: number;
  indoor: boolean;
  shadowDb: number;
  noiseDbm: number;
  txAbsElevM: number;
  terrainAvailable: boolean;
  notes: string[];
}

function evaluateCellRaw(
  cell: Cell, site: Site, band: Band | null, lat: number, lng: number, ctx: RadioContext, env: Environment,
): RawEval | null {
  if (!band || !cell.active) return null;
  if (band.duplex === 'SUL') return null; // supplemental uplink only: no downlink coverage
  if (site.status !== 'active') return null;
  const siteLat = site.lat;
  const siteLng = site.lng;
  const distKm = haversineKm(siteLat, siteLng, lat, lng);
  const freq = cell.dlCenterMHz > 0 ? cell.dlCenterMHz : defaultCenterFreq(band, cell.bandwidthMHz).dl;
  if (distKm > maxRangeKm(cell, site, band, freq, env)) return null;

  const antennaAbs = site.groundElevM + (site.buildingHeightM ?? 0) + site.towerHeightM;
  const groundPt = sampleElevation(ctx.elevation, lat, lng);
  const rxGround = groundPt.value;
  let rxAbs = rxGround + 1.5;

  // ---- terrain profile + Fresnel / diffraction ----
  let terrainLossDb = 0;
  let los = true;
  let strictLos = true;
  let terrainAvailable = false;
  const notes: string[] = [];
  if (ctx.elevation) {
    terrainAvailable = true;
    const sampler = (la: number, lo: number) => sampleElevation(ctx.elevation!, la, lo);
    const prof = buildTerrainProfile(sampler, siteLat, siteLng, lat, lng, 16);
    const res = losWithFresnel(prof.profile, antennaAbs, rxAbs, freq, distKm);
    los = res.los;
    strictLos = res.strictLos;
    terrainLossDb = res.terrainLossDb;
  } else {
    notes.push('terrain fallback: no elevation grid loaded, terrain treated as flat (synthetic fallback for site elevation)');
  }

  // ---- building obstruction ----
  let buildingLossDb = 0;
  let indoorLossDb = 0;
  let indoor = false;
  const bIndex = getBuildingIndex(ctx.buildings);
  if (bIndex && bIndex.size > 0) {
    const b = bIndex.pointInBuilding(lng, lat);
    if (b) {
      indoor = true;
      indoorLossDb = indoorPenetrationDb(freq, cell.tech);
      // receiver is on/inside this building: if above its roof the LOS is restored
      if (rxAbs > b.groundElevM + b.heightM) {
        indoor = false;
        indoorLossDb = 0;
      }
    } else {
      const hit = bIndex.pathHits(siteLat, siteLng, antennaAbs, lat, lng, rxAbs, 8);
      buildingLossDb = hit.lossDb;
    }
  }

  // ---- antenna pattern ----
  const sectors = Math.max(1, cell.sectors);
  const brg = bearingDeg(siteLat, siteLng, lat, lng);
  let bestGain = -Infinity;
  let bestSector = 0;
  for (let s = 0; s < sectors; s++) {
    const az = (cell.azimuthDeg + (s * 360) / sectors) % 360;
    const diff = angleDiffDeg(brg, az);
    const bwEff = Math.max(10, cell.massiveMimo ? cell.beamwidthDeg * 0.5 : cell.beamwidthDeg);
    const att = Math.min(12 * (diff / bwEff) ** 2, 22);
    const gain = cell.antennaGainDbi + (cell.massiveMimo ? 6 : 0) - att - Math.min(0.08 * cell.tiltDeg, 2.5);
    if (gain > bestGain) {
      bestGain = gain;
      bestSector = s;
    }
  }

  // ---- propagation ----
  const shadow = slowFadeDb(lat, lng, cell.tech + cell.id);
  const isLos = los && buildingLossDb === 0;
  const prop = computePropagation({
    tech: cell.tech,
    band,
    freqMHz: freq,
    hbM: Math.max(3, antennaAbs - site.groundElevM),
    hmM: 1.5,
    distKm: Math.max(distKm, 0.02),
    environment: env,
    los: isLos,
    terrainLossDb,
    buildingLossDb,
    indoorLossDb,
  });
  notes.push(...prop.notes);

  // ---- received signal ----
  const cable = 2;
  let rx: number;
  if (cell.tech === 'gsm') {
    rx = cell.txPowerDbm - cable + bestGain - prop.pathLossDb + shadow;
  } else if (cell.tech === 'umts') {
    rx = cell.txPowerDbm - 10 - cable + bestGain - prop.pathLossDb + shadow; // CPICH ~ 10 dB below total
  } else if (cell.tech === 'lte') {
    const nrb = lteRBs(cell.bandwidthMHz);
    rx = cell.txPowerDbm - 10 * Math.log10(nrb * 12) - cable + bestGain - prop.pathLossDb + shadow;
  } else {
    const scs = scsForNr(band, freq);
    const nrb = nrRBs(cell.bandwidthMHz, scs);
    rx = cell.txPowerDbm - 10 * Math.log10(nrb * 12) - cable + bestGain - prop.pathLossDb + shadow;
  }
  rx = clamp(rx, -140, -28);

  const def = defaultCenterFreq(band, cell.bandwidthMHz);
  const center = freq;
  void def;
  const half = cell.bandwidthMHz / 2;
  let dlLow = center - half;
  let dlHigh = center + half;
  if (band.dlLowMHz !== undefined) dlLow = Math.max(dlLow, band.dlLowMHz);
  if (band.dlHighMHz !== undefined) dlHigh = Math.min(dlHigh, band.dlHighMHz);
  if (dlHigh <= dlLow) { dlLow = center - half; dlHigh = center + half; }

  return {
    cell, site, band, freqMHz: freq, dlLow, dlHigh, rxDbm: rx, sector: bestSector,
    antennaGainDb: bestGain, distanceKm: distKm, bearing: brg, pathLossDb: prop.pathLossDb,
    model: prop.model, los, strictLos, terrainLossDb, buildingLossDb, indoorLossDb, indoor, shadowDb: shadow,
    noiseDbm: noiseDbmFor(cell.tech, band, freq), txAbsElevM: antennaAbs, terrainAvailable, notes,
  };
}

// ---------------------------------------------------------------------------
// SINR
// ---------------------------------------------------------------------------

const REUSE_FACTOR: Record<CellTech, number> = { gsm: 0.12, umts: 0.4, lte: 1.0, nr: 1.0 };

interface SinrResult {
  sinrDb: number;
  interferenceDbm: number;
  rsrqDb: number;
  noiseEffDbm: number;
}

function sinrFor(
  serving: AccessCell, raw: RawEval, world: WorldState, rawAll: Map<string, RawEval | null>, ctx: RadioContext,
): SinrResult {
  const sLin = Math.pow(10, raw.rxDbm / 10);
  let interfLin = 0;
  const reuse = REUSE_FACTOR[serving.cell.tech];
  for (const other of world.cells) {
    if (other.id === serving.cell.id || !other.active) continue;
    const o = rawAll.get(other.id);
    if (!o) continue;
    const overlap = Math.min(raw.dlHigh, o.dlHigh) - Math.max(raw.dlLow, o.dlLow);
    if (overlap <= 0) continue;
    // Co-located cells on the same site sharing the same channel are one logical cell
    // (e.g. an NSA and an SA carrier on the same band) and do not interfere with each other.
    if (other.siteId === serving.cell.siteId && overlap > 0.9 * Math.min(raw.dlHigh - raw.dlLow, o.dlHigh - o.dlLow)) continue;
    const frac = clamp(overlap / Math.max(0.1, raw.dlHigh - raw.dlLow), 0, 1);
    const oLin = Math.pow(10, o.rxDbm / 10);
    interfLin += oLin * frac * reuse * (other.massiveMimo ? 0.4 : 1);
  }
  const load = clamp(ctx.cellLoad?.[serving.cell.id] ?? 0, 0, 3);
  let noiseLin = Math.pow(10, raw.noiseDbm / 10);
  if (serving.cell.tech === 'umts') {
    // WCDMA noise rise with own-cell load
    noiseLin = noiseLin / Math.max(0.15, 1 - 0.6 * Math.min(load, 1));
  }
  const noiseEffDbm = 10 * Math.log10(noiseLin);
  const totalLin = interfLin + noiseLin;
  const sinrLin = sLin / Math.max(totalLin, 1e-30);
  const sinrDb = clamp(10 * Math.log10(sinrLin), -15, 40);
  const rsrqDb = clamp(10 * Math.log10(sLin / (sLin + totalLin)), -20, -3);
  const interferenceDbm = interfLin > 0 ? 10 * Math.log10(interfLin) : -150;
  return { sinrDb, interferenceDbm, rsrqDb, noiseEffDbm };
}

// ---------------------------------------------------------------------------
// Point evaluation
// ---------------------------------------------------------------------------

interface UsableAccess {
  access: AccessCell;
  raw: RawEval;
}

function deviceCanUseCell(device: DeviceProfile, cell: Cell): boolean {
  if (!device.techs.includes(cell.tech)) return false;
  if (!device.bands.includes(cell.bandId)) return false;
  if (cell.tech === 'nr' && !device.nrModes.includes(cell.nrMode ?? 'nsa')) return false;
  return true;
}

/** Static lookups that stay the same for every point of one coverage grid. */
export interface EvalPrecompute {
  accessCells: AccessCell[];
  sites: Map<string, Site>;
  bands: Map<string, Band | null>;
  research: Required<ResearchEffects>;
}

/** Build the shared access, site, band and research lookups once for many evaluatePoint calls. */
export function prepareEval(world: WorldState, operatorId: string): EvalPrecompute {
  const sites = new Map<string, Site>();
  for (const s of world.sites) sites.set(s.id, s);
  const bands = new Map<string, Band | null>();
  for (const c of world.cells) {
    if (!bands.has(c.bandId)) bands.set(c.bandId, getBand(c.bandId) ?? null);
  }
  return { accessCells: getAccessibleCells(world, operatorId), sites, bands, research: researchEffectsFor(world, operatorId) };
}

export function evaluatePoint(
  world: WorldState, ctx: RadioContext, operatorId: string, deviceInput: DeviceProfile | string,
  lat: number, lng: number, envOverride?: Environment, pre?: EvalPrecompute,
): PointResult {
  const device = typeof deviceInput === 'string' ? getDevice(deviceInput) : deviceInput;
  const env = envOverride ?? ctx.envOverride ?? environmentAt(world, lat, lng);
  const notes: string[] = [];
  const researchEff = pre ? pre.research : researchEffectsFor(world, operatorId);

  const accessCells = pre ? pre.accessCells : getAccessibleCells(world, operatorId);
  if (accessCells.length === 0) {
    return { lat, lng, operatorId, found: false, reason: 'No radio access (no own cells or sharing agreements)', carriers: [], notes, env };
  }
  const sites = pre ? pre.sites : new Map<string, Site>();
  if (!pre) for (const s of world.sites) sites.set(s.id, s);

  // Evaluate every cell in the world once (interferers included).
  const rawAll = new Map<string, RawEval | null>();
  for (const cell of world.cells) {
    if (!cell.active) {
      rawAll.set(cell.id, null);
      continue;
    }
    const site = sites.get(cell.siteId);
    if (!site) {
      rawAll.set(cell.id, null);
      continue;
    }
    const band = pre ? (pre.bands.get(cell.bandId) ?? null) : (getBand(cell.bandId) ?? null);
    rawAll.set(cell.id, evaluateCellRaw(cell, site, band, lat, lng, ctx, env));
  }

  // Usable accesses (device + core + signal threshold)
  const expMode = world.settings.experimentalMode;
  const ownExp = (a: AccessCell) => expMode && a.accessType === 'own';
  const usable: UsableAccess[] = [];
  for (const a of accessCells) {
    const raw = rawAll.get(a.cell.id);
    if (!raw) continue;
    if (!deviceCanUseCell(device, a.cell)) continue;
    if (!ownExp(a)) {
      if (a.cell.tech === 'nr' && !coreSupportsTech(world, operatorId, 'nr', a.cell.nrMode, a.accessType, a.hostId)) continue;
      if (a.cell.tech !== 'nr' && !coreSupportsTech(world, operatorId, a.cell.tech, a.cell.nrMode, a.accessType, a.hostId)) continue;
    }
    if (raw.rxDbm < thresholdFor(a.cell.tech) - researchEff.sensitivityDb) continue;
    usable.push({ access: a, raw });
  }
  if (usable.length === 0) {
    // find why
    let reason = 'No usable signal at this location';
    const anyAccessRaw = accessCells.map((a) => ({ a, raw: rawAll.get(a.cell.id) })).filter((x) => x.raw);
    if (anyAccessRaw.length > 0) {
      const best = anyAccessRaw.reduce((p, c) => (c.raw!.rxDbm > p.raw!.rxDbm ? c : p));
      if (!deviceCanUseCell(device, best.a.cell)) {
        reason = `Signal present (${best.raw!.rxDbm.toFixed(1)} dBm on ${best.a.cell.tech.toUpperCase()} ${best.a.cell.bandId}) but the device does not support this technology/band`;
      } else if (best.raw!.rxDbm >= thresholdFor(best.a.cell.tech) - 6) {
        reason = `Signal too weak (${best.raw!.rxDbm.toFixed(1)} dBm, below ${thresholdFor(best.a.cell.tech)} dBm)`;
      } else {
        reason = `Out of coverage (best ${best.a.cell.tech.toUpperCase()} signal ${best.raw!.rxDbm.toFixed(1)} dBm)`;
      }
    }
    return { lat, lng, operatorId, found: false, reason, carriers: [], notes, env };
  }

  const byTech = (t: CellTech) => usable.filter((u) => u.access.cell.tech === t);
  const bestOf = (arr: UsableAccess[]) => arr.reduce<UsableAccess | null>((p, c) => (!p || c.raw.rxDbm > p.raw.rxDbm ? c : p), null);

  // ---- serving selection ----
  let serving: UsableAccess | null = null;
  let nsaPartner: UsableAccess | null = null;

  const nrSa = byTech('nr').filter((u) => u.access.cell.nrMode !== 'nsa');
  const lteUsable = byTech('lte');
  const nrNsa = byTech('nr').filter((u) => u.access.cell.nrMode === 'nsa');

  const bestSa = bestOf(nrSa);
  if (bestSa) {
    serving = bestSa;
  } else {
    const bestLte = bestOf(lteUsable);
    if (bestLte) {
      // Check for an NSA NR cell + EPC
      if (nrNsa.length > 0 && device.nrModes.includes('nsa') && device.techs.includes('nr')) {
        const epcOk = ownExp(bestLte.access) || coreSupportsTech(world, operatorId, 'lte', undefined, bestLte.access.accessType, bestLte.access.hostId);
        if (epcOk) {
          // prefer an NSA cell from the same host as the anchor when possible
          const sorted = [...nrNsa].sort((a, b) => {
            const sameA = a.access.hostId === bestLte!.access.hostId ? 0 : 1;
            const sameB = b.access.hostId === bestLte!.access.hostId ? 0 : 1;
            return sameA - sameB || b.raw.rxDbm - a.raw.rxDbm;
          });
          nsaPartner = sorted[0] ?? null;
        }
      }
      serving = bestLte;
    } else {
      serving = bestOf(byTech('umts')) ?? bestOf(byTech('gsm'));
    }
  }
  if (!serving) {
    return { lat, lng, operatorId, found: false, reason: 'No compatible radio access', carriers: [], notes, env };
  }

  const sAccess = serving.access;
  const sRaw = serving.raw;
  const sinr = sinrFor(sAccess, sRaw, world, rawAll, ctx);
  const servingTech: CellTech = nsaPartner ? 'nr' : sAccess.cell.tech;
  const servingNrMode: 'nsa' | 'sa' | undefined = servingTech === 'nr' ? (nsaPartner ? 'nsa' : 'sa') : undefined;

  // ---- carriers & throughput ----
  const pcc = carrierPerf(sAccess.cell, sinr.sinrDb, device);
  if (!pcc) {
    return { lat, lng, operatorId, found: false, reason: 'Device cannot use the available carrier bandwidth', carriers: [], notes, env };
  }
  const carriers: CarrierInfo[] = [{
    cellId: sAccess.cell.id, siteId: sAccess.site.id, bandId: sAccess.cell.bandId,
    bandwidthMHz: sAccess.cell.bandwidthMHz, usedBandwidthMHz: pcc.usedBwMHz,
    rsrpDbm: sRaw.rxDbm, sinrDb: sinr.sinrDb, layers: pcc.layers, modulation: pcc.modulation,
    effBpsHz: pcc.eff, dlMbps: pcc.peakMbps, role: 'PCC',
  }];
  let totalBw = pcc.usedBwMHz;
  let maxCarriers = device.ca ? Math.max(1, device.maxCarriers) : 1;

  // NR NSA carrier
  if (nsaPartner) {
    const nSinr = sinrFor(nsaPartner.access, nsaPartner.raw, world, rawAll, ctx);
    const nPerf = carrierPerf(nsaPartner.access.cell, nSinr.sinrDb, device);
    if (nPerf && totalBw + nPerf.usedBwMHz <= device.maxAggregatedBW_MHz + 0.01 && carriers.length < maxCarriers) {
      carriers.push({
        cellId: nsaPartner.access.cell.id, siteId: nsaPartner.access.site.id, bandId: nsaPartner.access.cell.bandId,
        bandwidthMHz: nsaPartner.access.cell.bandwidthMHz, usedBandwidthMHz: nPerf.usedBwMHz,
        rsrpDbm: nsaPartner.raw.rxDbm, sinrDb: nSinr.sinrDb, layers: nPerf.layers, modulation: nPerf.modulation,
        effBpsHz: nPerf.eff, dlMbps: nPerf.peakMbps, role: 'NR-NSA',
      });
      totalBw += nPerf.usedBwMHz;
    } else if (nPerf) {
      notes.push('NR NSA cell found but not aggregated: device carrier-aggregation bandwidth limit reached');
    }
  } else if (device.ca && (sAccess.cell.tech === 'lte' || (sAccess.cell.tech === 'nr' && servingNrMode === 'sa'))) {
    // Same-RAT carrier aggregation (inter-band / intra-band combinations simplified to device limits)
    const usedCarrierKeys = new Set<string>([`${sAccess.cell.bandId}:${sAccess.cell.dlCenterMHz}`]);
    const candidates = usable
      .filter((u) => u.access.cell.tech === sAccess.cell.tech && u.access.cell.id !== sAccess.cell.id)
      .filter((u) => u.access.cell.nrMode === sAccess.cell.nrMode || sAccess.cell.tech === 'lte')
      .sort((a, b) => b.raw.rxDbm - a.raw.rxDbm);
    let sccCount = 0;
    for (const cand of candidates) {
      if (sccCount >= 2) break;
      if (carriers.length >= maxCarriers) break;
      const key = `${cand.access.cell.bandId}:${cand.access.cell.dlCenterMHz}`;
      if (usedCarrierKeys.has(key)) continue;
      const cSinr = sinrFor(cand.access, cand.raw, world, rawAll, ctx);
      const cPerf = carrierPerf(cand.access.cell, cSinr.sinrDb, device);
      if (!cPerf) continue;
      if (totalBw + cPerf.usedBwMHz > device.maxAggregatedBW_MHz + 0.01) continue;
      carriers.push({
        cellId: cand.access.cell.id, siteId: cand.access.site.id, bandId: cand.access.cell.bandId,
        bandwidthMHz: cand.access.cell.bandwidthMHz, usedBandwidthMHz: cPerf.usedBwMHz,
        rsrpDbm: cand.raw.rxDbm, sinrDb: cSinr.sinrDb, layers: cPerf.layers, modulation: cPerf.modulation,
        effBpsHz: cPerf.eff, dlMbps: cPerf.peakMbps, role: 'SCC',
      });
      totalBw += cPerf.usedBwMHz;
      usedCarrierKeys.add(key);
      sccCount++;
    }
  }

  // Operator research boosts downlink throughput (applies to the subscriber operator's network).
  // HSPA research adds an extra bonus for 3G (UMTS) serving cells.
  let researchDlMult = 1 + researchEff.capacityPct / 100;
  if (sAccess.cell.tech === 'umts') researchDlMult += (researchEff.umtsCapacityPct ?? 0) / 100;
  const radioDlPeak = carriers.reduce((s, c) => s + c.dlMbps, 0) * researchDlMult;

  // ---- congestion, sharing share, backhaul ----
  const load = clamp(ctx.cellLoad?.[sAccess.cell.id] ?? 0, 0, 5);
  const congestion = load <= 1 ? 1 - 0.8 * load : 0.2 / load;
  const share = sAccess.capacityShare;
  const radioDl = radioDlPeak * congestion * share;

  const bhKey = `${sAccess.hostId}:${sAccess.site.id}`;
  const bh = ctx.backhaulBySite?.[bhKey] ?? null;
  const activeUsers = Math.max(1, ctx.cellUsers?.[sAccess.cell.id] ?? 1);
  let perUserBh = 0;
  let backhaulBottleneck = false;
  if (bh) {
    perUserBh = (bh.capacityMbps * 0.5) / activeUsers;
    backhaulBottleneck = radioDl > perUserBh;
  } else {
    notes.push('No active backhaul path to the core PoP for the hosting operator: site cannot pass traffic');
  }
  const dl = bh ? Math.min(radioDl, perUserBh) : 0;

  // upload
  const band = sAccess.band;
  const tdd = band.duplex === 'TDD';
  const ulBw = pcc.usedBwMHz * (tdd ? 0.4 : 1.0);
  const ulBits = Math.min(bitsCap(device, sAccess.cell.tech), 6);
  const ulSinr = sinr.sinrDb - 6;
  const ulEff = effForLayer(ulSinr, 0, ulBits, sAccess.cell.tech);
  const ulRadio = ulEff * ulBw * overheadFor(sAccess.cell.tech) * congestion * share;
  const ul = bh ? Math.min(ulRadio, perUserBh * 0.35) : 0;

  // latency
  let baseLatency: number;
  if (servingTech === 'gsm') baseLatency = 350;
  else if (sAccess.cell.tech === 'umts') baseLatency = 70;
  else if (servingTech === 'lte') baseLatency = 30;
  else baseLatency = servingNrMode === 'sa' ? 14 : 24;
  baseLatency = baseLatency * Math.max(0.5, 1 - researchEff.latencyPct / 100);
  const congestionLatency = load > 0.6 ? (load - 0.6) * 120 : 0;
  const latencyMs = baseLatency + (bh?.latencyMs ?? 0) + congestionLatency;

  // voice / services
  const canUseTech = (t: CellTech) => usable.some((u) => u.access.cell.tech === t);
  const svc = describeServices(world, operatorId, sAccess.hostId, {
    tech: servingTech,
    nrMode: servingNrMode,
    accessType: sAccess.accessType,
    hostId: sAccess.hostId,
    deviceSupportsVoNr: device.vonr,
    usableGsm: canUseTech('gsm'),
    usableUmts: canUseTech('umts'),
    usableLte: canUseTech('lte'),
  });
  notes.push(...svc.notes);

  if (carriers.length > 1) notes.push(`Carrier aggregation: ${carriers.length} carriers, ${totalBw.toFixed(0)} MHz aggregated (device limit ${device.maxAggregatedBW_MHz} MHz)`);
  if (load > 0.75) notes.push(`High cell load (${(load * 100).toFixed(0)}%): user throughput reduced`);
  if (backhaulBottleneck) notes.push(`Backhaul-limited: ${bh?.capacityMbps} Mbps backhaul, ~${activeUsers} active users share it`);
  if (share < 1) notes.push(`Shared network access (${sAccess.accessType.toUpperCase()}): ${(share * 100).toFixed(0)}% capacity share`);
  if (sRaw.indoor) notes.push('Receiver indoors: penetration loss applied');
  if (!sRaw.terrainAvailable) notes.push('Terrain profile unavailable for this point');
  const modBitsNote = `Device limits: ${device.mimoLayers}xMIMO, ${bitsCap(device, sAccess.cell.tech) === 8 ? '256QAM' : bitsCap(device, sAccess.cell.tech) === 6 ? '64QAM' : bitsCap(device, sAccess.cell.tech) === 4 ? '16QAM' : 'QPSK'}, ${device.ca ? `CA up to ${device.maxCarriers} carriers` : 'no CA'}`;
  notes.push(modBitsNote);

  const metricName = sAccess.cell.tech === 'gsm' ? 'RSSI' : sAccess.cell.tech === 'umts' ? 'RSCP' : sAccess.cell.tech === 'lte' ? 'RSRP' : 'SS-RSRP';
  const servingInfo: ServingInfo = {
    siteId: sAccess.site.id, siteName: sAccess.site.name, cellId: sAccess.cell.id, cellName: sAccess.cell.name,
    operatorId, hostOperatorId: sAccess.hostId, tech: servingTech, nrMode: servingNrMode,
    bandId: sAccess.cell.bandId, bandName: sAccess.band.name, accessType: sAccess.accessType,
    sector: sRaw.sector, distanceKm: sRaw.distanceKm, metricName, rsrp: sRaw.rxDbm,
    rsrq: servingTech === 'lte' || servingTech === 'nr' ? sinr.rsrqDb : undefined,
    sinr: sinr.sinrDb, rssi: sAccess.cell.tech === 'gsm' ? sRaw.rxDbm : undefined,
    pathLossDb: sRaw.pathLossDb, model: sRaw.model, los: sRaw.los, strictLos: sRaw.strictLos,
    terrainLossDb: sRaw.terrainLossDb, buildingLossDb: sRaw.buildingLossDb, indoorLossDb: sRaw.indoorLossDb,
    indoor: sRaw.indoor, shadowDb: sRaw.shadowDb, antennaElevationM: sRaw.txAbsElevM,
    antennaGainDb: sRaw.antennaGainDb, noiseDbm: sinr.noiseEffDbm, interferenceDbm: sinr.interferenceDbm,
    dlCenterMHz: sRaw.freqMHz, bandwidthMHz: sAccess.cell.bandwidthMHz, environment: env,
  };

  return {
    lat, lng, operatorId, found: true,
    serving: servingInfo, carriers,
    tech: servingTech, nrMode: servingNrMode,
    rsrp: sRaw.rxDbm, rsrq: servingInfo.rsrq, sinr: sinr.sinrDb, rssi: servingInfo.rssi,
    dlMbps: dl, ulMbps: ul, latencyMs: Math.round(latencyMs), load,
    backhaulCapacityMbps: bh?.capacityMbps, backhaulLatencyMs: bh?.latencyMs, backhaulBottleneck,
    cellTheoreticalPeakMbps: cellTheoreticalPeakMbps(sAccess.cell),
    cellUserPeakMbps: radioDlPeak,
    modulation: pcc.modulation, layers: pcc.layers, usedBandwidthMHz: pcc.usedBwMHz,
    voice: svc.voice, services: svc.services, notes, env,
  };
}

// ---------------------------------------------------------------------------
// Coverage grid
// ---------------------------------------------------------------------------

export type CoverageLayer =
  | '2g' | '3g' | '4g' | '5g-nsa' | '5g-sa'
  | 'rsrp' | 'rsrq' | 'sinr' | 'interference' | 'dl' | 'ul' | 'congestion'
  | 'all-tech';

export const TECH_CODE: Record<string, number> = { none: 0, gsm: 1, umts: 2, lte: 3, 'nr-nsa': 4, 'nr-sa': 5 };

export interface CoverageSummary {
  totalPoints: number;
  coveredPoints: number;
  coveredFraction: number;
  areaKm2: number;
  techCounts: { gsm: number; umts: number; lte: number; 'nr-nsa': number; 'nr-sa': number };
  avgRsrp: number | null;
  avgSinr: number | null;
  avgDlMbps: number | null;
  bestDlMbps: number | null;
  avgLoad: number | null;
}

export interface CoverageGridData {
  cols: number;
  rows: number;
  bounds: { west: number; south: number; east: number; north: number };
  operatorId: string;
  deviceId: string;
  computedAt: number;
  durationMs: number;
  // compact per-point arrays (row 0 = north edge, col 0 = west edge; each sample is at the pixel centre)
  found: Uint8Array;
  tech: Uint8Array;
  rsrp: Float32Array;
  rsrq: Float32Array;
  sinr: Float32Array;
  interference: Float32Array;
  dl: Float32Array;
  ul: Float32Array;
  load: Float32Array;
  latency: Float32Array;
  summary: CoverageSummary;
}

export interface CoverageRequest {
  world: WorldState;
  elevation?: ElevationGrid | null;
  buildings?: BuildingLite[] | null;
  operatorId: string;
  deviceId: string;
  bounds: { west: number; south: number; east: number; north: number };
  cols: number;
  rows: number;
  backhaulBySite?: Record<string, SiteBackhaulInfo>;
  /** Fast mode: skip buildings and use simplified terrain for quick overview (less accurate, much faster) */
  fastMode?: boolean;
}

export function computeCoverageGrid(req: CoverageRequest, onProgress?: (doneRows: number, totalRows: number) => void): CoverageGridData {
  const t0 = performance.now();
  const { world, operatorId, deviceId, bounds, cols, rows, fastMode } = req;
  const device = getDevice(deviceId);
  // Fast mode: skip buildings and terrain for a quick overview
  const buildings = fastMode ? null : req.buildings ?? null;
  const elevation = fastMode ? null : req.elevation ?? null;
  const ctx: RadioContext = {
    world,
    elevation,
    buildings,
    backhaulBySite: req.backhaulBySite ?? computeBackhaul(world),
    cellLoad: world.cellLoad,
    cellUsers: world.cellUsers,
  };
  const n = rows * cols;
  const grid: CoverageGridData = {
    cols, rows, bounds, operatorId, deviceId, computedAt: Date.now(), durationMs: 0,
    found: new Uint8Array(n), tech: new Uint8Array(n),
    rsrp: new Float32Array(n).fill(NaN), rsrq: new Float32Array(n).fill(NaN), sinr: new Float32Array(n).fill(NaN),
    interference: new Float32Array(n).fill(NaN), dl: new Float32Array(n).fill(NaN), ul: new Float32Array(n).fill(NaN),
    load: new Float32Array(n).fill(NaN), latency: new Float32Array(n).fill(NaN),
    summary: {
      totalPoints: n, coveredPoints: 0, coveredFraction: 0, areaKm2: 0,
      techCounts: { gsm: 0, umts: 0, lte: 0, 'nr-nsa': 0, 'nr-sa': 0 },
      avgRsrp: null, avgSinr: null, avgDlMbps: null, bestDlMbps: null, avgLoad: null,
    },
  };
  const lngSpan = bounds.east - bounds.west;
  const latSpan = bounds.north - bounds.south;
  // Static lookups (accessible cells, sites, bands) are built once for the whole grid.
  const pre = prepareEval(world, operatorId);
  // Grid samples sit at pixel centres, so a raster image drawn over the bounds lines up exactly.
  const dLng = lngSpan / cols;
  const dLat = latSpan / rows;
  let sumRsrp = 0, sumSinr = 0, sumDl = 0, sumLoad = 0;
  let covered = 0;
  let bestDl = 0;
  for (let r = 0; r < rows; r++) {
    const lat = bounds.north - (r + 0.5) * dLat;
    for (let c = 0; c < cols; c++) {
      const lng = bounds.west + (c + 0.5) * dLng;
      const idx = r * cols + c;
      try {
        const res = evaluatePoint(world, ctx, operatorId, device, lat, lng, undefined, pre);
        if (!res.found || !res.serving) continue;
        grid.found[idx] = 1;
        const tc = res.tech === 'nr' ? (res.nrMode === 'sa' ? 5 : 4) : TECH_CODE[res.tech ?? 'none'] ?? 0;
        grid.tech[idx] = tc;
        grid.rsrp[idx] = res.rsrp ?? NaN;
        grid.rsrq[idx] = res.rsrq ?? NaN;
        grid.sinr[idx] = res.sinr ?? NaN;
        grid.interference[idx] = res.serving.interferenceDbm;
        grid.dl[idx] = res.dlMbps ?? NaN;
        grid.ul[idx] = res.ulMbps ?? NaN;
        grid.load[idx] = res.load ?? NaN;
        grid.latency[idx] = res.latencyMs ?? NaN;
        covered++;
        if (tc === 1) grid.summary.techCounts.gsm++;
        else if (tc === 2) grid.summary.techCounts.umts++;
        else if (tc === 3) grid.summary.techCounts.lte++;
        else if (tc === 4) grid.summary.techCounts['nr-nsa']++;
        else if (tc === 5) grid.summary.techCounts['nr-sa']++;
        if (isFinite(grid.rsrp[idx])) sumRsrp += grid.rsrp[idx];
        if (isFinite(grid.sinr[idx])) sumSinr += grid.sinr[idx];
        if (isFinite(grid.dl[idx])) { sumDl += grid.dl[idx]; if (grid.dl[idx] > bestDl) bestDl = grid.dl[idx]; }
        if (isFinite(grid.load[idx])) sumLoad += grid.load[idx];
      } catch {
        /* keep point empty */
      }
    }
    if (onProgress) onProgress(r + 1, rows);
  }
  const midLat = (bounds.north + bounds.south) / 2;
  const widthKm = haversineKm(midLat, bounds.west, midLat, bounds.east);
  const heightKm = haversineKm(bounds.south, (bounds.west + bounds.east) / 2, bounds.north, (bounds.west + bounds.east) / 2);
  grid.summary.coveredPoints = covered;
  grid.summary.coveredFraction = n > 0 ? covered / n : 0;
  grid.summary.areaKm2 = widthKm * heightKm;
  if (covered > 0) {
    grid.summary.avgRsrp = sumRsrp / covered;
    grid.summary.avgSinr = sumSinr / covered;
    grid.summary.avgDlMbps = sumDl / covered;
    grid.summary.bestDlMbps = bestDl;
    grid.summary.avgLoad = sumLoad / covered;
  }
  grid.durationMs = Math.round(performance.now() - t0);
  return grid;
}

/** Map a coverage layer to a numeric value at grid index; null = transparent. */
export function layerValueAt(grid: CoverageGridData, layer: CoverageLayer, idx: number): number | null {
  if (!grid.found[idx]) return null;
  const t = grid.tech[idx];
  switch (layer) {
    case '2g': return t === 1 ? grid.rsrp[idx] : null;
    case '3g': return t === 2 ? grid.rsrp[idx] : null;
    case '4g': return t === 3 ? grid.rsrp[idx] : null;
    case '5g-nsa': return t === 4 ? grid.rsrp[idx] : null;
    case '5g-sa': return t === 5 ? grid.rsrp[idx] : null;
    case 'rsrp': return grid.rsrp[idx];
    case 'rsrq': return grid.rsrq[idx];
    case 'sinr': return grid.sinr[idx];
    case 'interference': return grid.interference[idx];
    case 'dl': return grid.dl[idx];
    case 'ul': return grid.ul[idx];
    case 'congestion': return grid.load[idx];
    case 'all-tech': return t === 0 ? null : t;
  }
}

/** Per-cell metric helper for other modules (analytics, market model). */
export function bestAccessAtSite(world: WorldState, operatorId: string, lat: number, lng: number, deviceId = 'mid-range'): PointResult {
  const ctx: RadioContext = {
    world,
    elevation: null,
    buildings: null,
    backhaulBySite: computeBackhaul(world),
    cellLoad: world.cellLoad,
    cellUsers: world.cellUsers,
  };
  return evaluatePoint(world, ctx, operatorId, deviceId, lat, lng);
}

export function operatorName(world: WorldState, id: string): string {
  return world.operators.find((o) => o.id === id)?.name ?? id;
}

export function getOperatorById(world: WorldState, id: string): Operator | undefined {
  return world.operators.find((o) => o.id === id);
}

export function resolveAccessCore(world: WorldState, opId: string, accessType: AccessType, hostId: string) {
  return resolveCore(world, opId, accessType, hostId);
}
