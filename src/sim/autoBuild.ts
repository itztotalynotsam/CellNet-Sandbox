// Automated cell tower construction ("auto-build") for the player's MNO.
//
// The player configures a strategy, site type, tech preference, monthly budget and
// monthly site cap (Construction panel / Settings). Every simulated day the engine calls
// runAutoBuildTick(), which picks real candidate cities from the country's city list,
// places real sites/backhaul via construction.placeSite(), and deploys real carriers
// from the operator's actual spectrum licenses and cores via construction.deployCell().
// Nothing is fabricated: built sites/cells consume cash (unless creative mode makes the
// player's investments free) and appear everywhere else in the simulation.

import { getCountry } from '../data/countries';
import { bandsForTech, defaultCenterFreq, isPrimaryCapable } from '../data/bands';
import {
  decommissionSite, deployCell, placeSite, validateCellDeployment, type CellConfigInput,
} from './construction';
import { licenseActive, licenseCovers, nextId } from './spectrum';
import { sampleElevation, type ElevationGrid } from './elevation';
import { operatorPays } from './finance';
import { clamp, haversineKm } from './geo';
import type {
  AutoBuildConfig, CellTech, City, Operator, SiteType, WorldState,
} from './types';

const FALLBACK_TECH_PREF: CellTech[] = ['nr', 'lte', 'umts', 'gsm'];
const TECH_LABEL: Record<CellTech, string> = { gsm: '2G', umts: '3G', lte: '4G', nr: '5G' };

function isCellTech(v: unknown): v is CellTech {
  return v === 'gsm' || v === 'umts' || v === 'lte' || v === 'nr';
}

function msg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Preferred technologies in deployment order. Reference incumbents and the player without
 * a 5G core can only run 5G NSA, which needs an LTE anchor at the same site — so LTE is
 * attempted before NR in that case.
 */
function orderedTechs(op: Operator, cfg: AutoBuildConfig): CellTech[] {
  const pref = (cfg.techPreference ?? []).filter(isCellTech);
  const raw = pref.length > 0 ? [...new Set(pref)] : [...FALLBACK_TECH_PREF];
  if (!op.core?.fiveGC) {
    const nr = raw.indexOf('nr');
    const lte = raw.indexOf('lte');
    if (nr >= 0 && lte >= 0 && nr < lte) {
      raw.splice(nr, 1);
      raw.splice(raw.indexOf('lte') + 1, 0, 'nr');
    }
  }
  return raw;
}

interface TechOption {
  tech: CellTech;
  nrMode?: 'nsa' | 'sa';
  bandId: string;
  bandwidthMHz: number;
  dlMhz: number;
}

/** All valid carriers the operator could deploy for one technology from its licensed spectrum. */
function techOptions(world: WorldState, op: Operator, tech: CellTech, forCapacity: boolean): TechOption[] {
  if (tech === 'gsm' && !op.core?.gsm) return [];
  if (tech === 'umts' && !op.core?.umts) return [];
  if (tech === 'lte' && !op.core?.epc) return [];
  let nrMode: 'nsa' | 'sa' | undefined;
  const nrModes: ('sa' | 'nsa')[] = [];
  if (tech === 'nr') {
    if (op.core?.fiveGC) nrModes.push('sa');
    if (op.core?.epc) nrModes.push('nsa');
    if (nrModes.length === 0) return [];
  }
  const bands = bandsForTech(tech).filter(isPrimaryCapable);
  const out: TechOption[] = [];
  const seen = new Set<string>();
  for (const mode of nrModes.length > 0 ? nrModes : [nrMode]) {
    for (const band of bands) {
      for (const lic of world.licenses) {
        if (lic.operatorId !== op.id || !licenseActive(world, lic)) continue;
        const allowed = band.channelBandwidthsMHz.filter(
          (bw) => bw > 0 && bw <= lic.bandwidthMHz + 0.001 && licenseCovers(lic, band, bw),
        );
        if (allowed.length === 0) continue;
        const bw = Math.max(...allowed);
        const key = `${mode ?? ''}|${band.id}|${bw}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ tech, nrMode: mode, bandId: band.id, bandwidthMHz: bw, dlMhz: defaultCenterFreq(band, bw).dl });
      }
    }
  }
  // Coverage: low frequency first (better propagation). Capacity: wide carriers first.
  out.sort((a, b) =>
    forCapacity
      ? (b.bandwidthMHz - a.bandwidthMHz) || (a.dlMhz - b.dlMhz)
      : (a.dlMhz - b.dlMhz) || (b.bandwidthMHz - a.bandwidthMHz),
  );
  return out;
}

function presetFor(siteType: SiteType, tech: CellTech, capacity: boolean): CellConfigInput['presetId'] {
  if (siteType === 'smallcell') return 'smallcell';
  if (capacity && (tech === 'lte' || tech === 'nr')) return 'highcap';
  return 'macro3';
}

/** True when at least one carrier could actually be deployed on a fresh site (no anchor yet). */
function hasDeployableTechnology(world: WorldState, op: Operator, techs: CellTech[]): boolean {
  let lteAvailable = techOptions(world, op, 'lte', false).length > 0;
  for (const tech of techs) {
    const opts = techOptions(world, op, tech, false);
    if (opts.length === 0) continue;
    if (tech === 'nr') {
      if (opts.some((o) => o.nrMode === 'sa')) return true;
      if (lteAvailable && opts.some((o) => o.nrMode === 'nsa')) return true;
      continue;
    }
    if (tech === 'lte') lteAvailable = true;
    return true;
  }
  return false;
}

function deployAutoCells(
  world: WorldState, op: Operator, siteId: string, techs: CellTech[], kind: 'coverage' | 'capacity', siteType: SiteType,
): { cells: number; carriers: string[] } {
  const carriers: string[] = [];
  const maxPerTech = kind === 'capacity' ? 2 : 1;
  const maxTotal = kind === 'capacity' ? 4 : techs.length;
  let hasLteAnchor = false;

  for (const tech of techs) {
    if (carriers.length >= maxTotal) break;
    const opts = techOptions(world, op, tech, kind === 'capacity');
    let deployedForTech = 0;
    for (const o of opts) {
      if (deployedForTech >= maxPerTech || carriers.length >= maxTotal) break;
      if (o.tech === 'nr' && o.nrMode === 'nsa' && !hasLteAnchor) continue;
      // Skip if this exact carrier already exists on the site (duplicate logical cell).
      if (world.cells.some((c) => c.siteId === siteId && c.operatorId === op.id && c.tech === o.tech && c.bandId === o.bandId && Math.abs(c.bandwidthMHz - o.bandwidthMHz) < 0.01)) continue;
      const presetId = presetFor(siteType, o.tech, kind === 'capacity');
      const cfg: CellConfigInput = {
        tech: o.tech, nrMode: o.nrMode, bandId: o.bandId, bandwidthMHz: o.bandwidthMHz, presetId,
      };
      const check = validateCellDeployment(world, op.id, siteId, cfg);
      if (!check.canDeploy) continue;
      const res = deployCell(world, op.id, siteId, cfg);
      if (res.ok && res.cell) {
        carriers.push(`${TECH_LABEL[o.tech]} ${o.bandId.replace(/^[A-Z]+-/, '')} ${o.bandwidthMHz}M`);
        deployedForTech++;
        if (o.tech === 'lte') hasLteAnchor = true;
      }
    }
  }
  return { cells: carriers.length, carriers };
}

// ---------------------------------------------------------------------------
// Candidate selection
// ---------------------------------------------------------------------------

interface Candidate {
  kind: 'coverage' | 'capacity';
  city: City;
  lat: number;
  lng: number;
  sitesNear: number;
  capacityCap: number;
  maxLoad: number;
  avgLoad: number;
  score: number;
  /** True for candidates taken from rural population areas (customer model). */
  rural?: boolean;
}

function cityRadiusKm(city: City): number {
  if (city.population > 500_000) return 16;
  if (city.population > 150_000) return 12;
  return 9;
}

function capacityCapFor(city: City): number {
  return Math.max(2, Math.ceil(city.population / 350_000) + 1);
}

function evaluateCity(world: WorldState, op: Operator, city: City): Candidate | null {
  const radius = cityRadiusKm(city);
  const sites = world.sites.filter(
    (s) => s.ownerId === op.id && haversineKm(s.lat, s.lng, city.lat, city.lng) <= radius,
  );
  const sitesNear = sites.length;
  const capacityCap = capacityCapFor(city);
  const siteIds = new Set(sites.map((s) => s.id));
  const cells = world.cells.filter((c) => c.operatorId === op.id && c.active && siteIds.has(c.siteId));
  let maxLoad = 0;
  let sum = 0;
  for (const c of cells) {
    const l = world.cellLoad[c.id] ?? 0;
    if (l > maxLoad) maxLoad = l;
    sum += l;
  }
  const avgLoad = cells.length > 0 ? sum / cells.length : 0;

  const country = getCountry(world.countryCode);
  const [sw, ne] = country.bounds;
  let kind: 'coverage' | 'capacity';
  let score: number;
  if (sitesNear === 0) {
    kind = 'coverage';
    score = city.population;
  } else if (sitesNear < capacityCap && cells.length > 0) {
    kind = 'capacity';
    // Heavily loaded cities with large populations score highest.
    score = (0.2 + maxLoad + avgLoad * 0.5) * city.population;
  } else {
    return null;
  }

  let lat = city.lat;
  let lng = city.lng;
  if (sitesNear > 0) {
    // Spread additional sites around the city in a deterministic spiral-like pattern.
    const angle = ((sitesNear * 137.5 + city.name.length * 23) % 360) * (Math.PI / 180);
    const distKm = Math.min(radius * 0.55, 3 + sitesNear * 1.8);
    const cosLat = Math.max(0.2, Math.cos((city.lat * Math.PI) / 180));
    lat = city.lat + (distKm * Math.cos(angle)) / 111;
    lng = city.lng + (distKm * Math.sin(angle)) / (111 * cosLat);
  }
  lat = clamp(lat, sw[0] + 0.01, ne[0] - 0.01);
  lng = clamp(lng, sw[1] + 0.01, ne[1] - 0.01);

  return { kind, city, lat, lng, sitesNear, capacityCap, maxLoad, avgLoad, score };
}

/** Uncovered rural population areas (from the customer model) as build candidates. */
function evaluateRuralAreas(world: WorldState, op: Operator): Candidate[] {
  const areas = world.customers?.areas ?? [];
  const out: Candidate[] = [];
  for (const area of areas) {
    if (area.kind !== 'rural' || !(area.population > 0)) continue;
    const ownNear = world.sites.filter(
      (s) => s.ownerId === op.id && haversineKm(s.lat, s.lng, area.lat, area.lng) <= 7,
    ).length;
    if (ownNear > 0) continue;
    out.push({
      kind: 'coverage',
      city: { name: area.name, lat: area.lat, lng: area.lng, population: area.population },
      lat: area.lat,
      lng: area.lng,
      sitesNear: ownNear,
      capacityCap: 1,
      maxLoad: 0,
      avgLoad: 0,
      score: area.population,
      rural: true,
    });
  }
  return out;
}

function pickCandidate(world: WorldState, op: Operator, cfg: AutoBuildConfig, cities: City[]): Candidate | null {
  const all = cities.map((c) => evaluateCity(world, op, c)).filter((c): c is Candidate => !!c);
  const ruralAll = evaluateRuralAreas(world, op).sort((a, b) => b.score - a.score);
  const strategy = cfg.strategy === 'coverage' || cfg.strategy === 'capacity' || cfg.strategy === 'rural' ? cfg.strategy : 'balanced';
  // Rural strategy: only uncovered rural areas; returns null when every rural area has a site.
  if (strategy === 'rural') return ruralAll.length > 0 ? ruralAll[0] : null;
  if (all.length === 0 && ruralAll.length === 0) return null;
  const coverage = all.filter((c) => c.kind === 'coverage').sort((a, b) => b.score - a.score);
  const capacity = all.filter((c) => c.kind === 'capacity').sort((a, b) => b.score - a.score);
  const congested = capacity.filter((c) => c.maxLoad >= 0.5 || c.avgLoad >= 0.3);
  // Infill candidates for when every city already has coverage: prefer fewest existing sites
  // relative to its cap, then the largest population.
  const infill = [...capacity]
    .sort((a, b) => a.sitesNear / a.capacityCap - b.sitesNear / b.capacityCap || b.city.population - a.city.population);
  const ruralWeight = strategy === 'coverage' ? 1.35 : strategy === 'capacity' ? 0.35 : 1.0;
  const coverageWithRural = [
    ...coverage,
    ...ruralAll.map((c) => ({ ...c, score: c.score * ruralWeight })),
  ].sort((a, b) => b.score - a.score);

  if (strategy === 'coverage') {
    if (coverageWithRural.length > 0) return coverageWithRural[0];
    if (infill.length > 0) return infill[0];
    return null;
  }
  if (strategy === 'capacity') {
    if (congested.length > 0) return congested[0];
    if (capacity.length > 0) return capacity[0];
    if (coverageWithRural.length > 0) return coverageWithRural[0];
    return null;
  }
  // balanced: close the coverage gap first when a meaningful share of the population is uncovered.
  // Once cities are covered, every second site goes to an uncovered rural area.
  const popAll = cities.reduce((s, c) => s + c.population, 0) || 1;
  const popCovered = all.filter((c) => c.kind === 'capacity').reduce((s, c) => s + c.city.population, 0);
  const needCoverage = 1 - popCovered / popAll > 0.25;
  if (needCoverage) {
    if (coverage.length > 0) return coverage[0];
    if (congested.length > 0) return congested[0];
    if (infill[0]) return infill[0];
  }
  if (congested.length > 0) return congested[0];
  const owned = world.sites.filter((s) => s.ownerId === op.id).length;
  if (ruralAll.length > 0 && owned % 2 === 1) return ruralAll[0];
  if (capacity.length > 0) return capacity[0];
  if (ruralAll.length > 0) return ruralAll[0];
  return coverageWithRural.length > 0 ? coverageWithRural[0] : null;
}

function pickSiteType(cfg: AutoBuildConfig, cand: Candidate): SiteType {
  if (cfg.siteType === 'greenfield' || cfg.siteType === 'monopole' || cfg.siteType === 'lattice' || cfg.siteType === 'smallcell') {
    return cfg.siteType;
  }
  if (cand.kind === 'capacity' && cand.sitesNear >= 2) return 'smallcell';
  return 'monopole';
}

export interface AutoBuildRunSummary {
  built: number;
  cells: number;
  spent: number;
  message: string;
}

/**
 * Run one auto-build pass (called daily by the engine). Respects the monthly budget, the
 * monthly site cap and the configured strategy, and persists its statistics in
 * world.settings.autoBuild so they survive save/load.
 */
export function runAutoBuildTick(world: WorldState, elevation?: ElevationGrid | null): AutoBuildRunSummary {
  const empty: AutoBuildRunSummary = { built: 0, cells: 0, spent: 0, message: '' };
  const op = world.operators?.find((o) => o.id === world.companyId);
  if (!op) return empty;
  if (!world.settings.autoBuild || typeof world.settings.autoBuild !== 'object') return empty;
  const cfg = world.settings.autoBuild;
  if (!cfg.enabled) return empty;
  if (op.type !== 'mno') {
    const message = 'Auto-build is only available to mobile network operators (MNOs) with their own spectrum and radios.';
    cfg.lastMessage = message;
    return { ...empty, message };
  }
  if (op.bankrupt) {
    cfg.lastMessage = 'Auto-build paused: the operator is bankrupt.';
    return { ...empty, message: cfg.lastMessage };
  }

  // Reset monthly budget counters when the simulated month rolls over.
  if (cfg.spentMonthIndex !== world.monthIndex) {
    cfg.spentMonthIndex = world.monthIndex;
    cfg.spentThisMonth = 0;
    cfg.sitesThisMonth = 0;
    cfg.cellsThisMonth = 0;
  }

  const maxSites = Math.max(1, Math.min(20, Math.round(cfg.maxSitesPerMonth || 1)));
  const monthlyBudget = Math.max(0, isFinite(cfg.monthlyBudget) ? cfg.monthlyBudget : 0);
  const free = !operatorPays(world, op); // creative-mode player investments are free
  const techs = orderedTechs(op, cfg);
  if (!hasDeployableTechnology(world, op, techs)) {
    const message = 'No deployable radio technology: acquire spectrum in the Spectrum/Auctions panel and deploy the matching core in Network tech.';
    cfg.lastMessage = message;
    return { ...empty, message };
  }

  const country = getCountry(world.countryCode);
  const cities = country.cities ?? [];
  const limit = Math.min(maxSites - (cfg.sitesThisMonth ?? 0), 20);
  if (limit <= 0) {
    cfg.lastMessage = `Monthly site cap reached (${cfg.sitesThisMonth ?? 0}/${maxSites}).`;
    return { ...empty, message: cfg.lastMessage };
  }
  if (!free && monthlyBudget - (cfg.spentThisMonth ?? 0) <= 0) {
    cfg.lastMessage = `Monthly auto-build budget exhausted (€${monthlyBudget.toLocaleString()}).`;
    return { ...empty, message: cfg.lastMessage };
  }

  let built = 0;
  let cellsBuilt = 0;
  let spentRun = 0;
  const builtNames: string[] = [];
  let lastError = '';

  for (let i = 0; i < limit; i++) {
    const spentThisMonth = cfg.spentThisMonth ?? 0;
    const cashLeft = free ? Infinity : Math.max(0, op.cash);
    const budgetLeft = free ? Infinity : Math.min(monthlyBudget - spentThisMonth, cashLeft);
    if (budgetLeft <= 0) {
      if (built === 0) lastError = 'Auto-build budget or cash exhausted.';
      break;
    }
    const cand = pickCandidate(world, op, cfg, cities);
    if (!cand) {
      if (built === 0) lastError = 'No suitable site left for the selected strategy (candidate cities/rural areas are already served or at their capacity cap).';
      break;
    }
    const siteType = pickSiteType(cfg, cand);
    const elev = sampleElevation(elevation ?? null, cand.lat, cand.lng);
    const res = placeSite(world, op.id, {
      type: siteType, lat: cand.lat, lng: cand.lng,
      groundElevM: Math.round(elev.value * 10) / 10,
      groundElevSource: elev.source === 'terrarium' ? 'terrarium' : 'synthetic',
      autoBackhaul: world.settings.autoBackhaul !== false,
      backhaulType: 'fibre',
    });
    if (!res.ok || !res.site) {
      lastError = res.error ?? 'Could not place site';
      break;
    }
    const site = res.site;
    const spent = res.cost ?? 0;
    const dep = deployAutoCells(world, op, site.id, techs, cand.kind, siteType);
    if (dep.cells === 0) {
      // Nothing valid could be deployed on this site: roll back the site/backhaul and refund.
      decommissionSite(world, site.id, op.id);
      if (operatorPays(world, op)) op.cash += spent;
      lastError = 'Could not deploy any valid cell on the new site (check spectrum licenses and cores).';
      break;
    }
    built++;
    cellsBuilt += dep.cells;
    spentRun += spent;
    cfg.spentThisMonth = (cfg.spentThisMonth ?? 0) + spent;
    cfg.sitesThisMonth = (cfg.sitesThisMonth ?? 0) + 1;
    cfg.cellsThisMonth = (cfg.cellsThisMonth ?? 0) + dep.cells;
    builtNames.push(`${cand.city.name} (${dep.carriers.length} carriers)`);
  }

  if (built > 0) {
    cfg.lastRunMonth = world.monthIndex;
    cfg.lastSites = built;
    cfg.lastCells = cellsBuilt;
    cfg.lastSpent = spentRun;
    cfg.totalSpent = (cfg.totalSpent ?? 0) + spentRun;
    cfg.totalSites = (cfg.totalSites ?? 0) + built;
    cfg.totalCells = (cfg.totalCells ?? 0) + cellsBuilt;
    cfg.lastMessage = `Built ${built} site(s) and ${cellsBuilt} carrier(s) for €${Math.round(spentRun).toLocaleString()} in ${builtNames.join(', ')}.`;
    world.events.unshift({
      id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Auto-build', operatorId: op.id,
      message: `Auto-build (${cfg.strategy}): ${cfg.lastMessage}`,
    });
    if (world.events.length > 300) world.events.length = 300;
  } else {
    cfg.lastMessage = lastError || 'Auto-build ran but no site was built.';
  }

  return { built, cells: cellsBuilt, spent: spentRun, message: cfg.lastMessage };
}
