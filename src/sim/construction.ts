// Infrastructure construction: site catalog, antenna presets, backhaul catalog,
// deployment validation and entity creation. All functions mutate the world in place.

import { getBand, defaultCenterFreq, isPrimaryCapable, type Band } from '../data/bands';
import type {
  BackhaulLink, BackhaulType, Cell, CellTech, CompanyType, Site, SiteStatus, SiteType, WorldState,
} from './types';
import { getOperator } from './core';
import { findLicenseFor, nextId } from './spectrum';
import { computeBackhaul } from './radio';
import { haversineKm, clamp } from './geo';
import { sampleElevation, type ElevationGrid } from './elevation';
import { operatorPays } from './finance';

export const MOBILE_PENETRATION = 0.88;
export const POWER_COST_PER_CELL_MONTH = 90;
export const EMPLOYEE_COST_MONTH = 4500;
export const SITE_LEASE_MONTH = 400;

// ---------------------------------------------------------------------------
// Site catalog
// ---------------------------------------------------------------------------

export interface SiteSpec {
  type: SiteType;
  label: string;
  installCost: number;
  monthlyCost: number;
  powerCapacityW: number;
  defaultTowerHeightM: number;
  description: string;
  needsBuilding: boolean;
  allowedCompanyTypes: CompanyType[];
}

export const SITE_SPECS: SiteSpec[] = [
  { type: 'greenfield', label: 'Greenfield tower', installCost: 120000, monthlyCost: 650, powerCapacityW: 4000, defaultTowerHeightM: 30, description: 'New ground-based mast with shelter and power. General purpose macro site.', needsBuilding: false, allowedCompanyTypes: ['mno', 'infra'] },
  { type: 'lattice', label: 'Lattice tower', installCost: 150000, monthlyCost: 800, powerCapacityW: 6000, defaultTowerHeightM: 40, description: 'Self-supporting lattice tower for heavy antenna loads and wide coverage.', needsBuilding: false, allowedCompanyTypes: ['mno', 'infra'] },
  { type: 'monopole', label: 'Monopole', installCost: 90000, monthlyCost: 520, powerCapacityW: 3000, defaultTowerHeightM: 25, description: 'Single-pole mast. Lower cost, smaller load, common in towns.', needsBuilding: false, allowedCompanyTypes: ['mno', 'infra'] },
  { type: 'rooftop', label: 'Rooftop site', installCost: 35000, monthlyCost: 350, powerCapacityW: 1500, defaultTowerHeightM: 4, description: 'Mast and antennas on a building roof. Antenna height = ground + building height + mast height.', needsBuilding: true, allowedCompanyTypes: ['mno', 'infra'] },
  { type: 'smallcell', label: 'Small cell', installCost: 12000, monthlyCost: 120, powerCapacityW: 400, defaultTowerHeightM: 5, description: 'Low-power street-level unit for capacity and small coverage spots (range ~2 km max).', needsBuilding: false, allowedCompanyTypes: ['mno', 'infra'] },
  { type: 'indoor', label: 'Indoor cell', installCost: 6000, monthlyCost: 80, powerCapacityW: 200, defaultTowerHeightM: 3, description: 'Very low power indoor antenna (range ~400 m).', needsBuilding: false, allowedCompanyTypes: ['mno', 'infra'] },
  { type: 'das', label: 'DAS (distributed antenna system)', installCost: 60000, monthlyCost: 260, powerCapacityW: 1000, defaultTowerHeightM: 6, description: 'Simplified distributed antenna system: one logical cell radiating from the site with low power per antenna.', needsBuilding: false, allowedCompanyTypes: ['mno', 'infra'] },
];

export const SITE_SPEC_BY_TYPE: Record<SiteType, SiteSpec> = Object.fromEntries(SITE_SPECS.map((s) => [s.type, s])) as Record<SiteType, SiteSpec>;

// ---------------------------------------------------------------------------
// Antenna presets
// ---------------------------------------------------------------------------

export type AntennaPresetId = 'macro3' | 'omni' | 'smallcell' | 'indoor' | 'highcap';

export interface AntennaPresetSpec {
  id: AntennaPresetId;
  label: string;
  description: string;
}

export const ANTENNA_PRESETS: AntennaPresetSpec[] = [
  { id: 'macro3', label: '3-sector macro (standard)', description: 'Three sectors at 0° / 120° / 240°, 65° beamwidth, 4° downtilt.' },
  { id: 'omni', label: 'Omni / single sector', description: 'One wide sector. Simple and cheap; lower gain.' },
  { id: 'highcap', label: 'High-capacity MIMO', description: 'Narrower high-gain sectors, more MIMO layers (up to 8 for 5G).' },
  { id: 'smallcell', label: 'Small cell', description: 'Low power, omnidirectional, short range.' },
  { id: 'indoor', label: 'Indoor antenna', description: 'Very low power, omnidirectional.' },
];

export interface CellDefaults {
  sectors: number;
  azimuthDeg: number;
  antennaGainDbi: number;
  beamwidthDeg: number;
  tiltDeg: number;
  txPowerDbm: number;
  mimoLayers: number;
  massiveMimo: boolean;
}

export function antennaDefaults(tech: CellTech, nrMode: 'nsa' | 'sa' | undefined, preset: AntennaPresetId): CellDefaults {
  const nr = tech === 'nr';
  switch (preset) {
    case 'macro3':
      if (tech === 'gsm') return { sectors: 3, azimuthDeg: 0, antennaGainDbi: 18, beamwidthDeg: 65, tiltDeg: 4, txPowerDbm: 46, mimoLayers: 1, massiveMimo: false };
      if (tech === 'umts') return { sectors: 3, azimuthDeg: 0, antennaGainDbi: 18, beamwidthDeg: 65, tiltDeg: 4, txPowerDbm: 40, mimoLayers: 2, massiveMimo: false };
      if (tech === 'lte') return { sectors: 3, azimuthDeg: 0, antennaGainDbi: 18, beamwidthDeg: 65, tiltDeg: 4, txPowerDbm: 46, mimoLayers: 2, massiveMimo: false };
      return { sectors: 3, azimuthDeg: 0, antennaGainDbi: 18, beamwidthDeg: 65, tiltDeg: 4, txPowerDbm: 46, mimoLayers: 4, massiveMimo: false };
    case 'omni':
      if (tech === 'gsm') return { sectors: 1, azimuthDeg: 0, antennaGainDbi: 12, beamwidthDeg: 360, tiltDeg: 0, txPowerDbm: 43, mimoLayers: 1, massiveMimo: false };
      if (tech === 'umts') return { sectors: 1, azimuthDeg: 0, antennaGainDbi: 12, beamwidthDeg: 360, tiltDeg: 0, txPowerDbm: 37, mimoLayers: 1, massiveMimo: false };
      if (tech === 'lte') return { sectors: 1, azimuthDeg: 0, antennaGainDbi: 12, beamwidthDeg: 360, tiltDeg: 0, txPowerDbm: 42, mimoLayers: 2, massiveMimo: false };
      return { sectors: 1, azimuthDeg: 0, antennaGainDbi: 13, beamwidthDeg: 360, tiltDeg: 0, txPowerDbm: 43, mimoLayers: 2, massiveMimo: false };
    case 'highcap':
      if (tech === 'gsm') return { sectors: 3, azimuthDeg: 0, antennaGainDbi: 18, beamwidthDeg: 65, tiltDeg: 4, txPowerDbm: 46, mimoLayers: 1, massiveMimo: false };
      if (tech === 'umts') return { sectors: 3, azimuthDeg: 0, antennaGainDbi: 18, beamwidthDeg: 65, tiltDeg: 4, txPowerDbm: 40, mimoLayers: 2, massiveMimo: false };
      if (tech === 'lte') return { sectors: 3, azimuthDeg: 0, antennaGainDbi: 18, beamwidthDeg: 65, tiltDeg: 4, txPowerDbm: 46, mimoLayers: 4, massiveMimo: false };
      return { sectors: 3, azimuthDeg: 0, antennaGainDbi: 18, beamwidthDeg: 55, tiltDeg: 4, txPowerDbm: 46, mimoLayers: 8, massiveMimo: true };
    case 'smallcell':
      if (tech === 'gsm') return { sectors: 1, azimuthDeg: 0, antennaGainDbi: 6, beamwidthDeg: 360, tiltDeg: 0, txPowerDbm: 33, mimoLayers: 1, massiveMimo: false };
      if (tech === 'umts') return { sectors: 1, azimuthDeg: 0, antennaGainDbi: 6, beamwidthDeg: 360, tiltDeg: 0, txPowerDbm: 30, mimoLayers: 1, massiveMimo: false };
      if (tech === 'lte') return { sectors: 1, azimuthDeg: 0, antennaGainDbi: 8, beamwidthDeg: 360, tiltDeg: 0, txPowerDbm: 30, mimoLayers: 2, massiveMimo: false };
      return { sectors: 1, azimuthDeg: 0, antennaGainDbi: 8, beamwidthDeg: 360, tiltDeg: 0, txPowerDbm: 33, mimoLayers: 4, massiveMimo: false };
    case 'indoor':
      if (tech === 'gsm') return { sectors: 1, azimuthDeg: 0, antennaGainDbi: 3, beamwidthDeg: 360, tiltDeg: 0, txPowerDbm: 24, mimoLayers: 1, massiveMimo: false };
      if (tech === 'umts') return { sectors: 1, azimuthDeg: 0, antennaGainDbi: 3, beamwidthDeg: 360, tiltDeg: 0, txPowerDbm: 22, mimoLayers: 1, massiveMimo: false };
      if (tech === 'lte') return { sectors: 1, azimuthDeg: 0, antennaGainDbi: 4, beamwidthDeg: 360, tiltDeg: 0, txPowerDbm: 22, mimoLayers: 2, massiveMimo: false };
      return { sectors: 1, azimuthDeg: 0, antennaGainDbi: 4, beamwidthDeg: 360, tiltDeg: 0, txPowerDbm: 24, mimoLayers: 2, massiveMimo: false };
  }
  void nr;
}

// ---------------------------------------------------------------------------
// Backhaul catalog
// ---------------------------------------------------------------------------

export const BACKHAUL_SPECS: Record<BackhaulType, { label: string; description: string; capacityOptions: number[]; defaultCapacity: number }> = {
  fibre: { label: 'Fibre', description: 'High capacity, low latency. Cost grows with route length.', capacityOptions: [1000, 2500, 10000], defaultCapacity: 1000 },
  microwave: { label: 'Microwave (point-to-point)', description: 'Line-of-sight radio link. Needs terrain clearance; medium capacity.', capacityOptions: [200, 500, 1000], defaultCapacity: 500 },
  satellite: { label: 'Satellite backhaul', description: 'Works anywhere; high latency (~550 ms), limited capacity, subscription cost.', capacityOptions: [50, 150, 300], defaultCapacity: 150 },
};

export function backhaulCost(type: BackhaulType, capacityMbps: number, distanceKm: number): { installCost: number; monthlyCost: number } {
  const d = Math.max(0.2, distanceKm);
  if (type === 'fibre') return { installCost: Math.round(15000 + 2000 * d), monthlyCost: Math.round(350 + 5 * d) };
  if (type === 'microwave') return { installCost: Math.round(8000 + 400 * d), monthlyCost: Math.round(180 + 1.5 * d) };
  return { installCost: 2500, monthlyCost: Math.round(400 + 2.5 * capacityMbps) };
}

export function backhaulLatency(type: BackhaulType, distanceKm: number): number {
  if (type === 'fibre') return Math.round((2 + 0.005 * Math.max(0.2, distanceKm)) * 10) / 10;
  if (type === 'microwave') return Math.round((0.5 + 0.02 * Math.max(0.2, distanceKm)) * 10) / 10;
  return 550;
}

export function cellPowerDrawW(txPowerDbm: number): number {
  return 10 ** ((txPowerDbm - 30) / 10) / 0.25 + 50;
}

// ---------------------------------------------------------------------------
// Site power upgrades
// ---------------------------------------------------------------------------

/** Capacity multiplier per power upgrade level (0 = base, 1 = +50%, 2 = +100%, 3 = +200%, 4 = +400%). */
export const POWER_UPGRADE_MULT = [1, 1.5, 2, 3, 5] as const;
export const POWER_UPGRADE_MAX_LEVEL = POWER_UPGRADE_MULT.length - 1;

function sitePowerBase(site: Site): { baseCapacityW: number; baseMonthlyCost: number; baseInstallCost: number } {
  const spec = SITE_SPEC_BY_TYPE[site.type];
  const level = clamp(Math.round(site.powerUpgradeLevel ?? 0), 0, POWER_UPGRADE_MAX_LEVEL);
  return {
    baseCapacityW: Math.max(1, Math.round(site.powerCapacityW / POWER_UPGRADE_MULT[level])),
    baseMonthlyCost: spec?.monthlyCost ?? site.monthlyCost,
    baseInstallCost: site.installCost > 0 ? site.installCost : (spec?.installCost ?? 60000),
  };
}

export interface PowerUpgradeQuote {
  currentLevel: number;
  nextLevel: number;
  currentCapacityW: number;
  nextCapacityW: number;
  cost: number;
  monthlyCostDelta: number;
}

/** Quote for the next power upgrade of a site, or null when it is already at the maximum. */
export function nextPowerUpgrade(site: Site): PowerUpgradeQuote | null {
  const level = clamp(Math.round(site.powerUpgradeLevel ?? 0), 0, POWER_UPGRADE_MAX_LEVEL);
  if (level >= POWER_UPGRADE_MAX_LEVEL) return null;
  const next = level + 1;
  const { baseCapacityW, baseMonthlyCost, baseInstallCost } = sitePowerBase(site);
  const nextCapacityW = Math.round(baseCapacityW * POWER_UPGRADE_MULT[next]);
  const cost = Math.round(baseInstallCost * 0.4 * next);
  const nextMonthly = Math.round(baseMonthlyCost * (1 + 0.12 * next));
  return {
    currentLevel: level,
    nextLevel: next,
    currentCapacityW: site.powerCapacityW,
    nextCapacityW,
    cost,
    monthlyCostDelta: nextMonthly - site.monthlyCost,
  };
}

export interface PowerUpgradeResult {
  ok: boolean;
  error?: string;
  message: string;
  cost?: number;
  capacityW?: number;
  level?: number;
}

/**
 * Upgrade a site's power capacity by one level (more rectifiers, batteries and cabling).
 * The operator must own the site. Creative mode makes the player's upgrades free.
 */
export function upgradeSitePower(world: WorldState, operatorId: string, siteId: string): PowerUpgradeResult {
  const site = world.sites.find((s) => s.id === siteId);
  const op = getOperator(world, operatorId);
  if (!site) return { ok: false, error: 'Site not found', message: 'Site not found' };
  if (!op) return { ok: false, error: 'Operator not found', message: 'Operator not found' };
  if (site.ownerId !== operatorId) return { ok: false, error: 'You do not own this site', message: 'Not your site' };
  const quote = nextPowerUpgrade(site);
  if (!quote) {
    return { ok: false, error: `Site power is already at the maximum level (${site.powerCapacityW} W)`, message: 'Maximum power capacity reached' };
  }
  const pays = operatorPays(world, op);
  if (pays && op.cash < quote.cost) {
    return { ok: false, error: `Insufficient funds: power upgrade costs €${quote.cost.toLocaleString()}`, message: 'Insufficient funds' };
  }
  if (pays) op.cash -= quote.cost;
  const { baseCapacityW, baseMonthlyCost } = sitePowerBase(site);
  site.powerUpgradeLevel = quote.nextLevel;
  site.powerCapacityW = quote.nextCapacityW;
  site.monthlyCost = Math.round(baseMonthlyCost * (1 + 0.12 * quote.nextLevel));
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Construction', operatorId,
    message: `${site.name}: power capacity upgraded to ${site.powerCapacityW} W (level ${quote.nextLevel})${pays ? ` for €${quote.cost.toLocaleString()}` : ''}.`,
  });
  return {
    ok: true, cost: pays ? quote.cost : 0, capacityW: site.powerCapacityW, level: quote.nextLevel,
    message: `${site.name}: power capacity is now ${site.powerCapacityW} W`,
  };
}

// ---------------------------------------------------------------------------
// Site status maintenance
// ---------------------------------------------------------------------------

export function refreshSiteStatuses(world: WorldState, backhaul?: Record<string, { capacityMbps: number; latencyMs: number }>): void {
  const bh = backhaul ?? computeBackhaul(world);
  for (const site of world.sites) {
    if (site.status === 'outage' && site.outageUntil && site.outageUntil > world.date) continue;
    if (site.outageUntil && site.outageUntil <= world.date) {
      site.outageUntil = undefined;
      site.outageReason = undefined;
      world.events.unshift({
        id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Outage', message: `Site ${site.name} is back in service`,
        siteId: site.id, operatorId: site.ownerId,
      });
    }
    if (site.status === 'outage' && site.outageUntil && site.outageUntil > world.date) continue;
    const cellOps = new Set(world.cells.filter((c) => c.siteId === site.id).map((c) => c.operatorId));
    let hasBackhaul = false;
    if (cellOps.size === 0) {
      hasBackhaul = !!bh[`${site.ownerId}:${site.id}`];
    } else {
      for (const opId of cellOps) {
        const key = opId === site.ownerId ? `${opId}:${site.id}` : `${opId}:${site.id}`;
        if (bh[key]) {
          hasBackhaul = true;
          break;
        }
      }
    }
    const next: SiteStatus = hasBackhaul ? 'active' : 'no_backhaul';
    if (site.status !== next && !(site.status === 'outage' && site.outageUntil && site.outageUntil > world.date)) {
      site.status = next;
    }
  }
  for (const link of world.backhaul) {
    if (link.outageUntil && link.outageUntil <= world.date) {
      link.outageUntil = undefined;
      link.active = true;
      world.events.unshift({
        id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Backhaul', message: `Backhaul link restored (${link.type})`,
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Site creation
// ---------------------------------------------------------------------------

export interface NewSiteInput {
  type: SiteType;
  lat: number;
  lng: number;
  name?: string;
  groundElevM: number;
  groundElevSource: Site['groundElevSource'];
  towerHeightM?: number;
  buildingId?: string;
  buildingHeightM?: number;
  autoBackhaul?: boolean;
  backhaulType?: BackhaulType;
  backhaulCapacityMbps?: number;
}

export interface SiteResult {
  ok: boolean;
  error?: string;
  site?: Site;
  cost?: number;
}

export function placeSite(world: WorldState, operatorId: string, input: NewSiteInput): SiteResult {
  const op = getOperator(world, operatorId);
  if (!op) return { ok: false, error: 'Operator not found' };
  const spec = SITE_SPEC_BY_TYPE[input.type];
  if (!spec) return { ok: false, error: 'Unknown site type' };
  if (!spec.allowedCompanyTypes.includes(op.type)) {
    return { ok: false, error: 'This company type cannot build physical sites. MVNOs buy wholesale access instead.' };
  }
  if (spec.needsBuilding && !(input.buildingId && (input.buildingHeightM ?? 0) > 0)) {
    return { ok: false, error: 'Rooftop sites must be placed on a building footprint' };
  }
  const towerH = input.towerHeightM ?? spec.defaultTowerHeightM;
  if (spec.needsBuilding && towerH < 0) return { ok: false, error: 'Antenna cannot be placed below the roof surface' };
  if (towerH > 90) return { ok: false, error: 'Structure height above 90 m is not supported' };

  const bhType = input.backhaulType ?? 'fibre';
  const bhCap = input.backhaulCapacityMbps ?? BACKHAUL_SPECS[bhType].defaultCapacity;
  const distPoP = haversineKm(input.lat, input.lng, op.hq.lat, op.hq.lng);
  const bhCost = input.autoBackhaul === false ? { installCost: 0, monthlyCost: 0 } : backhaulCost(bhType, bhCap, distPoP);
  const totalCost = spec.installCost + bhCost.installCost;
  const pays = operatorPays(world, op);
  if (pays && op.cash < totalCost) {
    return { ok: false, error: `Not enough funds. Need €${totalCost.toLocaleString()}, available €${Math.round(op.cash).toLocaleString()}. Enable creative mode to experiment freely.` };
  }

  const counterKey = `${operatorId}:${input.type}`;
  const n = (world.nameCounters[counterKey] ?? 0) + 1;
  world.nameCounters[counterKey] = n;
  const site: Site = {
    id: nextId(world, 'site'),
    name: input.name?.trim() || `${op.shortName} ${spec.label} ${n}`,
    ownerId: operatorId,
    type: input.type,
    lat: input.lat,
    lng: input.lng,
    groundElevM: input.groundElevM,
    groundElevSource: input.groundElevSource,
    towerHeightM: towerH,
    buildingId: input.buildingId,
    buildingHeightM: input.buildingHeightM,
    powerCapacityW: spec.powerCapacityW,
    builtAt: world.date,
    installCost: spec.installCost,
    monthlyCost: spec.monthlyCost,
    status: 'no_backhaul',
    nameIndex: n,
  };
  world.sites.push(site);
  if (pays) op.cash -= spec.installCost;

  if (input.autoBackhaul !== false) {
    const link: BackhaulLink = {
      id: nextId(world, 'bh'),
      type: bhType,
      ownerId: operatorId,
      fromSiteId: site.id,
      toPopOf: operatorId,
      capacityMbps: bhCap,
      latencyMs: backhaulLatency(bhType, distPoP),
      distanceKm: Math.round(distPoP * 10) / 10,
      installCost: bhCost.installCost,
      monthlyCost: bhCost.monthlyCost,
      active: true,
    };
    world.backhaul.push(link);
    if (pays) op.cash -= bhCost.installCost;
  }
  refreshSiteStatuses(world);
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Construction', operatorId,
    message: `New ${spec.label}: ${site.name} (${site.lat.toFixed(5)}, ${site.lng.toFixed(5)})${site.buildingHeightM ? ` on a ${site.buildingHeightM.toFixed(1)} m building` : ''}`,
    siteId: site.id,
  });
  return { ok: true, site, cost: totalCost };
}

export function decommissionSite(world: WorldState, siteId: string, operatorId?: string): { ok: boolean; error?: string } {
  const site = world.sites.find((s) => s.id === siteId);
  if (!site) return { ok: false, error: 'Site not found' };
  if (operatorId && site.ownerId !== operatorId) return { ok: false, error: 'You can only remove sites you own' };
  const removedCells = world.cells.filter((c) => c.siteId === siteId).length;
  world.cells = world.cells.filter((c) => c.siteId !== siteId);
  world.backhaul = world.backhaul.filter((l) => l.fromSiteId !== siteId && l.toSiteId !== siteId);
  world.sites = world.sites.filter((s) => s.id !== siteId);
  delete world.cellLoad[siteId];
  for (const c of Object.keys(world.cellLoad)) {
    if (!world.cells.some((x) => x.id === c)) delete world.cellLoad[c];
  }
  for (const c of Object.keys(world.cellUsers)) {
    if (!world.cells.some((x) => x.id === c)) delete world.cellUsers[c];
  }
  for (const ag of world.agreements) {
    if (ag.siteIds.includes(siteId)) ag.siteIds = ag.siteIds.filter((id) => id !== siteId);
  }
  refreshSiteStatuses(world);
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'warning', category: 'Construction', operatorId,
    message: `Site removed: ${site.name} (${removedCells} cell${removedCells === 1 ? '' : 's'} decommissioned)`, siteId,
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Cell configuration & validation
// ---------------------------------------------------------------------------

export interface CellConfigInput {
  tech: CellTech;
  nrMode?: 'nsa' | 'sa';
  bandId: string;
  bandwidthMHz: number;
  presetId: AntennaPresetId;
  azimuthDeg?: number;
  sectors?: number;
  txPowerDbm?: number;
  mimoLayers?: number;
  antennaGainDbi?: number;
  beamwidthDeg?: number;
  tiltDeg?: number;
  massiveMimo?: boolean;
  dlCenterMHz?: number;
}

export interface ValidationIssue {
  level: 'error' | 'warning' | 'info';
  message: string;
}

export function summarizeCellConfig(tech: CellTech, nrMode: 'nsa' | 'sa' | undefined, band: Band, bandwidthMHz: number, presetId: AntennaPresetId) {
  const defaults = antennaDefaults(tech, nrMode, presetId);
  const c = defaultCenterFreq(band, bandwidthMHz);
  return {
    ...defaults,
    dlCenterMHz: c.dl,
    ulCenterMHz: c.ul,
  };
}

export function validateCellDeployment(world: WorldState, operatorId: string, siteId: string, cfg: CellConfigInput): { issues: ValidationIssue[]; canDeploy: boolean } {
  const issues: ValidationIssue[] = [];
  const exp = world.settings.experimentalMode;
  const op = getOperator(world, operatorId);
  const site = world.sites.find((s) => s.id === siteId);
  if (!op) return { issues: [{ level: 'error', message: 'Operator not found' }], canDeploy: false };
  const err = (message: string) => issues.push({ level: 'error', message });
  const warn = (message: string) => issues.push({ level: 'warning', message });
  const info = (message: string) => issues.push({ level: 'info', message });

  if (op.type === 'infra') err('Infrastructure providers cannot operate public radio cells. Lease sites to MNOs instead.');
  if (op.type === 'mvno') err('MVNOs do not own the radio access network: buy wholesale access from an MNO in the Operators panel.');
  const band = getBand(cfg.bandId);
  if (!band) {
    err('Unknown band');
    return { issues, canDeploy: false };
  }
  if (band.tech !== cfg.tech) err(`Band ${band.name} is a ${band.tech.toUpperCase()} band and cannot be configured as ${cfg.tech.toUpperCase()}`);
  if (!site) err('Select a site first');
  else {
    const ownerOk = site.ownerId === operatorId;
    const shared = world.agreements.some(
      (a) => a.type === 'passive' && a.active && a.status === 'active' && a.hostId === site.ownerId && a.tenantId === operatorId &&
        (a.siteIds.length === 0 || a.siteIds.includes(site.id)),
    );
    if (!ownerOk && !shared) {
      err('No access to this site. Build your own site or sign a passive sharing agreement with the site owner.');
    }
  }

  if (!isPrimaryCapable(band)) {
    err(`${band.name} is a ${band.duplex} band. ${band.duplex === 'SUL' ? 'Supplemental uplink' : 'Supplemental downlink'} cannot be a standalone primary carrier in this simulation.`);
  }
  if (!band.channelBandwidthsMHz.some((x) => Math.abs(x - cfg.bandwidthMHz) < 0.01)) {
    const msg = `${band.name} does not define a ${cfg.bandwidthMHz} MHz channel (allowed: ${band.channelBandwidthsMHz.join(', ')} MHz)`;
    if (exp) warn(`${msg} — allowed by experimental mode`); else err(msg);
  }

  const lic = findLicenseFor(world, operatorId, cfg.bandId, cfg.bandwidthMHz);
  if (!lic) {
    const poolLeft = world.pool.filter((p) => p.countryCode === world.countryCode && p.bandId === cfg.bandId).reduce((s, p) => s + p.availableMHz, 0);
    const msg = `No spectrum license owned by ${op.shortName} covers a ${cfg.bandwidthMHz} MHz channel on ${band.name}. Acquire spectrum in the Spectrum panel${poolLeft > 0 ? ` (${poolLeft} MHz left in the pool)` : ''}, or grant an experimental license.`;
    if (exp) warn(`${msg} — deploying without a valid license in experimental mode`); else err(msg);
  }

  // core prerequisites
  const needCore = (ok: boolean, text: string) => {
    if (!ok) {
      if (exp) warn(`${text} — allowed by experimental mode`); else err(text);
    }
  };
  if (cfg.tech === 'gsm') needCore(op.core.gsm, '2G requires a 2G core (CS + packet) for this operator.');
  if (cfg.tech === 'umts') needCore(op.core.umts, '3G requires a 3G core for this operator.');
  if (cfg.tech === 'lte') needCore(op.core.epc, '4G LTE requires a 4G EPC (MME/SGW/PGW). Deploy it in the Network technologies panel.');
  if (cfg.tech === 'nr' && cfg.nrMode === 'sa') needCore(op.core.fiveGC, '5G SA requires a 5G Core (AMF/SMF/UPF). Deploy it in the Network technologies panel.');
  if (cfg.tech === 'nr' && cfg.nrMode !== 'sa') {
    needCore(op.core.epc, '5G NSA requires the 4G EPC.');
    if (site) {
      const hasLteAnchor = world.cells.some((c) => c.siteId === site.id && c.operatorId === operatorId && c.tech === 'lte' && c.active);
      if (!hasLteAnchor) {
        const msg = '5G NSA needs an active LTE anchor cell at the same site. Deploy an LTE cell here first.';
        if (exp) warn(`${msg} — allowed by experimental mode`); else err(msg);
      }
    }
  }

  // power budget
  if (site) {
    const d = antennaDefaults(cfg.tech, cfg.nrMode, cfg.presetId);
    const newTx = cfg.txPowerDbm ?? d.txPowerDbm;
    const existing = world.cells.filter((c) => c.siteId === site.id).reduce((s, c) => s + cellPowerDrawW(c.txPowerDbm) * c.sectors, 0);
    if (existing + cellPowerDrawW(newTx) * (cfg.sectors ?? d.sectors) > site.powerCapacityW) {
      warn(`Estimated site power draw exceeds the site power capacity (${site.powerCapacityW} W). Add capacity or reduce power.`);
    }
  }

  // duplicate carrier at the same site
  if (site) {
    const dup = world.cells.some(
      (c) => c.siteId === site.id && c.operatorId === operatorId && c.tech === cfg.tech && c.bandId === cfg.bandId &&
        Math.abs(c.bandwidthMHz - cfg.bandwidthMHz) < 0.01,
    );
    if (dup) warn('This operator already has an identical carrier at this site. Co-located co-channel cells do not add capacity (treated as one logical cell).');
  }
  // device ecosystem
  if (cfg.tech === 'nr' && band.fr === 'FR2') info('mmWave coverage is very short range (a few km) and is blocked by buildings.');
  if (!site) info('Pick a site on the map or in the Infrastructure panel.');
  return { issues, canDeploy: !issues.some((i) => i.level === 'error') };
}

export function deployCell(world: WorldState, operatorId: string, siteId: string, cfg: CellConfigInput): { ok: boolean; error?: string; cell?: Cell; cellName?: string } {
  const check = validateCellDeployment(world, operatorId, siteId, cfg);
  if (!check.canDeploy) {
    return { ok: false, error: check.issues.find((i) => i.level === 'error')?.message ?? 'Configuration is not valid' };
  }
  const site = world.sites.find((s) => s.id === siteId)!;
  const band = getBand(cfg.bandId)!;
  const defaults = antennaDefaults(cfg.tech, cfg.nrMode, cfg.presetId);
  const lic = findLicenseFor(world, operatorId, cfg.bandId, cfg.bandwidthMHz);
  const freq = cfg.dlCenterMHz ?? defaultCenterFreq(band, cfg.bandwidthMHz).dl;
  const ops = world.operators.find((o) => o.id === operatorId)!;
  const label = cfg.tech === 'nr' ? (cfg.nrMode === 'sa' ? 'NR SA' : 'NR NSA') : cfg.tech.toUpperCase();
  const cell: Cell = {
    id: nextId(world, 'cell'),
    siteId,
    operatorId,
    name: `${site.name} · ${label} ${band.id.replace(/^[A-Z]+-/, '')} ${cfg.bandwidthMHz}M`,
    tech: cfg.tech,
    nrMode: cfg.tech === 'nr' ? (cfg.nrMode ?? 'nsa') : undefined,
    bandId: cfg.bandId,
    licenseId: lic?.id ?? '',
    bandwidthMHz: cfg.bandwidthMHz,
    dlCenterMHz: freq,
    ulCenterMHz: defaultCenterFreq(band, cfg.bandwidthMHz).ul,
    sectors: clamp(cfg.sectors ?? defaults.sectors, 1, 6),
    azimuthDeg: cfg.azimuthDeg ?? defaults.azimuthDeg,
    antennaGainDbi: cfg.antennaGainDbi ?? defaults.antennaGainDbi,
    beamwidthDeg: cfg.beamwidthDeg ?? defaults.beamwidthDeg,
    tiltDeg: cfg.tiltDeg ?? defaults.tiltDeg,
    txPowerDbm: cfg.txPowerDbm ?? defaults.txPowerDbm,
    mimoLayers: cfg.mimoLayers ?? defaults.mimoLayers,
    massiveMimo: cfg.massiveMimo ?? defaults.massiveMimo,
    active: true,
  };
  world.cells.push(cell);
  refreshSiteStatuses(world);
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Construction', operatorId,
    message: `New cell on ${site.name}: ${label} ${band.name}, ${cfg.bandwidthMHz} MHz${lic ? '' : ' (experimental: no license)'}`,
    siteId, cellId: cell.id,
  });
  void ops;
  return { ok: true, cell, cellName: cell.name };
}

export function removeCell(world: WorldState, cellId: string, operatorId?: string): { ok: boolean; error?: string } {
  const cell = world.cells.find((c) => c.id === cellId);
  if (!cell) return { ok: false, error: 'Cell not found' };
  if (operatorId && cell.operatorId !== operatorId) return { ok: false, error: 'You can only remove your own cells' };
  world.cells = world.cells.filter((c) => c.id !== cellId);
  delete world.cellLoad[cellId];
  delete world.cellUsers[cellId];
  refreshSiteStatuses(world);
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'warning', category: 'Construction', operatorId: cell.operatorId,
    message: `Cell removed: ${cell.name}`, cellId, siteId: cell.siteId,
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Backhaul links
// ---------------------------------------------------------------------------

export interface NewBackhaulInput {
  fromSiteId: string;
  type: BackhaulType;
  capacityMbps: number;
  toPopOf?: string;     // connect to the core PoP of this operator
  toSiteId?: string;    // or relay from another site
}

export interface BackhaulResult {
  ok: boolean;
  error?: string;
  link?: BackhaulLink;
  cost?: number;
}

function microwaveBlocked(world: WorldState, elevation: ElevationGrid | null | undefined, aLat: number, aLng: number, aElev: number, bLat: number, bLng: number, bElev: number, distKm: number): boolean {
  if (!elevation) return false;
  const n = 14;
  for (let i = 1; i < n - 1; i++) {
    const t = i / (n - 1);
    const la = aLat + (bLat - aLat) * t;
    const lo = aLng + (bLng - aLng) * t;
    const terrain = sampleElevation(elevation, la, lo).value;
    const line = aElev + (bElev - aElev) * t;
    const d1 = t * distKm;
    const d2 = (1 - t) * distKm;
    const r1 = 17.32 * Math.sqrt((d1 * d2) / Math.max(1e-6, distKm * 18)); // ~18 GHz
    if (terrain > line - 0.6 * r1) return true;
  }
  return false;
}

export function addBackhaulLink(world: WorldState, operatorId: string, input: NewBackhaulInput, elevation?: ElevationGrid | null): BackhaulResult {
  const op = getOperator(world, operatorId);
  const from = world.sites.find((s) => s.id === input.fromSiteId);
  if (!op || !from) return { ok: false, error: 'Operator or site not found' };
  const spec = BACKHAUL_SPECS[input.type];
  if (!spec) return { ok: false, error: 'Unknown backhaul type' };
  if (!spec.capacityOptions.includes(input.capacityMbps)) {
    return { ok: false, error: `${input.type} capacity must be one of ${spec.capacityOptions.join(', ')} Mbps` };
  }
  let toSite: Site | undefined;
  let targetLat: number, targetLng: number, targetElev: number;
  if (input.toSiteId) {
    toSite = world.sites.find((s) => s.id === input.toSiteId);
    if (!toSite) return { ok: false, error: 'Target site not found' };
    if (toSite.id === from.id) return { ok: false, error: 'Link must connect two different sites' };
    targetLat = toSite.lat;
    targetLng = toSite.lng;
    targetElev = toSite.groundElevM + (toSite.buildingHeightM ?? 0) + toSite.towerHeightM;
  } else {
    const popOp = getOperator(world, input.toPopOf ?? operatorId);
    if (!popOp) return { ok: false, error: 'Core PoP operator not found' };
    targetLat = popOp.hq.lat;
    targetLng = popOp.hq.lng;
    targetElev = 30;
  }
  const distKm = haversineKm(from.lat, from.lng, targetLat, targetLng);
  const cost = backhaulCost(input.type, input.capacityMbps, distKm);
  const pays = operatorPays(world, op);
  if (pays && op.cash < cost.installCost) {
    return { ok: false, error: `Not enough funds: link installation costs €${cost.installCost.toLocaleString()}` };
  }
  let obstructed = false;
  if (input.type === 'microwave') {
    const aElev = from.groundElevM + (from.buildingHeightM ?? 0) + from.towerHeightM;
    if (distKm > 60) return { ok: false, error: 'Microwave link too long (> 60 km). Add a relay site.' };
    obstructed = microwaveBlocked(world, elevation, from.lat, from.lng, aElev, targetLat, targetLng, targetElev, distKm);
    if (obstructed && !world.settings.experimentalMode) {
      return { ok: false, error: 'Microwave line-of-sight is obstructed by terrain. Choose a relay site on higher ground or use fibre/satellite (enable experimental mode to override).' };
    }
  }
  const link: BackhaulLink = {
    id: nextId(world, 'bh'),
    type: input.type,
    ownerId: operatorId,
    fromSiteId: from.id,
    toPopOf: toSite ? undefined : (input.toPopOf ?? operatorId),
    toSiteId: toSite?.id,
    capacityMbps: input.capacityMbps,
    latencyMs: backhaulLatency(input.type, distKm),
    distanceKm: Math.round(distKm * 10) / 10,
    installCost: cost.installCost,
    monthlyCost: cost.monthlyCost,
    active: true,
    obstructed,
  };
  world.backhaul.push(link);
  if (pays) op.cash -= cost.installCost;
  refreshSiteStatuses(world);
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Backhaul', operatorId,
    message: `New ${spec.label} backhaul for ${from.name}: ${input.capacityMbps} Mbps, ${distKm.toFixed(1)} km, ${link.latencyMs} ms${obstructed ? ' (experimental: obstructed)' : ''}`,
    siteId: from.id,
  });
  return { ok: true, link, cost: cost.installCost };
}

export function removeBackhaulLink(world: WorldState, linkId: string, operatorId?: string): { ok: boolean; error?: string } {
  const link = world.backhaul.find((l) => l.id === linkId);
  if (!link) return { ok: false, error: 'Link not found' };
  if (operatorId && link.ownerId !== operatorId) return { ok: false, error: 'You can only remove links you own' };
  world.backhaul = world.backhaul.filter((l) => l.id !== linkId);
  refreshSiteStatuses(world);
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'warning', category: 'Backhaul', operatorId: link.ownerId,
    message: `Backhaul link removed (${link.type}, ${link.capacityMbps} Mbps)`,
  });
  return { ok: true };
}
