// Independent AI-controlled mobile operators.
//
// Every non-player MNO gets an AIProfile with configurable parameters (strategy,
// aggression, price sensitivity, capex budget share, technology focus, decision interval).
// The AI runs on a daily simulation tick (staggered per operator), evaluates the business
// situation and makes concrete decisions through the SAME construction/spectrum/sharing
// functions as the player. AI operators always pay their own costs (creative mode only
// affects the player's own wallet).
//
// Decisions: build sites in uncovered / high-value population areas, add capacity where
// cells are congested, deploy LTE/5G cells from owned licenses, introduce core network
// functions, buy spectrum (auction participation is in auctions.ts), adjust tariffs and
// promotions, lease sites from infrastructure providers / other operators, retire legacy
// technology, cut investment / borrow / sell assets / restructure when finances are poor.

import { getBand, defaultCenterFreq } from '../data/bands';
import type {
  AIProfile, AIStrategy, Cell, CustomerModel, Operator, Site, SiteType, Tariff, Tech, WorldState,
} from './types';
import { getOperator } from './core';
import { getCountry } from '../data/countries';
import {
  antennaDefaults, backhaulCost, deployCell, decommissionSite, placeSite, removeCell, SITE_SPEC_BY_TYPE,
  type AntennaPresetId,
} from './construction';
import { buyFromPool, findLicenseFor, nextId, makeLicense } from './spectrum';
import { proposeAgreement } from './sharing';
import { computeBackhaul } from './radio';
import { receiveIncome, payExpense } from './finance';
import { hashString, mulberry32, haversineKm } from './geo';
import { isMobileTariff } from './customers';
import { DAY_MS } from './world';

export const AI_STRATEGY_LABELS: Record<AIStrategy, string> = {
  coverage: 'Coverage-focused',
  capacity: 'Capacity-focused',
  budget: 'Budget operator',
  premium: 'Premium operator',
  challenger: 'Aggressive challenger',
};

export const AI_STRATEGY_DESCRIPTIONS: Record<AIStrategy, string> = {
  coverage: 'Prioritises geographic coverage, expands into rural areas and invests in macro towers.',
  capacity: 'Prioritises cities and dense areas, uses small cells, extra spectrum and frequent upgrades.',
  budget: 'Minimises expenses, leases infrastructure where possible and focuses on affordable tariffs.',
  premium: 'Invests in high-performance networks, prioritises 5G and capacity, charges higher prices.',
  challenger: 'Competes for subscribers, offers promotional tariffs, expands quickly and takes risks.',
};

const PRESETS: Record<AIStrategy, { aggression: number; priceSensitivity: number; capexBudgetPct: number; techFocus: Tech[]; interval: number }> = {
  coverage: { aggression: 0.55, priceSensitivity: 0.35, capexBudgetPct: 0.30, techFocus: ['lte', 'nr', 'umts', 'gsm'], interval: 5 },
  capacity: { aggression: 0.65, priceSensitivity: 0.40, capexBudgetPct: 0.32, techFocus: ['lte', 'nr', 'umts'], interval: 6 },
  budget: { aggression: 0.35, priceSensitivity: 0.85, capexBudgetPct: 0.18, techFocus: ['lte', 'nr'], interval: 7 },
  premium: { aggression: 0.60, priceSensitivity: 0.15, capexBudgetPct: 0.35, techFocus: ['nr', 'lte'], interval: 4 },
  challenger: { aggression: 0.85, priceSensitivity: 0.70, capexBudgetPct: 0.42, techFocus: ['lte', 'nr'], interval: 3 },
};

export const AI_UPGRADE_COST = 18000;
export const AI_CORE_COSTS: Record<string, number> = { gsm: 4e6, umts: 6e6, epc: 10e6, fiveGC: 15e6, ims: 7e6 };

// More aggressive presets for reference incumbents (they have established networks and capital)
const INCUMBENT_PRESETS: Record<AIStrategy, { aggression: number; priceSensitivity: number; capexBudgetPct: number; techFocus: Tech[]; interval: number }> = {
  coverage: { aggression: 0.70, priceSensitivity: 0.25, capexBudgetPct: 0.40, techFocus: ['lte', 'nr', 'umts', 'gsm'], interval: 3 },
  capacity: { aggression: 0.80, priceSensitivity: 0.30, capexBudgetPct: 0.45, techFocus: ['lte', 'nr', 'umts'], interval: 3 },
  budget: { aggression: 0.55, priceSensitivity: 0.60, capexBudgetPct: 0.30, techFocus: ['lte', 'nr'], interval: 4 },
  premium: { aggression: 0.85, priceSensitivity: 0.10, capexBudgetPct: 0.50, techFocus: ['nr', 'lte'], interval: 2 },
  challenger: { aggression: 0.95, priceSensitivity: 0.50, capexBudgetPct: 0.55, techFocus: ['lte', 'nr'], interval: 2 },
};

export function makeAIProfile(strategy: AIStrategy, startingCapital: number): AIProfile {
  const p = PRESETS[strategy];
  return {
    strategy,
    aggression: p.aggression,
    priceSensitivity: p.priceSensitivity,
    capexBudgetPct: p.capexBudgetPct,
    techFocus: [...p.techFocus],
    decisionIntervalDays: p.interval,
    enabled: true,
    debt: 0,
    creditLimit: Math.round(startingCapital * 1.2),
    interestRatePct: 5.5,
    status: 'healthy',
    insolventMonths: 0,
    bankrupt: false,
    decisions: [],
  };
}

/** Create an aggressive AI profile for reference incumbents with established networks. */
export function makeIncumbentAIProfile(strategy: AIStrategy, startingCapital: number): AIProfile {
  const p = INCUMBENT_PRESETS[strategy];
  return {
    strategy,
    aggression: p.aggression,
    priceSensitivity: p.priceSensitivity,
    capexBudgetPct: p.capexBudgetPct,
    techFocus: [...p.techFocus],
    decisionIntervalDays: p.interval,
    enabled: true,
    debt: 0,
    creditLimit: Math.round(startingCapital * 1.5),
    interestRatePct: 5.5,
    status: 'healthy',
    insolventMonths: 0,
    bankrupt: false,
    decisions: [],
  };
}

function logDecision(world: WorldState, op: Operator, action: string, detail: string): void {
  const ai = op.ai;
  if (!ai) return;
  ai.decisions.unshift({ day: world.aiDay ?? 0, date: world.date, action, detail });
  if (ai.decisions.length > 25) ai.decisions.length = 25;
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Operator AI', operatorId: op.id,
    message: `${op.shortName} (${AI_STRATEGY_LABELS[ai.strategy]}): ${detail}`,
  });
}

function aiBudget(op: Operator): number {
  return Math.max(0, op.cash * (op.ai?.capexBudgetPct ?? 0.25));
}

function opOwnedSites(world: WorldState, opId: string): Site[] {
  return world.sites.filter((s) => s.ownerId === opId);
}

function opCells(world: WorldState, opId: string): Cell[] {
  return world.cells.filter((c) => c.operatorId === opId);
}

/** Active licenses of an operator for a technology, largest bandwidth first. */
function licensesForTech(world: WorldState, op: Operator, tech: Tech) {
  return world.licenses
    .filter((l) => l.operatorId === op.id && l.tech === tech && (l.expiresAt === null || l.expiresAt > world.date))
    .sort((a, b) => b.bandwidthMHz - a.bandwidthMHz);
}

function bestChannelFor(world: WorldState, op: Operator, bandId: string, maxBw: number): { bw: number; bandId: string } | null {
  const band = getBand(bandId);
  if (!band) return null;
  const lic = findLicenseFor(world, op.id, bandId, Math.min(maxBw, ...band.channelBandwidthsMHz));
  if (!lic) return null;
  const allowed = band.channelBandwidthsMHz.filter((x) => x <= Math.min(maxBw, lic.bandwidthMHz) + 0.001);
  if (allowed.length === 0) return null;
  return { bw: Math.max(...allowed), bandId };
}

function pickPreset(site: Site, op: Operator, tech: Tech, nrMode?: 'nsa' | 'sa'): AntennaPresetId {
  if (site.type === 'smallcell') return 'smallcell';
  if (site.type === 'indoor') return 'indoor';
  const strat = op.ai?.strategy;
  if (tech === 'nr' && nrMode === 'sa') return strat === 'premium' || strat === 'capacity' ? 'highcap' : 'macro3';
  if (site.type === 'rooftop' || site.type === 'monopole') return 'macro3';
  return strat === 'premium' || strat === 'capacity' ? 'highcap' : 'macro3';
}

/**
 * Deploy the best cell this operator can afford on a site, from its OWN licenses.
 * Returns the cell name or null when nothing could be deployed.
 */
export function aiDeployCellOnSite(world: WorldState, op: Operator, site: Site, opts: { prefer5G?: boolean; onlyNewBand?: boolean } = {}): string | null {
  const techFocus = op.ai?.techFocus ?? ['lte', 'nr'];
  const existing = opCells(world, op.id).filter((c) => c.siteId === site.id);
  const hasLteHere = existing.some((c) => c.tech === 'lte');
  const usedBands = new Set(existing.map((c) => c.bandId));
  const tryDeploy = (tech: Tech, nrMode?: 'nsa' | 'sa'): string | null => {
    const lics = licensesForTech(world, op, tech);
    for (const lic of lics) {
      if (opts.onlyNewBand && usedBands.has(lic.bandId)) continue;
      if (existing.some((c) => c.tech === tech && c.bandId === lic.bandId)) continue;
      const band = getBand(lic.bandId);
      if (!band) continue;
      const cap = band.fr === 'FR2' ? 100 : 20;
      const allowed = band.channelBandwidthsMHz.filter((x) => x <= Math.min(cap, lic.bandwidthMHz) + 0.001);
      if (allowed.length === 0) continue;
      const bw = Math.max(...allowed);
      const res = deployCell(world, op.id, site.id, {
        tech, nrMode, bandId: lic.bandId, bandwidthMHz: bw, presetId: pickPreset(site, op, tech, nrMode),
      });
      if (res.ok) return res.cellName ?? res.cell?.name ?? 'cell';
    }
    return null;
  };
  const ordered = opts.prefer5G ? (['nr', 'lte'] as Tech[]) : ([...techFocus].filter((t) => t === 'lte' || t === 'nr') as Tech[]);
  if (ordered.length === 0) ordered.push('lte');
  for (const tech of ordered) {
    if (tech === 'nr') {
      const hasNr = licensesForTech(world, op, 'nr').length > 0;
      if (!hasNr) continue;
      if (op.core.fiveGC && op.core.epc) {
        const name = tryDeploy('nr', 'sa');
        if (name) return name;
      }
      if (op.core.epc && (hasLteHere || tryDeploy('lte') !== null)) {
        const name = tryDeploy('nr', 'nsa');
        if (name) return name;
      }
    } else if (tech === 'lte') {
      if (!op.core.epc) continue;
      const name = tryDeploy('lte');
      if (name) return name;
    }
  }
  // legacy fallback when the operator has no LTE capability/licence at all
  if (!hasLteHere && licensesForTech(world, op, 'lte').length === 0) {
    for (const tech of ['umts', 'gsm'] as Tech[]) {
      const name = tryDeploy(tech);
      if (name) return name;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Site planning: choose the most useful uncovered area
// ---------------------------------------------------------------------------

interface PlanTarget {
  areaId: string;
  lat: number;
  lng: number;
  score: number;
  kind: 'urban' | 'suburban' | 'rural';
  population: number;
}

function kindWeight(strategy: AIStrategy, kind: 'urban' | 'suburban' | 'rural'): number {
  // Every AI strategy now considers rural expansion. Coverage and challenger operators
  // prioritise rural areas most; premium and capacity operators still add rural sites
  // once their dense urban areas are served.
  if (strategy === 'coverage') return kind === 'rural' ? 1.55 : kind === 'suburban' ? 1.0 : 0.95;
  if (strategy === 'capacity') return kind === 'urban' ? 1.4 : kind === 'suburban' ? 0.8 : 0.4;
  if (strategy === 'budget') return kind === 'urban' ? 1.0 : kind === 'suburban' ? 0.8 : 0.75;
  if (strategy === 'premium') return kind === 'urban' ? 1.45 : kind === 'suburban' ? 0.75 : 0.45;
  return kind === 'urban' ? 1.2 : kind === 'suburban' ? 1.0 : 0.95; // challenger
}

function siteTypeCostWeight(strategy: AIStrategy): number {
  if (strategy === 'budget' || strategy === 'challenger') return 0.1; // cheap monopoles / small cells
  if (strategy === 'premium' || strategy === 'capacity') return 0.6;
  return 0.35;
}

/** Find the best uncovered area for this operator (returns null if nothing worth building). */
export function aiFindExpansionTarget(world: WorldState, op: Operator): PlanTarget | null {
  const m: CustomerModel | undefined = world.customers;
  if (!m || !m.areas || m.areas.length === 0) return null;
  const ai = op.ai!;
  const own = opOwnedSites(world, op.id);
  const rnd = mulberry32(hashString(`${world.id}:plan:${op.id}:${world.aiDay ?? 0}`));
  let best: PlanTarget | null = null;
  for (const area of m.areas) {
    // For reference incumbents, quality is evaluated at city centers (virtual network).
    // We still want to expand to areas with poor coverage even if the city center is covered.
    // Use a shorter radius for rural areas so a city-centre site does not count as rural
    // coverage. Rural areas without an own site nearby become real expansion targets.
    const nearRadius = area.kind === 'rural' ? 6 : area.kind === 'suburban' ? 4.5 : 3.5;
    const hasNearbySite = own.some(s => haversineKm(area.lat, area.lng, s.lat, s.lng) < nearRadius);
    const q = m.quality?.[op.id]?.[area.id];
    // Only skip if there's a nearby site AND the area shows as covered (virtual or real)
    if (hasNearbySite && q?.found) continue;
    const kw = kindWeight(ai.strategy, area.kind);
    if (kw <= 0.05) continue;
    // avoid placing right next to an existing own site (unnecessary duplication)
    let nearest = Infinity;
    for (const s of own) nearest = Math.min(nearest, haversineKm(area.lat, area.lng, s.lat, s.lng));
    const minSpacing = ai.strategy === 'capacity' || ai.strategy === 'premium' ? 2.5 : 1.8;
    if (nearest < minSpacing) continue;
    // slight deterministic offset so sites do not all sit exactly at the area centre
    const offKm = area.kind === 'urban' ? 0.3 + rnd() * 0.9 : 1.0 + rnd() * 2.5;
    const b = rnd() * Math.PI * 2;
    const lat = area.lat + (offKm * Math.cos(b)) / 110.574;
    const lng = area.lng + (offKm * Math.sin(b)) / (111.32 * Math.cos((area.lat * Math.PI) / 180));
    // value of the area: population x kind weight, discounted by how hard/expensive it is
    const score = area.population * kw * siteTypeCostWeight(ai.strategy);
    if (!best || score > best.score) best = { areaId: area.id, lat, lng, score, kind: area.kind, population: area.population };
  }
  return best;
}

function buildSiteAtTarget(world: WorldState, op: Operator, target: PlanTarget): boolean {
  const strat = op.ai!.strategy;
  const rnd = mulberry32(hashString(`${world.id}:site:${op.id}:${target.areaId}:${world.aiDay ?? 0}`));
  let type: SiteType = 'monopole';
  if (target.kind === 'urban') {
    if (strat === 'capacity' || strat === 'challenger') type = 'smallcell';
    else if (strat === 'premium') type = 'lattice';
    else if (strat === 'budget') type = 'monopole';
    else type = 'monopole';
  } else if (target.kind === 'suburban') {
    type = strat === 'premium' ? 'lattice' : strat === 'capacity' ? 'smallcell' : 'monopole';
  } else {
    type = strat === 'coverage' ? 'lattice' : 'greenfield';
  }
  if (strat === 'budget' && type !== 'smallcell' && type !== 'monopole') type = 'monopole';
  const spec = SITE_SPEC_BY_TYPE[type];
  const bhCap = type === 'smallcell' ? 500 : 1000;
  const bhCost = backhaulCost('fibre', bhCap, haversineKm(target.lat, target.lng, op.hq.lat, op.hq.lng));
  const total = spec.installCost + bhCost.installCost;
  // financial constraint: AI must stay solvent and within its capex appetite
  const budget = aiBudget(op) + Math.max(0, op.ai!.creditLimit - op.ai!.debt) * op.ai!.aggression * 0.4;
  if (total > budget || op.cash + budget - total < 1_500_000) return false;
  const res = placeSite(world, op.id, {
    type, lat: target.lat, lng: target.lng, groundElevM: 150, groundElevSource: 'unknown',
    towerHeightM: spec.defaultTowerHeightM, autoBackhaul: true, backhaulType: 'fibre', backhaulCapacityMbps: bhCap,
    name: `${op.shortName} ${target.kind === 'urban' ? 'City' : target.kind === 'suburban' ? 'Suburb' : 'Rural'} ${world.sites.filter((s) => s.ownerId === op.id).length + 1}`,
  });
  if (!res.ok || !res.site) return false;
  // rooftop is skipped by AI (needs a mapped building footprint); small cells and macro sites are used instead
  const cellName = aiDeployCellOnSite(world, op, res.site, { prefer5G: op.ai!.strategy === 'premium' || op.ai!.strategy === 'capacity' });
  if (!cellName) {
    // no usable licence yet: keep the site (it will be equipped once spectrum is acquired)
    logDecision(world, op, 'site', `Built ${res.site.name} (awaiting usable spectrum for radio deployment)`);
    return true;
  }
  logDecision(world, op, 'site', `Built ${res.site.name} and deployed ${cellName} (€${Math.round(total).toLocaleString()} + backhaul)`);
  return true;
}

// ---------------------------------------------------------------------------
// Capacity upgrades (congestion response)
// ---------------------------------------------------------------------------

function worstCongestedCell(world: WorldState, op: Operator): Cell | null {
  const cells = opCells(world, op.id);
  let worst: Cell | null = null;
  let worstLoad = 0.7;
  for (const c of cells) {
    const l = world.cellLoad[c.id] ?? 0;
    if (l > worstLoad) { worstLoad = l; worst = c; }
  }
  return worst;
}

function upgradeForCapacity(world: WorldState, op: Operator): boolean {
  const cell = worstCongestedCell(world, op);
  if (!cell) return false;
  const site = world.sites.find((s) => s.id === cell.siteId);
  if (!site) return false;
  const budget = aiBudget(op);
  if (budget < AI_UPGRADE_COST) return false;
  // 1. add a carrier on another owned band at the same site
  if (op.core.epc) {
    const lic = licensesForTech(world, op, 'lte').find((l) => l.bandId !== cell.bandId && !opCells(world, op.id).some((c) => c.siteId === site.id && c.bandId === l.bandId));
    if (lic) {
      const band = getBand(lic.bandId);
      if (band) {
        const allowed = band.channelBandwidthsMHz.filter((x) => x <= Math.min(20, lic.bandwidthMHz) + 0.001);
        if (allowed.length > 0) {
          const res = deployCell(world, op.id, site.id, {
            tech: 'lte', bandId: lic.bandId, bandwidthMHz: Math.max(...allowed), presetId: pickPreset(site, op, 'lte'),
          });
          if (res.ok) {
            payExpense(op, AI_UPGRADE_COST);
            logDecision(world, op, 'upgrade', `Added LTE capacity carrier ${band.name} at ${site.name} (cell load ${(Math.round((world.cellLoad[cell.id] ?? 0) * 100))}%)`);
            return true;
          }
        }
      }
    }
  }
  // 2. add 5G NR on the site if licensed and core ready
  if (op.core.epc && licensesForTech(world, op, 'nr').length > 0) {
    const name = aiDeployCellOnSite(world, op, site, { prefer5G: true, onlyNewBand: true });
    if (name) {
      payExpense(op, AI_UPGRADE_COST * 2);
      logDecision(world, op, 'upgrade', `Upgraded ${site.name} with ${name} to relieve congestion`);
      return true;
    }
  }
  // 3. radio equipment upgrade: more sectors / MIMO layers on the congested cell
  if (cell.tech === 'lte' || cell.tech === 'nr') {
    if (cell.mimoLayers < (cell.tech === 'nr' ? 8 : 4)) {
      cell.mimoLayers = Math.min(cell.tech === 'nr' ? 8 : 4, cell.mimoLayers + 2);
      if (cell.tech === 'nr') cell.massiveMimo = true;
      payExpense(op, AI_UPGRADE_COST);
      logDecision(world, op, 'upgrade', `Upgraded MIMO (now ${cell.mimoLayers} layers) on ${cell.name} to relieve congestion`);
      return true;
    }
    if (cell.sectors < 4) {
      cell.sectors += 1;
      payExpense(op, AI_UPGRADE_COST);
      logDecision(world, op, 'upgrade', `Added a sector (now ${cell.sectors}) on ${cell.name} to relieve congestion`);
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Technology & spectrum
// ---------------------------------------------------------------------------

function introduceTechnology(world: WorldState, op: Operator): boolean {
  const ai = op.ai!;
  const strat = ai.strategy;
  const wants5G = strat === 'premium' || strat === 'capacity' || strat === 'challenger' || strat === 'coverage';
  if (!op.core.epc) {
    if (op.cash < AI_CORE_COSTS.epc + 5e6) return false;
    payExpense(op, AI_CORE_COSTS.epc);
    op.core.epc = true;
    logDecision(world, op, 'core', `Deployed 4G EPC core (€${AI_CORE_COSTS.epc.toLocaleString()}) to enable LTE`);
    return true;
  }
  if (!op.core.ims && op.subscribers > 60000 && op.cash > AI_CORE_COSTS.ims + 8e6 && (strat === 'premium' || strat === 'capacity')) {
    payExpense(op, AI_CORE_COSTS.ims);
    op.core.ims = true;
    logDecision(world, op, 'core', `Deployed IMS for VoLTE/VoNR (€${AI_CORE_COSTS.ims.toLocaleString()})`);
    return true;
  }
  const nrLic = licensesForTech(world, op, 'nr').length > 0;
  if (wants5G && !op.core.fiveGC && nrLic && op.cash > AI_CORE_COSTS.fiveGC + 12e6 && op.subscribers > 30000) {
    payExpense(op, AI_CORE_COSTS.fiveGC);
    op.core.fiveGC = true;
    logDecision(world, op, 'core', `Introduced 5G Core (€${AI_CORE_COSTS.fiveGC.toLocaleString()}) to launch 5G SA`);
    return true;
  }
  return false;
}

/** Buy a suitable block from the remaining pool when no auction is running. */
function buyPoolSpectrum(world: WorldState, op: Operator): boolean {
  const ai = op.ai!;
  if (world.auctions.some((a) => a.status === 'running')) return false; // wait for the auction
  const budget = aiBudget(op) * 0.7;
  if (budget < 2e6) return false;
  const heldLte = world.licenses.filter((l) => l.operatorId === op.id && l.tech === 'lte' && (l.expiresAt === null || l.expiresAt > world.date)).reduce((s, l) => s + l.bandwidthMHz, 0);
  const heldNr = world.licenses.filter((l) => l.operatorId === op.id && l.tech === 'nr' && (l.expiresAt === null || l.expiresAt > world.date)).reduce((s, l) => s + l.bandwidthMHz, 0);
  const strategy = ai.strategy;
  const needs: { tech: Tech; bandId: string; maxBw: number }[] = [];
  const lowBandPref = strategy === 'coverage' || strategy === 'budget' || strategy === 'challenger';
  const entries = [...world.pool].filter((p) => p.availableMHz > 1 && p.tech !== 'gsm' && p.tech !== 'umts');
  const byTech = (tech: Tech) => entries.filter((p) => p.tech === tech).sort((a, b) => {
    const aLow = (getBand(a.bandId)?.dlHighMHz ?? 2000) < 1000 ? 0 : 1;
    const bLow = (getBand(b.bandId)?.dlHighMHz ?? 2000) < 1000 ? 0 : 1;
    const prem = lowBandPref ? aLow - bLow : bLow - aLow;
    return prem || a.pricePerMHz - b.pricePerMHz;
  });
  if (heldLte < 20) {
    for (const p of byTech('lte')) needs.push({ tech: 'lte', bandId: p.bandId, maxBw: strategy === 'capacity' || strategy === 'premium' ? 20 : 10 });
  }
  const wantsNr = (strategy === 'premium' || strategy === 'capacity' || strategy === 'challenger') && (op.core.fiveGC || op.core.epc);
  if (wantsNr && heldNr < 20) {
    for (const p of byTech('nr')) needs.push({ tech: 'nr', bandId: p.bandId, maxBw: strategy === 'capacity' || strategy === 'premium' ? 40 : 20 });
  }
  if (strategy === 'capacity' && heldLte < 50) {
    for (const p of byTech('lte')) needs.push({ tech: 'lte', bandId: p.bandId, maxBw: 20 });
  }
  for (const need of needs) {
    const entry = world.pool.find((p) => p.bandId === need.bandId && p.availableMHz > 1);
    const band = getBand(need.bandId);
    if (!entry || !band) continue;
    const opts = band.channelBandwidthsMHz.filter((x) => x <= Math.min(entry.availableMHz, need.maxBw) + 0.001);
    if (opts.length === 0) continue;
    const bw = Math.max(...opts);
    const cost = Math.round(entry.pricePerMHz * bw);
    if (cost > budget || cost > op.cash - 3e6) continue;
    const res = buyFromPool(world, op.id, entry.id, bw);
    if (res.ok) {
      logDecision(world, op, 'spectrum', `Bought ${bw} MHz ${band.name} from the remaining pool for €${cost.toLocaleString()}`);
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Tariffs & marketing
// ---------------------------------------------------------------------------

function marketAvgFee(world: WorldState): { fee: number; data: number } {
  const vals: { fee: number; data: number }[] = [];
  for (const o of world.operators) {
    if (o.type === 'infra' || o.bankrupt) continue;
    for (const t of o.tariffs) if (t.active && isMobileTariff(t)) vals.push({ fee: t.monthlyFee, data: t.unlimited ? 60 : t.dataGb });
  }
  if (vals.length === 0) return { fee: 18, data: 25 };
  return {
    fee: vals.reduce((s, v) => s + v.fee, 0) / vals.length,
    data: vals.reduce((s, v) => s + v.data, 0) / vals.length,
  };
}

function adjustTariffs(world: WorldState, op: Operator): boolean {
  const ai = op.ai!;
  const strat = ai.strategy;
  const market = marketAvgFee(world);
  const active = op.tariffs.filter((t) => t.active && isMobileTariff(t));
  if (active.length === 0) {
    if (op.type === 'infra') return false;
    op.tariffs.push({
      id: nextId(world, 'tariff'), operatorId: op.id, name: `${op.shortName} Start`,
      type: 'postpaid', monthlyFee: Math.round(market.fee * 0.9), dataGb: 20, voiceMinutes: 3000, sms: 500, roaming: true, active: true,
    });
    logDecision(world, op, 'tariff', `Introduced first tariff starting at €${Math.round(market.fee * 0.9)}/month`);
    return true;
  }
  const main = active[0];
  const share = world.customers?.lastMonth?.marketShare?.[op.id] ?? 0;
  const sat = op.satisfaction;
  const ps = ai.priceSensitivity;
  let targetFee = main.monthlyFee;
  let targetData = main.unlimited ? 999 : main.dataGb;
  let promo: number | undefined = main.promoDiscountPct;
  if (strat === 'budget') {
    targetFee = Math.max(5, market.fee * (0.62 - 0.08 * ps));
    targetData = 20;
    promo = undefined;
  } else if (strat === 'challenger') {
    targetFee = Math.max(6, market.fee * (0.78 - 0.1 * ps));
    targetData = 35;
    // promotional discount when growing or when satisfaction is low
    promo = share < 0.12 || sat < 55 ? 35 : 10;
  } else if (strat === 'premium') {
    targetFee = market.fee * (1.2 + 0.08 * (1 - ps));
    targetData = 45;
  } else if (strat === 'capacity') {
    targetFee = market.fee * 1.02;
    targetData = 40;
  } else {
    targetFee = market.fee * 0.98;
    targetData = 30;
  }
  // price reaction to competition: if losing share, cut slightly; if above target share, hold price
  const last = world.customers?.lastMonth;
  if (last && (last.churnPct?.[op.id] ?? 0) > 4 && share < 0.25) targetFee *= 0.94;
  // contract & 5G attributes
  const fiveG = strat === 'premium' || strat === 'capacity' || (licensesForTech(world, op, 'nr').length > 0 && strat === 'challenger');
  const contractMonths = strat === 'premium' ? 24 : strat === 'coverage' ? 12 : 0;
  targetFee = Math.round(Math.max(4, targetFee));
  let changed = false;
  if (Math.abs(main.monthlyFee - targetFee) >= 1) {
    logDecision(world, op, 'tariff', `Changed main tariff "${main.name}" price: €${main.monthlyFee} → €${targetFee}/month${promo ? ` (promo −${promo}%)` : ''}`);
    main.monthlyFee = targetFee;
    changed = true;
  }
  if (!main.unlimited && main.dataGb !== targetData) {
    main.dataGb = targetData;
    changed = true;
  }
  if (main.promoDiscountPct !== promo) { main.promoDiscountPct = promo; changed = true; }
  if (main.fiveG !== fiveG) { main.fiveG = fiveG; changed = true; }
  if (main.contractMonths !== contractMonths) { main.contractMonths = contractMonths; changed = true; }
  // second tariff for budget/challenger operators
  if ((strat === 'budget' || strat === 'challenger') && active.length < 2) {
    const fee = Math.round(Math.max(4, market.fee * 0.55));
    op.tariffs.push({
      id: nextId(world, 'tariff'), operatorId: op.id, name: strat === 'budget' ? `${op.shortName} Saver` : `${op.shortName} Unlimited`,
      type: 'postpaid', monthlyFee: fee, dataGb: 15, voiceMinutes: 1000, sms: 200, roaming: false, active: true,
      unlimited: strat === 'challenger', promoDiscountPct: strat === 'challenger' ? 25 : undefined, fiveG: false,
    });
    logDecision(world, op, 'tariff', `Launched new plan "${op.tariffs[op.tariffs.length - 1].name}" at €${fee}/month`);
    changed = true;
  }
  if (changed && world.customers?.lastMonth) {
    // ensure a major tariff change produces an event (already logged above for price changes)
  }
  return changed;
}

// ---------------------------------------------------------------------------
// Passive infrastructure leasing
// ---------------------------------------------------------------------------

function considerLeasing(world: WorldState, op: Operator): boolean {
  const ai = op.ai!;
  const m = world.customers;
  if (!m) return false;
  const strat = ai.strategy;
  const wantsLease = strat === 'budget' || (op.cash < 15e6 && ai.aggression < 0.7);
  if (!wantsLease) return false;
  if (op.core.epc !== true) return false;
  // need a usable LTE license
  const lic = licensesForTech(world, op, 'lte')[0];
  if (!lic) return false;
  // find an uncovered area with a site owned by another operator / infrastructure provider nearby
  for (const area of m.areas) {
    if (m.quality?.[op.id]?.[area.id]?.found) continue;
    const hostSites = world.sites.filter((s) => s.ownerId !== op.id && (s.ownerId === world.companyId || getOperator(world, s.ownerId)?.type === 'infra'));
    let best: Site | null = null;
    let bestD = Infinity;
    for (const s of hostSites) {
      if (world.agreements.some((a) => a.type === 'passive' && a.active && a.tenantId === op.id && a.hostId === s.ownerId && (a.siteIds.length === 0 || a.siteIds.includes(s.id)))) continue;
      const d = haversineKm(area.lat, area.lng, s.lat, s.lng);
      if (d < bestD && d < 12) { bestD = d; best = s; }
    }
    if (!best) continue;
    const host = getOperator(world, best.ownerId);
    if (!host) continue;
    const fee = Math.max(500, Math.round(400 * 1.15));
    const res = proposeAgreement(world, {
      type: 'passive', hostId: host.id, tenantId: op.id, siteIds: [best.id],
      technologies: ['lte'], fixedMonthly: fee, wholesalePerGb: 0, durationMonths: 24,
    });
    if (res.ok) {
      const name = aiDeployCellOnSite(world, op, best, { prefer5G: false });
      logDecision(world, op, 'sharing', `Leased space on ${host.shortName}'s site ${best.name} for €${fee}/month (passive sharing)${name ? ` and deployed ${name}` : ''}`);
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Financial distress: borrowing, asset sales, bankruptcy
// ---------------------------------------------------------------------------

export function aiFinanceTick(world: WorldState, op: Operator): void {
  const ai = op.ai;
  if (!ai || ai.bankrupt || op.bankrupt) return;
  const insolvent = op.cash < 0;
  if (insolvent) {
    // borrow to cover the shortfall if credit is available
    const creditLeft = ai.creditLimit - ai.debt;
    if (creditLeft > 500_000) {
      const amount = Math.min(creditLeft, Math.max(2_000_000, -op.cash + 1_000_000));
      ai.debt += amount;
      receiveIncome(op, amount);
      ai.status = 'stressed';
      logDecision(world, op, 'finance', `Borrowed €${Math.round(amount).toLocaleString()} to cover operating losses (total debt €${Math.round(ai.debt).toLocaleString()})`);
      return;
    }
    // no credit left: sell assets (decommission the least useful site, salvage 30% of install cost)
    const sites = opOwnedSites(world, op.id);
    if (sites.length > 0) {
      const site = sites.slice().sort((a, b) => a.installCost - b.installCost)[0];
      const salvage = Math.round(site.installCost * 0.3);
      decommissionSite(world, site.id);
      receiveIncome(op, salvage);
      logDecision(world, op, 'finance', `Sold site ${site.name} (salvage €${salvage.toLocaleString()}) to avoid insolvency`);
      return;
    }
    // no assets left: try to sell a license back to the pool
    const lic = world.licenses.find((l) => l.operatorId === op.id);
    if (lic) {
      const entry = world.pool.find((p) => p.bandId === lic.bandId && p.tech === lic.tech);
      const value = Math.round((lic.acquisitionCost || 1_000_000) * 0.4);
      world.licenses = world.licenses.filter((l) => l.id !== lic.id);
      if (entry) entry.availableMHz = Math.round((entry.availableMHz + lic.bandwidthMHz) * 100) / 100;
      receiveIncome(op, value);
      logDecision(world, op, 'finance', `Sold ${lic.bandwidthMHz} MHz license back to the market for €${value.toLocaleString()}`);
      return;
    }
    ai.status = 'insolvent';
    ai.insolventMonths++;
    if (world.settings.bankruptcyEnabled && ai.insolventMonths >= 2) {
      bankruptOperator(world, op);
    }
    return;
  }
  if (ai.status === 'insolvent' || ai.status === 'stressed') {
    if (op.cash > 3_000_000) ai.status = 'healthy';
  }
  // repay debt slowly when profitable
  if (ai.debt > 0 && (op.lastReport?.profit ?? 0) > 0 && op.cash > 8_000_000) {
    const repay = Math.min(ai.debt, op.cash * 0.1, (op.lastReport?.profit ?? 0) * 0.5);
    if (repay > 100_000) {
      payExpense(op, repay);
      ai.debt -= repay;
    }
  }
}

function bankruptOperator(world: WorldState, op: Operator): void {
  const ai = op.ai!;
  // remove radio network and sell remaining sites
  world.cells = world.cells.filter((c) => c.operatorId !== op.id);
  const sites = opOwnedSites(world, op.id);
  for (const s of sites) decommissionSite(world, s.id);
  for (const l of world.licenses.filter((x) => x.operatorId === op.id)) {
    const entry = world.pool.find((p) => p.bandId === l.bandId && p.tech === l.tech);
    if (entry) entry.availableMHz = Math.round((entry.availableMHz + l.bandwidthMHz) * 100) / 100;
  }
  world.licenses = world.licenses.filter((l) => l.operatorId !== op.id);
  ai.bankrupt = true;
  ai.status = 'insolvent';
  op.bankrupt = true;
  op.subscribers = 0;
  ai.debt = 0;
  op.cash = 0;
  const label = (world.aiDay ?? 0);
  void label;
  logDecision(world, op, 'bankruptcy', `${op.name} is insolvent and has been declared bankrupt. Its network was shut down and its spectrum returned to the market.`);
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'alarm', category: 'Finance', operatorId: op.id,
    message: `Bankruptcy: ${op.name} (${AI_STRATEGY_LABELS[ai.strategy]}) could not pay its debts. Assets sold, spectrum returned to the pool.`,
  });
}

// ---------------------------------------------------------------------------
// Main decision routine
// ---------------------------------------------------------------------------

export function aiDecide(world: WorldState, op: Operator): void {
  const ai = op.ai;
  if (!ai || !ai.enabled || ai.bankrupt || op.bankrupt) return;
  aiFinanceTick(world, op);
  if (ai.bankrupt) return;
  const lastReport = op.lastReport;
  const losing = (lastReport?.profit ?? 0) < 0;
  const cash = op.cash;
  ai.status = cash < 0 ? (cash < -ai.creditLimit * 0.5 ? 'insolvent' : 'stressed') : losing ? 'stressed' : 'healthy';

  // financial discipline: stop investment when cash is low, losing money or heavily indebted
  const canInvest = cash > 3_000_000 && !(losing && cash < 15_000_000) && ai.debt < ai.creditLimit * 0.75;
  if (!canInvest) {
    ai.status = cash < 0 ? 'insolvent' : 'stressed';
    return;
  }

  // 1. technology / core
  if (introduceTechnology(world, op)) return;
  // 2. congested network → capacity upgrade before building new sites
  if (worstCongestedCell(world, op) && upgradeForCapacity(world, op)) return;
  // 3. tariffs (adjust when needed)
  const active = op.tariffs.filter((t) => t.active && isMobileTariff(t));
  const market = marketAvgFee(world);
  const main = active[0];
  const priceOff = !main || Math.abs(main.monthlyFee - (ai.strategy === 'budget' ? market.fee * 0.62 : ai.strategy === 'premium' ? market.fee * 1.2 : market.fee)) > market.fee * 0.12;
  if (!main || priceOff) {
    if (adjustTariffs(world, op)) return;
  }
  // 4. spectrum: buy from the pool if needed (auctions are the main channel and run in parallel)
  const heldLte = world.licenses.filter((l) => l.operatorId === op.id && l.tech === 'lte' && (l.expiresAt === null || l.expiresAt > world.date)).reduce((s, l) => s + l.bandwidthMHz, 0);
  if (heldLte < (ai.strategy === 'capacity' ? 20 : 10) && buyPoolSpectrum(world, op)) return;
  // 5. passive leasing for budget-minded operators (uses other operators' sites)
  if (considerLeasing(world, op)) return;
  // 6. expansion: build in an uncovered, valuable population area
  const budget = aiBudget(op);
  const minBuild = 120_000 + 15_000;
  if (budget >= minBuild) {
    const target = aiFindExpansionTarget(world, op);
    if (target) {
      buildSiteAtTarget(world, op, target);
      return;
    }
  }
  // 7. no coverage gap: occasionally refresh the tariff mix (deterministic per day/operator)
  if (hashString(`${world.id}:tariff:${op.id}:${world.aiDay ?? 0}`) % 100 < 10) adjustTariffs(world, op);
  // retire one legacy cell when LTE/5G coverage is broad (premium/capacity operators)
  if ((ai.strategy === 'premium' || ai.strategy === 'capacity') && (world.cellLoad && Object.keys(world.cellLoad).length > 0)) {
    const legacy = opCells(world, op.id).find((c) => (c.tech === 'gsm' || c.tech === 'umts') && world.cellLoad[c.id] !== undefined && (world.cellLoad[c.id] ?? 0) < 0.2);
    if (legacy) {
      const lteOk = opCells(world, op.id).filter((c) => c.tech === 'lte' || c.tech === 'nr').length >= 3;
      if (lteOk) {
        removeCell(world, legacy.id, op.id);
        logDecision(world, op, 'upgrade', `Retired legacy ${legacy.tech.toUpperCase()} cell ${legacy.name} (modern network covers the site)`);
      }
    }
  }
  void defaultCenterFreq; void antennaDefaults; void computeBackhaul; void makeLicense;
}

/** Daily AI tick: run decisions for AI operators due on this simulated day. */
export function aiDailyTick(world: WorldState): void {
  if (!world.settings.aiEnabled) return;
  const day = world.aiDay ?? 0;
  const ops = world.operators.filter((o) => o.ai && !o.isPlayer && o.type !== 'infra');
  ops.forEach((op, idx) => {
    const ai = op.ai!;
    if (!ai.enabled) return;
    const interval = Math.max(1, ai.decisionIntervalDays);
    if ((day + idx) % interval !== 0) return;
    if (ai.lastDecisionDay === day) return;
    ai.lastDecisionDay = day;
    try {
      aiDecide(world, op);
    } catch (e) {
      world.events.unshift({
        id: nextId(world, 'ev'), time: world.date, severity: 'warning', category: 'Operator AI', operatorId: op.id,
        message: `AI decision error for ${op.shortName}: ${e instanceof Error ? e.message : String(e)}`,
      });
    }
  });
}

// ---------------------------------------------------------------------------
// AI operator creation helper
// ---------------------------------------------------------------------------
// Artificial "entrant" operators are no longer seeded: the only AI-controlled
// operators in a world are the reference incumbent MNOs built in world.ts.

export { getCountry };
