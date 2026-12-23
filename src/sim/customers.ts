// Customer & population simulation.
//
// Customers are simulated as aggregated COHORTS: one cohort is (area x segment x operator
// x tariff). There is no per-person agent simulation. Each month every cohort moves
// gradually toward a target that comes from a customer-choice model. The model uses the
// real radio evaluation (evaluatePoint) at each population area, so coverage, speed,
// load, 5G availability and outages all feed customer decisions.
//
// The population areas are derived from the country city list plus configurable
// estimates for suburbs and rural districts (clearly marked as estimates in the UI).
// Segments and weights are simulated market research, not claims about real people.

import { getCountry } from '../data/countries';
import { CUSTOMER_SEGMENTS, SEGMENTS_BY_ID } from '../data/segments';
import { getBand } from '../data/bands';
import type {
  AreaQuality, CellTech, CustomerCohort, CustomerHistoryPoint, CustomerModel, CustomerMonthStats,
  CustomerSegmentDef, Operator, PopulationArea, SegmentId, Tariff, WorldState,
} from './types';
import { MOBILE_PENETRATION } from './construction';
import { evaluatePoint, type RadioContext } from './radio';
import { hashString, mulberry32, haversineKm, clamp } from './geo';
import { getRoamingPerk } from './roaming';
import type { CountryDef } from './types';

export const SEGMENT_IDS: SegmentId[] = CUSTOMER_SEGMENTS.map((s) => s.id);

// ---------------------------------------------------------------------------
// Tariff helpers (shared with the customer choice model)
// ---------------------------------------------------------------------------

export function tariffEffectiveFee(t: Tariff): number {
  const d = clamp(t.promoDiscountPct ?? 0, 0, 90);
  return Math.max(0, t.monthlyFee * (1 - d / 100));
}

export function tariffAllowanceGb(t: Tariff): number {
  return t.unlimited ? 999 : Math.max(0, t.dataGb);
}

/** True for tariffs that sell normal cellular (mobile) service. Undefined serviceType = mobile (legacy plans). */
export function isMobileTariff(t: Pick<Tariff, 'serviceType'>): boolean {
  return (t.serviceType ?? 'mobile') === 'mobile';
}

/** True for fixed broadband retail plans (FWA or FTTH). */
export function isFixedTariff(t: Pick<Tariff, 'serviceType'>): boolean {
  return t.serviceType === 'fwa' || t.serviceType === 'ftth';
}

/** All active tariffs of any kind (mobile + fixed broadband). */
export function activeTariffs(op: Operator): Tariff[] {
  return op.tariffs.filter((t) => t.active);
}

/** Active cellular plans only. Broadband plans (FWA/FTTH) never enter mobile customer choice. */
export function mobileActiveTariffs(op: Operator): Tariff[] {
  return op.tariffs.filter((t) => t.active && isMobileTariff(t));
}

/** Weighted average mobile tariff fee for an operator (display helper). */
export function operatorAvgFee(op: Operator): number {
  const a = mobileActiveTariffs(op);
  if (a.length === 0) return 0;
  return a.reduce((s, t) => s + tariffEffectiveFee(t), 0) / a.length;
}

// ---------------------------------------------------------------------------
// Population areas (geographic distribution, deterministic estimates)
// ---------------------------------------------------------------------------

function polarOffset(lat: number, lng: number, km: number, bearingRad: number): [number, number] {
  const dLat = (km * Math.cos(bearingRad)) / 110.574;
  const dLng = (km * Math.sin(bearingRad)) / (111.32 * Math.max(0.1, Math.cos((lat * Math.PI) / 180)));
  return [lat + dLat, lng + dLng];
}

/**
 * Build population areas from the country city list:
 *  - urban core (dense city area),
 *  - suburban ring,
 *  - rural district (villages around the city; also holds the population not listed in cities).
 * All values are estimates (city populations are approximate; suburb/rural split 55/25/20).
 */
export function buildPopulationAreas(country: CountryDef): PopulationArea[] {
  const areas: PopulationArea[] = [];
  const citySum = country.cities.reduce((s, c) => s + c.population, 0);
  const residual = Math.max(0, country.population - citySum);
  const residualPerCity = country.cities.length > 0 ? residual / country.cities.length : 0;
  country.cities.forEach((city, ci) => {
    const rnd = mulberry32(hashString(`${country.code}:${city.name}:areas`));
    const urbanId = `${country.code}-A${ci}-urban`;
    const suburbanId = `${country.code}-A${ci}-suburban`;
    const ruralId = `${country.code}-A${ci}-rural`;
    const base = Math.atan2(1, 1);
    const b1 = base + rnd() * Math.PI * 2;
    const b2 = base + rnd() * Math.PI * 2;
    const [sLat, sLng] = polarOffset(city.lat, city.lng, 4 + rnd() * 2.5, b1);
    const [rLat, rLng] = polarOffset(city.lat, city.lng, 13 + rnd() * 6, b2);
    areas.push({
      id: urbanId, name: `${city.name} – city`, cityName: city.name, lat: city.lat, lng: city.lng,
      population: Math.round(city.population * 0.55), kind: 'urban',
    });
    areas.push({
      id: suburbanId, name: `${city.name} – suburbs`, cityName: city.name, lat: sLat, lng: sLng,
      population: Math.round(city.population * 0.25), kind: 'suburban', commuteTo: urbanId,
    });
    areas.push({
      id: ruralId, name: `${city.name} – rural district`, cityName: city.name, lat: rLat, lng: rLng,
      population: Math.round(city.population * 0.2 + residualPerCity), kind: 'rural', commuteTo: urbanId,
    });
  });
  return areas;
}

function segmentShareInArea(seg: CustomerSegmentDef, area: PopulationArea): number {
  // rural/urban bias with normalisation across all segments
  const bias = area.kind === 'rural' ? seg.ruralBias : area.kind === 'urban' ? seg.urbanBias : 1;
  let sum = 0;
  for (const s of CUSTOMER_SEGMENTS) {
    const b = area.kind === 'rural' ? s.ruralBias : area.kind === 'urban' ? s.urbanBias : 1;
    sum += s.weight * b;
  }
  return (seg.weight * bias) / (sum || 1);
}

// ---------------------------------------------------------------------------
// Customer model initialisation
// ---------------------------------------------------------------------------

function pickTariffForSegment(op: Operator, seg: CustomerSegmentDef, roamingPerk = 0): Tariff | null {
  const active = mobileActiveTariffs(op);
  if (active.length === 0) return null;
  let best: Tariff | null = null;
  let bestScore = -Infinity;
  for (const t of active) {
    const fee = tariffEffectiveFee(t);
    const allowance = tariffAllowanceGb(t);
    const priceScore = clamp(1 - fee / (seg.fairFee * 2.5), 0, 1);
    const dataScore = clamp(allowance / Math.max(0.5, seg.usageGb * 1.5), 0, 1);
    // Customers value included roaming when the operator has RLAH / partner roaming deals.
    const roamingScore = t.roaming ? seg.weights.coverage * 0.12 * roamingPerk : 0;
    const score = seg.weights.price * priceScore + seg.weights.data * dataScore + roamingScore;
    if (score > bestScore) { bestScore = score; best = t; }
  }
  return best;
}

/** Create the customer model if it is missing (old saves) or the areas are wrong. */
export function ensureCustomerModel(world: WorldState): CustomerModel {
  const country = getCountry(world.countryCode);
  if (!world.customers) {
    world.customers = { areas: [], cohorts: [], serving: {}, quality: {}, outageHours: {}, history: [] };
  }
  const m = world.customers;
  if (!Array.isArray(m.areas) || m.areas.length === 0) m.areas = buildPopulationAreas(country);
  if (!m.serving) m.serving = {};
  if (!m.quality) m.quality = {};
  if (!m.outageHours) m.outageHours = {};
  if (!Array.isArray(m.history)) m.history = [];
  if (!Array.isArray(m.cohorts)) m.cohorts = [];
  if (m.cohorts.length === 0 && m.areas.length > 0) seedCohorts(world);
  return m;
}

/** Distribute each operator's existing subscribers over areas and segments (initial state). */
function seedCohorts(world: WorldState): void {
  const m = world.customers;
  // area x segment market size
  const markets: { area: PopulationArea; seg: CustomerSegmentDef; size: number }[] = [];
  let totalMarket = 0;
  for (const area of m.areas) {
    for (const seg of CUSTOMER_SEGMENTS) {
      const size = area.population * MOBILE_PENETRATION * segmentShareInArea(seg, area);
      markets.push({ area, seg, size });
      totalMarket += size;
    }
  }
  if (totalMarket <= 0) return;
  for (const op of world.operators) {
    if (op.type === 'infra' || op.subscribers <= 0) continue;
    const active = mobileActiveTariffs(op);
    if (active.length === 0) continue;
    const perk = getRoamingPerk(world, op.id);
    for (const mk of markets) {
      const subs = (op.subscribers * mk.size) / totalMarket;
      if (subs < 0.5) continue;
      const t = pickTariffForSegment(op, mk.seg, perk) ?? active[0];
      m.cohorts.push({
        areaId: mk.area.id, segment: mk.seg.id, operatorId: op.id, tariffId: t.id,
        subscribers: subs, satisfaction: op.satisfaction || 55,
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Network quality snapshot per operator & area (uses the real radio engine)
// ---------------------------------------------------------------------------

function evalQuality(world: WorldState, ctx: RadioContext, opId: string, lat: number, lng: number, env: 'urban' | 'suburban' | 'rural', virtual: boolean, nearestCellId?: string): { q: AreaQuality; cells: { cellId: string; share: number }[] } {
  if (virtual && nearestCellId) {
    // Reference incumbents: a virtual nationwide network scaled around their sample sites.
    // For radio quality we use the operator's sample network at the city centre (evaluated by caller).
    void ctx; void lat; void lng;
    return {
      q: { found: false, dlMbps: 0, ulMbps: 0, latencyMs: 50, rsrp: -140, sinr: -10, load: 0, has5G: false, tech: '' },
      cells: [{ cellId: nearestCellId, share: 1 }],
    };
  }
  const r = evaluatePoint(world, ctx, opId, 'mid-range', lat, lng, env);
  const q: AreaQuality = {
    found: r.found,
    dlMbps: Math.round((r.dlMbps ?? 0) * 10) / 10,
    ulMbps: Math.round((r.ulMbps ?? 0) * 10) / 10,
    latencyMs: Math.round((r.latencyMs ?? 0) * 10) / 10,
    rsrp: Math.round((r.rsrp ?? -140) * 10) / 10,
    sinr: Math.round((r.sinr ?? -10) * 10) / 10,
    load: Math.round((r.load ?? 0) * 1000) / 1000,
    has5G: r.found && (r.tech === 'nr' || r.carriers.some((c) => c.role === 'NR-NSA')),
    tech: r.found ? (r.tech === 'nr' ? (r.nrMode === 'sa' ? '5G SA' : '5G NSA') : (r.tech ?? '').toUpperCase()) : '',
  };
  const cells: { cellId: string; share: number }[] = [];
  const seen = new Set<string>();
  const add = (cellId: string, w: number) => {
    if (seen.has(cellId) || !(w > 0)) return;
    seen.add(cellId);
    cells.push({ cellId, share: w });
  };
  if (r.found && r.serving) {
    add(r.serving.cellId, Math.max(1, r.dlMbps ?? 1));
    for (const c of r.carriers) add(c.cellId, Math.max(0.2, c.dlMbps));
  }
  const total = cells.reduce((s, c) => s + c.share, 0);
  if (total > 0) for (const c of cells) c.share = Math.round((c.share / total) * 1000) / 1000;
  return { q, cells };
}

function isTradable(op: Operator): boolean {
  return op.type !== 'infra' && !op.bankrupt && !(op.ai?.bankrupt) && mobileActiveTariffs(op).length > 0;
}

/** Sample outage hours for areas whose serving cells belong to a site in outage. */
export function accumulateOutageHours(world: WorldState, hours: number): void {
  const m = world.customers;
  if (!m || !m.serving) return;
  const outSites = new Set(world.sites.filter((s) => s.status === 'outage').map((s) => s.id));
  if (outSites.size === 0) return;
  const outCells = new Set<string>();
  for (const c of world.cells) if (outSites.has(c.siteId)) outCells.add(c.id);
  if (outCells.size === 0) return;
  for (const areaId of Object.keys(m.serving)) {
    const perOp = m.serving[areaId];
    let hit = false;
    for (const opId of Object.keys(perOp)) {
      const list = perOp[opId];
      if (list && list.some((x) => outCells.has(x.cellId))) { hit = true; break; }
    }
    if (hit) m.outageHours[areaId] = (m.outageHours[areaId] ?? 0) + hours;
  }
}

// ---------------------------------------------------------------------------
// Time-of-day traffic profiles (used by the hourly demand engine)
// ---------------------------------------------------------------------------

/** Mobile data traffic index by UTC hour (evening peak, low night). Mean ≈ 0.85. */
export const TRAFFIC_PROFILE_HOUR = [0.35, 0.28, 0.25, 0.24, 0.25, 0.32, 0.5, 0.72, 0.95, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.05, 1.15, 1.3, 1.35, 1.3, 1.15, 0.85, 0.55];
/** Share of traffic that has "commuted" to the work / city-centre area by hour. */
export const COMMUTE_SHARE_HOUR = [0, 0, 0, 0, 0, 0, 0.1, 0.35, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.45, 0.3, 0.1, 0, 0, 0, 0, 0];
/** Active session concurrency index by hour. */
export const SESSION_PROFILE_HOUR = [0.35, 0.25, 0.22, 0.2, 0.22, 0.3, 0.5, 0.8, 1.05, 1.0, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 1.0, 1.1, 1.25, 1.3, 1.25, 1.05, 0.75, 0.5];

// ---------------------------------------------------------------------------
// Monthly customer market: choice, satisfaction, churn
// ---------------------------------------------------------------------------

export interface CustomerMarketResult {
  stats: CustomerMonthStats;
  /** tariffId -> subscribers and total usage GB (for the monthly revenue calculation) */
  tariffUsage: Record<string, { subs: number; usageGb: number; operatorId: string }>;
  /** operatorId -> population coverage fraction 0..1 */
  coverage: Record<string, number>;
}

const CHOICE_BETA = 5.5;
const MOVE_RATE = 0.35;

export function runCustomerMarket(world: WorldState, ctx: RadioContext): CustomerMarketResult {
  const country = getCountry(world.countryCode);
  const m = ensureCustomerModel(world);
  const addressable = country.population * MOBILE_PENETRATION;
  const ops = world.operators.filter(isTradable);
  const prevSubs: Record<string, number> = {};
  for (const op of world.operators) prevSubs[op.id] = op.subscribers;

  // ---- 1. Network quality per operator per area ----
  const quality: Record<string, Record<string, AreaQuality>> = {};
  const serving: Record<string, Record<string, { cellId: string; share: number }[]>> = {};
  for (const op of ops) {
    quality[op.id] = {};
    serving[op.id] = {};
  }
  // Reference incumbents: evaluate at city centres (their nationwide network is virtual, sample sites rendered).
  const refCityQuality: Record<string, Record<string, { q: AreaQuality; cells: { cellId: string; share: number }[] }>> = {};
  for (const op of ops.filter((o) => o.reference)) {
    refCityQuality[op.id] = {};
    const access = world.operators && op ? undefined : undefined;
    void access;
    for (const city of country.cities) {
      const r = evaluatePoint(world, ctx, op.id, 'mid-range', city.lat, city.lng, 'urban');
      const q: AreaQuality = {
        found: r.found,
        dlMbps: Math.round((r.dlMbps ?? 0) * 10) / 10,
        ulMbps: Math.round((r.ulMbps ?? 0) * 10) / 10,
        latencyMs: Math.round((r.latencyMs ?? 0) * 10) / 10,
        rsrp: Math.round((r.rsrp ?? -140) * 10) / 10,
        sinr: Math.round((r.sinr ?? -10) * 10) / 10,
        load: Math.round((r.load ?? 0) * 1000) / 1000,
        has5G: r.found && (r.tech === 'nr' || r.carriers.some((c) => c.role === 'NR-NSA')),
        tech: r.found ? (r.tech === 'nr' ? (r.nrMode === 'sa' ? '5G SA' : '5G NSA') : (r.tech ?? '').toUpperCase()) : '',
      };
      // cells: nearest accessible cell of this operator (virtual network scale factor 24 in loads)
      let nearest: { id: string } | null = null;
      let nearestD = Infinity;
      const cellsOfOp = world.cells.filter((c) => c.operatorId === op.id && c.active);
      for (const cell of cellsOfOp) {
        const site = world.sites.find((s) => s.id === cell.siteId);
        if (!site || site.status !== 'active') continue;
        const d = haversineKm(city.lat, city.lng, site.lat, site.lng);
        if (d < nearestD) { nearestD = d; nearest = { id: cell.id }; }
      }
      refCityQuality[op.id][city.name] = { q, cells: nearest ? [{ cellId: nearest.id, share: 1 }] : [] };
    }
  }
  for (const area of m.areas) {
    for (const op of ops) {
      if (op.reference) {
        const rq = refCityQuality[op.id][area.cityName];
        quality[op.id][area.id] = rq ? rq.q : { found: false, dlMbps: 0, ulMbps: 0, latencyMs: 50, rsrp: -140, sinr: -10, load: 0, has5G: false, tech: '' };
        const cells = rq && rq.q.found ? rq.cells : [];
        if (cells.length > 0) serving[op.id][area.id] = cells;
      } else {
        const env = area.kind === 'urban' ? 'urban' : area.kind === 'suburban' ? 'suburban' : 'rural';
        const res = evalQuality(world, ctx, op.id, area.lat, area.lng, env, false);
        quality[op.id][area.id] = res.q;
        if (res.q.found && res.cells.length > 0) serving[op.id][area.id] = res.cells;
      }
    }
  }
  m.quality = quality;
  m.serving = serving;

  // ---- 2. Operator popularity factors ----
  const reputation: Record<string, number> = {};
  for (const op of world.operators) {
    if (op.reputation === undefined) op.reputation = 55;
    reputation[op.id] = clamp(op.reputation, 1, 100);
  }
  // pick the best mobile tariff per operator per segment (roaming perk included)
  const roamingPerks: Record<string, number> = {};
  const bestTariff: Record<string, Partial<Record<SegmentId, Tariff | null>>> = {};
  // Marketing boosts computed monthly by the engine (engine.processMobileAppsAndAds):
  // mobile app features and active advertising campaigns. Applied here in customer choice.
  const appAcq: Record<string, number> = {};
  const adAcq: Record<string, number> = {};
  const retBoost: Record<string, number> = {};
  const satBoost: Record<string, number> = {};
  const brandPts: Record<string, number> = {};
  const segAdMult: Record<string, Partial<Record<SegmentId, number>>> = {};
  for (const op of ops) {
    roamingPerks[op.id] = getRoamingPerk(world, op.id);
    appAcq[op.id] = clamp(op.appAcquisitionBoost ?? 0, 0, 0.35);
    adAcq[op.id] = clamp(op.adAcquisitionBoost ?? 0, 0, 0.3);
    retBoost[op.id] = clamp(op.appRetentionBoost ?? 0, 0, 0.8);
    satBoost[op.id] = clamp(op.appSatisfactionBoost ?? 0, 0, 100);
    brandPts[op.id] = clamp(op.adBrandBoost ?? 0, 0, 20);
    // Segment targeting: targeted campaigns give the full ad acquisition boost to their
    // segment; other segments get 25% (brand spill-over).
    const camps = (op.adCampaigns ?? []).filter((c) => c && c.active);
    const segMult: Partial<Record<SegmentId, number>> = {};
    if (camps.length > 0) {
      const totalBudget = camps.reduce((s, c) => s + Math.max(0, c.monthlyBudget || 0), 0);
      if (totalBudget > 0) {
        for (const seg of CUSTOMER_SEGMENTS) {
          const targetBudget = camps
            .filter((c) => c.targetSegment === seg.id || !c.targetSegment || c.targetSegment === 'all')
            .reduce((s, c) => s + Math.max(0, c.monthlyBudget || 0), 0);
          segMult[seg.id] = 0.25 + 0.75 * (targetBudget / totalBudget);
        }
      }
    }
    segAdMult[op.id] = segMult;
    bestTariff[op.id] = {};
    for (const seg of CUSTOMER_SEGMENTS) bestTariff[op.id][seg.id] = pickTariffForSegment(op, seg, roamingPerks[op.id]);
  }

  // ---- 3. Cohort movement toward target shares ----
  const cohortIndex = new Map<string, CustomerCohort>();
  for (const c of m.cohorts) cohortIndex.set(`${c.areaId}|${c.segment}|${c.operatorId}`, c);

  const newSubs: Record<string, number> = {};
  const churned: Record<string, number> = {};
  const complaints: Record<string, number> = {};
  const covDissat: Record<string, number> = {};
  const segSubs: Record<string, Record<string, number>> = {};
  const tariffSubs: Record<string, number> = {};
  const segmentTotals: Record<SegmentId, number> = Object.fromEntries(SEGMENT_IDS.map((s) => [s, 0])) as Record<SegmentId, number>;
  const satSum: Record<string, { sum: number; subs: number }> = {};
  const covPop: Record<string, { total: number; covered: number }> = {};
  for (const op of ops) {
    newSubs[op.id] = 0; churned[op.id] = 0; complaints[op.id] = 0; covDissat[op.id] = 0;
    segSubs[op.id] = {}; satSum[op.id] = { sum: 0, subs: 0 }; covPop[op.id] = { total: 0, covered: 0 };
  }
  const nextCohorts: CustomerCohort[] = [];
  const totalOutage = Object.values(m.outageHours).reduce((s, v) => s + v, 0);
  const hoursInMonth = 30 * 24;

  for (const area of m.areas) {
    const outagePenalty = clamp((m.outageHours[area.id] ?? 0) / Math.max(1, hoursInMonth * 2), 0, 0.6);
    for (const seg of CUSTOMER_SEGMENTS) {
      const marketSize = area.population * MOBILE_PENETRATION * segmentShareInArea(seg, area);
      // utility of each operator for this segment in this area
      const utilities: { op: Operator; u: number; weight: number; tariff: Tariff; q: AreaQuality; components: Record<string, number> }[] = [];
      for (const op of ops) {
        const q = quality[op.id][area.id];
        if (!q || !q.found) continue;
        const tariff = bestTariff[op.id][seg.id];
        if (!tariff) continue;
        const w = seg.weights;
        const fiveGOn = tariff.fiveG !== false;
        const effDl = tariff.speedCapMbps && tariff.speedCapMbps > 0 ? Math.min(q.dlMbps, tariff.speedCapMbps) : q.dlMbps;
        const speedScore = clamp(Math.log10(1 + effDl) / Math.log10(1 + 300), 0, 1);
        const priceScore = clamp(1 - tariffEffectiveFee(tariff) / (seg.fairFee * 2.5), 0, 1);
        const allowance = tariffAllowanceGb(tariff);
        const dataScore = clamp(allowance / Math.max(0.5, seg.usageGb * 1.5), 0, 1);
        const relScore = clamp(1 - q.load * 0.7 - outagePenalty, 0, 1);
        const adMult = segAdMult[op.id]?.[seg.id] ?? 1;
        const acq = clamp((appAcq[op.id] ?? 0) + (adAcq[op.id] ?? 0) * adMult, 0, 0.6);
        const brandScore = clamp((reputation[op.id] + (brandPts[op.id] ?? 0)) / 100, 0, 1.2);
        const fiveGScore = q.has5G && fiveGOn ? 1 : 0;
        const comp = {
          coverage: w.coverage * 1,
          speed: w.speed * speedScore,
          price: w.price * priceScore,
          data: w.data * dataScore,
          brand: w.brand * brandScore,
          reliability: w.reliability * relScore,
          fiveG: w.fiveG * fiveGScore,
        };
        // Included roaming on a RLAH/partner-roaming operator is a real differentiator.
        const roamingBonus = tariff.roaming ? 0.12 * (roamingPerks[op.id] ?? 0) : 0;
        const u = comp.coverage + comp.speed + comp.price + comp.data + comp.brand + comp.reliability + comp.fiveG + roamingBonus;
        const weight = Math.exp(CHOICE_BETA * u) * (1 + acq);
        utilities.push({ op, u, weight, tariff, q, components: comp });
      }
      const sumExp = utilities.reduce((s, x) => s + x.weight, 0);
      const shareOf = (x: { weight: number }): number => (sumExp > 0 ? x.weight / sumExp : 0);
      const rate = clamp(MOVE_RATE * seg.churnSensitivity, 0.12, 0.65);

      for (const x of utilities) {
        const adMultX = segAdMult[x.op.id]?.[seg.id] ?? 1;
        const acqX = clamp((appAcq[x.op.id] ?? 0) + (adAcq[x.op.id] ?? 0) * adMultX, 0, 0.6);
        const target = marketSize * shareOf(x);
        const key = `${area.id}|${seg.id}|${x.op.id}`;
        const existing = cohortIndex.get(key);
        const oldSubs = existing?.subscribers ?? 0;
        // App acquisition boost speeds up growth; app retention boost slows down churn.
        const effRate = target >= oldSubs
          ? clamp(rate * (1 + 0.5 * acqX), 0.05, 1)
          : clamp(rate * clamp(1 - (retBoost[x.op.id] ?? 0), 0.35, 1), 0.05, 1);
        const newCount = Math.max(0, oldSubs + (target - oldSubs) * effRate);
        // satisfaction (gradual)
        const w = seg.weights;
        const fee = tariffEffectiveFee(x.tariff);
        const allowance = tariffAllowanceGb(x.tariff);
        const pricePenalty = clamp(((fee - seg.fairFee) / Math.max(1, seg.fairFee)) * 15, -5, 20);
        const dataFit = allowance >= seg.usageGb * 1.2 ? 1 : clamp(allowance / Math.max(0.5, seg.usageGb), 0, 1);
        const speedTerm = clamp(Math.log10(1 + x.q.dlMbps) / Math.log10(1 + 150), 0, 1);
        const avail = clamp(1 - x.q.load * 0.8 - outagePenalty, 0, 1);
        let raw = 20 + 30 * 0.8 + 15 * speedTerm + 20 * avail - pricePenalty + 8 * (reputation[x.op.id] / 100) + 6 * dataFit;
        raw += x.q.has5G && x.tariff.fiveG !== false ? 4 : 0;
        if (x.tariff.roaming && (roamingPerks[x.op.id] ?? 0) > 0) raw += 4 * Math.max(0.5, roamingPerks[x.op.id]);
        // Mobile app satisfaction boost (customer service, self-care features).
        raw += Math.min(8, (satBoost[x.op.id] ?? 0) * 0.4);
        raw = clamp(raw, 5, 97);
        const prevSat = existing?.satisfaction ?? x.op.satisfaction ?? 55;
        const sat = prevSat * 0.6 + raw * 0.4;
        // coverage-related dissatisfaction: congested or poor-SINR service
        const poor = x.q.load > 0.8 || x.q.sinr < 0 ? 1 : 0;
        covDissat[x.op.id] += newCount * poor;
        if (sat < 45) complaints[x.op.id] += newCount * (1 - sat / 45);
        satSum[x.op.id].sum += sat * newCount;
        satSum[x.op.id].subs += newCount;
        if (newCount > oldSubs + 0.5) newSubs[x.op.id] += newCount - oldSubs;
        else if (oldSubs > newCount + 0.5) churned[x.op.id] += oldSubs - newCount;
        tariffSubs[x.tariff.id] = (tariffSubs[x.tariff.id] ?? 0) + newCount;
        segSubs[x.op.id][seg.id] = (segSubs[x.op.id][seg.id] ?? 0) + newCount;
        segmentTotals[seg.id] += newCount;
        if (newCount >= 0.5) {
          nextCohorts.push({
            areaId: area.id, segment: seg.id, operatorId: x.op.id, tariffId: x.tariff.id,
            subscribers: newCount, satisfaction: Math.round(sat * 10) / 10,
          });
        }
      }
      // areas with no operator available: customers leave the market (all old cohorts disappear)
    }
    // population coverage per operator at this area
    for (const op of ops) {
      covPop[op.id].total += area.population;
      if (quality[op.id][area.id]?.found) covPop[op.id].covered += area.population;
    }
    void totalOutage;
  }
  m.cohorts = nextCohorts;

  // ---- 4. Aggregates per operator ----
  const stats: CustomerMonthStats = {
    month: world.monthIndex, totalSubscribers: 0, addressable,
    arpu: {}, avgUsageGb: {}, newSubs: {}, churnedSubs: {}, churnPct: {}, complaints: {},
    coverageDissatisfaction: {}, satisfaction: {}, marketShare: {}, dataTrafficGb: {}, segmentSubs: {}, outageHours: Math.round(totalOutage),
  };
  const tariffUsage: Record<string, { subs: number; usageGb: number; operatorId: string }> = {};
  const coverage: Record<string, number> = {};
  const segMap: Record<string, Partial<Record<SegmentId, number>>> = {};

  // total traffic per operator from cohorts
  const usageByOp: Record<string, number> = {};
  for (const c of m.cohorts) {
    const seg = SEGMENTS_BY_ID[c.segment];
    usageByOp[c.operatorId] = (usageByOp[c.operatorId] ?? 0) + c.subscribers * seg.usageGb;
  }
  // per-tariff usage: attribute operator usage proportionally to tariff subscribers
  const opSubsNow: Record<string, number> = {};
  for (const op of ops) {
    let subs = 0;
    for (const c of m.cohorts) if (c.operatorId === op.id) { subs += c.subscribers; segMap[op.id] = segMap[op.id] ?? {}; segMap[op.id][c.segment] = (segMap[op.id][c.segment] ?? 0) + c.subscribers; }
    opSubsNow[op.id] = subs;
  }
  for (const op of ops) {
    const subs = opSubsNow[op.id] ?? 0;
    for (const t of op.tariffs) {
      const ts = tariffSubs[t.id] ?? 0;
      if (ts <= 0 && subs <= 0) continue;
      // usage share by tariff subscriber share (falls back to subscribers if cohort data missing)
      const usageShare = subs > 0 ? ts / subs : 0;
      tariffUsage[t.id] = { subs: ts, usageGb: (usageByOp[op.id] ?? 0) * usageShare, operatorId: op.id };
    }
  }
  for (const op of world.operators) {
    if (op.type === 'infra') continue;
    const tradable = isTradable(op);
    const subs = tradable ? opSubsNow[op.id] ?? 0 : 0;
    const prev = prevSubs[op.id] ?? 0;
    op.subscribers = Math.round(subs);
    if (tradable) {
      const prevSafe = Math.max(1, prev);
      const churnPct = clamp(((churned[op.id] ?? 0) / prevSafe) * 100, 0, 60);
      const sat = satSum[op.id]?.subs > 0 ? satSum[op.id].sum / satSum[op.id].subs : Math.min(op.satisfaction, 20);
      op.satisfaction = Math.round(clamp(sat, 5, 96));
      op.reputation = Math.round(clamp((op.reputation ?? 55) * 0.7 + op.satisfaction * 0.3, 1, 100));
      op.newSubs = Math.round(newSubs[op.id] ?? 0);
      op.churnedSubs = Math.round(churned[op.id] ?? 0);
      op.churnPct = Math.round(churnPct * 100) / 100;
      op.tariffSubs = {};
      for (const t of op.tariffs) op.tariffSubs[t.id] = Math.round(tariffSubs[t.id] ?? 0);
      op.segmentSubs = {};
      for (const s of SEGMENT_IDS) op.segmentSubs[s] = Math.round(segMap[op.id]?.[s] ?? 0);
      // ARPU from effective tariff fees paid by its cohorts
      let feeSum = 0;
      for (const c of m.cohorts) {
        if (c.operatorId !== op.id) continue;
        const t = op.tariffs.find((x) => x.id === c.tariffId);
        if (t) feeSum += c.subscribers * tariffEffectiveFee(t);
      }
      const arpu = subs > 0 ? feeSum / subs : 0;
      const totalMarket = world.operators.reduce((s, o) => s + (o.type !== 'infra' && isTradable(o) ? (opSubsNow[o.id] ?? 0) : 0), 0);
      const share = totalMarket > 0 ? subs / totalMarket : 0;
      stats.arpu[op.id] = Math.round(arpu * 100) / 100;
      stats.avgUsageGb[op.id] = Math.round(((usageByOp[op.id] ?? 0) / Math.max(1, subs)) * 100) / 100;
      stats.newSubs[op.id] = op.newSubs;
      stats.churnedSubs[op.id] = op.churnedSubs;
      stats.churnPct[op.id] = op.churnPct;
      stats.complaints[op.id] = Math.round(complaints[op.id] ?? 0);
      stats.coverageDissatisfaction[op.id] = Math.round(((covDissat[op.id] ?? 0) / Math.max(1, subs)) * 1000) / 10;
      stats.satisfaction[op.id] = op.satisfaction;
      stats.marketShare[op.id] = Math.round(share * 10000) / 10000;
      stats.dataTrafficGb[op.id] = Math.round(usageByOp[op.id] ?? 0);
      stats.totalSubscribers += op.subscribers;
      const c = covPop[op.id];
      coverage[op.id] = c && c.total > 0 ? c.covered / c.total : 0;
      world.coveragePct[op.id] = Math.round(coverage[op.id] * 1000) / 10;
    } else {
      op.newSubs = 0; op.churnedSubs = prev; op.churnPct = prev > 0 ? 100 : 0;
      op.satisfaction = Math.min(op.satisfaction, 15);
      world.coveragePct[op.id] = 0;
      budgetZero(op, '');
    }
  }
  for (const op of ops) stats.segmentSubs[op.id] = segMap[op.id] ?? {};
  for (const s of SEGMENT_IDS) {
    // make sure all segments exist in the map for display
    if (segmentTotals[s] === undefined) segmentTotals[s] = 0;
  }

  // ---- 5. History & reset monthly outage counters ----
  const sharePoint: Record<string, number> = {};
  const arpuPoint: Record<string, number> = {};
  const churnPoint: Record<string, number> = {};
  const usagePoint: Record<string, number> = {};
  const satPoint: Record<string, number> = {};
  for (const op of world.operators) {
    if (op.type === 'infra') continue;
    sharePoint[op.id] = stats.marketShare[op.id] ?? 0;
    arpuPoint[op.id] = stats.arpu[op.id] ?? 0;
    churnPoint[op.id] = stats.churnPct[op.id] ?? 0;
    usagePoint[op.id] = stats.avgUsageGb[op.id] ?? 0;
    satPoint[op.id] = stats.satisfaction[op.id] ?? 0;
  }
  const hp: CustomerHistoryPoint = {
    month: world.monthIndex, share: sharePoint, arpu: arpuPoint, churnPct: churnPoint,
    avgUsageGb: usagePoint, satisfaction: satPoint,
  };
  m.history.push(hp);
  if (m.history.length > 120) m.history.shift();
  m.lastMonth = stats;
  m.outageHours = {};
  return { stats, tariffUsage, coverage };
}

function budgetZero(op: Operator, key: string): void {
  op.tariffSubs = {};
  for (const t of op.tariffs) op.tariffSubs[t.id] = 0;
  void key;
}

// ---------------------------------------------------------------------------
// Display helpers (area / cohort inspection, representative fictional customers)
// ---------------------------------------------------------------------------

export function nearestArea(world: WorldState, lat: number, lng: number): PopulationArea | null {
  const m = world.customers;
  if (!m || !m.areas || m.areas.length === 0) return null;
  let best: PopulationArea | null = null;
  let bestD = Infinity;
  for (const a of m.areas) {
    const d = haversineKm(lat, lng, a.lat, a.lng);
    if (d < bestD) { bestD = d; best = a; }
  }
  return best;
}

export interface AreaInspection {
  area: PopulationArea;
  mobileAdoption: number;       // subscribers / population in this area
  subscribers: number;
  marketShares: { operatorId: string; subscribers: number; share: number }[];
  dominantSegments: { segment: CustomerSegmentDef; subscribers: number }[];
  quality: { operatorId: string; q: AreaQuality }[];
  avgSatisfaction: number;
  avgUsageGb: number;
  outageHours: number;
  representatives: { label: string; segment: CustomerSegmentDef; operatorId: string; tariffName: string; usageGb: number; satisfaction: number; reason: string }[];
}

/** Inspect the population area nearest to a point (uses the latest monthly customer snapshot). */
export function inspectArea(world: WorldState, lat: number, lng: number): AreaInspection | null {
  const area = nearestArea(world, lat, lng);
  const m = world.customers;
  if (!area || !m) return null;
  const cohorts = m.cohorts.filter((c) => c.areaId === area.id);
  const subs = cohorts.reduce((s, c) => s + c.subscribers, 0);
  const byOp = new Map<string, number>();
  const bySeg = new Map<SegmentId, number>();
  let satWeighted = 0;
  let usage = 0;
  for (const c of cohorts) {
    byOp.set(c.operatorId, (byOp.get(c.operatorId) ?? 0) + c.subscribers);
    bySeg.set(c.segment, (bySeg.get(c.segment) ?? 0) + c.subscribers);
    satWeighted += c.satisfaction * c.subscribers;
    usage += c.subscribers * SEGMENTS_BY_ID[c.segment].usageGb;
  }
  const marketShares = [...byOp.entries()].map(([operatorId, s]) => ({ operatorId, subscribers: s, share: subs > 0 ? s / subs : 0 }))
    .sort((a, b) => b.subscribers - a.subscribers);
  const dominantSegments = [...bySeg.entries()].map(([id, s]) => ({ segment: SEGMENTS_BY_ID[id], subscribers: s }))
    .sort((a, b) => b.subscribers - a.subscribers);
  const quality: { operatorId: string; q: AreaQuality }[] = [];
  for (const op of world.operators) {
    const q = m.quality?.[op.id]?.[area.id];
    if (q) quality.push({ operatorId: op.id, q });
  }
  // representative fictional customers (deterministic, not real people)
  const top = cohorts.slice().sort((a, b) => b.subscribers - a.subscribers).slice(0, 3);
  const representatives = top.map((c, i) => {
    const seg = SEGMENTS_BY_ID[c.segment];
    const op = world.operators.find((o) => o.id === c.operatorId);
    const tariff = op?.tariffs.find((t) => t.id === c.tariffId);
    const q = m.quality?.[c.operatorId]?.[area.id];
    const reason = !q ? 'No network data'
      : q.has5G && seg.weights.fiveG > 0.05 ? '5G availability and speed'
      : seg.weights.price >= 0.3 ? 'Low monthly price'
      : seg.weights.coverage >= 0.3 ? 'Coverage at home'
      : 'Data allowance and speed';
    return {
      label: `Representative ${seg.name.toLowerCase().replace(/ customers?$/, '')} customer #${i + 1} in ${area.name} (fictional)`,
      segment: seg, operatorId: c.operatorId, tariffName: tariff?.name ?? '—',
      usageGb: seg.usageGb, satisfaction: Math.round(c.satisfaction),
      reason,
    };
  });
  return {
    area,
    mobileAdoption: area.population > 0 ? subs / area.population : 0,
    subscribers: subs,
    marketShares,
    dominantSegments,
    quality,
    avgSatisfaction: subs > 0 ? satWeighted / subs : 0,
    avgUsageGb: subs > 0 ? usage / subs : 0,
    outageHours: m.outageHours?.[area.id] ?? 0,
    representatives,
  };
}

/** Frequency label helper for license map / auction lots. */
export function bandLabelForMap(bandId: string): string {
  const b = getBand(bandId);
  if (!b) return bandId;
  const tech: CellTech | string = b.tech;
  return `${tech.toUpperCase()} ${b.bandNumber}`;
}
