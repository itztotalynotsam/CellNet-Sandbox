// Simulation engine: clock, network load, outages, market, customers, auctions, AI and economy.
// The simulation runs independently of rendering: advanceWorld() is driven by a real-time
// tick. Different systems run on different simulated intervals:
//   - radio / demand / load: hourly (and on demand when the network changes)
//   - operator AI decisions & auction rounds: daily (staggered per operator)
//   - customer choice, satisfaction, churn & financial accounting: monthly
//   - outages, congestion alarms: hourly stochastic events

import { getCountry } from '../data/countries';
import { SEGMENTS_BY_ID } from '../data/segments';
import type {
  CellTech, CustomerModel, CustomerMonthStats, HistoryPoint, MonthlyReport, Operator, OperatorSnapshot, WorldState,
} from './types';
import {
  EMPLOYEE_COST_MONTH, MOBILE_PENETRATION, POWER_COST_PER_CELL_MONTH, SITE_LEASE_MONTH, refreshSiteStatuses,
} from './construction';
import { getOperator } from './core';
import { advanceResearchMonth, researchEffectsFor } from './research';
import {
  computeBackhaul, evaluatePoint, getAccessibleCells, cellTheoreticalPeakMbps, type RadioContext,
} from './radio';
import { nextId } from './spectrum';
import { HOUR_MS, DAY_MS, MONTH_MS, PLAYER_DEBT_RATE_PCT } from './world';
import { clamp, haversineKm, hashString, mulberry32 } from './geo';
import type { ElevationGrid } from './elevation';
import {
  TRAFFIC_PROFILE_HOUR, COMMUTE_SHARE_HOUR, SESSION_PROFILE_HOUR, ensureCustomerModel, runCustomerMarket,
  accumulateOutageHours, tariffEffectiveFee, tariffAllowanceGb, isMobileTariff, type CustomerMarketResult,
} from './customers';
import { processAuctions } from './auctions';
import { aiDailyTick } from './operatorAI';
import { operatorPays } from './finance';
import { getBand } from '../data/bands';
import {
  AD_CHANNELS, MOBILE_APP_FEATURES, calculateAppMonthlyCost, calculateAppRetentionBoost,
  calculateAppAcquisitionBoost, calculateAppSatisfactionBoost,
} from './mobileApp';
import { runFixedBroadbandMonth, wholesalePayment } from './fixed';
import { settleRoaming } from './roaming';
import { runAutoBuildTick } from './autoBuild';
import { advanceContractsMonth, type ContractMonthFlow } from './partners';
import { generateCustomerReactions } from './reactions';

export function pushEvent(world: WorldState, severity: 'info' | 'warning' | 'alarm', category: string, message: string, operatorId?: string, siteId?: string, cellId?: string) {
  world.events.unshift({ id: nextId(world, 'ev'), time: world.date, severity, category, message, operatorId, siteId, cellId });
  if (world.events.length > 300) world.events.length = 300;
}

function hourOf(world: WorldState): number {
  return new Date(world.date).getUTCHours();
}

// ---------------------------------------------------------------------------
// Runtime network load (cell utilisation and active users) from customer cohorts
// ---------------------------------------------------------------------------

export function updateRuntimeLoads(world: WorldState): void {
  refreshSiteStatuses(world);
  const country = getCountry(world.countryCode);
  const m = ensureCustomerModel(world);
  const h = hourOf(world);
  const trafficIdx = TRAFFIC_PROFILE_HOUR[h] ?? 1;
  const sessionIdx = SESSION_PROFILE_HOUR[h] ?? 1;
  const commute = COMMUTE_SHARE_HOUR[h] ?? 0;
  const demandByCell: Record<string, number> = {};
  const usersByCell: Record<string, number> = {};
  const capacity: Record<string, number> = {};
  for (const c of world.cells) capacity[c.id] = Math.max(0.05, cellTheoreticalPeakMbps(c) * Math.max(1, c.sectors));

  // group cohorts by operator & area once
  const usage: Record<string, { areaId: string; subs: number; gb: number }[]> = {};
  for (const coh of m.cohorts) {
    if (coh.subscribers <= 0) continue;
    const seg = SEGMENTS_BY_ID[coh.segment];
    const arr = usage[coh.operatorId] ?? (usage[coh.operatorId] = []);
    arr.push({ areaId: coh.areaId, subs: coh.subscribers, gb: coh.subscribers * seg.usageGb });
  }
  const areaById = new Map(m.areas.map((a) => [a.id, a]));

  for (const op of world.operators) {
    if (op.type === 'infra' || op.subscribers <= 0) continue;
    const rows = usage[op.id];
    if (!rows || rows.length === 0) continue;
    const access = getAccessibleCells(world, op.id);
    if (access.length === 0) continue;
    const accessById = new Map(access.map((a) => [a.cell.id, a]));
    const servingOp = m.serving?.[op.id] ?? {};
    // Reference incumbents operate a nationwide network that is only partly rendered here
    // (sample sites per operator), so their demand is scaled by a documented virtual network factor.
    const networkScale = op.reference ? 24 : 1;

    const distribute = (areaId: string, demandMbps: number, sessions: number) => {
      const list = servingOp[areaId];
      if (!list || list.length === 0) return;
      for (const it of list) {
        const a = accessById.get(it.cellId);
        if (!a) continue;
        const share = Math.max(0.2, a.capacityShare);
        demandByCell[it.cellId] = (demandByCell[it.cellId] ?? 0) + (demandMbps * it.share) / share;
        usersByCell[it.cellId] = (usersByCell[it.cellId] ?? 0) + (sessions * it.share) / share;
      }
    };

    for (const row of rows) {
      // average monthly data rate (Mbps) of these subscribers, scaled by time-of-day profile
      const avgMbps = (row.gb * 8192) / (30 * 24 * 3600);
      const demand = (avgMbps * trafficIdx * 1.35) / networkScale;
      const sessions = (row.subs * 0.08 * sessionIdx) / networkScale;
      const area = areaById.get(row.areaId);
      const targetId = area?.commuteTo;
      if (commute > 0 && targetId && servingOp[targetId]) {
        distribute(row.areaId, demand * (1 - commute), sessions * (1 - commute));
        distribute(targetId, demand * commute, sessions * commute * 0.85);
      } else {
        distribute(row.areaId, demand, sessions);
      }
    }
  }

  const nextLoad: Record<string, number> = {};
  const nextUsers: Record<string, number> = {};
  for (const c of world.cells) {
    nextLoad[c.id] = Math.round(((demandByCell[c.id] ?? 0) / capacity[c.id]) * 1000) / 1000;
    nextUsers[c.id] = Math.max(1, Math.round(usersByCell[c.id] ?? 1));
  }
  world.cellLoad = nextLoad;
  world.cellUsers = nextUsers;
  void country;
}

// ---------------------------------------------------------------------------
// Hourly stochastic events
// ---------------------------------------------------------------------------

function hourlyEvents(world: WorldState, hours: number): void {
  // Deterministic pseudo-random stream for this tick (same world state => same failures).
  const rng = mulberry32(hashString(`${world.id}|outage|${world.date}|${hours}`));
  // Site outages: ~0.4% per site per day (random equipment/power failures)
  for (const site of world.sites) {
    if (site.status === 'outage') continue;
    if (rng() < 0.00017 * hours) {
      const durH = 2 + Math.floor(rng() * 10);
      site.status = 'outage';
      site.outageUntil = world.date + durH * HOUR_MS;
      site.outageReason = 'equipment/power failure';
      pushEvent(world, 'alarm', 'Outage', `Site outage: ${site.name} (${site.outageReason}). Estimated restoration in ${durH} h`, site.ownerId, site.id);
    }
  }
  // Backhaul failures
  for (const link of world.backhaul) {
    if (!link.active || link.outageUntil) continue;
    if (link.monthlyCost === 0) continue; // reference links are stable
    if (rng() < 0.00012 * hours) {
      const durH = 1 + Math.floor(rng() * 6);
      link.active = false;
      link.outageUntil = world.date + durH * HOUR_MS;
      pushEvent(world, 'alarm', 'Backhaul', `Backhaul failure (${link.type}, ${link.capacityMbps} Mbps). Estimated repair in ${durH} h`, link.ownerId);
    }
  }
  refreshSiteStatuses(world);
  // customer outage exposure (for satisfaction / churn)
  if (world.customers) accumulateOutageHours(world, hours);
  // Congestion alarms
  if (!world.alarms) world.alarms = {};
  for (const cell of world.cells) {
    const load = world.cellLoad[cell.id] ?? 0;
    if (load > 0.85) {
      const last = world.alarms[cell.id] ?? 0;
      if (world.date - last > 2 * 86400000) {
        world.alarms[cell.id] = world.date;
        pushEvent(world, 'warning', 'Congestion', `Cell congestion: ${cell.name} at ${(load * 100).toFixed(0)}% load`, cell.operatorId, cell.siteId, cell.id);
      }
    }
  }
  // Expired agreements
  for (const ag of world.agreements) {
    if (ag.active && ag.status === 'active' && ag.startDate + ag.durationMonths * 30.44 * 86400000 <= world.date) {
      ag.active = false;
      ag.status = 'expired';
      pushEvent(world, 'warning', 'Agreements', `Agreement expired: ${ag.type.toUpperCase()} (${getOperator(world, ag.tenantId)?.shortName} ← ${getOperator(world, ag.hostId)?.shortName})`);
      refreshSiteStatuses(world);
    }
  }
}

// ---------------------------------------------------------------------------
// Monthly market & economy
// ---------------------------------------------------------------------------

function employeeCount(world: WorldState, op: Operator): number {
  const sites = world.sites.filter((s) => s.ownerId === op.id).length;
  const cells = world.cells.filter((c) => c.operatorId === op.id).length;
  if (op.type === 'infra') return 20 + Math.ceil(sites * 0.6);
  if (op.type === 'mvno') return 12 + Math.ceil(op.subscribers / 120000);
  return 30 + Math.ceil(sites * 1.2) + Math.ceil(cells * 0.25) + Math.ceil(op.subscribers / 400000);
}

interface Quality {
  coverage: number;
  avgDl: number;
  avgUl: number;
  avgRsrp: number;
  avgSinr: number;
  congestion: number;
}

/** Aggregate the area-level quality snapshot (from the customer engine) for history/charts. */
function aggregateQuality(world: WorldState, opId: string, coverage: number): Quality {
  const m = world.customers;
  const out: Quality = { coverage, avgDl: 0, avgUl: 0, avgRsrp: -140, avgSinr: -10, congestion: 0 };
  if (!m || !m.areas || !m.quality?.[opId]) return out;
  let pop = 0, wDl = 0, wUl = 0, wRsrp = 0, wSinr = 0, wLoad = 0;
  for (const area of m.areas) {
    const q = m.quality[opId][area.id];
    if (!q || !q.found) continue;
    pop += area.population;
    wDl += q.dlMbps * area.population;
    wUl += q.ulMbps * area.population;
    wRsrp += q.rsrp * area.population;
    wSinr += q.sinr * area.population;
    wLoad += q.load * area.population;
  }
  if (pop > 0) {
    out.avgDl = wDl / pop; out.avgUl = wUl / pop; out.avgRsrp = wRsrp / pop; out.avgSinr = wSinr / pop; out.congestion = wLoad / pop;
  }
  return out;
}

// ============================================================================
// Mobile App & Advertising Processing
// ============================================================================

function processMobileAppsAndAds(world: WorldState): void {
  const country = getCountry(world.countryCode);
  const addressable = country.population * MOBILE_PENETRATION;

  for (const op of world.operators) {
    if (op.type === 'infra') continue;

    // ---- Mobile App Effects ----
    if (op.mobileApp) {
      const features = (op.mobileApp.features ?? [])
        .map((f) => f?.id)
        .filter((id): id is keyof typeof MOBILE_APP_FEATURES => !!id && !!MOBILE_APP_FEATURES[id]);
      op.appRetentionBoost = calculateAppRetentionBoost(features);
      op.appAcquisitionBoost = calculateAppAcquisitionBoost(features);
      op.appSatisfactionBoost = calculateAppSatisfactionBoost(features);
    } else {
      op.appRetentionBoost = 0;
      op.appAcquisitionBoost = 0;
      op.appSatisfactionBoost = 0;
    }

    // ---- Advertising Campaign Effects ----
    let totalImpressions = 0;
    let totalConversions = 0;
    let totalBrandAwareness = 0;
    let totalCost = 0;
    for (const campaign of op.adCampaigns ?? []) {
      if (!campaign || !campaign.active) continue;
      if (campaign.endMonth && world.monthIndex >= campaign.endMonth) {
        campaign.active = false;
        continue;
      }
      const channel = AD_CHANNELS[campaign.channel as keyof typeof AD_CHANNELS];
      if (!channel || !(campaign.monthlyBudget > 0)) continue;
      const impressions = campaign.monthlyBudget / channel.costPerImpression;
      const conversions = impressions * channel.conversionRate;
      const brandAwareness = impressions * channel.brandAwarenessPerImpression;
      campaign.impressions = (campaign.impressions ?? 0) + impressions;
      campaign.clicks = (campaign.clicks ?? 0) + impressions * 0.02;
      campaign.conversions = (campaign.conversions ?? 0) + conversions;
      campaign.brandAwareness = Math.min(100, (campaign.brandAwareness ?? 0) + brandAwareness);
      totalImpressions += impressions;
      totalConversions += conversions;
      totalBrandAwareness += brandAwareness;
      totalCost += campaign.monthlyBudget;
    }
    op.adImpressions = totalImpressions;
    op.adConversions = totalConversions;
    op.adBrandAwareness = totalBrandAwareness;
    op.adCost = totalCost;
    // Acquisition boost is capped so huge budgets cannot buy unlimited share.
    op.adAcquisitionBoost = totalConversions > 0 ? Math.min(0.3, 0.04 + totalConversions / Math.max(1, op.subscribers) * 3) : 0;
    op.adBrandBoost = Math.min(20, totalBrandAwareness);
  }
}

/** Recalculate app store stats (downloads, active users, rating) from the subscriber base. */
function syncAppStats(world: WorldState): void {
  for (const op of world.operators) {
    if (op.type === 'infra' || !op.mobileApp) continue;
    const app = op.mobileApp;
    const featureCount = (app.features ?? [])
      .map((f) => f?.id)
      .filter((id): id is keyof typeof MOBILE_APP_FEATURES => !!id && !!MOBILE_APP_FEATURES[id]).length;
    const downloads = Math.max(0, op.subscribers) * 0.35 * (1 + 0.08 * featureCount);
    app.downloads = Math.round(downloads);
    app.activeUsers = Math.round(downloads * clamp(0.35 + 0.03 * featureCount + (op.satisfaction ?? 50) / 300, 0.2, 0.9));
    app.rating = Math.round(clamp(2.6 + 0.08 * featureCount + ((op.satisfaction ?? 50) - 50) / 40, 1, 5) * 10) / 10;
    // keep the legacy world-level registry in sync (op.mobileApp is authoritative)
    if (!world.mobileApps || typeof world.mobileApps !== 'object') world.mobileApps = {};
    world.mobileApps[op.id] = app;
  }
}

const EMPTY_MARKET_STATS = (month: number): CustomerMonthStats => ({
  month, totalSubscribers: 0, addressable: 0, arpu: {}, avgUsageGb: {}, newSubs: {}, churnedSubs: {},
  churnPct: {}, complaints: {}, coverageDissatisfaction: {}, satisfaction: {}, marketShare: {},
  dataTrafficGb: {}, segmentSubs: {}, outageHours: 0,
});

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function monthlyEconomy(world: WorldState, elevation?: ElevationGrid | null): void {
  const country = getCountry(world.countryCode);
  const backhaul = computeBackhaul(world);
  const ctx: RadioContext = {
    world, elevation: elevation ?? null, buildings: null, backhaulBySite: backhaul,
    cellLoad: world.cellLoad, cellUsers: world.cellUsers,
  };
  if (!Array.isArray(world.operators)) world.operators = [];
  if (!Array.isArray(world.sites)) world.sites = [];
  if (!Array.isArray(world.cells)) world.cells = [];
  if (!Array.isArray(world.backhaul)) world.backhaul = [];
  if (!Array.isArray(world.licenses)) world.licenses = [];
  if (!Array.isArray(world.agreements)) world.agreements = [];
  if (!Array.isArray(world.fixedWholesaleAgreements)) world.fixedWholesaleAgreements = [];
  if (!Array.isArray(world.history)) world.history = [];

  // 0. Research: advance projects by one month and let AI operators start new ones.
  try {
    advanceResearchMonth(world);
  } catch (e) {
    pushEvent(world, 'alarm', 'Research', `Research progress error: ${errText(e)}`);
  }

  // 1. Mobile App & Advertising effects FIRST, so this month's boosts feed the customer choice model.
  try {
    processMobileAppsAndAds(world);
  } catch (e) {
    pushEvent(world, 'alarm', 'Marketing', `Mobile app / advertising error: ${errText(e)}`);
  }

  // 2. Customer market: operator choice, satisfaction, churn, traffic usage.
  // Each subsystem is isolated so one failure can never freeze salaries, cash or revenue.
  let market: CustomerMarketResult | null = null;
  try {
    market = runCustomerMarket(world, ctx);
  } catch (e) {
    pushEvent(world, 'alarm', 'Customers', `Customer market error: ${errText(e)}`);
  }
  const stats: CustomerMonthStats = market?.stats ?? EMPTY_MARKET_STATS(world.monthIndex);
  const tariffUsage = market?.tariffUsage ?? {};
  // App store stats need the fresh subscriber base from the customer market.
  try {
    syncAppStats(world);
  } catch (e) {
    pushEvent(world, 'alarm', 'Marketing', `Mobile app stats error: ${errText(e)}`);
  }
  const marketCoverage = market?.coverage ?? {};

  // 2b. Fixed broadband: FWA/FTTH subscriber acquisition, churn and retail revenue
  // (mutates op.fixedSubscribers / op.fixedRevenue / wholesale subscribers & payments).
  try {
    runFixedBroadbandMonth(world);
  } catch (e) {
    pushEvent(world, 'alarm', 'Fixed Broadband', `Fixed broadband engine error: ${errText(e)}`);
  }

  // 2c. International roaming settlement (EU RLAH zone + bilateral partner deals).
  let roamFlows: Record<string, { income: number; cost: number }> = {};
  try {
    roamFlows = settleRoaming(world).flows ?? {};
  } catch (e) {
    pushEvent(world, 'alarm', 'Roaming', `Roaming settlement error: ${errText(e)}`);
  }

  // 2d. B2B partnership contracts: book monthly fees and complete finished contracts.
  let contractFlows: Record<string, ContractMonthFlow> = {};
  try {
    contractFlows = advanceContractsMonth(world);
  } catch (e) {
    pushEvent(world, 'alarm', 'Contracts', `Contract settlement error: ${errText(e)}`);
  }

  // 3. Financials
  const reports: Record<string, MonthlyReport> = {};
  for (const op of world.operators) {
    try {
    if (!Array.isArray(op.subHistory)) op.subHistory = [];
    if (!Array.isArray(op.history)) op.history = [];
    if (!op.tariffSubs || typeof op.tariffSubs !== 'object') op.tariffSubs = {};
    const rd = { subscriptions: 0, dataOverage: 0, wholesale: 0, leases: 0, backhaulLeases: 0, roamingIncome: 0, fixedBroadband: 0, contracts: 0 };
    const od = { sites: 0, power: 0, backhaul: 0, spectrumFees: 0, employees: 0, variableOps: 0, wholesaleCost: 0, roamingCost: 0, leases: 0, interest: 0 };
    const resEff = researchEffectsFor(world, op.id);

    // 3a. Mobile subscription revenue from the actual cohort tariff choices and data usage.
    // Fixed broadband plans are excluded here: their retail revenue is booked from op.fixedRevenue.
    if (op.type !== 'infra' && op.subscribers > 0) {
      const active = (op.tariffs ?? []).filter((t) => t.active && isMobileTariff(t));
      const subsByTariff = op.tariffSubs;
      for (const t of active) {
        const subs = subsByTariff[t.id] ?? 0;
        if (subs <= 0) continue;
        const tu = tariffUsage[t.id];
        const usageGb = tu && subs > 0 ? tu.usageGb / subs : 4.2;
        let overage = 0;
        if (!t.unlimited) {
          if (t.dataGb > 0 && usageGb > t.dataGb) overage = (usageGb - t.dataGb) * 0.75; // €/GB out-of-bundle
          else if (t.dataGb === 0) overage = usageGb * 1.2;
        }
        const roamingRev = t.roaming ? 0.4 : 0;
        rd.subscriptions += subs * (tariffEffectiveFee(t) + roamingRev);
        rd.dataOverage += subs * overage;
      }
    }

    // 3b. Fixed broadband retail revenue (FWA + FTTH own deployments + resold wholesale access).
    // Computed by runFixedBroadbandMonth from real subscribers, plan fees and setup fees.
    if (op.type !== 'infra') {
      const fixedRev = typeof op.fixedRevenue === 'number' && isFinite(op.fixedRevenue) ? Math.max(0, op.fixedRevenue) : 0;
      rd.fixedBroadband = fixedRev;
    }

    // 3c. International roaming flows (zone clearing + bilateral partner deals).
    {
      const rf = roamFlows[op.id];
      if (rf) {
        rd.roamingIncome += isFinite(rf.income) ? rf.income : 0;
        od.roamingCost += isFinite(rf.cost) ? rf.cost : 0;
      }
    }

    // 3d. B2B partnership contracts (rail, airport, venue, enterprise, transport, public).
    {
      const cf = contractFlows[op.id];
      if (cf) {
        rd.contracts += isFinite(cf.revenue) ? cf.revenue : 0;
        od.variableOps += isFinite(cf.cost) ? cf.cost : 0;
      }
    }

    // agreements where op is host or tenant
    for (const ag of world.agreements) {
      if (!ag.active || ag.status !== 'active') continue;
      if (ag.startDate + ag.durationMonths * 30.44 * 86400000 <= world.date) continue;
      const host = getOperator(world, ag.hostId);
      const tenant = getOperator(world, ag.tenantId);
      if (!host || !tenant) continue;
      const isHost = ag.hostId === op.id;
      const isTenant = ag.tenantId === op.id;
      if (!isHost && !isTenant) continue;

      if (ag.type === 'passive') {
        const sites = ag.siteIds.length > 0 ? ag.siteIds.length : world.sites.filter((s) => s.ownerId === ag.hostId).length;
        const fee = ag.fixedMonthly > 0 ? ag.fixedMonthly : SITE_LEASE_MONTH * sites;
        if (isHost) rd.leases += fee;
        if (isTenant) od.leases += fee;
      } else if (ag.type === 'mvno_wholesale') {
        const gb = tenant.subscribers * Math.min(ag.dataAllowanceGb || 30, 4.2);
        const payment = ag.fixedMonthly + ag.perSubMonthly * tenant.subscribers + ag.wholesalePerGb * gb;
        if (isHost) rd.wholesale += payment;
        if (isTenant) od.wholesaleCost += payment;
      } else if (ag.type === 'mocn') {
        const gb = tenant.subscribers * 4.2 * 0.5;
        const payment = ag.fixedMonthly + ag.wholesalePerGb * gb;
        if (isHost) rd.wholesale += payment;
        if (isTenant) od.wholesaleCost += payment;
      } else if (ag.type === 'roaming') {
        const offNet = 1 - (world.coveragePct[tenant.id] ?? 0) / 100;
        const gb = tenant.subscribers * 4.2 * clamp(offNet, 0, 1);
        const payment = ag.fixedMonthly + ag.wholesalePerGb * gb;
        if (isHost) rd.roamingIncome += payment;
        if (isTenant) od.roamingCost += payment;
      } else if (ag.type === 'moran') {
        // MORAN has no per-GB wholesale fee in this model (each side keeps its own core/subscribers).
        if (isHost) rd.leases += ag.fixedMonthly;
        if (isTenant) od.leases += ag.fixedMonthly;
      }
    }

    // fixed wholesale agreements (FTTH duct/fiber access, FWA resale).
    // runFixedBroadbandMonth() has already simulated subscribers & the monthly payment
    // (per-subscriber fee × simulated wholesale subscribers + setup fee amortization).
    for (const fwa of world.fixedWholesaleAgreements) {
      if (!fwa || !fwa.active || fwa.status !== 'active') continue;
      if (fwa.startDate + fwa.durationMonths * 30.44 * 86400000 <= world.date) continue;
      const isHost = fwa.hostId === op.id;
      const isTenant = fwa.tenantId === op.id;
      if (!isHost && !isTenant) continue;
      const payment = wholesalePayment(fwa);
      if (isHost) rd.wholesale += payment;
      if (isTenant) od.wholesaleCost += payment;
    }

    // backhaul leases: link owner gets paid by leasedTo
    for (const l of world.backhaul) {
      if (!l.leasedTo) continue;
      if (l.ownerId === op.id) rd.backhaulLeases += l.monthlyCost;
      if (l.leasedTo === op.id) od.backhaul += l.monthlyCost;
    }

    // site & power costs
    od.sites = world.sites.filter((s) => s.ownerId === op.id).reduce((s, x) => s + x.monthlyCost, 0);
    od.power = world.cells.filter((c) => c.operatorId === op.id).length * POWER_COST_PER_CELL_MONTH * Math.max(0.1, 1 - resEff.powerOpexPct / 100);
    // owned backhaul costs (not leased out)
    od.backhaul += world.backhaul.filter((l) => l.ownerId === op.id && !l.leasedTo).reduce((s, l) => s + l.monthlyCost, 0);
    // spectrum annual admin fee = 0.5% of acquisition cost / 12
    od.spectrumFees = world.licenses.filter((l) => l.operatorId === op.id).reduce((s, l) => s + l.acquisitionCost, 0) * 0.005 / 12;
    
    // fixed broadband costs: FTTH deployment amortization (20 years) + maintenance
    if (op.fixedDeployments) {
      let ftthAmortization = 0;
      let ftthMaintenance = 0;
      for (const dep of Object.values(op.fixedDeployments)) {
        if (dep.ftthActive) {
          ftthAmortization += dep.ftthCost / (20 * 12); // 20 year amortization
          ftthMaintenance += dep.ftthHomesPassed * 2.5; // €2.5/home/month maintenance
        }
        if (dep.fwaActive) {
          ftthMaintenance += dep.subscribers * 1.0; // FWA has lower maintenance
        }
      }
      od.backhaul += ftthAmortization + ftthMaintenance; // account as backhaul/network cost
    }

    op.employees = employeeCount(world, op);
    od.employees = op.employees * EMPLOYEE_COST_MONTH * Math.max(0.1, 1 - resEff.staffOpexPct / 100);
    // variable customer + network operations cost per subscriber (billing, care, interconnect, roaming)
    const baseVariableOps = op.subscribers * (op.type === 'mno' ? 5.5 : op.type === 'mvno' ? 2.5 : 0)
      + (op.fixedSubscribers ?? 0) * (op.type === 'mno' ? 3.0 : 1.5); // lower cost for fixed
    od.variableOps = baseVariableOps * Math.max(0.1, 1 - resEff.variableOpexPct / 100);

    // advertising costs
    if (op.adCost && op.adCost > 0) {
      od.variableOps += op.adCost;
    }

    // mobile app maintenance costs
    if (op.mobileApp) {
      const features = op.mobileApp.features.map(f => f.id);
      od.variableOps += calculateAppMonthlyCost(features);
    }
    // debt interest: AI competitors borrow via ai.debt; player legacy debt is stored on op.debt
    if (op.ai && op.ai.debt > 0) od.interest += op.ai.debt * (op.ai.interestRatePct / 100) / 12;
    if (op.debt && op.debt > 0) {
      const rate = op.isPlayer ? (world.turnaround?.debtRatePct ?? PLAYER_DEBT_RATE_PCT) : 8;
      od.interest += op.debt * (rate / 100) / 12;
    }

    const revenue = rd.subscriptions + rd.dataOverage + rd.fixedBroadband + rd.wholesale + rd.leases + rd.backhaulLeases + rd.roamingIncome + rd.contracts;
    const opex = od.sites + od.power + od.backhaul + od.spectrumFees + od.employees + od.variableOps + od.wholesaleCost + od.roamingCost + od.leases + od.interest;
    const profit = revenue - opex;
    // Creative mode makes the player's own investments free; AI operators always keep real books.
    if (operatorPays(world, op)) op.cash += profit;
    op.totalRevenue = (op.totalRevenue ?? 0) + revenue;
    op.totalOpex = (op.totalOpex ?? 0) + opex;
    const fallbackChurn = op.type === 'infra' ? 0 : clamp(1.2 + (100 - op.satisfaction) * 0.07, 0.5, 9);
    const churnPct = op.type === 'infra' ? 0 : (stats.churnPct[op.id] ?? fallbackChurn);
    const report: MonthlyReport = {
      month: world.monthIndex, date: world.date, revenue, opex, profit,
      revenueBreakdown: rd, opexBreakdown: od, subscribers: op.subscribers,
      churnPct,
    };
    op.lastReport = report;
    op.subHistory.push({ month: world.monthIndex, subs: op.subscribers, revenue, opex });
    if (op.subHistory.length > 60) op.subHistory.shift();

    // Competitor/operator snapshot for historical comparison charts (all operators).
    const sharedTotal = world.operators.reduce((sum, o) => sum + Math.max(0, o.subscribers ?? 0), 0) || 1;
    const opSites = world.sites.filter((s) => s.ownerId === op.id).length;
    const opCells = world.cells.filter((c) => c.operatorId === op.id).length;
    const snap: OperatorSnapshot = {
      month: world.monthIndex, date: world.date,
      subscribers: op.type === 'infra' ? 0 : op.subscribers,
      fixedSubscribers: op.type === 'infra' ? 0 : (op.fixedSubscribers ?? 0),
      revenue, opex, profit, cash: op.cash,
      debt: op.isPlayer ? (op.debt ?? 0) : (op.ai?.debt ?? 0),
      sites: opSites, cells: opCells,
      coveragePct: op.type === 'infra' ? 0 : (world.coveragePct[op.id] ?? 0),
      satisfaction: op.satisfaction ?? 0,
      reputation: op.reputation ?? 55,
      marketShare: op.type === 'infra' ? 0 : Math.max(0, op.subscribers ?? 0) / sharedTotal,
      arpu: stats.arpu?.[op.id] ?? (op.subscribers > 0 ? rd.subscriptions / op.subscribers : 0),
      churnPct,
      fixedRevenue: rd.fixedBroadband,
      roamingIncome: rd.roamingIncome,
      roamingCost: od.roamingCost,
      wholesaleRevenue: rd.wholesale,
    };
    op.history.push(snap);
    if (op.history.length > 60) op.history.shift();
    reports[op.id] = report;
    // financial condition for AI operators
    if (op.ai && !op.ai.bankrupt) {
      if (op.cash < 0) op.ai.status = op.cash < -op.ai.creditLimit * 0.5 ? 'insolvent' : 'stressed';
      else if (profit < 0) op.ai.status = 'stressed';
      else if (op.ai.status !== 'insolvent') op.ai.status = 'healthy';
      if (op.ai.status === 'insolvent') op.ai.insolventMonths++;
      else op.ai.insolventMonths = 0;
    }
    if (op.ai && (profit < -1_000_000 || op.ai.status === 'insolvent') && op.ai.lastDecisionDay !== undefined) {
      const lastWarn = op.subHistory.length > 0 ? world.monthIndex : 0;
      void lastWarn;
      if (profit < -2_000_000) {
        pushEvent(world, 'warning', 'Finance', `${op.name} reported a monthly loss of €${Math.round(-profit).toLocaleString()} (cash €${Math.round(op.cash).toLocaleString()}, debt €${Math.round(op.ai.debt).toLocaleString()})`, op.id);
      }
    }
    void reports;
    } catch (e) {
      // One operator failing must never stop the others (especially the player's cash booking).
      pushEvent(world, 'alarm', 'Economy', `Monthly economy error for ${op.name ?? op.id}: ${errText(e)}`, op.id);
    }
  }

  // 3. History for analytics (player + network)
  const player = getOperator(world, world.companyId);
  if (player) {
    const pq = aggregateQuality(world, player.id, marketCoverage[player.id] ?? 0);
    const pCells = world.cells.filter((c) => c.operatorId === player.id);
    const techMix: Record<CellTech, number> = { gsm: 0, umts: 0, lte: 0, nr: 0 };
    for (const c of pCells) techMix[c.tech]++;
    let bhUtilSum = 0, bhCount = 0;
    for (const c of pCells) {
      const bh = backhaul[`${c.operatorId}:${c.siteId}`];
      if (bh && bh.capacityMbps > 0) {
        bhUtilSum += ((world.cellLoad[c.id] ?? 0) * cellTheoreticalPeakMbps(c)) / bh.capacityMbps;
        bhCount++;
      }
    }
    const rep = player.lastReport;
    const hp: HistoryPoint = {
      month: world.monthIndex, date: world.date, subs: player.subscribers,
      revenue: rep?.revenue ?? 0, opex: rep?.opex ?? 0,
      sites: world.sites.filter((s) => s.ownerId === player.id).length,
      cells: pCells.length,
      coveragePct: world.coveragePct[player.id] ?? 0,
      avgDlMbps: pq.avgDl, avgUlMbps: pq.avgUl, avgRsrp: pq.avgRsrp, avgSinr: pq.avgSinr,
      cellUtil: pq.congestion, backhaulUtil: bhCount > 0 ? bhUtilSum / bhCount : 0,
      techMix,
    };
    world.history.push(hp);
    if (world.history.length > 120) world.history.shift();
    pushEvent(world, 'info', 'Economy', `Monthly report (month ${world.monthIndex}): revenue €${Math.round(rep?.revenue ?? 0).toLocaleString()}, opex €${Math.round(rep?.opex ?? 0).toLocaleString()}, profit €${Math.round(rep?.profit ?? 0).toLocaleString()}, subscribers ${player.subscribers.toLocaleString()}`, player.id);
  }
  if (player && !world.settings.creativeMode && player.cash < 0) {
    pushEvent(world, 'alarm', 'Economy', `Cash balance is negative (€${Math.round(player.cash).toLocaleString()}). Cut costs or enable creative mode.`, player.id);
  }
  // monthly competition summary for the player
  const last = world.customers?.lastMonth;
  if (last && player && player.type !== 'infra') {
    const share = last.marketShare[player.id] ?? 0;
    pushEvent(world, 'info', 'Customers', `Customer market month ${world.monthIndex}: ${player.shortName} has ${(share * 100).toFixed(1)}% market share, ${player.newSubs ?? 0} new and ${player.churnedSubs ?? 0} lost subscribers, churn ${(player.churnPct ?? 0).toFixed(1)}%, satisfaction ${player.satisfaction}%`, player.id);
  }
  // Monthly customer reactions (simulated social feedback) for the player.
  try {
    generateCustomerReactions(world);
  } catch (e) {
    pushEvent(world, 'warning', 'Customers', `Customer reaction error: ${errText(e)}`);
  }
  void MOBILE_PENETRATION;
  void stats;
}

// ---------------------------------------------------------------------------
// Daily tick: auctions & AI operator decisions
// ---------------------------------------------------------------------------

function dailyTick(world: WorldState, elevation?: ElevationGrid | null): void {
  try {
    processAuctions(world);
  } catch (e) {
    pushEvent(world, 'warning', 'Auctions', `Auction error: ${e instanceof Error ? e.message : String(e)}`);
  }
  try {
    aiDailyTick(world);
  } catch (e) {
    pushEvent(world, 'warning', 'Operator AI', `AI tick error: ${e instanceof Error ? e.message : String(e)}`);
  }
  try {
    runAutoBuildTick(world, elevation ?? null);
  } catch (e) {
    pushEvent(world, 'warning', 'Auto-build', `Auto-build error: ${e instanceof Error ? e.message : String(e)}`);
  }
}

// ---------------------------------------------------------------------------
// Clock
// ---------------------------------------------------------------------------

/**
 * Advance the world by a real-time delta (ms). Simulation speed = simulated hours per
 * real second (0 = paused). Returns the number of monthly economy steps performed.
 */
export function advanceWorld(world: WorldState, realDeltaMs: number, elevation?: ElevationGrid | null): number {
  if (!world || world.speed <= 0 || realDeltaMs <= 0) return 0;
  const dt = Math.min(realDeltaMs, 2000); // ignore huge pauses/tab switches
  const simMs = dt * world.speed * 3600;
  const target = world.date + simMs;
  let t = world.date;
  let monthsDone = 0;
  let steps = 0;
  let hoursSinceEvents = 0;
  while (t < target && steps < 4000) {
    steps++;
    const hourEnd = Math.floor(t / HOUR_MS) * HOUR_MS + HOUR_MS;
    const nextMonthAt = world.createdAt + (world.monthIndex + 1) * MONTH_MS;
    const stepEnd = Math.min(target, hourEnd, nextMonthAt);
    t = stepEnd;
    if (t === hourEnd) {
      hoursSinceEvents++;
    }
    if (t === nextMonthAt) {
      world.date = t;
      world.monthIndex++;
      updateRuntimeLoads(world);
      try {
        monthlyEconomy(world, elevation);
      } catch (e) {
        pushEvent(world, 'alarm', 'Economy', `Monthly economy error: ${e instanceof Error ? e.message : String(e)}`);
      }
      monthsDone++;
    }
  }
  world.date = target;
  if (hoursSinceEvents > 0) {
    hourlyEvents(world, hoursSinceEvents);
    updateRuntimeLoads(world);
  }
  // daily tick: run every simulated day boundary that was crossed
  const dayNow = Math.floor((world.date - world.createdAt) / DAY_MS);
  let lastDay = world.aiDay ?? -1;
  if (lastDay < -1) lastDay = -1;
  let guard = 0;
  let ranDay = false;
  while (lastDay < dayNow && guard++ < 400) {
    lastDay++;
    world.aiDay = lastDay;
    dailyTick(world, elevation);
    ranDay = true;
  }
  if (ranDay) updateRuntimeLoads(world);
  world.updatedAt = Date.now();
  return monthsDone;
}

export type { CustomerModel, WorldState, getBand };
