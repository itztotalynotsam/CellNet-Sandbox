// B2B partnership contracts: rail operators, airports, venues, enterprises, transport
// and municipalities buy connectivity from the player for a monthly fee.
// Offers refresh periodically; signing needs network presence in the client's city.

import type {
  B2BContract, B2BContractOffer, ContractSector, PartnerState, WorldState,
} from './types';
import { getCountry } from '../data/countries';
import { haversineKm } from './geo';
import { canAfford, operatorPays, payExpense } from './finance';
import { nextId } from './spectrum';
import { getOperator } from './core';

export const SECTOR_META: Record<ContractSector, { label: string; glyph: string; mult: number }> = {
  rail: { label: 'Rail', glyph: '🚆', mult: 2.2 },
  aviation: { label: 'Airport', glyph: '✈', mult: 2.5 },
  venue: { label: 'Venue', glyph: '🏟', mult: 1.6 },
  enterprise: { label: 'Enterprise', glyph: '🏭', mult: 2.0 },
  transport: { label: 'Transport', glyph: '🚌', mult: 1.5 },
  public: { label: 'Public', glyph: '🏛', mult: 1.2 },
};

const SECTOR_ORDER: ContractSector[] = ['rail', 'aviation', 'venue', 'enterprise', 'transport', 'public'];

const CLIENT_TEMPLATES: Record<ContractSector, (city: string) => string> = {
  rail: (c) => `${c} Rail — onboard passenger Wi-Fi`,
  aviation: (c) => `${c} Airport — guest Wi-Fi & 5G offload`,
  venue: (c) => `${c} Arena — fan Wi-Fi & ticketing`,
  enterprise: (c) => `${c} Industrial Park — private 5G network`,
  transport: (c) => `${c} Bus & Tram — onboard connectivity`,
  public: (c) => `${c} Municipality — smart city connectivity`,
};

const PRESENCE_KM = 35;

function pushPartnerEvent(world: WorldState, operatorId: string, message: string, severity: 'info' | 'success' = 'info') {
  world.events.unshift({
    id: nextId(world, 'ev'),
    time: world.date,
    severity: severity === 'success' ? 'info' : severity,
    category: 'Contracts',
    operatorId,
    message,
  });
  if (world.events.length > 400) world.events.length = 400;
}

export function ensurePartners(world: WorldState): PartnerState {
  if (!world.partners || typeof world.partners !== 'object') world.partners = { offers: [], contracts: [] };
  if (!Array.isArray(world.partners.offers)) world.partners.offers = [];
  if (!Array.isArray(world.partners.contracts)) world.partners.contracts = [];
  return world.partners;
}

/** True when the operator has active own cells (or a host RAN agreement) in the city area. */
export function hasCityPresence(world: WorldState, operatorId: string, lat: number, lng: number): boolean {
  const sites = new Map(world.sites.map((s) => [s.id, s]));
  const hostIds = new Set<string>([operatorId]);
  for (const ag of world.agreements ?? []) {
    if (ag.active && ag.status === 'active' && ag.tenantId === operatorId) hostIds.add(ag.hostId);
  }
  for (const c of world.cells) {
    if (!c.active || !hostIds.has(c.operatorId)) continue;
    const s = sites.get(c.siteId);
    if (!s || s.status === 'outage') continue;
    if (haversineKm(s.lat, s.lng, lat, lng) <= PRESENCE_KM) return true;
  }
  return false;
}

/** Add new B2B offers until at least 5 open offers exist (players and all operators see the same offers). */
export function refreshContractOffers(world: WorldState): void {
  const ps = ensurePartners(world);
  const now = world.date;
  ps.offers = ps.offers.filter((o) => now < o.expiresAt);
  const taken = new Set<string>();
  for (const o of ps.offers) taken.add(o.clientName);
  for (const c of ps.contracts) if (c.status === 'active') taken.add(c.clientName);
  const cities = [...getCountry(world.countryCode).cities].sort((a, b) => b.population - a.population);
  if (cities.length === 0) return;
  let openCount = ps.offers.filter((o) => !o.signed).length;
  let guard = 0;
  while (openCount < 5 && guard++ < 60) {
    const offerId = nextId(world, 'offer');
    const idx = world.nextId;
    const city = cities[idx % cities.length];
    const sector = SECTOR_ORDER[(Math.floor(idx / Math.max(1, cities.length)) + idx) % SECTOR_ORDER.length];
    const clientName = CLIENT_TEMPLATES[sector](city.name);
    if (taken.has(clientName)) {
      // Try another sector/city combination on the next pass.
      continue;
    }
    taken.add(clientName);
    const popFactor = 8000 + city.population * 0.035;
    const mult = SECTOR_META[sector].mult;
    const monthlyFee = Math.round((popFactor * mult) / 500) * 500;
    const setupCost = Math.round(monthlyFee * 2.5);
    const durationMonths = 12 + ((idx * 7 + cities.length) % 25);
    const serviceCostPct = sector === 'public' ? 0.4 : sector === 'enterprise' ? 0.28 : 0.34;
    const offer: B2BContractOffer = {
      id: offerId,
      clientName,
      sector,
      cityName: city.name,
      lat: city.lat,
      lng: city.lng,
      monthlyFee,
      setupCost,
      durationMonths,
      serviceCostPct,
      requirement: `Network presence in ${city.name}`,
      expiresAt: now + 365 * 2 * 86400000,
      signed: false,
    };
    ps.offers.push(offer);
    openCount++;
  }
  ps.lastRefreshMonth = world.monthIndex;
}

export interface SignContractResult {
  ok: boolean;
  error?: string;
  message?: string;
}

/** Sign a B2B contract offer for an operator. Pays the setup cost and checks city presence. */
export function signContract(world: WorldState, operatorId: string, offerId: string): SignContractResult {
  const ps = ensurePartners(world);
  const op = getOperator(world, operatorId);
  if (!op) return { ok: false, error: 'Operator not found' };
  if (op.bankrupt) return { ok: false, error: 'Bankrupt operators cannot sign contracts' };
  const offer = ps.offers.find((o) => o.id === offerId);
  if (!offer) return { ok: false, error: 'Offer not found or expired' };
  if (offer.signed) return { ok: false, error: 'Offer already signed' };
  if (world.date >= offer.expiresAt) return { ok: false, error: 'Offer expired' };
  if (op.type === 'infra') return { ok: false, error: 'Infrastructure providers do not sell connectivity services' };
  if (!hasCityPresence(world, operatorId, offer.lat, offer.lng)) {
    return { ok: false, error: `No network presence in ${offer.cityName}. Build an active site with a cell within ${PRESENCE_KM} km first.` };
  }
  if (operatorPays(world, op)) {
    if (!canAfford(world, op, offer.setupCost)) {
      return { ok: false, error: `Not enough funds. Setup cost is €${offer.setupCost.toLocaleString()}` };
    }
    payExpense(op, offer.setupCost);
  }
  const contract: B2BContract = {
    id: `contract-${nextId(world, 'ct')}`,
    operatorId,
    offerId: offer.id,
    clientName: offer.clientName,
    sector: offer.sector,
    cityName: offer.cityName,
    monthlyFee: offer.monthlyFee,
    setupCost: offer.setupCost,
    serviceCostPct: offer.serviceCostPct,
    startDate: world.date,
    monthsTotal: offer.durationMonths,
    monthsLeft: offer.durationMonths,
    status: 'active',
  };
  ps.contracts.unshift(contract);
  offer.signed = true;
  pushPartnerEvent(world, operatorId, `${op.name} signed contract: ${offer.clientName} — €${offer.monthlyFee.toLocaleString()}/month for ${offer.durationMonths} months`);
  return { ok: true, message: `Contract signed: ${offer.clientName}` };
}

/** Cancel an active contract. Costs one month's fee as a termination penalty (non-creative). */
export function cancelContract(world: WorldState, operatorId: string, contractId: string): SignContractResult {
  const ps = ensurePartners(world);
  const op = getOperator(world, operatorId);
  if (!op) return { ok: false, error: 'Operator not found' };
  const contract = ps.contracts.find((c) => c.id === contractId && c.operatorId === operatorId);
  if (!contract) return { ok: false, error: 'Contract not found' };
  if (contract.status !== 'active') return { ok: false, error: 'Contract is not active' };
  contract.status = 'cancelled';
  contract.cancelledAt = world.date;
  contract.monthsLeft = 0;
  if (operatorPays(world, op)) payExpense(op, contract.monthlyFee);
  pushPartnerEvent(world, operatorId, `${op.name} cancelled contract ${contract.clientName} (termination fee €${contract.monthlyFee.toLocaleString()})`);
  return { ok: true, message: `Contract cancelled: ${contract.clientName}` };
}

export interface ContractMonthFlow {
  revenue: number;
  cost: number;
}

/** Advance contracts by one simulated month: book recurring revenue/cost and complete finished contracts. */
export function advanceContractsMonth(world: WorldState): Record<string, ContractMonthFlow> {
  const ps = ensurePartners(world);
  if (ps.lastRefreshMonth === undefined || ps.lastRefreshMonth !== world.monthIndex) refreshContractOffers(world);
  const out: Record<string, ContractMonthFlow> = {};
  for (const c of ps.contracts) {
    if (c.status !== 'active') continue;
    const flow = out[c.operatorId] ?? (out[c.operatorId] = { revenue: 0, cost: 0 });
    flow.revenue += c.monthlyFee;
    flow.cost += c.monthlyFee * c.serviceCostPct;
    c.monthsLeft = Math.max(0, c.monthsLeft - 1);
    if (c.monthsLeft <= 0) {
      c.status = 'completed';
      const op = getOperator(world, c.operatorId);
      pushPartnerEvent(world, c.operatorId, `${op?.name ?? c.operatorId} completed contract ${c.clientName} (${c.monthsTotal} months)`, 'success');
    }
  }
  return out;
}

/** Total monthly revenue of active contracts for one operator (for UI previews). */
export function activeContractMonthlyRevenue(world: WorldState, operatorId: string): number {
  return ensurePartners(world).contracts
    .filter((c) => c.operatorId === operatorId && c.status === 'active')
    .reduce((s, c) => s + c.monthlyFee, 0);
}
