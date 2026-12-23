// Career campaign & failing-MNO turnaround progression.
//
// Objective progress is always derived live from real simulation state (sites, cells,
// subscribers, coverage, satisfaction, monthly financial report, debt, agreements).
// Claiming a completed stage moves money from the simulated reward budget into the
// player's company cash, records the completion in the world state and logs an event.
// Thresholds scale with the addressable market of the country, so every playable map
// from Malta to Russia and from the microstates to Germany has achievable targets.

import { getCountry } from '../data/countries';
import { MOBILE_PENETRATION } from './construction';
import { clamp, fmtMoney, fmtNumber } from './geo';
import { isMobileTariff } from './customers';
import { nextId } from './spectrum';
import {
  FIXED_WHOLESALE_BENCHMARKS, cityKey, cityHouseholds, deploymentSupportsAgreement, ensureDefaultFixedTariff,
  ftthCostPerHome,
} from './fixed';
import type { CompanyType, Operator, WorldMode, WorldState, FixedWholesaleAgreement } from './types';

const SMALL_MARKET_ADDRESSABLE = 150_000;

export type ObjectiveUnit = 'count' | 'percent' | 'money' | 'flag';

export type MetricKind =
  | 'sites'
  | 'cells'
  | 'lteCells'
  | 'nrCells'
  | 'subscribers'
  | 'marketSharePct'
  | 'coveragePct'
  | 'satisfaction'
  | 'profit'
  | 'leaseRevenue'
  | 'debtReductionPct'
  | 'activeTariffs'
  | 'hostedAgreements'
  | 'tenantAgreements'
  | 'mvnoWholesale'
  | 'tenants'
  | 'has5GCore';

interface ObjectiveDef {
  id: string;
  label: string;
  kind: MetricKind;
  target: number;
  unit: ObjectiveUnit;
  targetText?: string;
  hint?: string;
}

interface StageDef {
  title: string;
  description: string;
  objectives: ObjectiveDef[];
}

export interface ObjectiveView extends ObjectiveDef {
  current: number;
  progress: number;       // 0..1
  done: boolean;
  currentText: string;
  goalText: string;
}

export interface StageView {
  index: number;
  title: string;
  description: string;
  reward: number;
  objectives: ObjectiveView[];
  allDone: boolean;
  claimed: boolean;
  active: boolean;
  locked: boolean;
  claimedAt?: number;
}

export interface ProgressionView {
  mode: WorldMode;
  track?: CompanyType;
  title: string;
  subtitle: string;
  stages: StageView[];
  currentStage: number;       // 0-based; stages.length when complete
  totalStages: number;
  allComplete: boolean;
  activeStage: StageView | null;
  canClaim: boolean;
  reward: number;             // reward for claiming the active stage (0 if none)
  smallMarket: boolean;
  debt: number;
  cash: number;
  interestRatePct: number;
}

export interface ClaimResult {
  ok: boolean;
  error?: string;
  reward?: number;
  message: string;
}

const STAGE_REWARD_RATES = [0.1, 0.15, 0.25, 0.4, 0.6];

function addressableMarket(world: WorldState): number {
  return Math.max(1, getCountry(world.countryCode).population * MOBILE_PENETRATION);
}

export function isSmallMarket(world: WorldState): boolean {
  return addressableMarket(world) < SMALL_MARKET_ADDRESSABLE;
}

function rewardForStage(world: WorldState, index: number): number {
  const market = addressableMarket(world);
  const raw = clamp(market * (STAGE_REWARD_RATES[index] ?? 0.2), 50_000, 12_000_000);
  return Math.round(raw / 1000) * 1000;
}

function profitLabel(world: WorldState): string {
  return isSmallMarket(world) ? 'Positive monthly contribution margin' : 'Positive monthly profit';
}

function profitObjective(world: WorldState, id = 'profit', target = 1, label?: string, targetText?: string): ObjectiveDef {
  const positive = target <= 1;
  return {
    id,
    label: label ?? (positive ? profitLabel(world) : 'Monthly profit'),
    kind: 'profit',
    target,
    unit: 'money',
    targetText: positive ? '> €0' : targetText,
    hint: isSmallMarket(world)
      ? 'In micro-markets this is measured as revenue minus variable/wholesale costs (before fixed staff costs).'
      : undefined,
  };
}

function subsTarget(world: WorldState, pctValue: number, floor: number): number {
  const market = addressableMarket(world);
  const cappedFloor = Math.max(3, Math.min(floor, Math.ceil(market * 0.2)));
  return Math.max(cappedFloor, Math.ceil((market * pctValue) / 100));
}

function activeAgreementCount(world: WorldState, predicate: (a: WorldState['agreements'][number]) => boolean): number {
  return world.agreements.filter((a) => a.active && a.status === 'active' && predicate(a)).length;
}

function mnoStages(world: WorldState): StageDef[] {
  const market = addressableMarket(world);
  return [
    {
      title: 'Launch the network',
      description: 'Stand up your first radio sites, light up cells and win initial customers.',
      objectives: [
        { id: 'sites', label: 'Own at least 2 sites', kind: 'sites', target: 2, unit: 'count' },
        { id: 'cells', label: 'Activate at least 3 cells', kind: 'cells', target: 3, unit: 'count' },
        { id: 'subs', label: 'Win your first subscribers', kind: 'subscribers', target: subsTarget(world, 0.25, 10), unit: 'count', hint: 'After your first monthly close' },
      ],
    },
    {
      title: 'Find your customers',
      description: 'Extend coverage beyond the first sites, improve the experience and keep a clear tariff range.',
      objectives: [
        { id: 'subs', label: 'Grow subscribers', kind: 'subscribers', target: subsTarget(world, 1, 20), unit: 'count' },
        { id: 'coverage', label: 'Population coverage', kind: 'coveragePct', target: 25, unit: 'percent' },
        { id: 'satisfaction', label: 'Customer satisfaction', kind: 'satisfaction', target: 55, unit: 'percent' },
        { id: 'tariffs', label: 'Keep at least 2 active tariffs', kind: 'activeTariffs', target: 2, unit: 'count' },
      ],
    },
    {
      title: 'Earn your keep',
      description: 'Turn the business cash-flow positive with a modern 4G network.',
      objectives: [
        { id: 'subs', label: 'Grow subscribers', kind: 'subscribers', target: subsTarget(world, 2.5, 30), unit: 'count' },
        { id: 'coverage', label: 'Population coverage', kind: 'coveragePct', target: 40, unit: 'percent' },
        { id: 'satisfaction', label: 'Customer satisfaction', kind: 'satisfaction', target: 60, unit: 'percent' },
        { id: 'lte', label: 'Run at least 3 active 4G LTE cells', kind: 'lteCells', target: 3, unit: 'count' },
        profitObjective(world),
      ],
    },
    {
      title: '5G challenger',
      description: 'Launch 5G, densify the network and convert quality into market share.',
      objectives: [
        { id: 'subs', label: 'Grow subscribers', kind: 'subscribers', target: subsTarget(world, 4, 40), unit: 'count' },
        { id: 'coverage', label: 'Population coverage', kind: 'coveragePct', target: 60, unit: 'percent' },
        { id: 'satisfaction', label: 'Customer satisfaction', kind: 'satisfaction', target: 65, unit: 'percent' },
        { id: 'nr', label: 'Run at least 3 active 5G NR cells', kind: 'nrCells', target: 3, unit: 'count' },
        profitObjective(world),
      ],
    },
    {
      title: 'National champion',
      description: 'Operate a nationwide 5G network with a 5G core and a strongly profitable business.',
      objectives: [
        { id: 'subs', label: 'Become a major market player', kind: 'subscribers', target: subsTarget(world, 6, 50), unit: 'count' },
        { id: 'coverage', label: 'Population coverage', kind: 'coveragePct', target: 80, unit: 'percent' },
        { id: 'satisfaction', label: 'Customer satisfaction', kind: 'satisfaction', target: 70, unit: 'percent' },
        { id: 'nr', label: 'Run at least 8 active 5G NR cells', kind: 'nrCells', target: 8, unit: 'count' },
        { id: 'core5g', label: 'Deploy a 5G core', kind: 'has5GCore', target: 1, unit: 'flag' },
        profitObjective(world, 'profit', isSmallMarket(world) ? 1 : Math.max(25_000, Math.round(market * 0.06))),
      ],
    },
  ];
}

function mvnoStages(world: WorldState): StageDef[] {
  const market = addressableMarket(world);
  return [
    {
      title: 'Launch a brand',
      description: 'Sell tariffs under your own brand using a host MNO’s radio network.',
      objectives: [
        { id: 'tariffs', label: 'Offer at least 2 active tariffs', kind: 'activeTariffs', target: 2, unit: 'count' },
        { id: 'wholesale', label: 'Have an active MVNO wholesale agreement', kind: 'mvnoWholesale', target: 1, unit: 'count' },
        { id: 'subs', label: 'Win your first subscribers', kind: 'subscribers', target: subsTarget(world, 0.15, 10), unit: 'count' },
      ],
    },
    {
      title: 'Build a following',
      description: 'Grow a loyal base by matching prices and data allowances to customer segments.',
      objectives: [
        { id: 'subs', label: 'Grow subscribers', kind: 'subscribers', target: subsTarget(world, 0.6, 50), unit: 'count' },
        { id: 'satisfaction', label: 'Customer satisfaction', kind: 'satisfaction', target: 58, unit: 'percent' },
        { id: 'coverage', label: 'Population coverage via your host', kind: 'coveragePct', target: 20, unit: 'percent' },
      ],
    },
    {
      title: 'Profitable niche',
      description: 'Negotiate healthy wholesale terms, tune the tariff mix and cover your fixed costs.',
      objectives: [
        { id: 'subs', label: 'Grow subscribers', kind: 'subscribers', target: subsTarget(world, 1.5, 100), unit: 'count' },
        { id: 'satisfaction', label: 'Customer satisfaction', kind: 'satisfaction', target: 62, unit: 'percent' },
        profitObjective(world),
      ],
    },
    {
      title: 'Scale the virtual network',
      description: 'Become a serious challenger brand with a broad, satisfied customer base.',
      objectives: [
        { id: 'subs', label: 'Grow subscribers', kind: 'subscribers', target: subsTarget(world, 3, 200), unit: 'count' },
        { id: 'satisfaction', label: 'Customer satisfaction', kind: 'satisfaction', target: 66, unit: 'percent' },
        { id: 'coverage', label: 'Population coverage via your host', kind: 'coveragePct', target: 50, unit: 'percent' },
        profitObjective(world),
      ],
    },
    {
      title: 'Leading MVNO',
      description: 'Run a large, highly rated virtual operator with strong monthly profits.',
      objectives: [
        { id: 'subs', label: 'Reach scale', kind: 'subscribers', target: subsTarget(world, 5, 350), unit: 'count' },
        { id: 'satisfaction', label: 'Customer satisfaction', kind: 'satisfaction', target: 70, unit: 'percent' },
        { id: 'coverage', label: 'Population coverage via your host', kind: 'coveragePct', target: 70, unit: 'percent' },
        profitObjective(world, 'profit', isSmallMarket(world) ? 1 : Math.max(10_000, Math.round(market * 0.02))),
      ],
    },
  ];
}

function infraStages(world: WorldState): StageDef[] {
  const otherMNOs = Math.max(1, world.operators.filter((o) => !o.isPlayer && o.type === 'mno' && !o.ai?.bankrupt && !o.bankrupt).length);
  const tenantTarget = (n: number) => Math.max(1, Math.min(n, otherMNOs));
  const tenantCap = tenantTarget(4);
  return [
    {
      title: 'Pour the foundations',
      description: 'Build your first physical sites. You do not run radio cells — you lease space and backhaul.',
      objectives: [
        { id: 'sites', label: 'Own at least 2 sites', kind: 'sites', target: 2, unit: 'count' },
      ],
    },
    {
      title: 'First tenant',
      description: 'Sign your first passive sharing or backhaul lease agreement and start collecting rent.',
      objectives: [
        { id: 'sites', label: 'Own at least 4 sites', kind: 'sites', target: 4, unit: 'count' },
        { id: 'hosted', label: 'Active agreement hosting a tenant', kind: 'hostedAgreements', target: 1, unit: 'count' },
        { id: 'lease', label: 'Earn monthly lease revenue', kind: 'leaseRevenue', target: 1, unit: 'money', targetText: '> €0' },
      ],
    },
    {
      title: 'Regional tower company',
      description: 'Sign multiple operators to your sites and build recurring lease income.',
      objectives: [
        { id: 'sites', label: 'Own at least 7 sites', kind: 'sites', target: 7, unit: 'count' },
        { id: 'hosted', label: 'Active tenant agreements', kind: 'hostedAgreements', target: 3, unit: 'count' },
        { id: 'tenants', label: 'Distinct MNO tenants', kind: 'tenants', target: tenantTarget(2), unit: 'count' },
        { id: 'lease', label: 'Monthly lease revenue', kind: 'leaseRevenue', target: 2000, unit: 'money' },
      ],
    },
    {
      title: 'Neutral host',
      description: 'Most mobile operators in the country rely on your infrastructure.',
      objectives: [
        { id: 'sites', label: 'Own at least 11 sites', kind: 'sites', target: 11, unit: 'count' },
        { id: 'hosted', label: 'Active tenant agreements', kind: 'hostedAgreements', target: 5, unit: 'count' },
        { id: 'tenants', label: 'Distinct MNO tenants', kind: 'tenants', target: tenantTarget(3), unit: 'count' },
        { id: 'lease', label: 'Monthly lease revenue', kind: 'leaseRevenue', target: 4000, unit: 'money' },
      ],
    },
    {
      title: 'National neutral host',
      description: 'Run the country’s reference tower and backhaul platform.',
      objectives: [
        { id: 'sites', label: 'Own at least 16 sites', kind: 'sites', target: 16, unit: 'count' },
        { id: 'hosted', label: 'Active tenant agreements', kind: 'hostedAgreements', target: Math.max(6, tenantCap + 2), unit: 'count' },
        { id: 'tenants', label: 'Distinct MNO tenants', kind: 'tenants', target: tenantCap, unit: 'count' },
        { id: 'lease', label: 'Monthly lease revenue', kind: 'leaseRevenue', target: 7000, unit: 'money' },
      ],
    },
  ];
}

function careerStages(world: WorldState, track: CompanyType): StageDef[] {
  if (track === 'infra') return infraStages(world);
  if (track === 'mvno') return mvnoStages(world);
  return mnoStages(world);
}

function turnaroundStages(world: WorldState): StageDef[] {
  const t = world.turnaround;
  const initialSubs = Math.max(1, t?.initialSubscribers ?? 0);
  const player = world.operators.find((o) => o.id === world.companyId);
  void player;
  return [
    {
      title: 'Turn around the failing MNO',
      description: 'Fix the business before the legacy debt and customer churn sink the company. All objectives are checked live; claim the restructuring bonus once every goal is met.',
      objectives: [
        profitObjective(world),
        { id: 'satisfaction', label: 'Restore customer satisfaction', kind: 'satisfaction', target: 58, unit: 'percent' },
        { id: 'coverage', label: 'Rebuild population coverage', kind: 'coveragePct', target: 45, unit: 'percent' },
        { id: 'nr', label: 'Modernise: run at least 2 active 5G NR cells', kind: 'nrCells', target: 2, unit: 'count' },
        { id: 'subs', label: 'Regrow subscribers by 10% vs. crisis level', kind: 'subscribers', target: Math.ceil(initialSubs * 1.1), unit: 'count', hint: `Crisis baseline: ${fmtNumber(initialSubs)} subscribers` },
        { id: 'debt', label: 'Cut legacy debt by 10%', kind: 'debtReductionPct', target: 10, unit: 'percent', hint: 'Use the debt repayment controls in this panel.' },
      ],
    },
  ];
}

function computeMetrics(world: WorldState, player: Operator): Record<MetricKind, number> {
  const sites = world.sites.filter((s) => s.ownerId === player.id);
  const cells = world.cells.filter((c) => c.operatorId === player.id && c.active);
  const rep = player.lastReport;
  const small = isSmallMarket(world);
  const contribution = rep
    ? rep.revenue - rep.opexBreakdown.variableOps - rep.opexBreakdown.wholesaleCost - rep.opexBreakdown.roamingCost
    : 0;
  const totalMobileSubs = world.operators
    .filter((o) => o.type !== 'infra' && !o.bankrupt && !o.ai?.bankrupt)
    .reduce((s, o) => s + Math.max(0, o.subscribers), 0);
  const hosted = world.agreements.filter((a) => a.active && a.status === 'active' && a.hostId === player.id);
  const hostedTenants = new Set(hosted.filter((a) => a.type === 'passive' || a.type === 'moran' || a.type === 'mocn' || a.type === 'roaming').map((a) => a.tenantId));
  const leaseRevenue = rep ? rep.revenueBreakdown.leases + rep.revenueBreakdown.backhaulLeases : 0;
  const initialDebt = world.turnaround?.initialDebt ?? 0;
  const debt = Math.max(0, player.debt ?? 0);
  const debtReductionPct = initialDebt > 0 ? ((initialDebt - debt) / initialDebt) * 100 : 0;
  const mvnoWholesale = world.agreements.filter(
    (a) => a.active && a.status === 'active' && a.type === 'mvno_wholesale' && a.tenantId === player.id,
  ).length;
  return {
    sites: sites.length,
    cells: cells.length,
    lteCells: cells.filter((c) => c.tech === 'lte').length,
    nrCells: cells.filter((c) => c.tech === 'nr').length,
    subscribers: Math.max(0, player.subscribers),
    marketSharePct: totalMobileSubs > 0 ? (Math.max(0, player.subscribers) / totalMobileSubs) * 100 : 0,
    coveragePct: world.coveragePct[player.id] ?? 0,
    satisfaction: player.satisfaction,
    profit: rep ? (small ? contribution : rep.profit) : 0,
    leaseRevenue,
    debtReductionPct,
    activeTariffs: player.tariffs.filter((t) => t.active && isMobileTariff(t)).length,
    hostedAgreements: hosted.filter((a) => a.type === 'passive' || a.type === 'moran' || a.type === 'mocn' || a.type === 'roaming').length,
    tenantAgreements: activeAgreementCount(world, (a) => a.tenantId === player.id),
    mvnoWholesale,
    tenants: hostedTenants.size,
    has5GCore: player.core.fiveGC ? 1 : 0,
  };
}

function formatValue(unit: ObjectiveUnit, value: number): string {
  if (unit === 'percent') return `${value.toFixed(1)}%`;
  if (unit === 'money') return fmtMoney(value);
  if (unit === 'flag') return value >= 1 ? 'Yes' : 'No';
  return fmtNumber(value);
}

function formatGoal(o: ObjectiveDef): string {
  if (o.targetText) return o.targetText;
  if (o.unit === 'percent') return `${fmtNumber(o.target)}%`;
  if (o.unit === 'money') return fmtMoney(o.target);
  if (o.unit === 'flag') return 'Required';
  return fmtNumber(o.target);
}

export function buildProgression(world: WorldState): ProgressionView {
  const mode: WorldMode = world.mode ?? 'sandbox';
  const player = world.operators.find((o) => o.id === world.companyId);
  const smallMarket = isSmallMarket(world);
  const base: ProgressionView = {
    mode,
    title: 'Sandbox',
    subtitle: 'Free-play sandbox: no campaign objectives. Start a Career or Failing MNO turnaround world for structured goals.',
    stages: [],
    currentStage: 0,
    totalStages: 0,
    allComplete: false,
    activeStage: null,
    canClaim: false,
    reward: 0,
    smallMarket,
    debt: 0,
    cash: 0,
    interestRatePct: world.turnaround?.debtRatePct ?? 8,
  };
  if (!player || mode === 'sandbox') {
    if (player) {
      base.debt = Math.max(0, player.debt ?? 0);
      base.cash = player.cash;
    }
    return base;
  }
  const metrics = computeMetrics(world, player);
  base.debt = Math.max(0, player.debt ?? 0);
  base.cash = player.cash;

  if (mode === 'turnaround') {
    const defs = turnaroundStages(world);
    const claimed = !!world.turnaround?.completed;
    const reward = world.turnaround?.reward ?? 0;
    const stage: StageView = {
      index: 0,
      title: defs[0].title,
      description: defs[0].description,
      reward,
      objectives: defs[0].objectives.map((o) => {
        const current = metrics[o.kind];
        const done = current >= o.target;
        return {
          ...o, current, done,
          progress: o.target > 0 ? clamp(current / o.target, 0, 1) : done ? 1 : 0,
          currentText: formatValue(o.unit, current),
          goalText: formatGoal(o),
        };
      }),
      allDone: false,
      claimed,
      active: !claimed,
      locked: false,
      claimedAt: world.turnaround?.completedAt,
    };
    stage.allDone = stage.objectives.every((o) => o.done);
    base.track = 'mno';
    base.title = 'Failing MNO turnaround';
    base.subtitle = 'You inherited a distressed mobile operator with an old network, a falling customer base and legacy debt. Stabilise it and hit every restructuring objective.';
    base.stages = [stage];
    base.currentStage = claimed ? 1 : 0;
    base.totalStages = 1;
    base.allComplete = claimed;
    base.activeStage = claimed ? null : stage;
    base.canClaim = !claimed && stage.allDone;
    base.reward = claimed ? 0 : reward;
    return base;
  }

  // career
  const career = world.career ?? { track: player.type, stage: 0, completed: [], totalReward: 0 };
  const track = career.track ?? player.type;
  const defs = careerStages(world, track);
  const currentStage = clamp(career.stage ?? 0, 0, defs.length);
  const stages: StageView[] = defs.map((d, i) => {
    const claimed = i < currentStage;
    const active = i === currentStage;
    const completion = career.completed?.find((c) => c.stage === i);
    const objectivesViews: ObjectiveView[] = d.objectives.map((o) => {
      const current = metrics[o.kind];
      const done = current >= o.target;
      return {
        ...o, current, done,
        progress: o.target > 0 ? clamp(current / o.target, 0, 1) : done ? 1 : 0,
        currentText: formatValue(o.unit, current),
        goalText: formatGoal(o),
      };
    });
    const stage: StageView = {
      index: i,
      title: d.title,
      description: d.description,
      reward: completion?.reward ?? rewardForStage(world, i),
      objectives: objectivesViews,
      allDone: objectivesViews.every((o) => o.done),
      claimed,
      active,
      locked: i > currentStage,
      claimedAt: completion?.date,
    };
    return stage;
  });
  const activeStage = stages[currentStage] ?? null;
  base.track = track;
  base.title = `Career track · ${track === 'mno' ? 'Mobile network operator' : track === 'mvno' ? 'Mobile virtual operator' : 'Infrastructure provider'}`;
  base.subtitle = 'Grow your company through five stages. Complete every objective to unlock the reward, then claim promotion to the next stage.';
  base.stages = stages;
  base.currentStage = currentStage;
  base.totalStages = stages.length;
  base.allComplete = currentStage >= stages.length;
  base.activeStage = activeStage;
  base.canClaim = !!activeStage && activeStage.allDone;
  base.reward = activeStage ? activeStage.reward : 0;
  return base;
}

/** Claim the active career stage (or turnaround completion). Returns a real reward paid into cash. */
export function claimProgression(world: WorldState): ClaimResult {
  const player = world.operators.find((o) => o.id === world.companyId);
  if (!player) return { ok: false, error: 'Player company not found', message: 'Player company not found' };
  const mode: WorldMode = world.mode ?? 'sandbox';
  if (mode === 'sandbox') return { ok: false, error: 'Sandbox worlds have no objectives to claim', message: 'Nothing to claim' };
  const view = buildProgression(world);
  if (view.allComplete) return { ok: false, error: 'All stages are already claimed', message: 'Already complete' };
  if (!view.activeStage) return { ok: false, error: 'No active objectives', message: 'No active objectives' };
  if (!view.canClaim) {
    const remaining = view.activeStage.objectives.filter((o) => !o.done).map((o) => o.label);
    return { ok: false, error: `Objectives remaining: ${remaining.join('; ')}`, message: 'Objectives not complete' };
  }
  const reward = view.reward;
  player.cash += reward;

  if (mode === 'turnaround' && world.turnaround) {
    world.turnaround.completed = true;
    world.turnaround.completedAt = world.date;
    const msg = `Turnaround complete: ${player.name} met every restructuring objective and received the €${reward.toLocaleString()} restructuring bonus.`;
    world.events.unshift({
      id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Turnaround', operatorId: player.id,
      message: msg,
    });
    return { ok: true, reward, message: msg };
  }

  if (mode === 'career') {
    if (!world.career) world.career = { track: player.type, stage: 0, completed: [], totalReward: 0 };
    const stageIndex = view.currentStage;
    world.career.completed.push({ stage: stageIndex, date: world.date, reward });
    world.career.totalReward = (world.career.totalReward ?? 0) + reward;
    world.career.stage = Math.min(world.career.stage + 1, view.totalStages);
    const stageTitle = view.activeStage.title;
    const finished = world.career.stage >= view.totalStages;
    const msg = finished
      ? `Career complete! Stage ${stageIndex + 1} “${stageTitle}” claimed (+€${reward.toLocaleString()}). ${player.name} has finished the whole career campaign.`
      : `Career stage ${stageIndex + 1} “${stageTitle}” complete: +€${reward.toLocaleString()} reward. Next stage: ${view.stages[stageIndex + 1]?.title ?? '—'}.`;
    world.events.unshift({
      id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Career', operatorId: player.id, message: msg,
    });
    return { ok: true, reward, message: msg };
  }
  return { ok: false, error: 'Unsupported mode', message: 'Unsupported mode' };
}

// ============================================================================
// Fixed Broadband Deployment
// ============================================================================

export interface FixedDeploymentInput {
  cityName: string;
  homesPassed?: number; // for FTTH
}

export interface FixedWholesaleInput {
  hostId: string;
  tenantId: string;
  cityId: string;
  type: 'ftth_duct' | 'ftth_fiber' | 'fwa_resale';
  monthlyFeePerSub: number;
  setupFee: number;
  maxSubscribers?: number;
  durationMonths: number;
}

/** Deploy Fixed Wireless Access (FWA) in a city using existing radio coverage. */
export function deployFixedWireless(world: WorldState, operatorId: string, cityName: string): { ok: boolean; error?: string; message: string } {
  const op = world.operators.find((o) => o.id === operatorId);
  if (!op) return { ok: false, error: 'Operator not found', message: 'Operator not found' };
  if (op.type !== 'mno') return { ok: false, error: 'Only MNOs can deploy FWA', message: 'Only MNOs can deploy FWA' };
  
  const country = getCountry(world.countryCode);
  const city = country.cities.find((c) => c.name === cityName);
  if (!city) return { ok: false, error: 'City not found', message: 'City not found' };

  // Check radio coverage in this city
  const coverage = world.coveragePct[operatorId] ?? 0;
  if (coverage < 10) return { ok: false, error: 'Insufficient radio coverage for FWA (need >10% population coverage)', message: 'Insufficient coverage' };

  // Initialize fixedDeployments if needed
  if (!op.fixedDeployments) op.fixedDeployments = {};

  const key = cityKey(cityName);
  if (op.fixedDeployments[key]?.fwaActive) {
    return { ok: false, error: 'FWA already deployed in this city', message: 'FWA already deployed' };
  }

  // Cost: minimal - just CPE and core capacity
  const cost = 50_000; // €50k for core capacity upgrade and CPE inventory
  if (!world.settings.creativeMode && op.cash < cost) {
    return { ok: false, error: `Insufficient funds. FWA deployment costs €${cost.toLocaleString()}`, message: 'Insufficient funds' };
  }
  if (!world.settings.creativeMode) op.cash -= cost;

  const prev = op.fixedDeployments[key];
  op.fixedDeployments[key] = {
    cityId: key,
    cityName,
    lat: city.lat,
    lng: city.lng,
    fwaActive: true,
    fwaDeployedAt: world.date,
    ftthActive: prev?.ftthActive ?? false,
    ftthDeployedAt: prev?.ftthDeployedAt,
    ftthCost: prev?.ftthCost ?? 0,
    ftthHomesPassed: prev?.ftthHomesPassed ?? 0,
    subscribers: prev?.subscribers ?? 0,
    revenue: prev?.revenue ?? 0,
    fwaSubscribers: prev?.fwaSubscribers ?? 0,
    ftthSubscribers: prev?.ftthSubscribers ?? 0,
    adds: 0,
    churned: 0,
  };

  // FWA needs a retail plan to sell; create a default one when the operator has none.
  const tariff = ensureDefaultFixedTariff(world, op, 'fwa');

  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Fixed Broadband', operatorId: op.id,
    message: `Deployed Fixed Wireless Access (FWA) in ${cityName} (${fmtMoney(cost)}; retail plan: ${tariff.name})`,
  });

  return { ok: true, message: `FWA deployed in ${cityName}` };
}

/** Deploy Fiber to the Home (FTTH) in a city. */
export function deployFiberToHome(world: WorldState, operatorId: string, cityName: string, homesPassed: number): { ok: boolean; error?: string; message: string } {
  const op = world.operators.find((o) => o.id === operatorId);
  if (!op) return { ok: false, error: 'Operator not found', message: 'Operator not found' };
  if (op.type !== 'mno' && op.type !== 'infra') return { ok: false, error: 'Only MNOs and Infrastructure providers can deploy FTTH', message: 'Not allowed' };
  
  const country = getCountry(world.countryCode);
  const city = country.cities.find((c) => c.name === cityName);
  if (!city) return { ok: false, error: 'City not found', message: 'City not found' };

  const maxHomes = cityHouseholds(city.population); // ~45% of population = households
  const requested = Math.round(Number(homesPassed));
  if (!isFinite(requested) || requested < 100) return { ok: false, error: 'Minimum 100 homes passed required', message: 'Too few homes' };
  const actualHomes = Math.min(requested, maxHomes);
  if (actualHomes < 100) return { ok: false, error: 'Minimum 100 homes passed required', message: 'Too few homes' };

  // Initialize fixedDeployments if needed
  if (!op.fixedDeployments) op.fixedDeployments = {};

  const key = cityKey(cityName);
  if (op.fixedDeployments[key]?.ftthActive) {
    return { ok: false, error: 'FTTH already deployed in this city', message: 'FTTH already deployed' };
  }

  // Cost: €1,800-2,500 per home passed depending on density
  const costPerHome = ftthCostPerHome(city.population);
  const totalCost = actualHomes * costPerHome;

  if (!world.settings.creativeMode && op.cash < totalCost) {
    return { ok: false, error: `Insufficient funds. FTTH deployment costs €${totalCost.toLocaleString()}`, message: 'Insufficient funds' };
  }
  if (!world.settings.creativeMode) op.cash -= totalCost;

  const prev = op.fixedDeployments[key];
  op.fixedDeployments[key] = {
    cityId: key,
    cityName,
    lat: city.lat,
    lng: city.lng,
    fwaActive: prev?.fwaActive ?? false,
    fwaDeployedAt: prev?.fwaDeployedAt,
    ftthActive: true,
    ftthDeployedAt: world.date,
    ftthCost: totalCost,
    ftthHomesPassed: actualHomes,
    subscribers: prev?.subscribers ?? 0,
    revenue: prev?.revenue ?? 0,
    fwaSubscribers: prev?.fwaSubscribers ?? 0,
    ftthSubscribers: prev?.ftthSubscribers ?? 0,
    adds: 0,
    churned: 0,
  };

  // Add default FTTH tariff if none exists
  const tariff = ensureDefaultFixedTariff(world, op, 'ftth');

  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Fixed Broadband', operatorId: op.id,
    message: `Deployed FTTH in ${cityName} (${actualHomes.toLocaleString()} homes passed, €${totalCost.toLocaleString()}; retail plan: ${tariff.name})`,
  });

  return { ok: true, message: `FTTH deployed in ${cityName} (${actualHomes.toLocaleString()} homes passed)` };
}

/** Propose a fixed wholesale agreement (FTTH duct, fiber unbundling, or FWA resale). */
export function proposeFixedWholesale(world: WorldState, input: FixedWholesaleInput): { ok: boolean; error?: string; message: string } {
  const host = world.operators.find((o) => o.id === input.hostId);
  const tenant = world.operators.find((o) => o.id === input.tenantId);
  if (!host || !tenant) return { ok: false, error: 'Host or tenant not found', message: 'Operator not found' };
  if (host.id === tenant.id) return { ok: false, error: 'Host and tenant must be different', message: 'Not allowed' };
  if (host.type === 'mvno') return { ok: false, error: 'MVNOs do not own fixed infrastructure to wholesale', message: 'Not allowed' };
  if (tenant.type === 'infra') return { ok: false, error: 'Infrastructure providers cannot resell retail fixed broadband; they are wholesale hosts only', message: 'Not allowed' };
  if (host.bankrupt || host.ai?.bankrupt) return { ok: false, error: `${host.shortName} is bankrupt`, message: 'Not allowed' };
  if (tenant.bankrupt || tenant.ai?.bankrupt) return { ok: false, error: `${tenant.shortName} is bankrupt`, message: 'Not allowed' };
  if (!['ftth_duct', 'ftth_fiber', 'fwa_resale'].includes(input.type)) {
    return { ok: false, error: 'Unknown fixed wholesale agreement type', message: 'Invalid type' };
  }

  const cityKeyNormalized = cityKey(input.cityId);
  // Verify host has the fixed infrastructure matching the agreement type in the city
  const hostDep = host.fixedDeployments?.[cityKeyNormalized] ?? Object.values(host.fixedDeployments ?? {}).find((d) => cityKey(d.cityName) === cityKeyNormalized);
  if (!deploymentSupportsAgreement(hostDep, input.type)) {
    const need = input.type === 'fwa_resale' ? 'FWA' : 'FTTH';
    return { ok: false, error: `${host.shortName} has no active ${need} infrastructure in this city`, message: 'No infrastructure' };
  }
  if (!hostDep) return { ok: false, error: 'Host has no fixed infrastructure in this city', message: 'No infrastructure' };
  const cityId = hostDep.cityId;

  const fee = Number(input.monthlyFeePerSub);
  const setup = Number(input.setupFee);
  const months = Math.round(Number(input.durationMonths));
  const maxSubs = input.maxSubscribers === undefined || input.maxSubscribers === null ? undefined : Math.round(Number(input.maxSubscribers));
  if (!isFinite(fee) || fee < 0) return { ok: false, error: 'Monthly fee per subscriber must be a non-negative number', message: 'Invalid fee' };
  if (!isFinite(setup) || setup < 0) return { ok: false, error: 'Setup fee must be a non-negative number', message: 'Invalid setup fee' };
  if (!isFinite(months) || months < 1 || months > 120) return { ok: false, error: 'Duration must be between 1 and 120 months', message: 'Invalid duration' };
  if (maxSubs !== undefined && (!isFinite(maxSubs) || maxSubs < 0)) return { ok: false, error: 'Capacity limit must be a non-negative number', message: 'Invalid capacity' };

  // Check for existing agreement
  const existing = (world.fixedWholesaleAgreements ?? []).find(
    (a) => a.hostId === host.id && a.tenantId === tenant.id && a.cityId === cityId && a.active && a.status === 'active'
  );
  if (existing) return { ok: false, error: 'Active agreement already exists for this city and partner', message: 'Already exists' };

  // NPC acceptance rules: the AI side of the deal has to accept the offered terms.
  const bench = FIXED_WHOLESALE_BENCHMARKS[input.type];
  const requester = world.operators.find((o) => o.isPlayer);
  if (host.ai && tenant.isPlayer && fee < bench.hostMin - 1e-9) {
    return {
      ok: false,
      error: `${host.shortName} rejected the offer: it charges at least €${bench.hostMin}/subscriber/month for ${bench.label} (you offered €${fee.toFixed(2)})`,
      message: 'Offer rejected',
    };
  }
  if (tenant.ai && host.isPlayer && fee > bench.tenantMax + 1e-9) {
    return {
      ok: false,
      error: `${tenant.shortName} rejected the offer: it is willing to pay at most €${bench.tenantMax}/subscriber/month for ${bench.label} (you asked €${fee.toFixed(2)})`,
      message: 'Offer rejected',
    };
  }
  if (!requester && host.ai) {
    // non-player initiated deals are accepted if they clear the host minimum
    if (fee < bench.hostMin - 1e-9) return { ok: false, error: `${host.shortName} rejected: minimum €${bench.hostMin}/sub/month`, message: 'Offer rejected' };
  }
  if (months < 12) {
    return { ok: false, error: 'Fixed wholesale agreements require a minimum term of 12 months', message: 'Offer rejected' };
  }
  if (setup > 100_000) {
    return { ok: false, error: 'Setup fee above €100,000 is not accepted', message: 'Offer rejected' };
  }

  const agreement: FixedWholesaleAgreement = {
    id: nextId(world, 'fwa'),
    hostId: host.id,
    tenantId: tenant.id,
    cityId,
    type: input.type,
    monthlyFeePerSub: Math.round(fee * 100) / 100,
    setupFee: Math.round(setup * 100) / 100,
    maxSubscribers: maxSubs,
    startDate: world.date,
    durationMonths: months,
    active: true,
    status: 'active',
    note: `Fixed wholesale: ${bench.label} in ${hostDep.cityName}`,
    subscribers: 0,
    monthlyPayment: 0,
  };

  if (!Array.isArray(world.fixedWholesaleAgreements)) world.fixedWholesaleAgreements = [];
  world.fixedWholesaleAgreements.push(agreement);
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Agreements', operatorId: host.id,
    message: `Fixed wholesale agreement: ${host.shortName} ↔ ${tenant.shortName} (${bench.label} in ${hostDep.cityName}, €${agreement.monthlyFeePerSub}/sub/mo, ${months} months)`,
  });

  return { ok: true, message: `Fixed wholesale agreement created: ${host.shortName} → ${tenant.shortName} (${bench.label}, ${hostDep.cityName})` };
}

/** Terminate a fixed wholesale agreement. */
export function terminateFixedWholesale(world: WorldState, agreementId: string, requestorId: string): { ok: boolean; error?: string; message: string } {
  const idx = (world.fixedWholesaleAgreements ?? []).findIndex((a) => a.id === agreementId);
  if (idx === -1) return { ok: false, error: 'Agreement not found', message: 'Not found' };
  const ag = world.fixedWholesaleAgreements[idx];
  if (ag.hostId !== requestorId && ag.tenantId !== requestorId) {
    return { ok: false, error: 'Not a party to this agreement', message: 'Not allowed' };
  }
  if (!ag.active || ag.status !== 'active') return { ok: false, error: 'Agreement is already inactive', message: 'Already inactive' };
  ag.active = false;
  ag.status = 'terminated';
  ag.subscribers = 0;
  ag.monthlyPayment = 0;
  world.events.unshift({
    id: nextId(world, 'ev'), time: world.date, severity: 'info', category: 'Agreements', operatorId: requestorId,
    message: `Fixed wholesale agreement terminated (${ag.type} in ${ag.cityId})`,
  });
  return { ok: true, message: 'Fixed wholesale agreement terminated' };
}
