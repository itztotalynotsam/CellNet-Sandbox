// Fixed broadband (FWA + FTTH) simulation: real monthly subscriber acquisition,
// churn, retail revenue, setup fees and wholesale tenant economics per city deployment.
//
// Every number is derived from simulation state: city households, real mobile coverage
// at the city area (FWA), homes passed by fibre (FTTH), the operator's own broadband
// tariffs (price, speed, caps, perks), satisfaction/reputation and active fixed
// wholesale agreements. Deployments only earn money when a matching active broadband
// plan exists. The engine calls runFixedBroadbandMonth() once per simulated month.

import { getCountry } from '../data/countries';
import type {
  FixedDeployment, FixedWholesaleAgreement, Operator, Tariff, WorldState,
} from './types';
import { nextId } from './spectrum';
import { tariffEffectiveFee, isFixedTariff } from './customers';
import { clamp } from './geo';

export function cityKey(cityName: string): string {
  return cityName.toLowerCase().replace(/\s+/g, '_').trim();
}

/** Households estimate for a city: ~45% of the city population (used for FTTH/FWA reach). */
export function cityHouseholds(cityPopulation: number): number {
  return Math.max(100, Math.round(cityPopulation * 0.45));
}

/** FTTH cost per home passed based on city density. */
export function ftthCostPerHome(cityPopulation: number): number {
  return cityPopulation > 500_000 ? 1800 : cityPopulation > 100_000 ? 2200 : 2500;
}

/** Reference willingness-to-pay used by the fixed broadband demand model (EUR/month). */
export const FWA_REFERENCE_FEE = 30;
export const FTTH_REFERENCE_FEE = 45;

export const DEFAULT_FWA_TARIFF = {
  name: 'FWA 50 Mbps', monthlyFee: 25, downloadMbps: 50, uploadMbps: 20,
  dataCapGb: 0, fairUseThresholdGb: 0, setupFee: 0, routerIncluded: true, routerDeposit: 0,
  staticIp: false, prioritySupport: false, symmetricSpeed: false, latencyTier: 'standard' as const,
};

export const DEFAULT_FTTH_TARIFF = {
  name: 'Fiber 1 Gbps', monthlyFee: 45, downloadMbps: 1000, uploadMbps: 500,
  dataCapGb: 0, fairUseThresholdGb: 0, setupFee: 0, routerIncluded: true, routerDeposit: 0,
  staticIp: false, prioritySupport: false, symmetricSpeed: true, latencyTier: 'standard' as const,
};

/** Benchmarks used for NPC acceptance/rejection of fixed wholesale offers (EUR per sub/month). */
export const FIXED_WHOLESALE_BENCHMARKS: Record<FixedWholesaleAgreement['type'], { hostMin: number; tenantMax: number; label: string }> = {
  ftth_duct: { hostMin: 2, tenantMax: 5, label: 'FTTH duct access' },
  ftth_fiber: { hostMin: 8, tenantMax: 15, label: 'FTTH fiber unbundling' },
  fwa_resale: { hostMin: 5, tenantMax: 10, label: 'FWA resale' },
};

function buildDefaultTariff(world: WorldState, op: Operator, kind: 'fwa' | 'ftth'): Tariff {
  const d = kind === 'fwa' ? DEFAULT_FWA_TARIFF : DEFAULT_FTTH_TARIFF;
  return {
    id: nextId(world, 'tariff'), operatorId: op.id, name: d.name, type: 'postpaid',
    monthlyFee: d.monthlyFee, dataGb: 0, voiceMinutes: 0, sms: 0, roaming: false, active: true,
    unlimited: true, serviceType: kind, downloadMbps: d.downloadMbps, uploadMbps: d.uploadMbps,
    dataCapGb: d.dataCapGb, fairUseThresholdGb: d.fairUseThresholdGb, setupFee: d.setupFee,
    routerIncluded: d.routerIncluded, routerDeposit: d.routerDeposit, staticIp: d.staticIp,
    prioritySupport: d.prioritySupport, symmetricSpeed: d.symmetricSpeed, latencyTier: d.latencyTier,
  };
}

/** Add a sensible default broadband tariff for the given access technology when none exists. */
export function ensureDefaultFixedTariff(world: WorldState, op: Operator, kind: 'fwa' | 'ftth'): Tariff {
  const existing = op.tariffs.find((t) => t.active && t.serviceType === kind && isFixedTariff(t));
  if (existing) return existing;
  const tariff = buildDefaultTariff(world, op, kind);
  op.tariffs.push(tariff);
  return tariff;
}

/** Active fixed broadband plans of one access technology. */
export function activeFixedTariffs(op: Operator, kind: 'fwa' | 'ftth'): Tariff[] {
  return (op.tariffs ?? []).filter((t) => t.active && t.serviceType === kind && isFixedTariff(t));
}

interface PlanScore {
  tariff: Tariff;
  score: number;
  fee: number;
}

/**
 * How attractive a single fixed broadband plan is (0.1..~1.7 multiplier on demand).
 * Price is relative to the reference willingness-to-pay; speed and features add value.
 */
export function scoreFixedPlan(t: Tariff, kind: 'fwa' | 'ftth'): number {
  const fee = tariffEffectiveFee(t);
  const ref = kind === 'fwa' ? FWA_REFERENCE_FEE : FTTH_REFERENCE_FEE;
  // at the reference fee the price factor is 1.0; cheaper plans approach ~1.6, expensive ones drop off
  const priceFactor = clamp(1.55 - (fee / ref) * 0.55, 0.12, 1.6);
  const refSpeed = kind === 'fwa' ? 50 : 500;
  const speed = Math.max(0, t.downloadMbps ?? refSpeed);
  const speedFactor = clamp(Math.log10(1 + speed) / Math.log10(1 + refSpeed), 0.35, 1.45);
  let featureBonus = 0;
  if (t.routerIncluded) featureBonus += 0.08;
  else featureBonus -= 0.12;
  if (t.symmetricSpeed && kind === 'ftth') featureBonus += 0.08;
  if (t.prioritySupport) featureBonus += 0.05;
  if (t.staticIp) featureBonus += 0.03;
  if (t.latencyTier === 'low') featureBonus += 0.03;
  if (t.latencyTier === 'gaming') featureBonus += 0.06;
  if (t.dataCapGb && t.dataCapGb > 0) featureBonus -= clamp(1 - t.dataCapGb / 500, 0, 0.3);
  if (t.fairUseThresholdGb && t.fairUseThresholdGb > 0) featureBonus -= 0.06;
  if ((t.setupFee ?? 0) > 100) featureBonus -= clamp((t.setupFee ?? 0) / 4000, 0, 0.15);
  if (t.unlimitedData || t.unlimited) featureBonus += 0.04;
  const score = clamp(priceFactor * (0.8 + 0.22 * speedFactor + featureBonus), 0.15, 1.75);
  return Math.round(score * 1000) / 1000;
}

function bestFixedPlan(op: Operator, kind: 'fwa' | 'ftth'): PlanScore | null {
  const plans = activeFixedTariffs(op, kind);
  let best: PlanScore | null = null;
  for (const t of plans) {
    const score = scoreFixedPlan(t, kind);
    if (!best || score > best.score) best = { tariff: t, score, fee: tariffEffectiveFee(t) };
  }
  return best;
}

function brandFactor(op: Operator): number {
  const sat = clamp((op.satisfaction ?? 50) / 50, 0.3, 1.8);
  const rep = clamp(0.6 + (op.reputation ?? 55) / 150, 0.55, 1.3);
  return clamp(0.55 * sat + 0.45 * rep, 0.45, 1.35);
}

function cityPopulation(world: WorldState, cityName: string): number {
  const c = getCountry(world.countryCode).cities.find((x) => x.name === cityName);
  return c?.population ?? 0;
}

function planKindForAgreement(ag: FixedWholesaleAgreement): 'fwa' | 'ftth' {
  return ag.type === 'fwa_resale' ? 'fwa' : 'ftth';
}

/** Active fixed wholesale agreements, applying real capacity and term checks. */
function liveWholesaleAgreements(world: WorldState): FixedWholesaleAgreement[] {
  const out: FixedWholesaleAgreement[] = [];
  for (const ag of world.fixedWholesaleAgreements ?? []) {
    if (!ag || !ag.active || ag.status !== 'active') continue;
    if (ag.startDate + ag.durationMonths * 30.44 * 86400000 <= world.date) {
      ag.active = false;
      ag.status = 'expired';
      ag.subscribers = 0;
      ag.monthlyPayment = 0;
      continue;
    }
    out.push(ag);
  }
  return out;
}

export interface FixedMonthSummary {
  totalSubscribers: number;
  totalRevenue: number;
  wholesaleSubscribers: number;
  wholesaleRevenue: number;
}

/**
 * Run one simulated month of fixed broadband:
 *  1. own FWA/FTTH retail deployments grow toward a demand-derived target and churn;
 *  2. wholesale agreements (host sells capacity, tenant resells under its own plan);
 *  3. operator aggregates (fixedSubscribers / fixedRevenue / wholesale fields) are updated
 *     for the monthly financial report.
 */
export function runFixedBroadbandMonth(world: WorldState): FixedMonthSummary {
  const ops = world.operators ?? [];
  const summary: FixedMonthSummary = { totalSubscribers: 0, totalRevenue: 0, wholesaleSubscribers: 0, wholesaleRevenue: 0 };

  // --- 1. Own retail deployments ---
  for (const op of ops) {
    if (op.type === 'infra') {
      op.fixedSubscribers = 0;
      op.fixedRevenue = 0;
      op.fixedWholesaleSubs = 0;
      op.fixedWholesaleRevenue = 0;
      continue;
    }
    const deps = op.fixedDeployments ?? {};
    // reset deployment-level subscriber/revenue and rebuild for the month
    for (const dep of Object.values(deps)) {
      dep.fwaSubscribers = dep.fwaActive ? Math.max(0, dep.fwaSubscribers ?? 0) : 0;
      dep.ftthSubscribers = dep.ftthActive ? Math.max(0, dep.ftthSubscribers ?? 0) : 0;
      dep.fwaRevenue = 0;
      dep.ftthRevenue = 0;
      dep.adds = 0;
      dep.churned = 0;
    }

    for (const dep of Object.values(deps)) {
      if (!dep.fwaActive && !dep.ftthActive) {
        dep.subscribers = 0;
        dep.revenue = 0;
        continue;
      }
      const pop = cityPopulation(world, dep.cityName);
      const households = cityHouseholds(pop);
      // nearby competition: subscribers already served in this city by other operators / other tech
      const otherFixedSameCity = (which: 'fwa' | 'ftth'): number => {
        let n = 0;
        for (const other of ops) {
          if (other.id === op.id) {
            const same = other.fixedDeployments?.[dep.cityId];
            if (same) n += which === 'fwa' ? (same.ftthSubscribers ?? 0) : (same.fwaSubscribers ?? 0);
          } else {
            const d2 = other.fixedDeployments?.[dep.cityId];
            if (d2) n += (d2.fwaSubscribers ?? 0) + (d2.ftthSubscribers ?? 0);
          }
        }
        return n;
      };
      const cov = clamp((world.coveragePct[op.id] ?? 0) / 100, 0, 1);
      const brand = brandFactor(op);
      const sat = op.satisfaction ?? 50;

      let depAdds = 0;
      let depChurned = 0;

      // ---- FWA ----
      let fwaSubs = dep.fwaActive ? (dep.fwaSubscribers ?? 0) : 0;
      if (dep.fwaActive) {
        const plan = bestFixedPlan(op, 'fwa');
        const comp = clamp(1 - otherFixedSameCity('fwa') / Math.max(1, households) * 0.8, 0.35, 1);
        // FWA needs usable mobile coverage in the city; demand scales with households, coverage and plans.
        const target = plan ? households * 0.17 * cov * plan.score * brand * comp : 0;
        const churnRate = (plan ? 0.016 : 0.28) * clamp(1.5 - sat / 75, 0.55, 1.8);
        const churned = fwaSubs * churnRate;
        const adds = plan ? Math.max(0, target - fwaSubs) * 0.24 + target * 0.022 : 0;
        const cap = Math.round(households * 0.55 * cov);
        fwaSubs = clamp(fwaSubs + adds - churned, 0, Math.max(cap, 0));
        const setup = plan ? Math.max(0, Math.min(5000, plan.tariff.setupFee ?? 0)) : 0;
        const rev = plan ? fwaSubs * plan.fee + adds * setup : 0;
        dep.fwaSubscribers = Math.round(fwaSubs * 10) / 10;
        dep.fwaRevenue = Math.round(rev * 100) / 100;
        depAdds += adds;
        depChurned += churned;
      }

      // ---- FTTH ----
      let ftthSubs = dep.ftthActive ? (dep.ftthSubscribers ?? 0) : 0;
      if (dep.ftthActive) {
        const plan = bestFixedPlan(op, 'ftth');
        const homes = Math.max(0, dep.ftthHomesPassed ?? 0);
        const comp = clamp(1 - otherFixedSameCity('ftth') / Math.max(1, households) * 0.9, 0.4, 1);
        const target = plan ? homes * 0.42 * plan.score * brand * comp : 0;
        const churnRate = (plan ? 0.0105 : 0.28) * clamp(1.5 - sat / 75, 0.55, 1.8);
        const churned = ftthSubs * churnRate;
        const adds = plan ? Math.max(0, target - ftthSubs) * 0.2 + target * 0.018 : 0;
        ftthSubs = clamp(ftthSubs + adds - churned, 0, homes);
        const setup = plan ? Math.max(0, Math.min(5000, plan.tariff.setupFee ?? 0)) : 0;
        const rev = plan ? ftthSubs * plan.fee + adds * setup : 0;
        dep.ftthSubscribers = Math.round(ftthSubs * 10) / 10;
        dep.ftthRevenue = Math.round(rev * 100) / 100;
        depAdds += adds;
        depChurned += churned;
      }

      dep.subscribers = Math.round(((dep.fwaSubscribers ?? 0) + (dep.ftthSubscribers ?? 0)) * 10) / 10;
      dep.revenue = Math.round(((dep.fwaRevenue ?? 0) + (dep.ftthRevenue ?? 0)) * 100) / 100;
      dep.adds = Math.round(depAdds * 10) / 10;
      dep.churned = Math.round(depChurned * 10) / 10;
    }
  }

  // --- 2. Wholesale agreements: host capacity sold to a tenant operator ---
  const ws = liveWholesaleAgreements(world);
  const tenantResale: Record<string, { fwaSubs: number; ftthSubs: number; fwaRev: number; ftthRev: number }> = {};
  for (const ag of ws) {
    const host = ops.find((o) => o.id === ag.hostId);
    const tenant = ops.find((o) => o.id === ag.tenantId);
    if (!host || !tenant) {
      ag.subscribers = 0;
      ag.monthlyPayment = 0;
      continue;
    }
    const dep = host.fixedDeployments?.[ag.cityId];
    const kind = planKindForAgreement(ag);
    const supported = !!dep && (kind === 'fwa' ? !!dep.fwaActive : !!dep.ftthActive);
    if (!supported) {
      ag.subscribers = 0;
      ag.monthlyPayment = 0;
      continue;
    }
    const pop = cityPopulation(world, dep.cityName);
    const households = cityHouseholds(pop);
    const physicalCap = kind === 'fwa'
      ? Math.round(households * 0.12)
      : Math.round(Math.max(0, dep.ftthHomesPassed ?? 0) * 0.3);
    const cap = Math.max(0, Math.min(physicalCap, ag.maxSubscribers && ag.maxSubscribers > 0 ? ag.maxSubscribers : physicalCap));
    // Tenant uptake depends on its brand strength and whether it has a matching retail plan.
    const tenantPlan = bestFixedPlan(tenant, kind);
    const tenantAppeal = clamp(0.35 + brandFactor(tenant) * 0.35, 0.15, 0.9);
    // A tenant cannot resell access without a matching retail plan of its own.
    const target = tenantPlan ? cap * tenantAppeal : 0;
    const prev = Math.max(0, ag.subscribers ?? 0);
    const next = Math.round(clamp(prev + (target - prev) * 0.2, 0, cap) * 10) / 10;
    ag.subscribers = next;
    ag.monthlyPayment = Math.round((next * ag.monthlyFeePerSub + ag.setupFee / Math.max(1, ag.durationMonths)) * 100) / 100;

    // Tenant resells wholesale access under its own fixed broadband tariff (if one exists).
    if (kind === 'fwa') {
      const k = tenantResale[tenant.id] ?? (tenantResale[tenant.id] = { fwaSubs: 0, ftthSubs: 0, fwaRev: 0, ftthRev: 0 });
      k.fwaSubs += next;
      if (tenantPlan) k.fwaRev += next * tenantPlan.fee;
    } else {
      const k = tenantResale[tenant.id] ?? (tenantResale[tenant.id] = { fwaSubs: 0, ftthSubs: 0, fwaRev: 0, ftthRev: 0 });
      k.ftthSubs += next;
      if (tenantPlan) k.ftthRev += next * tenantPlan.fee;
    }
    summary.wholesaleSubscribers += next;
    summary.wholesaleRevenue += ag.monthlyPayment;
  }

  // --- 3. Operator aggregates for the monthly report ---
  for (const op of ops) {
    if (op.type === 'infra') continue;
    const deps = Object.values(op.fixedDeployments ?? {});
    const ownSubs = deps.reduce((s, d) => s + (d.subscribers ?? 0), 0);
    const ownRev = deps.reduce((s, d) => s + (d.revenue ?? 0), 0);
    const resale = tenantResale[op.id];
    const wsSubs = resale ? resale.fwaSubs + resale.ftthSubs : 0;
    const wsRev = resale ? resale.fwaRev + resale.ftthRev : 0;
    op.fixedWholesaleSubs = Math.round(wsSubs * 10) / 10;
    op.fixedWholesaleRevenue = Math.round(wsRev * 100) / 100;
    op.fixedSubscribers = Math.round((ownSubs + wsSubs) * 10) / 10;
    op.fixedRevenue = Math.round((ownRev + wsRev) * 100) / 100;
    summary.totalSubscribers += op.fixedSubscribers;
    summary.totalRevenue += op.fixedRevenue;
  }

  return summary;
}

/** Monthly wholesale payment owed by a tenant under one agreement (0 when inactive). */
export function wholesalePayment(ag: FixedWholesaleAgreement): number {
  if (!ag || !ag.active || ag.status !== 'active') return 0;
  if (typeof ag.monthlyPayment === 'number' && isFinite(ag.monthlyPayment) && ag.monthlyPayment > 0) return ag.monthlyPayment;
  return ag.monthlyFeePerSub + ag.setupFee / Math.max(1, ag.durationMonths);
}

/** True when the deployment has the infrastructure an agreement type requires. */
export function deploymentSupportsAgreement(dep: FixedDeployment | undefined, type: FixedWholesaleAgreement['type']): boolean {
  if (!dep) return false;
  return type === 'fwa_resale' ? !!dep.fwaActive : !!dep.ftthActive;
}
