// Spectrum license helpers: frequency compatibility, pool purchase, experimental licenses.
//
// A standardized band (data/bands.ts) is not a license. Licenses are created here from:
//  - country auction pools (exclusive, reduced when bought),
//  - reference incumbent data (simulation entities),
//  - sandbox experimental grants.
// Licenses are technology-neutral in the sense that a license whose downlink range covers
// a candidate channel can be used to deploy any standardized band whose channel fits in
// that range (reflects real refarming of 900/1800/2100 MHz spectrum across technologies).

import { getBand, defaultCenterFreq, isPrimaryCapable, type Band } from '../data/bands';
import type { SpectrumLicense, Tech, WorldState } from './types';
import { getOperator } from './core';

export interface AcquireResult {
  ok: boolean;
  cost: number;
  error?: string;
  license?: SpectrumLicense;
  message: string;
}

/** True if the license has enough usable bandwidth and covers the band's channel. */
export function licenseCovers(license: SpectrumLicense, band: Band, bandwidthMHz: number): boolean {
  if (license.bandId === band.id) return license.bandwidthMHz + 0.001 >= bandwidthMHz;
  // technology-neutral check: requested DL channel fully inside the licensed DL range
  const c = defaultCenterFreq(band, bandwidthMHz).dl;
  const lo = c - bandwidthMHz / 2;
  const hi = c + bandwidthMHz / 2;
  return lo >= license.dlLowMHz - 0.01 && hi <= license.dlHighMHz + 0.01;
}

export function licenseActive(world: WorldState, license: SpectrumLicense): boolean {
  return license.expiresAt === null || license.expiresAt > world.date;
}

export function findLicenseFor(world: WorldState, operatorId: string, bandId: string, bandwidthMHz: number): SpectrumLicense | null {
  const band = getBand(bandId);
  if (!band) return null;
  const candidates = world.licenses.filter(
    (l) => l.operatorId === operatorId && licenseActive(world, l) && licenseCovers(l, band, bandwidthMHz),
  );
  if (candidates.length === 0) return null;
  // prefer exact band match, then smallest sufficient bandwidth
  candidates.sort((a, b) => {
    const ea = a.bandId === bandId ? 0 : 1;
    const eb = b.bandId === bandId ? 0 : 1;
    return ea - eb || a.bandwidthMHz - b.bandwidthMHz;
  });
  return candidates[0];
}

export function nextId(world: WorldState, prefix: string): string {
  world.nextId = (world.nextId || 1) + 1;
  return `${prefix}-${world.nextId}`;
}

export function makeLicense(
  world: WorldState, operatorId: string, bandId: string, tech: Tech, bandwidthMHz: number,
  cost: number, experimental: boolean, source: string, expiresAt: number | null,
): SpectrumLicense | null {
  const band = getBand(bandId);
  if (!band) return null;
  const c = defaultCenterFreq(band, bandwidthMHz);
  const half = bandwidthMHz / 2;
  const dlLow = c.dl - half;
  const dlHigh = c.dl + half;
  let ulLow: number | undefined;
  let ulHigh: number | undefined;
  if (band.duplex === 'FDD') {
    ulLow = c.ul - half;
    ulHigh = c.ul + half;
  } else if (band.duplex === 'SUL' || band.duplex === 'TDD') {
    ulLow = c.ul - half;
    ulHigh = c.ul + half;
  }
  const lic: SpectrumLicense = {
    id: nextId(world, 'lic'),
    countryCode: world.countryCode,
    operatorId,
    bandId,
    tech,
    bandwidthMHz,
    dlLowMHz: dlLow,
    dlHighMHz: dlHigh,
    ulLowMHz: ulLow,
    ulHighMHz: ulHigh,
    region: '',
    acquiredAt: world.date,
    expiresAt,
    acquisitionCost: cost,
    experimental,
    source,
  };
  world.licenses.push(lic);
  return lic;
}

export function buyFromPool(world: WorldState, operatorId: string, poolId: string, bandwidthMHz: number): AcquireResult {
  const op = getOperator(world, operatorId);
  const entry = world.pool.find((p) => p.id === poolId);
  if (!op || !entry) return { ok: false, cost: 0, error: 'Pool entry not found', message: 'Pool entry not found' };
  if (op.type === 'infra') return { ok: false, cost: 0, error: 'Infrastructure providers do not hold mobile spectrum licenses', message: 'Not allowed' };
  const band = getBand(entry.bandId);
  if (!band) return { ok: false, cost: 0, error: 'Unknown band', message: 'Unknown band' };
  if (bandbandwidthInvalid(band, bandwidthMHz)) {
    return { ok: false, cost: 0, error: `Band ${band.name} does not define a ${bandwidthMHz} MHz channel`, message: 'Invalid bandwidth' };
  }
  if (bandwidthMHz > entry.availableMHz + 0.001) {
    return { ok: false, cost: 0, error: `Only ${entry.availableMHz} MHz left in this pool`, message: 'Not enough spectrum available' };
  }
  const cost = Math.round(entry.pricePerMHz * bandwidthMHz);
  const pays = !(op.isPlayer && world.settings.creativeMode);
  if (pays && op.cash < cost) {
    return { ok: false, cost, error: `Not enough funds: need ${cost.toLocaleString()} EUR`, message: 'Insufficient funds' };
  }
  const lic = makeLicense(world, operatorId, entry.bandId, entry.tech, bandwidthMHz, cost, false, `Auction pool (${entry.source}, as of ${entry.asOf})`, world.date + 20 * 365.25 * 86400000);
  if (!lic) return { ok: false, cost: 0, error: 'Could not create license', message: 'Error' };
  entry.availableMHz = Math.round((entry.availableMHz - bandwidthMHz) * 100) / 100;
  if (pays) op.cash -= cost;
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Spectrum', operatorId,
    message: `${op.name} acquired ${bandwidthMHz} MHz of ${band.name} from the auction pool for €${cost.toLocaleString()}`,
  });
  return { ok: true, cost, license: lic, message: `Acquired ${bandwidthMHz} MHz of ${band.name}` };
}

function bandbandwidthInvalid(band: Band, bw: number): boolean {
  return !band.channelBandwidthsMHz.some((x) => Math.abs(x - bw) < 0.01);
}

/** Grant an experimental sandbox license for any standardized band (no exclusivity). */
export function grantExperimentalLicense(world: WorldState, operatorId: string, bandId: string, bandwidthMHz: number): AcquireResult {
  const band = getBand(bandId);
  const op = getOperator(world, operatorId);
  if (!band || !op) return { ok: false, cost: 0, error: 'Unknown band or operator', message: 'Error' };
  if (bandbandwidthInvalid(band, bandwidthMHz)) {
    return { ok: false, cost: 0, error: `${band.name} does not define a ${bandwidthMHz} MHz channel (allowed: ${band.channelBandwidthsMHz.join(', ')} MHz)`, message: 'Invalid bandwidth' };
  }
  if (op.type === 'infra') return { ok: false, cost: 0, error: 'Infrastructure providers do not hold mobile spectrum licenses', message: 'Not allowed' };
  const lic = makeLicense(world, operatorId, bandId, band.tech, bandwidthMHz, 0, true, 'Experimental sandbox license (non-exclusive; may overlap other assignments)', null);
  if (!lic) return { ok: false, cost: 0, error: 'Could not create license', message: 'Error' };
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Spectrum', operatorId,
    message: `${op.name} received experimental sandbox license: ${bandwidthMHz} MHz ${band.name}`,
  });
  return { ok: true, cost: 0, license: lic, message: `Experimental license granted: ${bandwidthMHz} MHz ${band.name}` };
}

export function sellPoolBandwidthOptions(world: WorldState, poolId: string): number[] {
  const entry = world.pool.find((p) => p.id === poolId);
  if (!entry) return [];
  const band = getBand(entry.bandId);
  if (!band) return [];
  return band.channelBandwidthsMHz.filter((bw) => bw <= entry.availableMHz + 0.001 && isPrimaryCapable(band));
}

/** Total bandwidth an operator holds on a band for display. */
export function ownedBandwidth(world: WorldState, operatorId: string, bandId: string): number {
  return world.licenses
    .filter((l) => l.operatorId === operatorId && l.bandId === bandId && licenseActive(world, l))
    .reduce((s, l) => s + l.bandwidthMHz, 0);
}
