// International roaming: the European "Roam Like at Home" (RLAH) partner zone and
// bilateral roaming agreements with operators outside the zone.
//
// Zone membership lets an operator offer RLAH to its subscribers (a real marketing
// advantage in the customer-choice model) and settle outbound/inbound zone traffic
// with other members at the regulated wholesale cap. Out-of-zone partners are
// non-player operators (e.g. T-Mobile US) that accept or reject bilateral offers
// based on their minimum outbound and maximum inbound rates. Both roles create real
// monthly roaming income and cost in the economy report.

import { getCountry } from '../data/countries';
import { fmtMoney, clamp } from './geo';
import { nextId } from './spectrum';
import type {
  Operator, RoamingPartnerDeal, RoamingSettlement, RoamingState, Tariff, WorldState,
} from './types';

/** EU member states + EEA (Iceland, Liechtenstein, Norway) — the RLAH zone in this simulation. */
export const EU_RLH_ZONE_COUNTRIES: string[] = [
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT',
  'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO',
];

/** Simplified regulated wholesale cap for zone traffic (EUR per GB, both directions). */
export const ZONE_WHOLESALE_CAP_PER_GB = 2.0;
/** Share of a subscriber's monthly data usage consumed while travelling inside the zone. */
export const ZONE_TRAVEL_SHARE = 0.085;
/** Average monthly mobile data usage used for roaming volume estimates (GB). */
const AVG_ROAMING_GB = 4.2;
/** One-off compliance / interconnection testing fee for joining the zone. */
export const ZONE_JOINING_FEE_MNO = 250_000;
export const ZONE_JOINING_FEE_MVNO = 100_000;

export function isZoneCountry(countryCode: string): boolean {
  return EU_RLH_ZONE_COUNTRIES.includes(countryCode);
}

export function homeCountryInZone(world: WorldState): boolean {
  return isZoneCountry(world.countryCode);
}

/** Partner acceptance rules shown in the UI are derived directly from these fields. */
export interface RoamingPartnerDef {
  id: string;
  name: string;
  shortName: string;
  countryCode: string;
  countryName: string;
  color: string;
  /** Minimum EUR/GB the partner accepts for outbound roaming on its network. */
  floorWholesalePerGb: number;
  /** Maximum EUR/GB the partner pays for its subscribers inbound roaming on your network. */
  maxInboundPerGb: number;
  /** Reference subscriber base for inbound traffic estimates. */
  homeSubscribers: number;
  /** Share of our roaming-enabled subscribers estimated to visit this partner's country per month. */
  outboundShare: number;
  /** Share of the partner's subscribers estimated to visit our country per month. */
  inboundShare: number;
  minDurationMonths: number;
  note: string;
}

/** Non-player operators outside the European RLAH zone available as bilateral roaming partners. */
export const ROAMING_PARTNERS: RoamingPartnerDef[] = [
  {
    id: 'us-tmobile', name: 'T-Mobile US', shortName: 'T-Mobile', countryCode: 'US', countryName: 'United States',
    color: '#e20074', floorWholesalePerGb: 2.2, maxInboundPerGb: 1.2, homeSubscribers: 120_000_000,
    outboundShare: 0.0012, inboundShare: 0.000035, minDurationMonths: 6,
    note: 'Large US carrier; strong appetite for inbound visitors, strict on outbound rates.',
  },
  {
    id: 'us-att', name: 'AT&T Mobility', shortName: 'AT&T', countryCode: 'US', countryName: 'United States',
    color: '#00a8e0', floorWholesalePerGb: 2.4, maxInboundPerGb: 1.1, homeSubscribers: 90_000_000,
    outboundShare: 0.0009, inboundShare: 0.000025, minDurationMonths: 6,
    note: 'US tier-1 operator, premium wholesale rates.',
  },
  {
    id: 'us-verizon', name: 'Verizon Wireless', shortName: 'Verizon', countryCode: 'US', countryName: 'United States',
    color: '#cd040b', floorWholesalePerGb: 2.5, maxInboundPerGb: 1.1, homeSubscribers: 115_000_000,
    outboundShare: 0.0008, inboundShare: 0.000025, minDurationMonths: 6,
    note: 'US tier-1 operator; selective about inbound terms.',
  },
  {
    id: 'gb-ee', name: 'EE (BT Group)', shortName: 'EE', countryCode: 'GB', countryName: 'United Kingdom',
    color: '#00a19a', floorWholesalePerGb: 1.6, maxInboundPerGb: 1.3, homeSubscribers: 25_000_000,
    outboundShare: 0.004, inboundShare: 0.00022, minDurationMonths: 3,
    note: 'UK market leader — high inbound visitor traffic.',
  },
  {
    id: 'gb-vodafone', name: 'Vodafone UK', shortName: 'Vodafone UK', countryCode: 'GB', countryName: 'United Kingdom',
    color: '#e60000', floorWholesalePerGb: 1.5, maxInboundPerGb: 1.2, homeSubscribers: 18_000_000,
    outboundShare: 0.0035, inboundShare: 0.00016, minDurationMonths: 3,
    note: 'UK operator; balanced bilateral terms.',
  },
  {
    id: 'ch-swisscom', name: 'Swisscom', shortName: 'Swisscom', countryCode: 'CH', countryName: 'Switzerland',
    color: '#e60000', floorWholesalePerGb: 2.6, maxInboundPerGb: 1.0, homeSubscribers: 2_700_000,
    outboundShare: 0.0018, inboundShare: 0.00035, minDurationMonths: 6,
    note: 'High-cost Swiss network, expensive outbound traffic.',
  },
  {
    id: 'tr-turkcell', name: 'Turkcell', shortName: 'Turkcell', countryCode: 'TR', countryName: 'Turkey',
    color: '#ffcc00', floorWholesalePerGb: 1.8, maxInboundPerGb: 1.0, homeSubscribers: 25_000_000,
    outboundShare: 0.0012, inboundShare: 0.00025, minDurationMonths: 3,
    note: 'Large diaspora and visitor flows.',
  },
  {
    id: 'ca-rogers', name: 'Rogers Wireless', shortName: 'Rogers', countryCode: 'CA', countryName: 'Canada',
    color: '#e31837', floorWholesalePerGb: 2.3, maxInboundPerGb: 1.1, homeSubscribers: 11_000_000,
    outboundShare: 0.0005, inboundShare: 0.00004, minDurationMonths: 6,
    note: 'Canadian tier-1 operator.',
  },
  {
    id: 'jp-docomo', name: 'NTT Docomo', shortName: 'Docomo', countryCode: 'JP', countryName: 'Japan',
    color: '#cc0033', floorWholesalePerGb: 3.0, maxInboundPerGb: 1.4, homeSubscribers: 70_000_000,
    outboundShare: 0.0003, inboundShare: 0.000012, minDurationMonths: 6,
    note: 'Japanese market leader; premium outbound rates, generous inbound rates.',
  },
  {
    id: 'ae-etisalat', name: 'e& (Etisalat)', shortName: 'e&', countryCode: 'AE', countryName: 'United Arab Emirates',
    color: '#00b36b', floorWholesalePerGb: 3.2, maxInboundPerGb: 1.6, homeSubscribers: 14_000_000,
    outboundShare: 0.0004, inboundShare: 0.00005, minDurationMonths: 6,
    note: 'Gulf hub operator with high-value visitor traffic.',
  },
  {
    id: 'au-telstra', name: 'Telstra', shortName: 'Telstra', countryCode: 'AU', countryName: 'Australia',
    color: '#0072ce', floorWholesalePerGb: 3.0, maxInboundPerGb: 1.3, homeSubscribers: 22_000_000,
    outboundShare: 0.0004, inboundShare: 0.000025, minDurationMonths: 6,
    note: 'Australian tier-1 operator.',
  },
  {
    id: 'ua-kyivstar', name: 'Kyivstar', shortName: 'Kyivstar', countryCode: 'UA', countryName: 'Ukraine',
    color: '#00a651', floorWholesalePerGb: 1.2, maxInboundPerGb: 0.9, homeSubscribers: 24_000_000,
    outboundShare: 0.004, inboundShare: 0.00045, minDurationMonths: 3,
    note: 'High cross-border travel with EU markets; low wholesale floor.',
  },
];

export function getRoamingPartner(partnerId: string): RoamingPartnerDef | undefined {
  return ROAMING_PARTNERS.find((p) => p.id === partnerId);
}

export function ensureRoaming(world: WorldState): RoamingState {
  if (!world.roaming || typeof world.roaming !== 'object') {
    world.roaming = { zoneMembers: {}, partnerDeals: [], lastSettlement: {} };
  }
  const r = world.roaming;
  if (!r.zoneMembers || typeof r.zoneMembers !== 'object') r.zoneMembers = {};
  if (!Array.isArray(r.partnerDeals)) r.partnerDeals = [];
  if (!r.lastSettlement || typeof r.lastSettlement !== 'object') r.lastSettlement = {};
  // Established reference incumbents in EU/EEA markets are automatically RLAH zone partners.
  if (homeCountryInZone(world)) {
    for (const op of world.operators ?? []) {
      if (op.reference && op.type === 'mno' && !r.zoneMembers[op.id]) {
        r.zoneMembers[op.id] = { joinedAt: op.ai?.lastDecisionDay !== undefined ? world.createdAt ?? world.date : world.date, feePaid: 0 };
      }
    }
  }
  return r;
}

function isMobileTariff(t: Tariff): boolean {
  return (t.serviceType ?? 'mobile') === 'mobile';
}

/** Subscribers on active mobile tariffs that include roaming (falls back to a tariff-count share). */
export function roamingEligibleSubscribers(op: Operator): number {
  const mobile = op.tariffs.filter((t) => t.active && isMobileTariff(t));
  if (mobile.length === 0) return 0;
  const roamingTariffs = mobile.filter((t) => t.roaming);
  if (roamingTariffs.length === 0) return 0;
  const subsMap = op.tariffSubs ?? {};
  let totalMapped = 0;
  let roamingMapped = 0;
  for (const t of mobile) {
    const n = Math.max(0, subsMap[t.id] ?? 0);
    totalMapped += n;
    if (t.roaming) roamingMapped += n;
  }
  if (totalMapped > 0) return roamingMapped;
  return Math.max(0, op.subscribers) * (roamingTariffs.length / mobile.length);
}

export function isZoneMember(world: WorldState, operatorId: string): boolean {
  return !!world.roaming?.zoneMembers?.[operatorId];
}

export function activePartnerDeals(world: WorldState, operatorId: string): RoamingPartnerDeal[] {
  return (world.roaming?.partnerDeals ?? []).filter((d) => d.operatorId === operatorId && d.active && d.status === 'active');
}

/**
 * Customer-facing roaming attractiveness 0..1: zone membership = 1.0; each active
 * bilateral partner deal adds 0.25 (up to 0.75). Used by the customer-choice model.
 */
export function getRoamingPerk(world: WorldState, operatorId: string): number {
  if (isZoneMember(world, operatorId)) return 1;
  // Inbound-only agreements do not include outbound roaming, so they do not give a subscriber perk.
  const deals = activePartnerDeals(world, operatorId).filter((d) => d.mode !== 'inbound').length;
  return Math.min(0.75, deals * 0.25);
}

export function zoneMembers(world: WorldState): Operator[] {
  const r = ensureRoaming(world);
  return world.operators.filter((o) => o.type !== 'infra' && !!r.zoneMembers[o.id]);
}

export function zoneJoiningFee(op: Operator): number {
  return op.type === 'mvno' ? ZONE_JOINING_FEE_MVNO : ZONE_JOINING_FEE_MNO;
}

export interface RoamingActionResult {
  ok: boolean;
  error?: string;
  message: string;
  fee?: number;
}

/** Join the EU/EEA Roam Like at Home zone as a partner. Home market must be in the zone. */
export function joinRoamingZone(world: WorldState, operatorId: string): RoamingActionResult {
  const r = ensureRoaming(world);
  const op = world.operators.find((o) => o.id === operatorId);
  if (!op) return { ok: false, error: 'Operator not found', message: 'Operator not found' };
  if (op.type === 'infra') return { ok: false, error: 'Infrastructure providers do not sell mobile service and cannot join', message: 'Not eligible' };
  if (!homeCountryInZone(world)) {
    const c = getCountry(world.countryCode);
    return {
      ok: false,
      error: `${c.name} is outside the European Union / EEA, so a domestic operator cannot join the Roam Like at Home zone`,
      message: 'Not eligible',
    };
  }
  if (r.zoneMembers[op.id]) return { ok: false, error: `${op.shortName} is already a Roam Like at Home zone partner`, message: 'Already a member' };
  if (op.type === 'mvno' && !world.agreements.some((a) => a.type === 'mvno_wholesale' && a.active && a.status === 'active' && a.tenantId === op.id)) {
    return { ok: false, error: 'An MVNO needs an active MVNO wholesale agreement before joining the roaming zone', message: 'No wholesale access' };
  }
  const fee = zoneJoiningFee(op);
  const free = world.settings.creativeMode && op.isPlayer;
  if (!free && op.cash < fee) {
    return { ok: false, error: `Insufficient funds. Joining the zone costs ${fmtMoney(fee)} (compliance and interconnection testing)`, message: 'Insufficient funds' };
  }
  if (!free) op.cash -= fee;
  r.zoneMembers[op.id] = { joinedAt: world.date, feePaid: free ? 0 : fee };
  op.roamingBoost = getRoamingPerk(world, op.id);
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Roaming', operatorId: op.id,
    message: `${op.name} joined the EU Roam Like at Home zone as a partner${free ? '' : ` (${fmtMoney(fee)} compliance fee)`}. Subscribers with roaming-enabled plans get RLAH benefits; zone traffic settles at ${fmtMoney(ZONE_WHOLESALE_CAP_PER_GB)}/GB.`,
  });
  return { ok: true, fee: free ? 0 : fee, message: `${op.shortName} is now a Roam Like at Home zone partner` };
}

/** Leave the RLAH zone (existing zone traffic stops settling from the next month). */
export function leaveRoamingZone(world: WorldState, operatorId: string): RoamingActionResult {
  const r = ensureRoaming(world);
  const op = world.operators.find((o) => o.id === operatorId);
  if (!op) return { ok: false, error: 'Operator not found', message: 'Operator not found' };
  if (!r.zoneMembers[op.id]) return { ok: false, error: `${op.shortName} is not a zone member`, message: 'Not a member' };
  delete r.zoneMembers[op.id];
  if (r.lastSettlement) delete r.lastSettlement[op.id];
  op.roamingBoost = getRoamingPerk(world, op.id);
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'warning', category: 'Roaming', operatorId: op.id,
    message: `${op.name} left the EU Roam Like at Home zone. Subscribers no longer receive RLAH benefits.`,
  });
  return { ok: true, message: `${op.shortName} left the Roam Like at Home zone` };
}

export interface PartnerDealInput {
  operatorId: string;
  partnerId: string;
  wholesalePerGb: number;   // what we pay the partner for outbound roaming
  inboundPerGb: number;     // what the partner pays us for inbound roaming
  durationMonths: number;
}

/** Sign a bilateral roaming agreement with a non-player operator outside the zone. */
export function signRoamingPartner(world: WorldState, input: PartnerDealInput): RoamingActionResult {
  const r = ensureRoaming(world);
  const op = world.operators.find((o) => o.id === input.operatorId);
  if (!op) return { ok: false, error: 'Operator not found', message: 'Operator not found' };
  if (op.type === 'infra') return { ok: false, error: 'Infrastructure providers cannot sign retail roaming agreements', message: 'Not eligible' };
  const partner = getRoamingPartner(input.partnerId);
  if (!partner) return { ok: false, error: 'Roaming partner not found', message: 'Unknown partner' };
  if (r.partnerDeals.some((d) => d.operatorId === op.id && d.partnerId === partner.id && d.mode !== 'inbound' && d.active && d.status === 'active')) {
    return { ok: false, error: `An active roaming agreement with ${partner.name} already exists`, message: 'Already signed' };
  }
  const out = Number(input.wholesalePerGb);
  const inb = Number(input.inboundPerGb);
  const months = Math.round(Number(input.durationMonths));
  if (!isFinite(out) || out < 0 || !isFinite(inb) || inb < 0) return { ok: false, error: 'Rates must be non-negative numbers', message: 'Invalid rates' };
  if (!isFinite(months) || months < 1) return { ok: false, error: 'Duration must be at least 1 month', message: 'Invalid duration' };
  // --- partner acceptance rules ---
  if (out < partner.floorWholesalePerGb - 1e-9) {
    return {
      ok: false,
      error: `${partner.name} rejected the offer: it requires at least €${partner.floorWholesalePerGb.toFixed(2)}/GB for outbound roaming on its network (you offered €${out.toFixed(2)}/GB)`,
      message: 'Offer rejected',
    };
  }
  if (inb > partner.maxInboundPerGb + 1e-9) {
    return {
      ok: false,
      error: `${partner.name} rejected the offer: it pays at most €${partner.maxInboundPerGb.toFixed(2)}/GB for inbound roaming on your network (you asked for €${inb.toFixed(2)}/GB)`,
      message: 'Offer rejected',
    };
  }
  if (months < partner.minDurationMonths) {
    return { ok: false, error: `${partner.name} requires a minimum term of ${partner.minDurationMonths} months`, message: 'Offer rejected' };
  }
  const deal: RoamingPartnerDeal = {
    id: nextId(world, 'roam'),
    operatorId: op.id,
    partnerId: partner.id,
    partnerName: partner.name,
    partnerShortName: partner.shortName,
    partnerCountryCode: partner.countryCode,
    partnerCountryName: partner.countryName,
    partnerColor: partner.color,
    wholesalePerGb: Math.round(out * 100) / 100,
    inboundPerGb: Math.round(inb * 100) / 100,
    startDate: world.date,
    durationMonths: Math.min(120, months),
    active: true,
    status: 'active',
    note: partner.note,
    mode: 'bilateral',
  };
  r.partnerDeals.push(deal);
  op.roamingBoost = getRoamingPerk(world, op.id);
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Roaming', operatorId: op.id,
    message: `International roaming agreement signed: ${op.name} ↔ ${partner.name} (${deal.durationMonths} months, outbound €${deal.wholesalePerGb}/GB, inbound €${deal.inboundPerGb}/GB)`,
  });
  return { ok: true, message: `Roaming agreement signed with ${partner.name}: pay €${deal.wholesalePerGb}/GB outbound, earn €${deal.inboundPerGb}/GB inbound` };
}

export interface InboundDealInput {
  operatorId: string;
  partnerId: string;
  inboundPerGb: number;     // what the partner pays us per GB for its subscribers on our network
  durationMonths: number;
}

/**
 * Sign an inbound-only roaming agreement: the partner's subscribers roaming in our
 * country use our network and the partner pays us the inbound wholesale rate. We do
 * not pay for outbound roaming (our subscribers do not get a roaming perk from this deal).
 */
export function signInboundRoamingAgreement(world: WorldState, input: InboundDealInput): RoamingActionResult {
  const r = ensureRoaming(world);
  const op = world.operators.find((o) => o.id === input.operatorId);
  if (!op) return { ok: false, error: 'Operator not found', message: 'Operator not found' };
  if (op.type === 'infra') return { ok: false, error: 'Infrastructure providers cannot sign retail roaming agreements', message: 'Not eligible' };
  const partner = getRoamingPartner(input.partnerId);
  if (!partner) return { ok: false, error: 'Roaming partner not found', message: 'Unknown partner' };
  if (r.partnerDeals.some((d) => d.operatorId === op.id && d.partnerId === partner.id && d.mode === 'inbound' && d.active && d.status === 'active')) {
    return { ok: false, error: `An active inbound-only roaming agreement with ${partner.name} already exists`, message: 'Already signed' };
  }
  const inb = Number(input.inboundPerGb);
  const months = Math.round(Number(input.durationMonths));
  if (!isFinite(inb) || inb <= 0) return { ok: false, error: 'Inbound rate must be a positive number', message: 'Invalid rate' };
  if (!isFinite(months) || months < 1) return { ok: false, error: 'Duration must be at least 1 month', message: 'Invalid duration' };
  if (inb > partner.maxInboundPerGb + 1e-9) {
    return {
      ok: false,
      error: `${partner.name} rejected the offer: it pays at most €${partner.maxInboundPerGb.toFixed(2)}/GB for inbound roaming on your network (you asked for €${inb.toFixed(2)}/GB)`,
      message: 'Offer rejected',
    };
  }
  if (months < partner.minDurationMonths) {
    return { ok: false, error: `${partner.name} requires a minimum term of ${partner.minDurationMonths} months`, message: 'Offer rejected' };
  }
  const deal: RoamingPartnerDeal = {
    id: nextId(world, 'roam'),
    operatorId: op.id,
    partnerId: partner.id,
    partnerName: partner.name,
    partnerShortName: partner.shortName,
    partnerCountryCode: partner.countryCode,
    partnerCountryName: partner.countryName,
    partnerColor: partner.color,
    wholesalePerGb: 0,
    inboundPerGb: Math.round(inb * 100) / 100,
    startDate: world.date,
    durationMonths: Math.min(120, months),
    active: true,
    status: 'active',
    note: partner.note,
    mode: 'inbound',
  };
  r.partnerDeals.push(deal);
  op.roamingBoost = getRoamingPerk(world, op.id);
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Roaming', operatorId: op.id,
    message: `Inbound-only roaming agreement signed: ${op.name} receives ${partner.name} visitors (${deal.durationMonths} months, €${deal.inboundPerGb}/GB paid to ${op.shortName}; no outbound traffic)`,
  });
  return { ok: true, message: `Inbound-only agreement signed with ${partner.name}: earn €${deal.inboundPerGb}/GB, no outbound traffic` };
}

export function terminateRoamingPartner(world: WorldState, operatorId: string, dealId: string): RoamingActionResult {
  const r = ensureRoaming(world);
  const deal = r.partnerDeals.find((d) => d.id === dealId);
  if (!deal) return { ok: false, error: 'Roaming agreement not found', message: 'Not found' };
  if (deal.operatorId !== operatorId) return { ok: false, error: 'Not your agreement', message: 'Not allowed' };
  if (!deal.active || deal.status !== 'active') return { ok: false, error: 'Agreement is already inactive', message: 'Already terminated' };
  deal.active = false;
  deal.status = 'terminated';
  const op = world.operators.find((o) => o.id === operatorId);
  if (op) op.roamingBoost = getRoamingPerk(world, op.id);
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'warning', category: 'Roaming', operatorId,
    message: `International roaming agreement with ${deal.partnerName} terminated`,
  });
  return { ok: true, message: `Roaming agreement with ${deal.partnerName} terminated` };
}

export interface RoamingMonthResult {
  /** operatorId -> roaming income / cost for this month's financial report */
  flows: Record<string, { income: number; cost: number }>;
}

/**
 * Monthly roaming settlement for every operator with zone membership or bilateral deals.
 * Mutates world.roaming.lastSettlement and (optionally) writes flows into the caller's
 * breakdown. Returns the per-operator income/cost so the economy report stays in charge
 * of applying money.
 */
export function settleRoaming(world: WorldState): RoamingMonthResult {
  const r = ensureRoaming(world);
  const flows: Record<string, { income: number; cost: number }> = {};

  // --- 1. Expire bilateral deals that reached their end date ---
  for (const deal of r.partnerDeals) {
    if (!deal.active || deal.status !== 'active') continue;
    if (deal.startDate + deal.durationMonths * 30.44 * 86400000 <= world.date) {
      deal.active = false;
      deal.status = 'expired';
      world.events.unshift({
        id: nextId(world, 'ev'), time: world.date, severity: 'warning', category: 'Roaming', operatorId: deal.operatorId,
        message: `International roaming agreement with ${deal.partnerName} expired`,
      });
    }
  }

  // --- 2. EU RLAH zone settlement (cap-rate clearing among members) ---
  const members = zoneMembers(world);
  const stateFor = (): RoamingSettlement => ({
    month: world.monthIndex,
    outboundZoneGb: 0, inboundZoneGb: 0, zoneCost: 0, zoneIncome: 0,
    partnerOutboundGb: 0, partnerInboundGb: 0, partnerCost: 0, partnerIncome: 0,
  });
  const settlements: Record<string, RoamingSettlement> = {};
  for (const op of members) settlements[op.id] = stateFor();

  if (members.length > 0) {
    const outbound: Record<string, number> = {};
    let totalOut = 0;
    for (const op of members) {
      const roamSubs = roamingEligibleSubscribers(op);
      const gb = roamSubs * AVG_ROAMING_GB * ZONE_TRAVEL_SHARE;
      outbound[op.id] = gb;
      totalOut += gb;
    }
    // Inbound zone traffic is redistributed across members by network attractiveness
    // (population coverage + brand reputation). Total inbound equals total outbound so the
    // zone settles internally (zero-sum in aggregate; each operator has a trade balance).
    const weights: Record<string, number> = {};
    let weightSum = 0;
    for (const op of members) {
      const cov = clamp((world.coveragePct[op.id] ?? 0) / 100, 0, 1);
      const rep = clamp((op.reputation ?? 55) / 100, 0.05, 1);
      const w = Math.max(0.02, (0.35 + cov) * (0.5 + rep) * (op.type === 'mno' ? 1 : 0.4));
      weights[op.id] = w;
      weightSum += w;
    }
    for (const op of members) {
      const outGb = outbound[op.id] ?? 0;
      const inGb = weightSum > 0 ? totalOut * (weights[op.id] / weightSum) : 0;
      const cost = outGb * ZONE_WHOLESALE_CAP_PER_GB;
      const income = inGb * ZONE_WHOLESALE_CAP_PER_GB;
      const s = settlements[op.id];
      s.outboundZoneGb = Math.round(outGb * 10) / 10;
      s.inboundZoneGb = Math.round(inGb * 10) / 10;
      s.zoneCost = Math.round(cost * 100) / 100;
      s.zoneIncome = Math.round(income * 100) / 100;
    }
  }

  // --- 3. Bilateral deals outside the zone ---
  const country = getCountry(world.countryCode);
  const marketFactor = clamp(country.population / 5_000_000, 0.25, 4);
  for (const deal of r.partnerDeals) {
    const op = world.operators.find((o) => o.id === deal.operatorId);
    if (!op) continue;
    settlements[op.id] = settlements[op.id] ?? stateFor();
    if (!deal.active || deal.status !== 'active') continue;
    const partner = getRoamingPartner(deal.partnerId);
    if (!partner) continue;
    const roamSubs = roamingEligibleSubscribers(op);
    // Outbound: our roaming-enabled subscribers travelling to the partner's country.
    // Inbound-only agreements have no outbound leg (we never pay the partner).
    const inboundOnly = deal.mode === 'inbound';
    const outGb = inboundOnly ? 0 : roamSubs * partner.outboundShare * AVG_ROAMING_GB;
    // Inbound: partner's subscribers visiting our country and using our network
    const reach = clamp((world.coveragePct[op.id] ?? 0) / 100, 0, 1) * clamp(0.45 + (op.satisfaction ?? 50) / 180, 0.45, 1);
    const inGb = partner.homeSubscribers * partner.inboundShare * AVG_ROAMING_GB * marketFactor * reach;
    const cost = inboundOnly ? 0 : outGb * deal.wholesalePerGb;
    const income = inGb * deal.inboundPerGb;
    const s = settlements[op.id];
    s.partnerOutboundGb += outGb;
    s.partnerInboundGb += inGb;
    s.partnerCost += cost;
    s.partnerIncome += income;
  }

  // --- 4. Round, store and publish flows ---
  r.lastSettlement = r.lastSettlement ?? {};
  for (const op of world.operators) {
    const s = settlements[op.id];
    if (!s) continue;
    s.partnerOutboundGb = Math.round(s.partnerOutboundGb * 10) / 10;
    s.partnerInboundGb = Math.round(s.partnerInboundGb * 10) / 10;
    s.partnerCost = Math.round(s.partnerCost * 100) / 100;
    s.partnerIncome = Math.round(s.partnerIncome * 100) / 100;
    r.lastSettlement[op.id] = s;
    const income = s.zoneIncome + s.partnerIncome;
    const cost = s.zoneCost + s.partnerCost;
    flows[op.id] = { income, cost };
    op.roamingBoost = getRoamingPerk(world, op.id);
  }
  // Only operators that currently settle (zone members or active/expired deals) get a
  // fresh settlement. Former members/deals are overwritten, so stale income disappears.
  return { flows };
}
