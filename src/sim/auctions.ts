// Spectrum auction engine & license manager.
//
// The national regulator (a simplified simulation entity) schedules spectrum auctions
// from the country's available spectrum pool. Each auction is split into lots with a
// reserve price, duration and technology eligibility. The lot bandwidth is RESERVED from
// the pool when the auction is announced; unsold lots return to the pool at the end.
//
// Formats (modular, selected per auction):
//  - 'simultaneous': simultaneous multi-round auction. Every round bidders may raise
//    their bid on any open lot; the auction ends after the last round or after a round
//    with no new bids.
//  - 'clock': ascending clock auction. A lot without any bid in a round keeps its
//    reserve price; a lot with demand rises by the increment every round. Same round
//    scheduler, stricter price escalation and no "idle round" ending before round 3.
//
// AI operators bid through a valuation model based on strategy, existing holdings,
// technology needs and available funds. All mechanics are deterministic for a given
// world (seeded by world id, auction id, round and operator id).

import { getBand, defaultCenterFreq } from '../data/bands';
import { FRONTIER_BANDS, FRONTIER_CATEGORY_LABEL } from '../data/frontierSpectrum';
import type { Auction, AuctionBid, AuctionFormat, AuctionLot, Operator, SpectrumLicense, Tech, WorldState } from './types';
import { getOperator } from './core';
import { nextId, makeLicense } from './spectrum';
import { hashString, mulberry32, clamp } from './geo';
import { HOUR_MS, DAY_MS } from './world';

export const AUCTION_ACTIVE_STATUSES: Auction['status'][] = ['upcoming', 'running'];

export function minNextBid(lot: AuctionLot): number {
  if (!lot.leaderId || lot.currentBid <= 0) return Math.ceil(lot.reservePrice);
  const raw = lot.currentBid * (1 + lot.minIncrementPct / 100);
  return Math.ceil(raw / 1000) * 1000;
}

// ---------------------------------------------------------------------------
// Lot creation
// ---------------------------------------------------------------------------

/** Choose the bandwidth of the next auction lot for a pool entry, or null if too small. */
export function nextLotBandwidth(bandId: string, remainingMHz: number): number | null {
  const band = getBand(bandId);
  if (!band) return null;
  const rem = Math.floor(remainingMHz * 100) / 100;
  if (band.tech === 'gsm') return rem >= 2 ? 2 : rem >= 0.4 ? Math.floor(rem * 10) / 10 : null;
  if (band.tech === 'umts') return rem >= 5 ? 5 : null;
  const cap = band.tech === 'nr' ? (band.fr === 'FR2' ? 100 : 20) : 10;
  const allowed = band.channelBandwidthsMHz.filter((x) => x <= Math.min(rem, cap) + 0.001);
  if (allowed.length === 0) return null;
  return Math.max(...allowed);
}

export interface ScheduleAuctionOptions {
  startInHours?: number;
  maxRounds?: number;
  roundHours?: number;
  lotCap?: number;
  format?: AuctionFormat;
  title?: string;
  /** Number of non-standard/frontier lots to add. Default: from settings (1–2 per auction). */
  frontierLots?: number;
  /** Announce a sandbox auction that contains only non-standard frontier lots. */
  frontierOnly?: boolean;
}

/** Country reference price per MHz (median of the national pool). Used to scale frontier reserves. */
export function frontierReferencePrice(world: WorldState): number {
  const prices = world.pool.map((p) => p.pricePerMHz).filter((v) => isFinite(v) && v > 0).sort((a, b) => a - b);
  if (prices.length === 0) return 300_000;
  return prices[Math.floor(prices.length / 2)];
}

/**
 * Announce a new auction using available pool spectrum. Returns null if no pool spectrum
 * can form a lot. Lots reserve bandwidth from the pool immediately.
 */
export function scheduleAuction(world: WorldState, opts: ScheduleAuctionOptions = {}): Auction | null {
  const lotCap = opts.lotCap ?? 10;
  const lots: AuctionLot[] = [];
  const format: AuctionFormat = opts.format ?? 'simultaneous';
  const startAt = world.date + (opts.startInHours ?? 48) * HOUR_MS;
  const roundHours = opts.roundHours ?? 24;
  const maxRounds = opts.maxRounds ?? 8;
  
  const frontierOnly = !!opts.frontierOnly;
  const seq = world.auctions.filter((a) => a.countryCode === world.countryCode).length + 1;
  // Collect all pool entries with available spectrum (skipped for a frontier-only auction)
  const availableEntries = frontierOnly ? [] : world.pool.filter((entry) => entry.availableMHz > 0.01);
  if (availableEntries.length === 0 && !frontierOnly && !(opts.frontierLots && opts.frontierLots > 0)) return null;
  
  // Shuffle to diversify across bands (deterministic shuffle based on world seed)
  const rng = mulberry32(hashString(world.id + world.date));
  for (let i = availableEntries.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [availableEntries[i], availableEntries[j]] = [availableEntries[j], availableEntries[i]];
  }
  
  // Create lots, trying to diversify across bands
  const maxLotsPerBand = Math.max(1, Math.ceil(lotCap / Math.max(1, availableEntries.length)));
  const lotsPerBand: Record<string, number> = {};
  
  for (const entry of availableEntries) {
    if (lots.length >= lotCap) break;
    const bandLots = lotsPerBand[entry.bandId] ?? 0;
    if (bandLots >= maxLotsPerBand) continue;
    
    while (lots.length < lotCap && (lotsPerBand[entry.bandId] ?? 0) < maxLotsPerBand) {
      const bw = nextLotBandwidth(entry.bandId, entry.availableMHz);
      if (!bw) break;
      const band = getBand(entry.bandId);
      if (!band) break;
      entry.availableMHz = Math.round((entry.availableMHz - bw) * 100) / 100;
      lotsPerBand[entry.bandId] = (lotsPerBand[entry.bandId] ?? 0) + 1;
      lots.push({
        id: nextId(world, 'lot'),
        bandId: entry.bandId,
        tech: entry.tech,
        bandwidthMHz: bw,
        region: '',
        reservePrice: Math.round(entry.pricePerMHz * bw),
        currentBid: 0,
        leaderId: null,
        minIncrementPct: format === 'clock' ? 8 : 5,
        durationYears: 20,
        status: 'open',
        bids: [],
      });
    }
  }
  
  // If we still have room, fill remaining slots from any band with spectrum left
  if (lots.length < lotCap) {
    for (const entry of availableEntries) {
      if (lots.length >= lotCap) break;
      while (lots.length < lotCap) {
        const bw = nextLotBandwidth(entry.bandId, entry.availableMHz);
        if (!bw) break;
        const band = getBand(entry.bandId);
        if (!band) break;
        entry.availableMHz = Math.round((entry.availableMHz - bw) * 100) / 100;
        lotsPerBand[entry.bandId] = (lotsPerBand[entry.bandId] ?? 0) + 1;
        lots.push({
          id: nextId(world, 'lot'),
          bandId: entry.bandId,
          tech: entry.tech,
          bandwidthMHz: bw,
          region: '',
          reservePrice: Math.round(entry.pricePerMHz * bw),
          currentBid: 0,
          leaderId: null,
          minIncrementPct: format === 'clock' ? 8 : 5,
          durationYears: 20,
          status: 'open',
          bids: [],
        });
      }
    }
  }
  
  // Non-standard/frontier lots: bands that are not part of the country's normal pool
  // (410/450/600 MHz, L-band satellite, unlicensed 5/6 GHz, upper 6 GHz, 26/28/37/40/47 GHz
  // mmWave, 60 GHz) and simulated unrealistic bands (VHF, 10/23/32 GHz microwave, 77 GHz
  // radar, 140/300 GHz sub-THz). These lots do not consume pool bandwidth and are flagged
  // in the UI and in event logs.
  const frontierEnabled = world.settings.frontierSpectrum !== false;
  const frontierCount = opts.frontierLots !== undefined
    ? Math.max(0, opts.frontierLots)
    : frontierOnly
      ? 5
      : (frontierEnabled ? 1 + (seq % 2) : 0);
  if (frontierCount > 0 && (frontierEnabled || frontierOnly || opts.frontierLots !== undefined)) {
    const frng = mulberry32(hashString(`${world.id}|frontier|${seq}|${world.date}`));
    const order = FRONTIER_BANDS.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(frng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const anchor = frontierReferencePrice(world);
    let added = 0;
    for (const idx of order) {
      if (added >= frontierCount) break;
      const def = FRONTIER_BANDS[idx];
      const band = getBand(def.bandId);
      if (!band) continue;
      if (lots.some((l) => l.bandId === def.bandId)) continue;
      const reserve = Math.max(1000, Math.round((anchor * def.priceMult * def.bandwidthMHz) / 1000) * 1000);
      lots.push({
        id: nextId(world, 'lot'),
        bandId: def.bandId,
        tech: def.tech,
        bandwidthMHz: def.bandwidthMHz,
        region: '',
        reservePrice: reserve,
        currentBid: 0,
        leaderId: null,
        minIncrementPct: format === 'clock' ? 8 : 5,
        durationYears: 20,
        status: 'open',
        bids: [],
        frontier: true,
        frontierNote: `${FRONTIER_CATEGORY_LABEL[def.category]} · ${def.note}`,
      });
      added++;
    }
  }

  if (lots.length === 0) return null;
  const auction: Auction = {
    id: nextId(world, 'auc'),
    countryCode: world.countryCode,
    title: opts.title ?? (frontierOnly ? `Frontier spectrum sandbox auction #${seq}` : `National spectrum auction #${seq}`),
    format,
    status: 'upcoming',
    round: 0,
    maxRounds,
    roundHours,
    announcedAt: world.date,
    startAt,
    roundEndsAt: startAt,
    lots,
    participants: [],
    note: (format === 'clock'
      ? 'Ascending clock: lots with demand rise in price each round; bidding stops when no bidder raises.'
      : 'Simultaneous multi-round: bidders may raise bids on any lot each round; ends after the last round or an idle round.')
      + (lots.some((l) => l.frontier)
        ? ` Includes ${lots.filter((l) => l.frontier).length} non-standard frontier lot(s) (simulated bands not normally sold in this country).`
        : ''),
  };
  world.auctions.push(auction);
  const value = lots.reduce((s, l) => s + l.reservePrice, 0);
  const frontierN = lots.filter((l) => l.frontier).length;
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Auctions',
    message: `Regulator announced ${auction.title}: ${lots.length} lot(s)${frontierN > 0 ? ` (${frontierN} non-standard frontier lot(s))` : ''}, total reserve €${value.toLocaleString()}. Bidding starts ${new Date(startAt).toISOString().slice(0, 16).replace('T', ' ')} UTC.`,
  });
  return auction;
}

/** Make sure the first auction is announced (used at world creation). */
export function ensureFirstAuction(world: WorldState): void {
  if (!world.settings.auctionsEnabled) return;
  if (world.auctions.some((a) => a.status !== 'ended')) return;
  scheduleAuction(world, { startInHours: 48, maxRounds: 8, roundHours: 24 });
}

// ---------------------------------------------------------------------------
// AI bidder valuation
// ---------------------------------------------------------------------------

const STRATEGY_MULT: Record<string, number> = {
  coverage: 1.0, capacity: 1.18, budget: 0.72, premium: 1.28, challenger: 1.08,
};

/** Maximum price an AI operator is willing to pay for a lot (EUR). */
export function aiLotValuation(world: WorldState, op: Operator, lot: AuctionLot, auction?: Auction): number {
  const ai = op.ai;
  if (!ai || ai.bankrupt || op.bankrupt) return 0;
  const band = getBand(lot.bandId);
  if (!band) return 0;
  const strat = ai.strategy;
  const held = world.licenses.filter((l) => l.operatorId === op.id && l.tech === lot.tech && (l.expiresAt === null || l.expiresAt > world.date))
    .reduce((s, l) => s + l.bandwidthMHz, 0);
  const totalHeld = world.licenses.filter((l) => l.operatorId === op.id && (l.expiresAt === null || l.expiresAt > world.date))
    .reduce((s, l) => s + l.bandwidthMHz, 0);
  const techFocusIdx = ai.techFocus.indexOf(lot.tech);
  let mult = STRATEGY_MULT[strat] ?? 1;
  // technology priority: strategy focus and core readiness
  if (techFocusIdx === -1) mult *= 0.55;
  else if (techFocusIdx === 0) mult *= 1.2;
  const hasCore = lot.tech === 'lte' ? op.core.epc : lot.tech === 'nr' ? (op.core.epc || op.core.fiveGC) : lot.tech === 'gsm' ? op.core.gsm : op.core.umts;
  if (!hasCore) mult *= 0.6;
  // low-band lots are more valuable for coverage-focused operators
  const lowBand = band.dlHighMHz !== undefined && band.dlHighMHz < 1000;
  if (lowBand && (strat === 'coverage' || strat === 'budget' || strat === 'challenger')) mult *= 1.35;
  if (!lowBand && (strat === 'capacity' || strat === 'premium')) mult *= 1.2;
  // Frontier / non-standard bands: mmWave and 60 GHz attract capacity/premium bidders,
  // coverage and budget bidders stay cautious. Rare low/mid frontier bands get a small premium.
  if (lot.frontier) {
    const highFreq = (band.dlLowMHz ?? band.ulLowMHz ?? 0) >= 6000;
    if (highFreq) mult *= (strat === 'capacity' || strat === 'premium') ? 1.35 : 0.55;
    else mult *= 1.1;
  }
  // need: lacking spectrum, or below capacity target
  const capacityTarget = strat === 'capacity' || strat === 'premium' ? 60 : strat === 'budget' ? 20 : 40;
  if (held < capacityTarget * 0.5) mult *= 1.3;
  else if (held > capacityTarget * 1.5) mult *= 0.85;
  if (totalHeld < 20) mult *= 1.3;
  // spectrum scarcity: few remaining pool MHz on this band
  const poolLeft = world.pool.filter((p) => p.bandId === lot.bandId).reduce((s, p) => s + p.availableMHz, 0);
  if (poolLeft < 10) mult *= 1.1;
  // simultaneous multi-round: budget-conscious operators become cautious late in the auction
  void techFocusIdx;
  const valuation = lot.reservePrice * mult * (0.9 + ai.aggression * 0.3);
  // affordability: cash buffer + unused credit line, minus bids already leading in this auction
  const credit = Math.max(0, ai.creditLimit - ai.debt);
  const exposure = auction
    ? auction.lots.filter((l) => l.leaderId === op.id && l.id !== lot.id).reduce((s, l) => s + l.currentBid, 0)
    : 0;
  const spendable = Math.max(0, Math.max(0, op.cash - 6_000_000) * (0.16 + 0.24 * ai.aggression) + credit * 0.3 * ai.aggression - exposure);
  return Math.max(0, Math.min(valuation, spendable));
}

function aiWantsLot(world: WorldState, op: Operator, lot: AuctionLot, auction: Auction): boolean {
  const ai = op.ai;
  if (!ai) return false;
  const band = getBand(lot.bandId);
  if (!band) return false;
  if ((lot.tech === 'gsm' || lot.tech === 'umts') && ai.strategy !== 'budget' && ai.strategy !== 'capacity') return false;
  if (lot.tech === 'nr' && !op.core.epc && !op.core.fiveGC && ai.strategy === 'budget') return false;
  // never bid against itself
  if (lot.leaderId === op.id) return false;
  // do not buy unlimited spectrum
  const heldTech = world.licenses.filter((l) => l.operatorId === op.id && l.tech === lot.tech).reduce((s, l) => s + l.bandwidthMHz, 0);
  const maxTech = ai.strategy === 'capacity' || ai.strategy === 'premium' ? 100 : ai.strategy === 'budget' ? 30 : 60;
  if (heldTech + lot.bandwidthMHz > maxTech) return false;
  void auction;
  return true;
}

function roundBid(world: WorldState, auction: Auction, lot: AuctionLot, op: Operator): number | null {
  if (!aiWantsLot(world, op, lot, auction)) return null;
  const valuation = aiLotValuation(world, op, lot, auction);
  const next = minNextBid(lot);
  if (valuation < next) return null;
  const rnd = mulberry32(hashString(`${world.id}:${auction.id}:${auction.round}:${lot.id}:${op.id}`));
  // bid close to the minimum, occasionally jump a little
  const jump = 1 + rnd() * (auction.format === 'clock' ? 0.06 : 0.18) * op.ai!.aggression;
  const amount = Math.min(valuation, Math.ceil((next * jump) / 1000) * 1000);
  return Math.max(next, amount);
}

// ---------------------------------------------------------------------------
// Round processing & finalisation
// ---------------------------------------------------------------------------

function auctionBidders(world: WorldState): Operator[] {
  return world.operators.filter((op) => op.type === 'mno' && op.ai && !op.ai.bankrupt && !op.bankrupt);
}

function finalizeAuction(world: WorldState, auction: Auction): void {
  if (auction.status === 'ended') return;
  const results: string[] = [];
  for (const lot of auction.lots) {
    if (lot.status !== 'open') continue;
    const band = getBand(lot.bandId);
    if (lot.leaderId && lot.currentBid > 0 && band) {
      const winner = getOperator(world, lot.leaderId);
      if (!winner) { lot.status = 'unsold'; continue; }
      if (winner.cash < lot.currentBid && !(winner.isPlayer && world.settings.creativeMode)) {
        // winner cannot pay: lot stays unsold and returns to the pool
        lot.status = 'unsold';
        results.push(`${band.name} ${lot.bandwidthMHz} MHz: ${winner.shortName} could not pay — unsold`);
        continue;
      }
      const expiresAt = world.date + lot.durationYears * 365.25 * DAY_MS;
      winner.cash -= lot.currentBid;
      makeLicense(
        world, winner.id, lot.bandId, lot.tech, lot.bandwidthMHz, lot.currentBid, false,
        `${auction.title} (auction ${auction.id}, round ${auction.round})`, expiresAt,
      );
      lot.status = 'sold';
      results.push(`${band.name} ${lot.bandwidthMHz} MHz → ${winner.shortName} for €${lot.currentBid.toLocaleString()}`);
      world.events.unshift({
        id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Auctions', operatorId: winner.id,
        message: `Auction winner: ${winner.name} won ${lot.bandwidthMHz} MHz ${band.name} for €${lot.currentBid.toLocaleString()}`,
      });
    } else {
      lot.status = 'unsold';
    }
    if (lot.status === 'unsold') {
      // return bandwidth to the pool
      const entry = world.pool.find((p) => p.bandId === lot.bandId);
      if (entry) entry.availableMHz = Math.round((entry.availableMHz + lot.bandwidthMHz) * 100) / 100;
    }
  }
  auction.status = 'ended';
  auction.endedAt = world.date;
  const total = auction.lots.filter((l) => l.status === 'sold').reduce((s, l) => s + l.currentBid, 0);
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Auctions',
    message: `${auction.title} ended after ${auction.round} round(s). Total licence fees €${total.toLocaleString()}: ${results.join('; ') || 'no lots sold'}`,
  });
}

function runRound(world: WorldState, auction: Auction): void {
  // bidders act in deterministic but shuffled order per round
  const bidders = auctionBidders(world);
  const order = bidders.map((op) => ({ op, r: mulberry32(hashString(`${auction.id}:${auction.round}:order:${op.id}`))() }))
    .sort((a, b) => a.r - b.r).map((x) => x.op);
  for (const lot of auction.lots) {
    if (lot.status !== 'open') continue;
    // In a clock auction every lot with a standing leader rises; a simultaneous auction only rises when challenged.
    for (const op of order) {
      const before = minNextBid(lot);
      const amount = roundBid(world, auction, lot, op);
      if (amount === null) continue;
      // no need to rebid if the operator is already the leader
      if (lot.leaderId === op.id) continue;
      // avoid pointless one-step counter-bids from the same operator more than once per round
      if (lot.bids.some((b) => b.round === auction.round && b.operatorId === op.id)) continue;
      void before;
      const bid: AuctionBid = { round: auction.round, operatorId: op.id, amount, time: world.date };
      lot.bids.push(bid);
      if (lot.bids.length > 80) lot.bids.splice(0, lot.bids.length - 80);
      lot.currentBid = amount;
      lot.leaderId = op.id;
    }
  }
}

function advanceRunningAuction(world: WorldState, auction: Auction): void {
  let guard = 0;
  while (auction.status === 'running' && world.date >= auction.roundEndsAt && guard++ < 64) {
    // finish the current round: AI bids for round number `round`
    const bidsBefore = auction.lots.reduce((s, l) => s + l.bids.length, 0);
    runRound(world, auction);
    const newBids = auction.lots.reduce((s, l) => s + l.bids.length, 0) - bidsBefore;
    const idleEnd = auction.format === 'simultaneous' && auction.round >= 2 && newBids === 0;
    const clockEnd = auction.format === 'clock' && auction.round >= 3 && newBids === 0;
    if (auction.round >= auction.maxRounds || idleEnd || clockEnd) {
      finalizeAuction(world, auction);
      return;
    }
    auction.round++;
    auction.roundEndsAt += auction.roundHours * HOUR_MS;
  }
}

/** Advance auction lifecycle. Call from the daily simulation tick (and after loading). */
export function processAuctions(world: WorldState): void {
  if (!world.settings.auctionsEnabled) return;
  ensureFirstAuction(world);
  for (const auction of world.auctions) {
    if (auction.countryCode !== world.countryCode) continue;
    if (auction.status === 'upcoming' && world.date >= auction.startAt) {
      auction.status = 'running';
      auction.round = 1;
      auction.roundEndsAt = auction.startAt + auction.roundHours * HOUR_MS;
      const bidders = auctionBidders(world).filter((op) => op.ai?.enabled !== false);
      auction.participants = bidders.map((op) => op.id);
      world.events.unshift({
        id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Auctions',
        message: `${auction.title} started: ${auction.lots.length} lot(s), ${auction.maxRounds} rounds of ${auction.roundHours} h. Registered bidders: ${bidders.map((b) => b.shortName).join(', ') || 'none'}.`,
      });
    }
    if (auction.status === 'running') advanceRunningAuction(world, auction);
  }
  // automatic scheduling of the next auction
  const active = world.auctions.some((a) => a.countryCode === world.countryCode && a.status !== 'ended');
  if (!active) {
    const ended = world.auctions.filter((a) => a.status === 'ended' && a.endedAt !== undefined);
    const lastEnd = ended.reduce((m, a) => Math.max(m, a.endedAt ?? 0), 0);
    const poolLeft = world.pool.filter((p) => p.availableMHz > 0.01).reduce((s, p) => s + p.availableMHz, 0);
    if (lastEnd > 0 && world.date - lastEnd >= 14 * DAY_MS && poolLeft > 10) {
      scheduleAuction(world, { startInHours: 72, maxRounds: 8, roundHours: 24 });
    }
  }
}

// ---------------------------------------------------------------------------
// Player / programmatic bids
// ---------------------------------------------------------------------------

export interface BidResult {
  ok: boolean;
  error?: string;
  message: string;
  amount?: number;
}

/** Place a bid for an operator on an open lot (player or AI operator). */
export function placeBid(world: WorldState, operatorId: string, auctionId: string, lotId: string, amountInput?: number): BidResult {
  const op = getOperator(world, operatorId);
  const auction = world.auctions.find((a) => a.id === auctionId);
  if (!op || !auction) return { ok: false, error: 'Auction or operator not found', message: 'Not found' };
  if (op.type !== 'mno') return { ok: false, error: 'Only MNOs can bid for spectrum licenses', message: 'Not allowed' };
  if (auction.status !== 'running') {
    return { ok: false, error: auction.status === 'upcoming' ? `Auction starts ${new Date(auction.startAt).toISOString().slice(0, 16).replace('T', ' ')} UTC` : 'Auction has ended', message: 'Auction not running' };
  }
  const lot = auction.lots.find((l) => l.id === lotId);
  if (!lot) return { ok: false, error: 'Lot not found', message: 'Not found' };
  if (lot.status !== 'open') return { ok: false, error: 'Lot is not open', message: 'Lot closed' };
  if (lot.leaderId === operatorId) return { ok: false, error: 'You are already the highest bidder for this lot', message: 'Already leading' };
  const minNext = minNextBid(lot);
  const amount = amountInput === undefined ? minNext : Math.ceil(amountInput);
  if (!(amount >= minNext)) {
    return { ok: false, error: `Bid must be at least €${minNext.toLocaleString()}`, message: 'Bid too low' };
  }
  if (!(op.isPlayer && world.settings.creativeMode)) {
    // funds must cover the bid; existing exposure in other lots of the same auction is counted
    const exposure = auction.lots
      .filter((l) => l.leaderId === operatorId && l.id !== lotId)
      .reduce((s, l) => s + l.currentBid, 0);
    const credit = op.ai ? Math.max(0, op.ai.creditLimit - op.ai.debt) * 0.5 : 0;
    if (op.cash + credit < amount + exposure) {
      return { ok: false, error: `Not enough funds: bid €${amount.toLocaleString()} plus other leading bids €${exposure.toLocaleString()} exceeds available funds (cash €${Math.round(op.cash).toLocaleString()})`, message: 'Insufficient funds' };
    }
  }
  lot.bids.push({ round: auction.round, operatorId, amount, time: world.date });
  if (lot.bids.length > 80) lot.bids.splice(0, lot.bids.length - 80);
  lot.currentBid = amount;
  lot.leaderId = operatorId;
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Auctions', operatorId,
    message: `${op.name} bid €${amount.toLocaleString()} for ${lot.bandwidthMHz} MHz ${getBand(lot.bandId)?.name ?? lot.bandId} (round ${auction.round})`,
  });
  return { ok: true, message: `Bid placed: €${amount.toLocaleString()}`, amount };
}

/** License summary helper for the map layer & panels. */
export function licensesOfOperator(world: WorldState, operatorId: string) {
  return world.licenses.filter((l) => l.operatorId === operatorId && (l.expiresAt === null || l.expiresAt > world.date));
}

/** Total bandwidth held by an operator across all active licenses. */
export function totalBandwidth(world: WorldState, operatorId: string): number {
  return licensesOfOperator(world, operatorId).reduce((s, l) => s + l.bandwidthMHz, 0);
}

export type { AuctionFormat, Tech };
export { clamp, defaultCenterFreq };

// ---------------------------------------------------------------------------
// Secondary market: sale of a license to another operator
// ---------------------------------------------------------------------------

/** Estimated cash offer (EUR) another operator would make for this license. */
export function licenseMarketValue(world: WorldState, license: SpectrumLicense): number {
  if (license.experimental) return 0;
  const entry = world.pool.find((p) => p.bandId === license.bandId);
  const ref = entry ? entry.pricePerMHz * license.bandwidthMHz * 0.7 : license.acquisitionCost * 0.6;
  return Math.max(Math.round(license.acquisitionCost * 0.4), Math.round(ref));
}

export interface LicenseSaleResult {
  ok: boolean;
  error?: string;
  message: string;
  price?: number;
  buyerName?: string;
  cellsOnBand?: number;
}

/**
 * Sell one active license on the secondary market. The buyer is the AI MNO that
 * makes the highest offer it can fund (cash + half of unused credit line, capped at
 * 35% of its available funds). Sale price is bounded by the reference market value.
 * Deployed cells that relied on the license keep existing but stop transmitting
 * until another matching license is held.
 */
export function sellLicense(world: WorldState, sellerId: string, licenseId: string): LicenseSaleResult {
  const seller = world.operators.find((o) => o.id === sellerId);
  const lic = world.licenses.find((l) => l.id === licenseId && l.operatorId === sellerId);
  if (!seller) return { ok: false, error: 'Operator not found', message: 'Operator not found' };
  if (!lic) return { ok: false, error: 'License not found or not owned by you', message: 'License not found' };
  if (lic.expiresAt !== null && lic.expiresAt <= world.date) return { ok: false, error: 'Expired licenses cannot be sold', message: 'License expired' };
  if (lic.experimental) return { ok: false, error: 'Experimental sandbox licenses are non-transferable', message: 'Not transferable' };
  if (seller.type === 'infra') return { ok: false, error: 'Infrastructure providers do not hold spectrum licenses', message: 'Not allowed' };

  const value = licenseMarketValue(world, lic);
  const buyers = world.operators
    .filter((o) => o.id !== sellerId && o.type === 'mno' && !o.bankrupt && !(o.ai?.bankrupt) && o.cash > 0)
    .map((o) => {
      const credit = o.ai ? Math.max(0, o.ai.creditLimit - o.ai.debt) * 0.5 : 0;
      const funds = o.cash + credit;
      // Operators holding little of this technology pay a slight premium.
      const heldSameMHz = world.licenses
        .filter((l) => l.operatorId === o.id && l.tech === lic.tech && (l.expiresAt === null || l.expiresAt > world.date))
        .reduce((s, l) => s + l.bandwidthMHz, 0);
      const want = heldSameMHz < 20 ? 1.0 : 0.8;
      const bid = Math.min(Math.round(value * 0.85 * want), Math.floor(funds * 0.35));
      return { o, bid };
    })
    .filter((b) => b.bid > 0 && b.bid >= Math.round(value * 0.35))
    .sort((a, b) => b.bid - a.bid);

  if (buyers.length === 0) {
    return { ok: false, error: 'No other operator can fund a bid for this license now', message: 'No buyer' };
  }
  const buyer = buyers[0].o;
  const price = buyers[0].bid;
  const bandName = getBand(lic.bandId)?.name ?? lic.bandId;
  const cellsOnBand = world.cells.filter((c) => c.operatorId === sellerId && c.bandId === lic.bandId && c.active).length;

  buyer.cash -= price;
  seller.cash += price;
  world.licenses = world.licenses.filter((l) => l.id !== lic.id);
  makeLicense(world, buyer.id, lic.bandId, lic.tech, lic.bandwidthMHz, price, false, `Secondary market purchase from ${seller.name}`, lic.expiresAt);
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Auctions', operatorId: sellerId,
    message: `${seller.name} sold ${lic.bandwidthMHz} MHz of ${bandName} to ${buyer.name} for €${price.toLocaleString()} on the secondary market.` +
      (cellsOnBand > 0 ? ` ${cellsOnBand} active cell(s) on this band need another matching license to keep transmitting.` : ''),
  });
  return {
    ok: true, price, buyerName: buyer.name, cellsOnBand,
    message: `Sold ${lic.bandwidthMHz} MHz ${bandName} to ${buyer.shortName} for €${price.toLocaleString()}`,
  };
}
