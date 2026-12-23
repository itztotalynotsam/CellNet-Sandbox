// Simplified core-network service model.
// This is a gameplay simulation of service availability, not deployable telecom software.
//
//  2G: circuit-switched voice + GPRS/EDGE packet data
//  3G: CS voice + HSPA packet data
//  4G: EPC (MME / SGW / PGW conceptual), VoLTE when IMS is deployed, CS fallback otherwise
//  5G NSA: NR radio anchored on LTE (requires EPC + capable LTE anchor)
//  5G SA: 5G Core (AMF / SMF / UPF conceptual), VoNR with IMS, otherwise EPS fallback to 4G

import type { CellTech, Operator, WorldState, CoreConfig } from './types';

export interface ServiceQuery {
  tech: CellTech;
  nrMode?: 'nsa' | 'sa';
  /** service is carried over the subscriber operator's own RAN or a partner RAN */
  accessType: 'own' | 'moran' | 'mocn' | 'roaming' | 'mvno';
  hostId: string;
  deviceSupportsVoNr: boolean;
  /** other usable radio accesses at this point (for fallback voice) */
  usableGsm: boolean;
  usableUmts: boolean;
  usableLte: boolean;
}

export interface ServiceResult {
  voice: string;
  services: string[];
  notes: string[];
}

export interface CoreAccess {
  ownCore: CoreConfig;
  ranCore: CoreConfig;      // core that terminates the serving RAN
  effective: CoreConfig;    // capabilities relevant to the subscriber
  usingHostCore: boolean;
}

export function getOperator(world: WorldState, id: string): Operator | undefined {
  return world.operators.find((o) => o.id === id);
}

const EMPTY_CORE: CoreConfig = { gsm: false, umts: false, epc: false, fiveGC: false, ims: false };

/** Resolve which core functions are available to a subscriber operator on a given access. */
export function resolveCore(world: WorldState, subscriberOpId: string, accessType: ServiceQuery['accessType'], hostId: string): CoreAccess {
  const sub = getOperator(world, subscriberOpId);
  const host = getOperator(world, hostId);
  const ownCore = sub?.core ?? EMPTY_CORE;
  const hostCore = host?.core ?? EMPTY_CORE;
  if (accessType === 'own' || subscriberOpId === hostId) {
    return { ownCore, ranCore: ownCore, effective: ownCore, usingHostCore: false };
  }
  if (sub?.type === 'mvno' && sub.mvnoModel === 'light') {
    // Light reseller: uses the host core for everything.
    return { ownCore, ranCore: hostCore, effective: hostCore, usingHostCore: true };
  }
  // MOCN / roaming / full-MVNO / MORAN: host terminates the RAN, subscriber operator keeps its own core;
  // service capabilities are the intersection of both (plus host IMS if tenant has none and roaming-agreed).
  const effective: CoreConfig = {
    gsm: (accessType === 'moran' ? ownCore.gsm : ownCore.gsm || hostCore.gsm) && hostCore.gsm,
    umts: (accessType === 'moran' ? ownCore.umts : ownCore.umts || hostCore.umts) && hostCore.umts,
    epc: (accessType === 'moran' ? ownCore.epc : ownCore.epc || hostCore.epc) && hostCore.epc,
    fiveGC: ownCore.fiveGC && hostCore.fiveGC,
    ims: ownCore.ims || hostCore.ims,
  };
  return { ownCore, ranCore: hostCore, effective, usingHostCore: true };
}

/** True if the operator is allowed to use a radio technology (own core or host core for light MVNO). */
export function coreSupportsTech(world: WorldState, operatorId: string, tech: CellTech, nrMode?: 'nsa' | 'sa', accessType?: ServiceQuery['accessType'], hostId?: string): boolean {
  const op = getOperator(world, operatorId);
  if (!op) return false;
  const core = accessType && hostId ? resolveCore(world, operatorId, accessType, hostId).effective : op.core;
  switch (tech) {
    case 'gsm': return core.gsm;
    case 'umts': return core.umts;
    case 'lte': return core.epc;
    case 'nr': return nrMode === 'sa' ? core.fiveGC : core.epc;
  }
}

export function describeServices(world: WorldState, subscriberOpId: string, hostId: string, q: ServiceQuery): ServiceResult {
  const access = resolveCore(world, subscriberOpId, q.accessType, hostId);
  const core = access.effective;
  const services: string[] = [];
  const notes: string[] = [];
  let voice = 'No voice service';

  if (q.accessType !== 'own') {
    const host = getOperator(world, hostId);
    notes.push(`Radio access provided by ${host?.name ?? hostId} (${q.accessType.toUpperCase()})`);
  }

  if (q.tech === 'gsm') {
    services.push('Data (GPRS/EDGE)');
    if (core.gsm) {
      services.push('CS voice');
      services.push('SMS');
      voice = '2G circuit-switched voice';
    }
  } else if (q.tech === 'umts') {
    services.push('Data (UMTS/HSPA)');
    if (core.umts || core.gsm) {
      services.push('CS voice');
      services.push('SMS');
      voice = '3G circuit-switched voice';
    }
  } else if (q.tech === 'lte') {
    services.push('Data (LTE / LTE-A Pro)');
    if (core.ims && core.epc) {
      services.push('VoLTE');
      services.push('SMS over IMS');
      voice = 'VoLTE (IMS)';
    } else if (q.usableGsm || q.usableUmts) {
      services.push('CS fallback');
      voice = q.usableUmts ? 'CS fallback to 3G' : 'CS fallback to 2G';
      notes.push('IMS not deployed for this access: voice uses circuit-switched fallback');
    } else {
      notes.push('No IMS and no 2G/3G fallback coverage: voice unavailable (data only)');
    }
  } else if (q.tech === 'nr') {
    if (q.nrMode === 'sa') {
      if (core.fiveGC) {
        services.push('Data (5G NR SA)');
        services.push('PDU session');
        if (core.ims && q.deviceSupportsVoNr) {
          services.push('VoNR');
          voice = 'VoNR (IMS, 5G SA)';
        } else if (q.usableLte) {
          voice = 'EPS fallback to VoLTE/LTE';
          notes.push('VoNR not available: voice uses EPS fallback to 4G');
        } else if (q.usableGsm || q.usableUmts) {
          voice = q.usableUmts ? 'CS fallback to 3G' : 'CS fallback to 2G';
        } else {
          voice = 'Data only (no voice fallback)';
        }
      } else {
        notes.push('5G SA requires a deployed 5G Core (AMF/SMF/UPF)');
      }
    } else {
      // NSA
      if (core.epc) {
        services.push('Data (5G NR NSA)');
        if (core.ims && q.deviceSupportsVoNr) {
          services.push('VoLTE (LTE anchor)');
          voice = 'VoLTE over LTE anchor';
        } else if (q.usableLte) {
          voice = 'LTE voice (anchor)';
        } else {
          voice = 'Data only';
        }
        notes.push('5G NSA uses an LTE anchor cell and the 4G EPC');
      } else {
        notes.push('5G NSA requires the 4G EPC and an active LTE anchor cell');
      }
    }
  }
  return { voice, services, notes };
}

export function coreSummary(core: CoreConfig): string {
  const parts: string[] = [];
  if (core.gsm) parts.push('2G CS/PS');
  if (core.umts) parts.push('3G');
  if (core.epc) parts.push('4G EPC');
  if (core.fiveGC) parts.push('5G Core');
  if (core.ims) parts.push('IMS');
  return parts.length ? parts.join(' · ') : 'No core functions';
}
