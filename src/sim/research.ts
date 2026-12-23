// Technology research tree.
//
// Every operator runs one research project at a time. A project costs money when it
// starts and takes a number of simulated months to finish. Finished projects give
// lasting bonuses: extra downlink throughput, better receiver sensitivity (range),
// lower latency and lower operating costs. AI operators research too.

import type {
  Operator, OperatorResearchState, ResearchEffects, ResearchField, ResearchProjectDef, WorldState,
} from './types';
import { canAfford, operatorPays, payExpense } from './finance';
import { nextId } from './spectrum';
import { getOperator } from './core';

export const RESEARCH_FIELDS: { id: ResearchField; label: string; description: string }[] = [
  { id: 'radio', label: 'Radio', description: 'Air interface features: MIMO, carrier aggregation, modulation and beamforming.' },
  { id: 'core', label: 'Core & cloud', description: 'Core network, voice stack, edge computing and automation.' },
  { id: 'operations', label: 'Operations', description: 'Energy, field force, billing and customer care efficiency.' },
];

export const RESEARCH_PROJECTS: ResearchProjectDef[] = [
  // --- Radio ---
  {
    id: 'r_mimo', name: '4x4 MIMO & beam selection', field: 'radio', tier: 1,
    cost: 1_500_000, months: 2, requires: [],
    effects: { capacityPct: 8 },
    description: 'Uses four antenna layers per cell and picks the best beam for each user. Raises downlink throughput on every cell you operate.',
  },
  {
    id: 'r_hspa', name: 'HSPA+ 64QAM & 2-layer MIMO', field: 'radio', tier: 1,
    cost: 1_200_000, months: 2, requires: [],
    effects: { umtsCapacityPct: 25 },
    description: 'Adds 64QAM downlink and 2-layer MIMO to 3G cells. Raises 3G (UMTS/HSPA) downlink throughput by 25%.',
  },
  {
    id: 'r_ca', name: 'Carrier aggregation orchestration', field: 'radio', tier: 2,
    cost: 2_500_000, months: 3, requires: ['r_mimo'],
    effects: { capacityPct: 7 },
    description: 'Pairs carriers across bands more reliably when devices support carrier aggregation. Adds downlink throughput.',
  },
  {
    id: 'r_massive', name: 'Massive MIMO scheduling', field: 'radio', tier: 2,
    cost: 3_500_000, months: 4, requires: ['r_mimo'],
    effects: { capacityPct: 10 },
    description: 'Multi-user beamforming scheduler for 32T32R and larger antenna arrays. Highest pure capacity gain of the radio tree.',
  },
  {
    id: 'r_256qam', name: '256QAM & advanced receivers', field: 'radio', tier: 3,
    cost: 4_500_000, months: 4, requires: ['r_ca'],
    effects: { capacityPct: 8, sensitivityDb: 2 },
    description: 'Higher modulation with smarter interference cancellation in devices. Adds throughput and 2 dB better receiver sensitivity (longer usable range).',
  },
  {
    id: 'r_beam', name: '5G NR beam management', field: 'radio', tier: 3,
    cost: 5_000_000, months: 5, requires: ['r_massive'],
    effects: { capacityPct: 10, sensitivityDb: 1 },
    description: 'Fast beam switching and tracking for 5G NR. Adds throughput and 1 dB better receiver sensitivity.',
  },
  {
    id: 'r_refarm', name: 'Dynamic spectrum refarming', field: 'radio', tier: 4,
    cost: 7_000_000, months: 6, requires: ['r_ca', 'r_256qam'],
    effects: { capacityPct: 12 },
    description: 'Moves carriers between technologies by the hour of day and load. The largest single throughput bonus.',
  },
  {
    id: 'r_hspa_dc', name: 'Dual-cell HSDPA & enhanced uplink', field: 'radio', tier: 2,
    cost: 2_000_000, months: 3, requires: ['r_hspa'],
    effects: { umtsCapacityPct: 30, latencyPct: 4 },
    description: 'Dual-cell HSDPA, 16QAM uplink and faster HARQ. Adds another 30% 3G throughput and cuts latency by 4%.',
  },
  // --- Core & cloud ---
  {
    id: 'c_nfv', name: 'Cloud-native core (NFV)', field: 'core', tier: 1,
    cost: 2_000_000, months: 3, requires: [],
    effects: { latencyPct: 8, staffOpexPct: 3 },
    description: 'Runs core functions as software workloads on shared hardware. Cuts network latency by 8% and staff cost by 3%.',
  },
  {
    id: 'c_epc', name: 'EPC tunnel optimisation', field: 'core', tier: 2,
    cost: 3_000_000, months: 3, requires: ['c_nfv'],
    effects: { latencyPct: 10, capacityPct: 4 },
    description: 'Faster user-plane paths through the 4G EPC and fewer tunnel bottlenecks. Cuts latency and adds a little throughput.',
  },
  {
    id: 'c_5gc', name: '5G Core service-based architecture', field: 'core', tier: 2,
    cost: 4_000_000, months: 4, requires: ['c_nfv'],
    effects: { latencyPct: 8, capacityPct: 5 },
    description: 'Optimised AMF/SMF/UPF scaling for 5G standalone. Lowers latency and raises 5G capacity.',
  },
  {
    id: 'c_ims', name: 'IMS voice optimisation (VoLTE/VoNR)', field: 'core', tier: 2,
    cost: 3_500_000, months: 3, requires: ['c_nfv'],
    effects: { variableOpexPct: 4, latencyPct: 4 },
    description: 'Better voice call setup and carrier-grade voice routing. Cuts variable operations cost and latency.',
  },
  {
    id: 'c_edge', name: 'Multi-access edge computing (MEC)', field: 'core', tier: 3,
    cost: 5_000_000, months: 4, requires: ['c_5gc'],
    effects: { latencyPct: 15 },
    description: 'Places application servers at the edge of the network. Large latency reduction for gaming and business users.',
  },
  {
    id: 'c_aiops', name: 'AI-driven network operations', field: 'core', tier: 4,
    cost: 8_000_000, months: 6, requires: ['c_epc', 'c_edge'],
    effects: { powerOpexPct: 10, staffOpexPct: 12, capacityPct: 6 },
    description: 'Predictive fault handling, automated tuning and traffic steering. Cuts power and staff cost and adds throughput.',
  },
  // --- Operations ---
  {
    id: 'o_energy', name: 'RAN energy saving (sleep modes)', field: 'operations', tier: 1,
    cost: 1_200_000, months: 2, requires: [],
    effects: { powerOpexPct: 12 },
    description: 'Puts idle carriers and antennas to sleep at night. Cuts power operating cost by 12%.',
  },
  {
    id: 'o_billing', name: 'Digital BSS & billing automation', field: 'operations', tier: 1,
    cost: 1_500_000, months: 2, requires: [],
    effects: { variableOpexPct: 6 },
    description: 'Automates billing, provisioning and payment collection. Cuts variable operations cost by 6%.',
  },
  {
    id: 'o_field', name: 'Field force automation', field: 'operations', tier: 2,
    cost: 2_000_000, months: 3, requires: ['o_energy'],
    effects: { staffOpexPct: 8 },
    description: 'Routes technicians by priority and site access data. Cuts staff operating cost by 8%.',
  },
  {
    id: 'o_care', name: 'Automated customer care', field: 'operations', tier: 2,
    cost: 2_200_000, months: 3, requires: ['o_billing'],
    effects: { variableOpexPct: 8 },
    description: 'Self-service app flows and chat automation reduce call centre load. Cuts variable operations cost by 8%.',
  },
];

const PROJECT_BY_ID: Record<string, ResearchProjectDef> = Object.fromEntries(RESEARCH_PROJECTS.map((p) => [p.id, p]));

export function researchProject(id: string | null | undefined): ResearchProjectDef | undefined {
  return id ? PROJECT_BY_ID[id] : undefined;
}

export function emptyResearchState(): OperatorResearchState {
  return { completed: [], activeId: null, activeMonths: 0, totalSpent: 0, completedAt: {} };
}

/** Get (and lazily create) the research state of one operator. */
export function getResearch(world: WorldState, operatorId: string): OperatorResearchState {
  if (!world.research) world.research = { operators: {} };
  if (!world.research.operators) world.research.operators = {};
  let rs = world.research.operators[operatorId];
  if (!rs) {
    rs = emptyResearchState();
    world.research.operators[operatorId] = rs;
  }
  if (!Array.isArray(rs.completed)) rs.completed = [];
  if (typeof rs.activeMonths !== 'number' || !isFinite(rs.activeMonths)) rs.activeMonths = 0;
  if (typeof rs.totalSpent !== 'number' || !isFinite(rs.totalSpent)) rs.totalSpent = 0;
  if (rs.activeId === undefined) rs.activeId = null;
  if (!rs.completedAt || typeof rs.completedAt !== 'object') rs.completedAt = {};
  return rs;
}

/** Make sure the research state exists for every operator and references stay valid. */
export function ensureResearch(world: WorldState): void {
  if (!world.research || typeof world.research !== 'object') world.research = { operators: {} };
  if (!world.research.operators || typeof world.research.operators !== 'object') world.research.operators = {};
  for (const op of world.operators ?? []) {
    const rs = getResearch(world, op.id);
    rs.completed = [...new Set(rs.completed.filter((id) => !!PROJECT_BY_ID[id]))];
    if (rs.activeId && !PROJECT_BY_ID[rs.activeId]) {
      rs.activeId = null;
      rs.activeMonths = 0;
    }
    if (!rs.activeId) rs.activeMonths = 0;
  }
}

const ZERO_EFFECTS: Required<ResearchEffects> = {
  capacityPct: 0, umtsCapacityPct: 0, sensitivityDb: 0, latencyPct: 0, powerOpexPct: 0, staffOpexPct: 0, variableOpexPct: 0,
};

/** Sum of all effects from finished projects of one operator. */
export function researchEffectsFor(world: WorldState, operatorId: string): Required<ResearchEffects> {
  const out: Required<ResearchEffects> = { ...ZERO_EFFECTS };
  const rs = world.research?.operators?.[operatorId];
  if (!rs || !Array.isArray(rs.completed) || rs.completed.length === 0) return out;
  for (const id of rs.completed) {
    const p = PROJECT_BY_ID[id];
    if (!p) continue;
    const e = p.effects;
    out.capacityPct += e.capacityPct ?? 0;
    out.umtsCapacityPct += e.umtsCapacityPct ?? 0;
    out.sensitivityDb += e.sensitivityDb ?? 0;
    out.latencyPct += e.latencyPct ?? 0;
    out.powerOpexPct += e.powerOpexPct ?? 0;
    out.staffOpexPct += e.staffOpexPct ?? 0;
    out.variableOpexPct += e.variableOpexPct ?? 0;
  }
  // Keep latency and cost reductions in a sensible range.
  out.latencyPct = Math.min(out.latencyPct, 60);
  out.powerOpexPct = Math.min(out.powerOpexPct, 60);
  out.staffOpexPct = Math.min(out.staffOpexPct, 60);
  out.variableOpexPct = Math.min(out.variableOpexPct, 60);
  return out;
}

/** Human-readable effect lines, used by panels and the stats report. */
export function formatResearchEffects(e: ResearchEffects): string[] {
  const out: string[] = [];
  if (e.capacityPct) out.push(`+${e.capacityPct}% downlink throughput`);
  if (e.umtsCapacityPct) out.push(`+${e.umtsCapacityPct}% 3G (HSPA) throughput`);
  if (e.sensitivityDb) out.push(`+${e.sensitivityDb} dB receiver sensitivity`);
  if (e.latencyPct) out.push(`-${e.latencyPct}% network latency`);
  if (e.powerOpexPct) out.push(`-${e.powerOpexPct}% power cost`);
  if (e.staffOpexPct) out.push(`-${e.staffOpexPct}% staff cost`);
  if (e.variableOpexPct) out.push(`-${e.variableOpexPct}% variable operations cost`);
  return out;
}

export type ResearchProjectStatus = 'completed' | 'active' | 'available' | 'locked' | 'busy';

export function researchPrereqsMet(world: WorldState, operatorId: string, def: ResearchProjectDef): boolean {
  const rs = getResearch(world, operatorId);
  return def.requires.every((r) => rs.completed.includes(r));
}

export function researchProjectStatus(world: WorldState, operatorId: string, def: ResearchProjectDef): ResearchProjectStatus {
  const rs = getResearch(world, operatorId);
  if (rs.completed.includes(def.id)) return 'completed';
  if (rs.activeId === def.id) return 'active';
  if (!researchPrereqsMet(world, operatorId, def)) return 'locked';
  if (rs.activeId) return 'busy';
  return 'available';
}

function pushResearchEvent(world: WorldState, operatorId: string, message: string, severity: 'info' | 'success' | 'warning' = 'info') {
  world.events.unshift({
    id: nextId(world, 'ev'),
    time: world.date,
    severity: severity === 'success' ? 'info' : severity,
    category: 'Research',
    operatorId,
    message,
  });
  if (world.events.length > 400) world.events.length = 400;
}

export interface StartResearchResult {
  ok: boolean;
  error?: string;
  message?: string;
}

/** Start one research project for an operator. Pays the cost now; finishes after `months` simulated months. */
export function startResearch(world: WorldState, operatorId: string, projectId: string, announce = true): StartResearchResult {
  const op = getOperator(world, operatorId);
  if (!op) return { ok: false, error: 'Operator not found' };
  const def = PROJECT_BY_ID[projectId];
  if (!def) return { ok: false, error: 'Unknown research project' };
  const rs = getResearch(world, operatorId);
  if (rs.completed.includes(projectId)) return { ok: false, error: `${def.name} is already researched` };
  if (rs.activeId === projectId) return { ok: false, error: `${def.name} is already in progress` };
  if (rs.activeId) {
    const cur = PROJECT_BY_ID[rs.activeId];
    return { ok: false, error: `Research lab is busy with ${cur?.name ?? 'another project'}` };
  }
  const missing = def.requires.filter((r) => !rs.completed.includes(r));
  if (missing.length > 0) {
    const names = missing.map((id) => PROJECT_BY_ID[id]?.name ?? id).join(', ');
    return { ok: false, error: `Requires ${names} first` };
  }
  if (operatorPays(world, op)) {
    if (!canAfford(world, op, def.cost)) return { ok: false, error: `Not enough funds: need ${formatEuro(def.cost)}` };
    payExpense(op, def.cost);
  }
  rs.activeId = projectId;
  rs.activeMonths = 0;
  rs.totalSpent += def.cost;
  if (announce) {
    pushResearchEvent(world, operatorId, `${op.name} started research: ${def.name} (${formatEuro(def.cost)}, ${def.months} month(s))`);
  }
  return { ok: true, message: `Research started: ${def.name} (${def.months} month(s))` };
}

function formatEuro(v: number): string {
  if (v >= 1e6) return `€${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `€${(v / 1e3).toFixed(0)}k`;
  return `€${v.toFixed(0)}`;
}

/** Pick the next research project for an AI operator, based on strategy and cash. */
function pickAiResearch(world: WorldState, op: Operator): ResearchProjectDef | null {
  if (!op.ai || op.bankrupt) return null;
  const rs = getResearch(world, op.id);
  if (rs.activeId) return null;
  const strategy = op.ai.strategy;
  const fieldOrder: ResearchField[] = strategy === 'capacity' || strategy === 'premium'
    ? ['radio', 'core', 'operations']
    : strategy === 'budget'
      ? ['operations', 'core', 'radio']
      : ['radio', 'operations', 'core'];
  const available = RESEARCH_PROJECTS
    .filter((p) => !rs.completed.includes(p.id) && researchPrereqsMet(world, op.id, p))
    .sort((a, b) => fieldOrder.indexOf(a.field) - fieldOrder.indexOf(b.field) || a.tier - b.tier);
  for (const p of available) {
    // AI keeps a cash reserve (about 3x the project cost) before it spends on research.
    if (op.cash < p.cost * 3) continue;
    return p;
  }
  return null;
}

export interface ResearchMonthResult {
  completed: { operatorId: string; projectId: string }[];
  started: { operatorId: string; projectId: string }[];
}

/** Advance all research projects by one simulated month; AI operators may start new projects. */
export function advanceResearchMonth(world: WorldState): ResearchMonthResult {
  ensureResearch(world);
  const result: ResearchMonthResult = { completed: [], started: [] };
  for (const op of world.operators) {
    const rs = getResearch(world, op.id);
    if (rs.activeId) {
      const def = PROJECT_BY_ID[rs.activeId];
      if (def) {
        rs.activeMonths += 1;
        if (rs.activeMonths >= def.months) {
          rs.completed.push(def.id);
          rs.completedAt = rs.completedAt ?? {};
          rs.completedAt[def.id] = world.monthIndex;
          rs.activeId = null;
          rs.activeMonths = 0;
          result.completed.push({ operatorId: op.id, projectId: def.id });
          pushResearchEvent(world, op.id, `${op.name} completed research: ${def.name} (${formatResearchEffects(def.effects).join(', ')})`);
        }
      } else {
        rs.activeId = null;
        rs.activeMonths = 0;
      }
    }
    // AI operators start their next project when the lab is free and cash is healthy.
    if (op.ai && !op.bankrupt && !rs.activeId) {
      const next = pickAiResearch(world, op);
      if (next) {
        const r = startResearch(world, op.id, next.id, false);
        if (r.ok) result.started.push({ operatorId: op.id, projectId: next.id });
      }
    }
  }
  return result;
}
