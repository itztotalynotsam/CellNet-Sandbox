// Network sharing and operator agreements: passive sharing, MORAN, MOCN, national roaming
// and MVNO wholesale. Agreements have real economic and access consequences; see
// radio.ts (access selection) and engine.ts (wholesale / lease payments).

import { getBand, defaultCenterFreq } from '../data/bands';
import type { Agreement, AgreementType, CellTech, Operator, Site, WorldState } from './types';
import { getOperator } from './core';
import { nextId } from './spectrum';
import {
  SITE_LEASE_MONTH, antennaDefaults, backhaulCost, backhaulLatency, refreshSiteStatuses,
} from './construction';
import { haversineKm } from './geo';

export interface NewAgreementInput {
  type: AgreementType;
  hostId: string;
  tenantId: string;
  siteIds?: string[];
  technologies?: CellTech[];
  wholesalePerGb?: number;
  fixedMonthly?: number;
  perSubMonthly?: number;
  dataAllowanceGb?: number;
  durationMonths?: number;
}

export interface AgreementResult {
  ok: boolean;
  error?: string;
  agreement?: Agreement;
  message: string;
}

export const AGREEMENT_LABELS: Record<AgreementType, string> = {
  passive: 'Passive infrastructure sharing',
  moran: 'MORAN (shared RAN, own spectrum)',
  mocn: 'MOCN (shared RAN + spectrum)',
  roaming: 'National roaming',
  mvno_wholesale: 'MVNO wholesale access',
  fixed_wholesale: 'Fixed broadband wholesale',
};

function sharedSites(world: WorldState, hostId: string, siteIds: string[]): Site[] {
  const hostSites = world.sites.filter((s) => s.ownerId === hostId);
  if (siteIds.length === 0) return hostSites;
  return hostSites.filter((s) => siteIds.includes(s.id));
}

/** Add a simple LTE cell for a reference MNO tenant on a passively shared site (simulation helper). */
function addTenantLteCell(world: WorldState, tenant: Operator, host: Operator, site: Site): void {
  const lic = world.licenses
    .filter((l) => l.operatorId === tenant.id && l.tech === 'lte' && (l.expiresAt === null || l.expiresAt > world.date))
    .sort((a, b) => b.bandwidthMHz - a.bandwidthMHz)[0];
  if (!lic) return;
  const band = getBand(lic.bandId);
  if (!band) return;
  const allowed = band.channelBandwidthsMHz.filter((x) => x <= Math.min(20, lic.bandwidthMHz) + 0.001);
  const bw = allowed.length ? Math.max(...allowed) : 0;
  if (!(bw > 0)) return;
  const d = antennaDefaults('lte', undefined, 'macro3');
  const c = defaultCenterFreq(band, bw);
  world.cells.push({
    id: nextId(world, 'cell'), siteId: site.id, operatorId: tenant.id,
    name: `${tenant.shortName} @ ${site.name} · LTE ${band.id.replace(/^[A-Z]+-/, '')} ${bw}M`,
    tech: 'lte', bandId: lic.bandId, licenseId: lic.id, bandwidthMHz: bw,
    dlCenterMHz: c.dl, ulCenterMHz: c.ul, sectors: d.sectors, azimuthDeg: (d.azimuthDeg + 60) % 360,
    antennaGainDbi: d.antennaGainDbi, beamwidthDeg: d.beamwidthDeg, tiltDeg: d.tiltDeg,
    txPowerDbm: d.txPowerDbm, mimoLayers: d.mimoLayers, massiveMimo: false, active: true,
  });
  // leased fibre backhaul from host to the tenant's core PoP (unless the tenant already has backhaul there)
  const hasBh = world.backhaul.some((l) => l.fromSiteId === site.id && (l.ownerId === tenant.id || l.leasedTo === tenant.id || l.toPopOf === tenant.id));
  if (!hasBh) {
    const dist = haversineKm(site.lat, site.lng, tenant.hq.lat, tenant.hq.lng);
    const cost = backhaulCost('fibre', 1000, dist);
    world.backhaul.push({
      id: nextId(world, 'bh'), type: 'fibre', ownerId: host.id, fromSiteId: site.id, toPopOf: tenant.id,
      capacityMbps: 1000, latencyMs: backhaulLatency('fibre', dist), distanceKm: Math.round(dist * 10) / 10,
      installCost: 0, monthlyCost: cost.monthlyCost, active: true, leasedTo: tenant.id,
    });
  }
}

/**
 * Create and evaluate an agreement. NPC parties apply simple acceptance rules so that
 * "negotiation" has consequences, but the player is free to set the terms.
 */
export function proposeAgreement(world: WorldState, input: NewAgreementInput): AgreementResult {
  const host = getOperator(world, input.hostId);
  const tenant = getOperator(world, input.tenantId);
  if (!host || !tenant) return { ok: false, error: 'Host or tenant not found', message: 'Error' };
  if (host.id === tenant.id) return { ok: false, error: 'Host and tenant must be different operators', message: 'Error' };
  const type = input.type;
  const siteIds = input.siteIds ?? [];
  const technologies = input.technologies && input.technologies.length ? input.technologies : (['gsm', 'umts', 'lte', 'nr'] as CellTech[]);

  if (type === 'passive') {
    if (host.type !== 'mno' && host.type !== 'infra') return { ok: false, error: `${host.shortName} does not own shareable sites`, message: 'Not allowed' };
    if (tenant.type !== 'mno') return { ok: false, error: 'Only MNOs can host radio equipment under passive sharing', message: 'Not allowed' };
    const sites = sharedSites(world, host.id, siteIds);
    if (sites.length === 0) return { ok: false, error: `${host.shortName} has no matching sites to share`, message: 'No sites' };
  } else if (type === 'mvno_wholesale') {
    if (host.type !== 'mno') return { ok: false, error: 'Only an MNO can host an MVNO', message: 'Not allowed' };
    if (tenant.type !== 'mvno') return { ok: false, error: 'MVNO wholesale agreements need an MVNO tenant', message: 'Not allowed' };
    if (!world.cells.some((c) => c.operatorId === host.id)) return { ok: false, error: `${host.shortName} has no radio network to wholesale`, message: 'No network' };
  } else {
    if (host.type !== 'mno') return { ok: false, error: 'The host must be an MNO with a radio network', message: 'Not allowed' };
    if (tenant.type !== 'mno') return { ok: false, error: 'The tenant must be an MNO', message: 'Not allowed' };
    if (!world.cells.some((c) => c.operatorId === host.id)) return { ok: false, error: `${host.shortName} has no radio network`, message: 'No network' };
    if (type === 'moran' && !world.licenses.some((l) => l.operatorId === tenant.id)) {
      return { ok: false, error: 'MORAN needs the tenant to own spectrum (its own carrier on the shared RAN)', message: 'No spectrum' };
    }
  }

  const fixedMonthly = Math.max(0, input.fixedMonthly ?? 0);
  const wholesalePerGb = Math.max(0, input.wholesalePerGb ?? 0.8);
  const perSubMonthly = Math.max(0, input.perSubMonthly ?? 4);
  const durationMonths = Math.max(1, Math.round(input.durationMonths ?? 24));
  const dataAllowanceGb = Math.max(1, input.dataAllowanceGb ?? 30);

  // --- acceptance rules for NPC counterparties ---
  const reject = (why: string): AgreementResult => ({
    ok: false, message: `Offer rejected: ${why}`,
    error: `${host.shortName} / ${tenant.shortName}: ${why}`,
  });
  if (type === 'passive') {
    const sites = sharedSites(world, host.id, siteIds);
    const market = SITE_LEASE_MONTH * sites.length;
    if (host.reference && fixedMonthly < market * 0.7) {
      return reject(`lease fee €${fixedMonthly}/month is below the market rate for ${sites.length} site(s) (≈ €${market}/month)`);
    }
    if (tenant.reference && fixedMonthly > market * 1.6) {
      return reject(`lease fee €${fixedMonthly}/month is far above what ${tenant.shortName} pays today (≈ €${market}/month)`);
    }
  } else if (type === 'moran' || type === 'mocn' || type === 'roaming') {
    if (host.reference && wholesalePerGb < 0.6) return reject('wholesale data rate is too low (minimum ≈ €0.60/GB)');
    if (tenant.reference && wholesalePerGb > 2.5) return reject(`wholesale data rate €${wholesalePerGb}/GB is above ${tenant.shortName}'s acceptance ceiling`);
  } else if (type === 'mvno_wholesale') {
    if (host.reference && (perSubMonthly < 2.5 || wholesalePerGb < 0.4)) {
      return reject('wholesale offer is too low (needs ≥ €2.50 per subscriber/month and ≥ €0.40 per GB)');
    }
  }

  const ag: Agreement = {
    id: nextId(world, 'agr'), type, hostId: host.id, tenantId: tenant.id, siteIds, technologies,
    wholesalePerGb, fixedMonthly, perSubMonthly, dataAllowanceGb, startDate: world.date,
    durationMonths, active: true, status: 'active',
  };
  world.agreements.push(ag);

  if (type === 'passive' && tenant.reference) {
    for (const site of sharedSites(world, host.id, siteIds)) addTenantLteCell(world, tenant, host, site);
  }
  if (type === 'mvno_wholesale' && tenant.isPlayer) {
    tenant.hostOperatorId = host.id;
  }
  refreshSiteStatuses(world);
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Agreements', operatorId: tenant.id,
    message: `${AGREEMENT_LABELS[type]} agreed: ${tenant.shortName} ← ${host.shortName} (${durationMonths} months${type === 'mvno_wholesale' ? `, €${perSubMonthly}/sub + €${wholesalePerGb}/GB` : wholesalePerGb > 0 && type !== 'passive' ? `, €${wholesalePerGb}/GB` : fixedMonthly > 0 ? `, €${fixedMonthly}/month` : ''})`,
  });
  return { ok: true, agreement: ag, message: `Agreement active: ${AGREEMENT_LABELS[type]}` };
}

export function terminateAgreement(world: WorldState, agreementId: string, byOperatorId?: string): { ok: boolean; error?: string } {
  const ag = world.agreements.find((a) => a.id === agreementId);
  if (!ag) return { ok: false, error: 'Agreement not found' };
  if (byOperatorId && ag.hostId !== byOperatorId && ag.tenantId !== byOperatorId) return { ok: false, error: 'Not your agreement' };
  ag.active = false;
  ag.status = 'expired';
  if (ag.type === 'passive') {
    // remove simulated tenant cells from shared sites & their lease links
    if (ag.siteIds.length === 0) {
      world.cells = world.cells.filter((c) => !(c.operatorId === ag.tenantId && world.sites.some((s) => s.id === c.siteId && s.ownerId === ag.hostId) && tenantIsReference(world, ag.tenantId)));
    } else {
      world.cells = world.cells.filter((c) => !(c.operatorId === ag.tenantId && ag.siteIds.includes(c.siteId) && tenantIsReference(world, ag.tenantId)));
    }
  }
  if (ag.type === 'mvno_wholesale') {
    const tenant = getOperator(world, ag.tenantId);
    if (tenant && tenant.hostOperatorId === ag.hostId) tenant.hostOperatorId = undefined;
  }
  refreshSiteStatuses(world);
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'warning', category: 'Agreements',
    message: `Agreement ended: ${AGREEMENT_LABELS[ag.type]} (${getOperator(world, ag.tenantId)?.shortName} ← ${getOperator(world, ag.hostId)?.shortName})`,
  });
  return { ok: true };
}

function tenantIsReference(world: WorldState, tenantId: string): boolean {
  return !!getOperator(world, tenantId)?.reference;
}

export function activeAgreements(world: WorldState): Agreement[] {
  return world.agreements.filter((a) => a.active && a.status === 'active' && a.startDate + a.durationMonths * 30.44 * 86400000 > world.date);
}
