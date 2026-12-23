// World creation, incumbent network generation, save validation and migration.

import { getBand, defaultCenterFreq } from '../data/bands';
import { getCountry, COUNTRIES_BY_CODE } from '../data/countries';
import type {
  AIStrategy, Operator, WorldState, Site, Cell, SpectrumLicense, BackhaulLink, Agreement, SiteType, CellTech, CompanyType, WorldSettings,
  WorldMode, TurnaroundState, CareerState, AutoBuildConfig,
} from './types';
import {
  MOBILE_PENETRATION, SITE_SPEC_BY_TYPE, antennaDefaults, backhaulLatency, placeSite, refreshSiteStatuses,
  type AntennaPresetId,
} from './construction';
import { buyFromPool, grantExperimentalLicense, nextId } from './spectrum';
import { hashString, mulberry32, haversineKm, clamp } from './geo';
import { sampleElevation, syntheticElevation, type ElevationGrid } from './elevation';
import { makeAIProfile, makeIncumbentAIProfile } from './operatorAI';
import { ensureFirstAuction } from './auctions';
import { buildPopulationAreas, ensureCustomerModel } from './customers';
import { computeBackhaul, evaluatePoint, type RadioContext } from './radio';
import { ensureRoaming } from './roaming';
import { ensureDefaultFixedTariff } from './fixed';
import { ensureResearch } from './research';

export const WORLD_VERSION = 7;
export const HOUR_MS = 3600000;
export const DAY_MS = 86400000;
export const MONTH_MS = 30 * DAY_MS;

/** Annual interest rate on the player's legacy debt when no turnaround baseline is present. */
export const PLAYER_DEBT_RATE_PCT = 9;

/** Default automated tower construction settings for the player (off until enabled). */
export const DEFAULT_AUTO_BUILD: AutoBuildConfig = {
  enabled: false,
  monthlyBudget: 2_000_000,
  strategy: 'balanced',
  siteType: 'auto',
  maxSitesPerMonth: 2,
  techPreference: ['nr', 'lte', 'umts', 'gsm'],
  totalSpent: 0,
  totalSites: 0,
  totalCells: 0,
};

export const DEFAULT_SETTINGS: WorldSettings = {
  creativeMode: true,
  experimentalMode: false,
  floorHeightM: 3.2,
  terrainExaggeration: 1.2,
  showBuildings: true,
  showCoverage: true,
  showTowers: true,
  autoBackhaul: true,
  aiEnabled: true,
  auctionsEnabled: true,
  frontierSpectrum: true,
  bankruptcyEnabled: true,
  autoBuild: { ...DEFAULT_AUTO_BUILD },
  graphicsQuality: 'normal',
  advisorEnabled: true,
};

/** Strategy cycle used for reference incumbents (deterministic, configurable in the UI). */
export const INCUMBENT_STRATEGIES: AIStrategy[] = ['coverage', 'premium', 'capacity', 'budget', 'challenger'];
export const AI_STARTING_CASH: Record<AIStrategy, number> = {
  coverage: 120_000_000, capacity: 130_000_000, budget: 70_000_000, premium: 140_000_000, challenger: 110_000_000,
};
const CAREER_STARTING_CASH = 30_000_000;
const TURNAROUND_LEGACY_LICENSES: [string, number][] = [
  ['GSM-900', 10], ['LTE-B8', 10], ['LTE-B20', 10], ['LTE-B3', 15], ['NR-n78', 40],
];

export interface CreateWorldOptions {
  name: string;
  countryCode: string;
  companyName: string;
  shortName: string;
  color: string;
  companyType: CompanyType;
  creativeMode: boolean;
  start: [number, number]; // [lng, lat]
  starterSpectrum: boolean;
  mvnoModel?: 'light' | 'full';
  /** Game mode; default 'sandbox'. Turnaround forces an MNO with a prebuilt legacy network and debt. */
  mode?: WorldMode;
}

// ---------------------------------------------------------------------------
// Low-level builders shared by incumbents, turnaround and player setup
// ---------------------------------------------------------------------------

function pushCell(
  world: WorldState, operatorId: string, site: Site, tech: CellTech, nrMode: 'nsa' | 'sa' | undefined,
  bandId: string, bandwidthMHz: number, licenseId: string, presetId: AntennaPresetId,
): Cell | null {
  const band = getBand(bandId);
  if (!band) return null;
  const d = antennaDefaults(tech, nrMode, presetId);
  const c = defaultCenterFreq(band, bandwidthMHz);
  const label = tech === 'nr' ? (nrMode === 'sa' ? 'NR SA' : 'NR NSA') : tech.toUpperCase();
  const cell: Cell = {
    id: nextId(world, 'cell'),
    siteId: site.id,
    operatorId,
    name: `${site.name} · ${label} ${band.id.replace(/^[A-Z]+-/, '')} ${bandwidthMHz}M`,
    tech,
    nrMode: tech === 'nr' ? (nrMode ?? 'nsa') : undefined,
    bandId,
    licenseId,
    bandwidthMHz,
    dlCenterMHz: c.dl,
    ulCenterMHz: c.ul,
    sectors: d.sectors,
    azimuthDeg: d.azimuthDeg + (((hashString(site.id + tech) % 3) - 1) * 10),
    antennaGainDbi: d.antennaGainDbi,
    beamwidthDeg: d.beamwidthDeg,
    tiltDeg: d.tiltDeg,
    txPowerDbm: d.txPowerDbm,
    mimoLayers: d.mimoLayers,
    massiveMimo: d.massiveMimo,
    active: true,
  };
  world.cells.push(cell);
  return cell;
}

function addLicense(
  world: WorldState, operatorId: string, bandId: string, bandwidthMHz: number, source: string,
  opts: { acquisitionCost?: number; acquiredAt?: number; expiresAt?: number | null } = {},
): SpectrumLicense | null {
  const band = getBand(bandId);
  if (!band) return null;
  const c = defaultCenterFreq(band, bandwidthMHz);
  const half = bandwidthMHz / 2;
  const lic: SpectrumLicense = {
    id: nextId(world, 'lic'), countryCode: world.countryCode, operatorId, bandId, tech: band.tech,
    bandwidthMHz, dlLowMHz: c.dl - half, dlHighMHz: c.dl + half,
    ulLowMHz: band.duplex === 'FDD' || band.duplex === 'SUL' || band.duplex === 'TDD' ? c.ul - half : undefined,
    ulHighMHz: band.duplex === 'FDD' || band.duplex === 'SUL' || band.duplex === 'TDD' ? c.ul + half : undefined,
    region: '', acquiredAt: opts.acquiredAt ?? world.date, expiresAt: opts.expiresAt === undefined ? null : opts.expiresAt,
    acquisitionCost: opts.acquisitionCost ?? 0, experimental: false, source,
  };
  world.licenses.push(lic);
  return lic;
}

/** Legacy 2G/3G/LTE/5G radio stack built only from the licenses an operator actually holds. */
function deployStack(
  world: WorldState, op: Operator, site: Site,
  opts: { gsm?: boolean; umts?: boolean; maxLte?: number; nr?: boolean; nrPreset?: AntennaPresetId } = {},
): void {
  const lic = (predicate: (l: SpectrumLicense) => boolean) => world.licenses.filter((l) => l.operatorId === op.id && predicate(l));
  let hasLteAnchor = false;

  if (op.type === 'mno' && opts.gsm) {
    const gl = lic((l) => l.tech === 'gsm')[0];
    if (gl && getBand(gl.bandId)) {
      const bw = Math.min(0.2, gl.bandwidthMHz);
      if (bw > 0) pushCell(world, op.id, site, 'gsm', undefined, gl.bandId, bw, gl.id, 'macro3');
    }
  }

  if (op.type === 'mno' && opts.umts) {
    for (const l of lic((l) => l.tech === 'lte')) {
      const b = getBand(l.bandId);
      if (!b) continue;
      const umtsBandId = `UMTS-B${b.bandNumber}`;
      if (!getBand(umtsBandId) || l.bandwidthMHz < 5) continue;
      if (pushCell(world, op.id, site, 'umts', undefined, umtsBandId, 5, l.id, 'macro3')) break;
    }
  }

  const maxLte = opts.maxLte ?? 2;
  if (maxLte > 0) {
    const lteLs = lic((l) => l.tech === 'lte').sort((a, b) => b.bandwidthMHz - a.bandwidthMHz);
    let count = 0;
    for (const l of lteLs) {
      if (count >= maxLte) break;
      const b = getBand(l.bandId);
      if (!b) continue;
      const bw = Math.max(0, ...b.channelBandwidthsMHz.filter((x) => x <= Math.min(20, l.bandwidthMHz) + 0.01));
      if (!(bw > 0)) continue;
      if (pushCell(world, op.id, site, 'lte', undefined, l.bandId, bw, l.id, 'macro3')) {
        count++;
        hasLteAnchor = true;
      }
    }
  }

  if (op.type === 'mno' && opts.nr) {
    const nl = lic((l) => l.tech === 'nr')[0];
    const b = nl ? getBand(nl.bandId) : undefined;
    if (nl && b) {
      const cap = b.fr === 'FR2' ? 400 : 100;
      const bw = Math.max(0, ...b.channelBandwidthsMHz.filter((x) => x <= Math.min(nl.bandwidthMHz, cap) + 0.01));
      if (bw > 0) {
        if (op.core.fiveGC && op.core.epc) pushCell(world, op.id, site, 'nr', 'sa', nl.bandId, bw, nl.id, opts.nrPreset ?? 'highcap');
        else if (op.core.epc && hasLteAnchor) pushCell(world, op.id, site, 'nr', 'nsa', nl.bandId, bw, nl.id, opts.nrPreset ?? 'macro3');
      }
    }
  }
}

function fibreLink(world: WorldState, ownerId: string, site: Site, popId: string, capacityMbps: number): void {
  const op = world.operators.find((o) => o.id === popId);
  const dist = op ? haversineKm(site.lat, site.lng, op.hq.lat, op.hq.lng) : 0;
  const link: BackhaulLink = {
    id: nextId(world, 'bh'),
    type: 'fibre',
    ownerId,
    fromSiteId: site.id,
    toPopOf: popId,
    capacityMbps,
    latencyMs: backhaulLatency('fibre', dist),
    distanceKm: Math.round(dist * 10) / 10,
    installCost: 0,
    monthlyCost: 0,
    active: true,
  };
  world.backhaul.push(link);
}

/**
 * Build the sample network of a reference incumbent MNO.
 * Every city gets a macro site; the four largest cities also get a second capacity
 * site a few km away, so the rendered incumbent network is denser (2G on the macro
 * layer only, 3G/4G/5G on both layers).
 */
function generateIncumbentSites(world: WorldState, operatorId: string, color: string): void {
  const country = getCountry(world.countryCode);
  const op = world.operators.find((o) => o.id === operatorId);
  if (!op) return;
  const cityList = country.cities;
  const rnd = mulberry32(hashString(operatorId + country.code));
  let siteIndex = 0;

  for (let ci = 0; ci < cityList.length; ci++) {
    const city = cityList[ci];
    const towers = ci < 4 ? 2 : 1;
    for (let ti = 0; ti < towers; ti++) {
      let lat = city.lat + (rnd() - 0.5) * 0.012;
      let lng = city.lng + (rnd() - 0.5) * 0.016;
      if (ti > 0) {
        // second capacity tower 2.5–4.5 km from the city centre in a deterministic direction
        const ang = rnd() * Math.PI * 2;
        const radiusDeg = 0.022 + rnd() * 0.018;
        lat = city.lat + Math.cos(ang) * radiusDeg;
        lng = city.lng + (Math.sin(ang) * radiusDeg) / Math.max(0.25, Math.cos((city.lat * Math.PI) / 180));
      }
      const type: SiteType = ti === 0 ? (ci < 4 ? 'lattice' : 'monopole') : ci < 2 ? 'lattice' : 'monopole';
      const spec = SITE_SPEC_BY_TYPE[type];
      // Use the local elevation grid value when available (refreshed later); synthetic seed otherwise.
      const elev = world.settings ? syntheticElevation(lat, lng) : 0;
      siteIndex++;
      const site: Site = {
        id: nextId(world, 'site'),
        name: `${op.shortName} ${city.name}${ti > 0 ? ` ${ti + 1}` : ''}`,
        ownerId: operatorId,
        type,
        lat, lng,
        groundElevM: Math.round(elev),
        groundElevSource: 'unknown',
        towerHeightM: spec.defaultTowerHeightM,
        powerCapacityW: spec.powerCapacityW,
        builtAt: world.date,
        installCost: 0,
        monthlyCost: spec.monthlyCost,
        status: 'no_backhaul',
        nameIndex: siteIndex,
      };
      world.sites.push(site);
      deployStack(world, op, site, {
        gsm: ti === 0, umts: true, maxLte: 2, nr: true,
        nrPreset: op.core.fiveGC ? 'highcap' : 'macro3',
      });
      fibreLink(world, operatorId, site, operatorId, 2500);
    }
  }
  void color;
}

/** Failing-MNO scenario: an old, sparse 2G/3G/4G network, legacy spectrum and immature processes. */
function seedTurnaroundNetwork(world: WorldState, country: ReturnType<typeof getCountry>, player: Operator): void {
  for (const [bandId, bw] of TURNAROUND_LEGACY_LICENSES) {
    addLicense(world, player.id, bandId, bw, 'Inherited legacy spectrum assignment (simulation entity)');
  }
  const cities = country.cities.slice(0, Math.min(5, country.cities.length));
  const rnd = mulberry32(hashString('turnaround:' + country.code));
  cities.forEach((city, i) => {
    const lat = city.lat + (rnd() - 0.5) * 0.014;
    const lng = city.lng + (rnd() - 0.5) * 0.018;
    const type: SiteType = 'monopole';
    const spec = SITE_SPEC_BY_TYPE[type];
    const site: Site = {
      id: nextId(world, 'site'),
      name: `${player.shortName} ${city.name} (legacy)`,
      ownerId: player.id,
      type, lat, lng,
      groundElevM: Math.round(syntheticElevation(lat, lng)),
      groundElevSource: 'unknown',
      towerHeightM: spec.defaultTowerHeightM,
      powerCapacityW: spec.powerCapacityW,
      builtAt: world.date,
      installCost: 0,
      monthlyCost: spec.monthlyCost,
      status: 'no_backhaul',
      nameIndex: i + 1,
    };
    world.sites.push(site);
    // Old network: 2G only on the first two sites, 3G and LTE everywhere, no 5G cells deployed yet.
    deployStack(world, player, site, { gsm: i < 2, umts: true, maxLte: 2, nr: false });
    fibreLink(world, player.id, site, player.id, 600);
  });
}

/** Population coverage of one operator estimated with the real radio engine at all area points. */
function estimateCoveragePct(world: WorldState, opId: string): number {
  const m = ensureCustomerModel(world);
  const ctx: RadioContext = {
    world, elevation: null, buildings: null, backhaulBySite: computeBackhaul(world),
    cellLoad: world.cellLoad, cellUsers: world.cellUsers,
  };
  let total = 0;
  let covered = 0;
  for (const area of m.areas) {
    total += area.population;
    const env = area.kind === 'urban' ? 'urban' : area.kind === 'suburban' ? 'suburban' : 'rural';
    const r = evaluatePoint(world, ctx, opId, 'mid-range', area.lat, area.lng, env);
    if (r.found) covered += area.population;
  }
  return total > 0 ? Math.round((covered / total) * 1000) / 10 : 0;
}

// ---------------------------------------------------------------------------
// World creation
// ---------------------------------------------------------------------------

export function createWorld(opts: CreateWorldOptions): WorldState {
  const country = getCountry(opts.countryCode);
  const startDate = Date.UTC(2026, 0, 1, 8, 0, 0);
  const mode: WorldMode = opts.mode ?? 'sandbox';
  const isTurnaround = mode === 'turnaround';
  const isCareer = mode === 'career';
  // Turnaround is always an MNO with real finances; career campaigns also use real finances.
  const companyType: CompanyType = isTurnaround ? 'mno' : opts.companyType;
  const creativeMode = mode === 'sandbox' ? !!opts.creativeMode : false;
  const mvnoModel = companyType === 'mvno' ? (opts.mvnoModel ?? 'light') : undefined;

  const world: WorldState = {
    version: WORLD_VERSION,
    id: `world-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name: opts.name.trim() || 'New World',
    createdAt: startDate,
    updatedAt: Date.now(),
    countryCode: country.code,
    mapCenter: opts.start,
    mapZoom: country.zoom,
    companyId: 'player',
    date: startDate,
    speed: 1,
    monthIndex: 0,
    operators: [],
    sites: [],
    cells: [],
    licenses: [],
    pool: [],
    backhaul: [],
    agreements: [],
    fixedWholesaleAgreements: [],
    events: [],
    settings: { ...DEFAULT_SETTINGS, creativeMode, autoBuild: { ...DEFAULT_AUTO_BUILD } },
    history: [],
    cellLoad: {},
    cellUsers: {},
    coveragePct: {},
    nextId: 1000,
    nameCounters: {},
    alarms: {},
    auctions: [],
    customers: { areas: buildPopulationAreas(country), cohorts: [], serving: {}, quality: {}, outageHours: {}, history: [] },
    aiDay: -1,
    mode,
    mobileApps: {},
    adCampaigns: [],
    auctionBands: [],
    roaming: { zoneMembers: {}, partnerDeals: [], lastSettlement: {} },
    research: { operators: {} },
    marketing: { umts: '3G', lte: '4G', nrNsa: '5G', nrSa: '5G' },
    partners: { offers: [], contracts: [] },
    reactions: [],
  };

  const addressable = country.population * MOBILE_PENETRATION;

  // --- reference incumbents (the only competing operators; no synthetic entrants) ---
  const shareSum = country.operators.reduce((s, o) => s + o.initialSubscribersShare, 0) || 1;
  const capital = country.cities[0];
  country.operators.forEach((def, i) => {
    const opId = `inc-${country.code}-${i}`;
    const strategy = INCUMBENT_STRATEGIES[i % INCUMBENT_STRATEGIES.length];
    const op: Operator = {
      id: opId,
      name: def.name,
      shortName: def.shortName,
      color: def.color,
      type: 'mno',
      isPlayer: false,
      reference: true,
      countryCode: country.code,
      cash: AI_STARTING_CASH[strategy],
      mcc: country.mcc,
      mnc: def.mnc,
      core: { ...def.core },
      satisfaction: 62,
      subscribers: Math.round(addressable * (def.initialSubscribersShare / shareSum)),
      fixedSubscribers: 0,
      tariffs: [{
        id: nextId(world, 'tariff'), operatorId: opId, name: def.tariff.name, type: 'postpaid',
        monthlyFee: def.tariff.monthlyFee, dataGb: def.tariff.dataGb, voiceMinutes: 3000, sms: 500, roaming: true, active: true,
        fiveG: true, contractMonths: strategy === 'premium' ? 24 : 0,
      }],
      hq: { lat: capital.lat, lng: capital.lng, name: capital.name },
      employees: 200,
      subHistory: [],
      totalRevenue: 0,
      totalOpex: 0,
      ai: makeIncumbentAIProfile(strategy, AI_STARTING_CASH[strategy]),
      debt: 0,
      reputation: strategy === 'premium' ? 66 : strategy === 'budget' ? 50 : 60,
    };
    world.operators.push(op);
    for (const l of def.licenses) {
      addLicense(world, opId, l.bandId, l.bandwidthMHz, 'Reference incumbent assignment (simulation entity, indicative data)');
    }
  });

  // --- auction pool ---
  for (const p of country.pool) {
    world.pool.push({ ...p, countryCode: country.code, id: nextId(world, 'pool') });
  }

  // --- player company ---
  const playerCore: Operator['core'] = companyType === 'mno'
    ? { gsm: true, umts: true, epc: true, fiveGC: false, ims: false }
    : companyType === 'mvno'
      ? (mvnoModel === 'full' ? { gsm: false, umts: false, epc: true, fiveGC: false, ims: false } : { gsm: false, umts: false, epc: false, fiveGC: false, ims: false })
      : { gsm: false, umts: false, epc: false, fiveGC: false, ims: false };

  const turnaroundSubs = Math.max(8, Math.round(addressable * 0.0075));
  const turnaroundCash = Math.max(2_000_000, Math.round((addressable * 1.5) / 1000) * 1000);
  const turnaroundDebt = Math.max(3_000_000, Math.round((addressable * 9.5) / 100_000) * 100_000);
  const startingCash = isTurnaround
    ? turnaroundCash
    : creativeMode ? 1e12 : isCareer ? CAREER_STARTING_CASH : 150e6;

  const player: Operator = {
    id: 'player',
    name: opts.companyName.trim() || 'samtel.',
    shortName: opts.shortName.trim() || 'samtel',
    color: opts.color || '#22d3ee',
    type: companyType,
    isPlayer: true,
    reference: false,
    countryCode: country.code,
    cash: startingCash,
    mcc: country.mcc,
    mnc: '99',
    core: playerCore,
    mvnoModel,
    satisfaction: isTurnaround ? 34 : 55,
    subscribers: isTurnaround ? turnaroundSubs : 0,
    fixedSubscribers: 0,
    tariffs: [],
    hq: { lat: opts.start[1], lng: opts.start[0], name: 'Headquarters' },
    employees: 25,
    subHistory: [],
    totalRevenue: 0,
    totalOpex: 0,
  };
  if (isTurnaround) {
    player.debt = turnaroundDebt;
    player.reputation = 36;
    // Legacy, uncompetitive retail plans (the player can reprice or replace them in Subscribers).
    player.tariffs = [
      { id: nextId(world, 'tariff'), operatorId: 'player', name: 'Classic 8 GB', type: 'postpaid', monthlyFee: 24, dataGb: 8, voiceMinutes: 1000, sms: 100, roaming: false, active: true },
      { id: nextId(world, 'tariff'), operatorId: 'player', name: 'Legacy 3 GB', type: 'prepaid', monthlyFee: 15, dataGb: 3, voiceMinutes: 300, sms: 50, roaming: false, active: true },
    ];
  } else if (companyType === 'mno') {
    player.tariffs = [
      { id: nextId(world, 'tariff'), operatorId: 'player', name: 'Standard 20 GB', type: 'postpaid', monthlyFee: 20, dataGb: 20, voiceMinutes: 3000, sms: 500, roaming: true, active: true },
      { id: nextId(world, 'tariff'), operatorId: 'player', name: 'Prepaid 10 GB', type: 'prepaid', monthlyFee: 11, dataGb: 10, voiceMinutes: 300, sms: 100, roaming: false, active: true },
    ];
  } else if (companyType === 'mvno') {
    player.tariffs = [
      { id: nextId(world, 'tariff'), operatorId: 'player', name: 'Value 15 GB', type: 'postpaid', monthlyFee: 14, dataGb: 15, voiceMinutes: 3000, sms: 500, roaming: false, active: true },
      { id: nextId(world, 'tariff'), operatorId: 'player', name: 'Starter 5 GB', type: 'prepaid', monthlyFee: 7, dataGb: 5, voiceMinutes: 200, sms: 100, roaming: false, active: true },
    ];
  }
  world.operators.push(player);

  // --- incumbent networks ---
  for (const op of world.operators.filter((o) => o.reference)) {
    generateIncumbentSites(world, op.id, op.color);
  }

  if (isTurnaround) {
    // --- prebuilt failing network (no starter experimental spectrum, no MVNO host) ---
    seedTurnaroundNetwork(world, country, player);
  } else if (companyType === 'mno' && opts.starterSpectrum) {
    // --- player starter spectrum (experimental sandbox licenses) ---
    const bandPrefLte = ['LTE-B3', 'LTE-B20', 'LTE-B28', 'LTE-B2', 'LTE-B66', 'LTE-B1', 'LTE-B8', 'LTE-B7', 'LTE-B5', 'LTE-B12', 'LTE-B4', 'LTE-B71', 'LTE-B38', 'LTE-B40'];
    const bandPrefNr = ['NR-n78', 'NR-n77', 'NR-n41', 'NR-n1', 'NR-n3', 'NR-n28', 'NR-n71', 'NR-n5', 'NR-n66'];
    const pick = (prefs: string[]) => prefs.map((b) => world.pool.find((p) => p.bandId === b)).filter((p): p is NonNullable<typeof p> => !!p);
    const ltePicks = pick(bandPrefLte).slice(0, 2);
    const nrPicks = pick(bandPrefNr).slice(0, 1);
    for (const p of ltePicks) {
      const band = getBand(p.bandId);
      if (!band) continue;
      const bw = Math.max(...band.channelBandwidthsMHz.filter((x) => x <= Math.min(p.availableMHz, 20) + 0.001));
      if (bw > 0) grantExperimentalLicense(world, 'player', p.bandId, bw);
    }
    for (const p of nrPicks) {
      const band = getBand(p.bandId);
      if (!band) continue;
      const cap = band.fr === 'FR2' ? 400 : 100;
      const bw = Math.max(...band.channelBandwidthsMHz.filter((x) => x <= Math.min(p.availableMHz, cap) + 0.001));
      if (bw > 0) grantExperimentalLicense(world, 'player', p.bandId, bw);
    }
  }

  // --- MVNO wholesale agreement with the largest incumbent ---
  if (companyType === 'mvno') {
    const host = [...world.operators].filter((o) => o.reference).sort((a, b) => b.subscribers - a.subscribers)[0];
    if (host) {
      player.hostOperatorId = host.id;
      const ag: Agreement = {
        id: nextId(world, 'agr'), type: 'mvno_wholesale', hostId: host.id, tenantId: 'player', siteIds: [] as string[],
        technologies: ['gsm', 'umts', 'lte', 'nr'], wholesalePerGb: 0.8, fixedMonthly: 0, perSubMonthly: 5,
        dataAllowanceGb: 30, startDate: startDate, durationMonths: 360, active: true, status: 'active',
        note: 'Wholesale access agreement (MVNO)',
      };
      world.agreements.push(ag);
    }
  }

  refreshSiteStatuses(world);
  // customer model initial cohorts (from starting subscriber bases)
  ensureCustomerModel(world);
  // regulator announces the first spectrum auction
  ensureFirstAuction(world);
  // roaming state: reference incumbents in EU/EEA markets start as RLAH zone partners
  ensureRoaming(world);

  // --- mode-specific state ---
  if (isTurnaround) {
    refreshSiteStatuses(world);
    const coverage = estimateCoveragePct(world, player.id);
    world.coveragePct[player.id] = coverage;
    world.turnaround = {
      startedAt: startDate,
      initialDebt: turnaroundDebt,
      initialCash: turnaroundCash,
      initialSubscribers: turnaroundSubs,
      initialSatisfaction: player.satisfaction,
      initialCoveragePct: coverage,
      debtRatePct: PLAYER_DEBT_RATE_PCT,
      reward: Math.round(clamp(addressable * 0.25, 200_000, 8_000_000) / 10_000) * 10_000,
      completed: false,
    };
  }
  if (isCareer) {
    world.career = { track: player.type, stage: 0, completed: [], totalReward: 0 };
  }

  const modeLabel = isTurnaround ? ' — failing MNO turnaround' : isCareer ? ' — career mode' : '';
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'World',
    message: `World "${world.name}" created in ${country.name}. Company: ${player.name} (${companyType === 'mno' ? 'MNO' : companyType === 'infra' ? 'Infrastructure provider' : 'MVNO'}).${modeLabel}`,
    operatorId: 'player',
  });
  world.updatedAt = Date.now();
  return world;
}

/** Sample terrain elevation for all sites (updates unknown / synthetic values when inside the grid). */
export function refreshSiteElevations(world: WorldState, grid: ElevationGrid | null): number {
  if (!grid) return 0;
  let updated = 0;
  for (const site of world.sites) {
    if (site.lat < grid.minLat || site.lat > grid.maxLat || site.lng < grid.minLng || site.lng > grid.maxLng) continue;
    const s = sampleElevation(grid, site.lat, site.lng);
    if (s.source !== 'terrarium') continue;
    const rounded = Math.round(s.value * 10) / 10;
    if (site.groundElevSource !== 'terrarium' || Math.abs(site.groundElevM - rounded) > 0.5) {
      site.groundElevM = rounded;
      site.groundElevSource = 'terrarium';
      updated++;
    }
  }
  return updated;
}

/** Update map view hints stored in the world. */
export function setWorldView(world: WorldState, center: [number, number], zoom: number): void {
  world.mapCenter = center;
  world.mapZoom = zoom;
}

// ---------------------------------------------------------------------------
// Save validation & migration
// ---------------------------------------------------------------------------

export interface ImportValidation {
  ok: boolean;
  errors: string[];
  warnings: string[];
  world?: WorldState;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Validate an imported/saved world object. Older versions are migrated here.
 * Never throw: return a structured list of errors instead.
 */
export function validateAndMigrateWorld(input: unknown): ImportValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!isObj(input)) return { ok: false, errors: ['File is not a JSON object'], warnings };
  const raw = input as Record<string, unknown>;
  const version = typeof raw.version === 'number' ? raw.version : NaN;
  if (!isFinite(version)) errors.push('Missing or invalid "version" field');
  else if (version > WORLD_VERSION) errors.push(`Save version ${version} is newer than this application supports (${WORLD_VERSION})`);
  if (version < 1 && isFinite(version)) warnings.push(`Migrating save from version ${version} to ${WORLD_VERSION}`);

  const reqStr = (key: string) => {
    if (typeof raw[key] !== 'string' || !(raw[key] as string).length) errors.push(`Missing or invalid "${key}"`);
  };
  reqStr('name');
  reqStr('countryCode');
  if (typeof raw.countryCode === 'string' && !COUNTRIES_BY_CODE[raw.countryCode]) {
    errors.push(`Unknown country code "${String(raw.countryCode)}"`);
  }
  for (const key of ['operators', 'sites', 'cells', 'licenses', 'backhaul', 'agreements']) {
    if (!Array.isArray(raw[key])) errors.push(`Missing or invalid array "${key}"`);
  }
  if (!Array.isArray(raw.events)) warnings.push('Missing events array: initialized empty');
  if (!Array.isArray(raw.history)) warnings.push('Missing history array: initialized empty');
  if (!isObj(raw.settings)) warnings.push('Missing settings object: defaults applied');

  if (errors.length > 0) return { ok: false, errors, warnings };

  const world = raw as unknown as WorldState;
  // --- basic field-level validation ---
  const siteIds = new Set<string>();
  world.sites.forEach((s, i) => {
    if (!isObj(s) || typeof s.id !== 'string' || typeof s.lat !== 'number' || typeof s.lng !== 'number' || !isFinite(s.lat) || !isFinite(s.lng) || Math.abs(s.lat) > 90 || Math.abs(s.lng) > 180) {
      errors.push(`Invalid site at index ${i}`);
      return;
    }
    if (siteIds.has(s.id)) errors.push(`Duplicate site id ${s.id}`);
    siteIds.add(s.id);
  });
  world.cells.forEach((c, i) => {
    if (!isObj(c) || typeof c.id !== 'string' || typeof c.siteId !== 'string' || typeof c.bandId !== 'string') {
      errors.push(`Invalid cell at index ${i}`);
      return;
    }
    if (!siteIds.has(c.siteId)) errors.push(`Cell ${c.id} references missing site ${c.siteId}`);
    if (!getBand(c.bandId)) errors.push(`Cell ${c.id} references unknown band ${c.bandId}`);
  });
  world.operators.forEach((o, i) => {
    if (!isObj(o) || typeof o.id !== 'string' || typeof o.name !== 'string') errors.push(`Invalid operator at index ${i}`);
  });
  if (!world.operators.some((o) => o.id === world.companyId)) errors.push('Player company operator is missing');
  world.backhaul.forEach((l, i) => {
    if (!isObj(l) || typeof l.id !== 'string' || typeof l.fromSiteId !== 'string' || typeof l.capacityMbps !== 'number') {
      errors.push(`Invalid backhaul link at index ${i}`);
    }
  });
  world.licenses.forEach((l, i) => {
    if (!isObj(l) || typeof l.id !== 'string' || typeof l.bandId !== 'string' || typeof l.bandwidthMHz !== 'number') {
      errors.push(`Invalid spectrum license at index ${i}`);
    }
  });

  if (errors.length > 0) return { ok: false, errors, warnings };

  // --- migrations / defaults for optional fields ---
  const prevVersion = isFinite(version) ? version : 1;
  if (prevVersion < 2) warnings.push(`Migrated save from version ${prevVersion} to ${WORLD_VERSION}: added AI operator profiles, spectrum auctions and the customer cohort model`);
  world.version = WORLD_VERSION;
  const rawSettings: Partial<WorldSettings> = isObj(world.settings) ? (world.settings as Partial<WorldSettings>) : {};
  world.settings = { ...DEFAULT_SETTINGS, ...rawSettings };
  {
    const rawAuto: Partial<AutoBuildConfig> = isObj(rawSettings.autoBuild) ? (rawSettings.autoBuild as Partial<AutoBuildConfig>) : {};
    const pref: CellTech[] = Array.isArray(rawAuto.techPreference)
      ? rawAuto.techPreference.filter((t): t is CellTech => t === 'gsm' || t === 'umts' || t === 'lte' || t === 'nr')
      : [];
    world.settings.autoBuild = {
      ...DEFAULT_AUTO_BUILD,
      ...rawAuto,
      enabled: !!rawAuto.enabled,
      monthlyBudget: typeof rawAuto.monthlyBudget === 'number' && isFinite(rawAuto.monthlyBudget) && rawAuto.monthlyBudget >= 0 ? rawAuto.monthlyBudget : DEFAULT_AUTO_BUILD.monthlyBudget,
      strategy: rawAuto.strategy === 'coverage' || rawAuto.strategy === 'capacity' || rawAuto.strategy === 'balanced' || rawAuto.strategy === 'rural' ? rawAuto.strategy : 'balanced',
      siteType: rawAuto.siteType === 'greenfield' || rawAuto.siteType === 'monopole' || rawAuto.siteType === 'lattice' || rawAuto.siteType === 'smallcell' || rawAuto.siteType === 'auto' ? rawAuto.siteType : 'auto',
      maxSitesPerMonth: typeof rawAuto.maxSitesPerMonth === 'number' && isFinite(rawAuto.maxSitesPerMonth) ? Math.max(1, Math.min(20, Math.round(rawAuto.maxSitesPerMonth))) : DEFAULT_AUTO_BUILD.maxSitesPerMonth,
      techPreference: pref.length > 0 ? [...new Set(pref)] : [...DEFAULT_AUTO_BUILD.techPreference],
    };
  }
  if (!world.research || typeof world.research !== 'object') world.research = { operators: {} };
  ensureResearch(world);
  // Marketing names (player branding)
  {
    const rawM = (world.marketing && typeof world.marketing === 'object' ? world.marketing : {}) as Partial<{ umts: string; lte: string; nrNsa: string; nrSa: string }>;
    const pickName = (v: unknown, fallback: string) => (typeof v === 'string' && v.trim().length > 0 && v.trim().length <= 24 ? v.trim() : fallback);
    world.marketing = {
      umts: pickName(rawM.umts, '3G'), lte: pickName(rawM.lte, '4G'), nrNsa: pickName(rawM.nrNsa, '5G'), nrSa: pickName(rawM.nrSa, '5G'),
    };
  }
  // B2B partner offers / contracts
  if (!world.partners || typeof world.partners !== 'object') world.partners = { offers: [], contracts: [] };
  if (!Array.isArray(world.partners.offers)) world.partners.offers = [];
  if (!Array.isArray(world.partners.contracts)) world.partners.contracts = [];
  if (!Array.isArray(world.reactions)) world.reactions = [];
  // Settings enums from newer versions
  if (world.settings.graphicsQuality !== 'performance' && world.settings.graphicsQuality !== 'normal' && world.settings.graphicsQuality !== 'high') world.settings.graphicsQuality = 'normal';
  if (typeof world.settings.advisorEnabled !== 'boolean') world.settings.advisorEnabled = true;
  if (!Array.isArray(world.events)) world.events = [];
  if (!Array.isArray(world.history)) world.history = [];
  if (!Array.isArray(world.pool)) world.pool = [];
  if (!world.cellLoad || typeof world.cellLoad !== 'object') world.cellLoad = {};
  if (!world.cellUsers || typeof world.cellUsers !== 'object') world.cellUsers = {};
  if (!world.coveragePct || typeof world.coveragePct !== 'object') world.coveragePct = {};
  if (typeof world.aiDay !== 'number') world.aiDay = -1;
  if (typeof world.nextId !== 'number') world.nextId = 5000;
  if (!world.nameCounters || typeof world.nameCounters !== 'object') world.nameCounters = {};
  if (!world.alarms || typeof world.alarms !== 'object') world.alarms = {};
  if (typeof world.monthIndex !== 'number') world.monthIndex = 0;
  if (typeof world.speed !== 'number') world.speed = 1;
  if (!world.mapCenter || !Array.isArray(world.mapCenter) || world.mapCenter.length !== 2) world.mapCenter = getCountry(world.countryCode).center;
  if (typeof world.mapZoom !== 'number') world.mapZoom = getCountry(world.countryCode).zoom;
  world.operators.forEach((op, i) => {
    if (!op.core) op.core = { gsm: false, umts: false, epc: false, fiveGC: false, ims: false };
    if (!Array.isArray(op.tariffs)) op.tariffs = [];
    op.tariffs = op.tariffs.filter((t) => isObj(t) && typeof t.id === 'string');
    for (const t of op.tariffs) {
      if (t.type !== 'prepaid' && t.type !== 'postpaid') t.type = 'postpaid';
      if (t.serviceType !== 'mobile' && t.serviceType !== 'fwa' && t.serviceType !== 'ftth') t.serviceType = 'mobile';
      if (typeof t.monthlyFee !== 'number' || !isFinite(t.monthlyFee)) t.monthlyFee = 0;
      if (typeof t.dataGb !== 'number' || !isFinite(t.dataGb)) t.dataGb = 0;
      if (typeof t.voiceMinutes !== 'number' || !isFinite(t.voiceMinutes)) t.voiceMinutes = 0;
      if (typeof t.sms !== 'number' || !isFinite(t.sms)) t.sms = 0;
      if (typeof t.roaming !== 'boolean') t.roaming = false;
      if (typeof t.active !== 'boolean') t.active = true;
    }
    if (!Array.isArray(op.subHistory)) op.subHistory = [];
    if (!Array.isArray(op.history)) op.history = [];
    if (!Array.isArray(op.adCampaigns)) op.adCampaigns = [];
    if (!op.tariffSubs || typeof op.tariffSubs !== 'object') op.tariffSubs = {};
    if (!op.hq) op.hq = { lat: world.mapCenter[1], lng: world.mapCenter[0], name: 'HQ' };
    if (typeof op.debt !== 'number' || !isFinite(op.debt)) op.debt = 0;
    if (typeof op.reputation !== 'number' || !isFinite(op.reputation)) op.reputation = 55;
    if (typeof op.satisfaction !== 'number' || !isFinite(op.satisfaction)) op.satisfaction = 55;
    if (typeof op.subscribers !== 'number' || !isFinite(op.subscribers)) op.subscribers = 0;
    if (typeof op.cash !== 'number' || !isFinite(op.cash)) op.cash = 0;
    if (typeof op.fixedSubscribers !== 'number' || !isFinite(op.fixedSubscribers)) op.fixedSubscribers = 0;
    if (typeof op.fixedRevenue !== 'number' || !isFinite(op.fixedRevenue)) op.fixedRevenue = 0;
    if (typeof op.fixedWholesaleSubs !== 'number' || !isFinite(op.fixedWholesaleSubs)) op.fixedWholesaleSubs = 0;
    if (typeof op.fixedWholesaleRevenue !== 'number' || !isFinite(op.fixedWholesaleRevenue)) op.fixedWholesaleRevenue = 0;
    if (typeof op.totalRevenue !== 'number' || !isFinite(op.totalRevenue)) op.totalRevenue = 0;
    if (typeof op.totalOpex !== 'number' || !isFinite(op.totalOpex)) op.totalOpex = 0;
    if (typeof op.employees !== 'number' || !isFinite(op.employees)) op.employees = 25;
    if (typeof op.roamingBoost !== 'number' || !isFinite(op.roamingBoost)) op.roamingBoost = 0;

    // Fixed broadband deployments: backfill fields missing from older saves and make
    // sure every active deployment has a matching retail broadband plan.
    if (!op.fixedDeployments || typeof op.fixedDeployments !== 'object') op.fixedDeployments = {};
    for (const [key, dep] of Object.entries(op.fixedDeployments)) {
      if (!isObj(dep)) { delete op.fixedDeployments[key]; continue; }
      if (!dep.cityId) dep.cityId = key;
      if (!dep.cityName) dep.cityName = key.replace(/_/g, ' ');
      if (typeof dep.lat !== 'number' || !isFinite(dep.lat)) dep.lat = 0;
      if (typeof dep.lng !== 'number' || !isFinite(dep.lng)) dep.lng = 0;
      if (typeof dep.fwaActive !== 'boolean') dep.fwaActive = false;
      if (typeof dep.ftthActive !== 'boolean') dep.ftthActive = false;
      if (typeof dep.ftthCost !== 'number' || !isFinite(dep.ftthCost)) dep.ftthCost = 0;
      if (typeof dep.ftthHomesPassed !== 'number' || !isFinite(dep.ftthHomesPassed)) dep.ftthHomesPassed = 0;
      if (typeof dep.subscribers !== 'number' || !isFinite(dep.subscribers)) dep.subscribers = 0;
      if (typeof dep.revenue !== 'number' || !isFinite(dep.revenue)) dep.revenue = 0;
      if (typeof dep.fwaSubscribers !== 'number' || !isFinite(dep.fwaSubscribers)) dep.fwaSubscribers = 0;
      if (typeof dep.ftthSubscribers !== 'number' || !isFinite(dep.ftthSubscribers)) dep.ftthSubscribers = 0;
      if (typeof dep.adds !== 'number' || !isFinite(dep.adds)) dep.adds = 0;
      if (typeof dep.churned !== 'number' || !isFinite(dep.churned)) dep.churned = 0;
      if (typeof dep.fwaRevenue !== 'number' || !isFinite(dep.fwaRevenue)) dep.fwaRevenue = 0;
      if (typeof dep.ftthRevenue !== 'number' || !isFinite(dep.ftthRevenue)) dep.ftthRevenue = 0;
      if (dep.fwaActive) ensureDefaultFixedTariff(world, op, 'fwa');
      if (dep.ftthActive) ensureDefaultFixedTariff(world, op, 'ftth');
    }
    if (!op.isPlayer && op.type === 'mno') {
      if (!op.ai) {
        const strategy = INCUMBENT_STRATEGIES[i % INCUMBENT_STRATEGIES.length];
        // Use incumbent profile for reference operators, regular profile for others
        op.ai = (op.reference ? makeIncumbentAIProfile : makeAIProfile)(strategy, Math.max(op.cash, AI_STARTING_CASH[strategy]));
        // old saves: reference incumbents started with cash 0 — give them investment capital
        if (op.reference && op.cash < 5_000_000) op.cash = AI_STARTING_CASH[strategy];
      }
    }
  });

  // --- v3 migration: remove synthetic AI entrants from older saves, return their spectrum to the pool ---
  const keptOperators: Operator[] = [];
  const removedOpIds = new Set<string>();
  for (const op of world.operators) {
    if (op.isPlayer || op.reference || op.id === world.companyId) keptOperators.push(op);
    else removedOpIds.add(op.id);
  }
  if (removedOpIds.size > 0) {
    const removedSiteIds = new Set(world.sites.filter((s) => removedOpIds.has(s.ownerId)).map((s) => s.id));
    const freedBw: Record<string, number> = {};
    for (const l of world.licenses) {
      if (!l.operatorId || !removedOpIds.has(l.operatorId)) continue;
      const entry = world.pool.find((p) => p.bandId === l.bandId && p.tech === l.tech);
      if (entry) {
        entry.availableMHz = Math.round((entry.availableMHz + l.bandwidthMHz) * 100) / 100;
        freedBw[entry.bandId] = (freedBw[entry.bandId] ?? 0) + l.bandwidthMHz;
      }
    }
    world.licenses = world.licenses.filter((l) => !l.operatorId || !removedOpIds.has(l.operatorId));
    world.cells = world.cells.filter((c) => !removedOpIds.has(c.operatorId) && !removedSiteIds.has(c.siteId));
    world.sites = world.sites.filter((s) => !removedSiteIds.has(s.id));
    world.backhaul = world.backhaul.filter((l) => !removedOpIds.has(l.ownerId) && !removedSiteIds.has(l.fromSiteId) && (!l.toSiteId || !removedSiteIds.has(l.toSiteId)));
    world.agreements = world.agreements.filter((a) => !removedOpIds.has(a.hostId) && !removedOpIds.has(a.tenantId));
    world.operators = keptOperators;
    const names = [...removedOpIds].join(', ');
    warnings.push(`Removed ${removedOpIds.size} synthetic AI entrant operator(s) from an earlier save (${names}); reference incumbents remain and their pool spectrum was returned`);
    void freedBw;
    // Drop agreements whose parties no longer exist and spectrum-map coverage keys of removed operators.
    for (const id of removedOpIds) delete world.coveragePct[id];
  }
  // remove dangling agreements referencing missing operators (defensive)
  const existingOpIds = new Set(world.operators.map((o) => o.id));
  world.agreements = world.agreements.filter((a) => existingOpIds.has(a.hostId) && existingOpIds.has(a.tenantId));

  // --- v2 additions: spectrum auctions and customer cohort model ---
  if (!Array.isArray(world.auctions)) world.auctions = [];
  if (!world.customers || typeof world.customers !== 'object') {
    world.customers = { areas: buildPopulationAreas(getCountry(world.countryCode)), cohorts: [], serving: {}, quality: {}, outageHours: {}, history: [] };
  }
  ensureCustomerModel(world);
  if (world.settings.auctionsEnabled && world.auctions.length === 0) ensureFirstAuction(world);

  // --- v4 additions: fixed wholesale, roaming, auto-build, apps/ads/auction bands state ---
  if (!Array.isArray(world.fixedWholesaleAgreements)) {
    world.fixedWholesaleAgreements = [];
    warnings.push('Initialized the fixed wholesale agreements list (older save)');
  }
  const validFixedStatuses = ['active', 'pending', 'rejected', 'expired', 'terminated'];
  world.fixedWholesaleAgreements = world.fixedWholesaleAgreements.filter(
    (a) => isObj(a) && typeof a.id === 'string' && existingOpIds.has(a.hostId) && existingOpIds.has(a.tenantId),
  );
  for (const ag of world.fixedWholesaleAgreements) {
    if (ag.type !== 'ftth_duct' && ag.type !== 'ftth_fiber' && ag.type !== 'fwa_resale') ag.type = 'ftth_duct';
    if (!validFixedStatuses.includes(ag.status)) ag.status = 'active';
    if (typeof ag.active !== 'boolean') ag.active = ag.status === 'active';
    if (typeof ag.monthlyFeePerSub !== 'number' || !isFinite(ag.monthlyFeePerSub)) ag.monthlyFeePerSub = 5;
    if (typeof ag.setupFee !== 'number' || !isFinite(ag.setupFee)) ag.setupFee = 0;
    if (typeof ag.durationMonths !== 'number' || !isFinite(ag.durationMonths)) ag.durationMonths = 12;
    if (typeof ag.startDate !== 'number') ag.startDate = world.date;
    if (typeof ag.subscribers !== 'number' || !isFinite(ag.subscribers)) ag.subscribers = 0;
    if (typeof ag.monthlyPayment !== 'number' || !isFinite(ag.monthlyPayment)) ag.monthlyPayment = 0;
  }
  if (!world.mobileApps || typeof world.mobileApps !== 'object') world.mobileApps = {};
  if (!Array.isArray(world.adCampaigns)) world.adCampaigns = [];
  if (!Array.isArray(world.auctionBands)) world.auctionBands = [];
  if (!world.coveragePct || typeof world.coveragePct !== 'object') world.coveragePct = {};
  if (!world.alarms || typeof world.alarms !== 'object') world.alarms = {};
  if (!world.nameCounters || typeof world.nameCounters !== 'object') world.nameCounters = {};

  // Roaming state: backfill the zone/partner catalog state and sanitize persisted deals.
  const roam = ensureRoaming(world);
  roam.partnerDeals = roam.partnerDeals.filter((d) => isObj(d) && typeof d.id === 'string' && existingOpIds.has(d.operatorId));
  for (const d of roam.partnerDeals) {
    if (d.status !== 'active' && d.status !== 'terminated' && d.status !== 'expired') d.status = d.active === false ? 'expired' : 'active';
    if (typeof d.active !== 'boolean') d.active = d.status === 'active';
    if (typeof d.wholesalePerGb !== 'number' || !isFinite(d.wholesalePerGb)) d.wholesalePerGb = 0;
    if (typeof d.inboundPerGb !== 'number' || !isFinite(d.inboundPerGb)) d.inboundPerGb = 0;
    if (typeof d.startDate !== 'number') d.startDate = world.date;
    if (typeof d.durationMonths !== 'number' || !isFinite(d.durationMonths)) d.durationMonths = 12;
  }
  if (roam.lastSettlement && typeof roam.lastSettlement === 'object') {
    for (const id of Object.keys(roam.lastSettlement)) if (!existingOpIds.has(id)) delete roam.lastSettlement[id];
  }
  if (roam.lastSettlement === undefined) roam.lastSettlement = {};
  // Recompute roaming marketing perks from the migrated agreements.
  for (const op of world.operators) {
    const zoned = !!roam.zoneMembers[op.id];
    const deals = roam.partnerDeals.filter((d) => d.operatorId === op.id && d.active && d.status === 'active').length;
    op.roamingBoost = zoned ? 1 : Math.min(0.75, deals * 0.25);
  }
  for (const s of world.sites) {
    if (typeof s.status !== 'string') s.status = 'no_backhaul';
    if (typeof s.towerHeightM !== 'number') s.towerHeightM = 20;
    if (typeof s.groundElevM !== 'number') s.groundElevM = 0;
    if (!s.groundElevSource) s.groundElevSource = 'unknown';
  }
  for (const ag of world.agreements) {
    if (!Array.isArray(ag.siteIds)) ag.siteIds = [];
    if (!Array.isArray(ag.technologies)) ag.technologies = [];
    if (ag.status !== 'active' && ag.status !== 'pending' && ag.status !== 'rejected' && ag.status !== 'expired') {
      ag.status = ag.active === false ? 'expired' : 'active';
    }
    if (typeof ag.active !== 'boolean') ag.active = ag.status === 'active';
    if (typeof ag.wholesalePerGb !== 'number' || !isFinite(ag.wholesalePerGb)) ag.wholesalePerGb = 0;
    if (typeof ag.fixedMonthly !== 'number' || !isFinite(ag.fixedMonthly)) ag.fixedMonthly = 0;
    if (typeof ag.perSubMonthly !== 'number' || !isFinite(ag.perSubMonthly)) ag.perSubMonthly = 0;
    if (typeof ag.startDate !== 'number' || !isFinite(ag.startDate)) ag.startDate = world.date;
    if (typeof ag.durationMonths !== 'number' || !isFinite(ag.durationMonths)) ag.durationMonths = 12;
  }

  // --- v3: game mode, turnaround baseline & career progression state ---
  const validModes: WorldMode[] = ['sandbox', 'turnaround', 'career'];
  const rawMode = world.mode as unknown;
  if (rawMode !== undefined && !validModes.includes(rawMode as WorldMode)) {
    warnings.push(`Unknown world mode "${String(rawMode)}" reset to sandbox`);
  }
  const mode: WorldMode = validModes.includes(rawMode as WorldMode) ? (rawMode as WorldMode) : 'sandbox';
  world.mode = mode;
  const player = world.operators.find((o) => o.id === world.companyId);
  if (mode === 'turnaround') {
    if (!isObj(world.turnaround)) {
      world.turnaround = {
        startedAt: world.date, initialDebt: Math.max(0, player?.debt ?? 0), initialCash: Math.max(0, player?.cash ?? 0),
        initialSubscribers: Math.max(0, player?.subscribers ?? 0), initialSatisfaction: player?.satisfaction ?? 50,
        initialCoveragePct: world.coveragePct[world.companyId] ?? 0, debtRatePct: PLAYER_DEBT_RATE_PCT,
        reward: 500_000, completed: false,
      };
      warnings.push('Turnaround baseline reconstructed from the current state');
    } else {
      const t = world.turnaround as Partial<TurnaroundState>;
      const t0 = t as TurnaroundState;
      t0.startedAt = typeof t.startedAt === 'number' ? t.startedAt : world.date;
      t0.initialDebt = typeof t.initialDebt === 'number' ? t.initialDebt : Math.max(0, player?.debt ?? 0);
      t0.initialCash = typeof t.initialCash === 'number' ? t.initialCash : Math.max(0, player?.cash ?? 0);
      t0.initialSubscribers = typeof t.initialSubscribers === 'number' ? t.initialSubscribers : Math.max(0, player?.subscribers ?? 0);
      t0.initialSatisfaction = typeof t.initialSatisfaction === 'number' ? t.initialSatisfaction : player?.satisfaction ?? 50;
      t0.initialCoveragePct = typeof t.initialCoveragePct === 'number' ? t.initialCoveragePct : world.coveragePct[world.companyId] ?? 0;
      t0.debtRatePct = typeof t.debtRatePct === 'number' && t.debtRatePct > 0 ? t.debtRatePct : PLAYER_DEBT_RATE_PCT;
      t0.reward = typeof t.reward === 'number' && t.reward >= 0 ? t.reward : 500_000;
      t0.completed = !!t.completed;
      if (t0.completed && typeof t.completedAt !== 'number') t0.completedAt = world.date;
      world.turnaround = t0;
    }
    delete world.career;
  } else if (mode === 'career') {
    const track: CompanyType = player?.type ?? 'mno';
    if (!isObj(world.career)) {
      world.career = { track, stage: 0, completed: [], totalReward: 0 };
    } else {
      const c = world.career as Partial<CareerState>;
      const c0 = c as CareerState;
      c0.track = c.track === 'mno' || c.track === 'mvno' || c.track === 'infra' ? c.track : track;
      c0.stage = typeof c.stage === 'number' && isFinite(c.stage) && c.stage >= 0 ? Math.floor(c.stage) : 0;
      c0.completed = Array.isArray(c.completed)
        ? c.completed.filter((x) => isObj(x) && typeof x.stage === 'number').map((x) => ({ stage: x.stage, date: typeof x.date === 'number' ? x.date : world.date, reward: typeof x.reward === 'number' ? x.reward : 0 }))
        : [];
      c0.totalReward = typeof c.totalReward === 'number' ? c.totalReward : c0.completed.reduce((s, x) => s + x.reward, 0);
      world.career = c0;
    }
    delete world.turnaround;
  } else {
    delete world.turnaround;
    delete world.career;
  }
  if (prevVersion < 3) {
    warnings.push(`Migrated save from version ${prevVersion} to ${WORLD_VERSION}: added game modes (sandbox default), removed synthetic AI entrants and added career/turnaround state`);
  }
  if (prevVersion < 4) {
    warnings.push(`Migrated save from version ${prevVersion} to ${WORLD_VERSION}: added fixed broadband deployments/retail plans, roaming zone & partner state, automated tower building settings and operator history snapshots; monthly cash flow is now booked defensively`);
  }
  if (prevVersion < 5) {
    warnings.push(`Migrated save from version ${prevVersion} to ${WORLD_VERSION}: added frontier spectrum lots and the technology research tree`);
  }
  if (prevVersion < 6) {
    warnings.push(`Migrated save from version ${prevVersion} to ${WORLD_VERSION}: added research progress state for every operator (empty at start)`);
  }
  if (prevVersion < 7) {
    warnings.push(`Migrated save from version ${prevVersion} to ${WORLD_VERSION}: added marketing names, B2B partnership contracts, customer reactions and graphics/advisor settings`);
  }
  world.updatedAt = Date.now();
  return { ok: true, errors, warnings, world };
}
