// Simulated customer reactions: short social-style feedback generated from last month's
// network and market results. Purely simulated text for gameplay feedback.

import type { CustomerReaction, ReactionSentiment, WorldState } from './types';
import { nextId } from './spectrum';
import { getOperator } from './core';

interface Candidate {
  sentiment: ReactionSentiment;
  topic: string;
  message: string;
  weight: number;
}

const MAX_REACTIONS = 40;

export function ensureReactions(world: WorldState): CustomerReaction[] {
  if (!Array.isArray(world.reactions)) world.reactions = [];
  return world.reactions;
}

/** Generate up to two customer reactions for the player from the latest month. */
export function generateCustomerReactions(world: WorldState): CustomerReaction[] {
  const list = ensureReactions(world);
  const op = getOperator(world, world.companyId);
  if (!op || op.type === 'infra') return [];
  const created: CustomerReaction[] = [];
  const last = world.customers?.lastMonth;
  const cands: Candidate[] = [];

  const newSubs = op.newSubs ?? 0;
  const churned = op.churnedSubs ?? 0;
  const sat = Math.round(op.satisfaction ?? 50);
  const base = Math.max(1, op.subscribers);
  const myCells = world.cells.filter((c) => c.operatorId === op.id && c.active);
  const saCells = myCells.filter((c) => c.tech === 'nr' && c.nrMode === 'sa');
  const outages = world.sites.filter((s) => s.ownerId === op.id && s.status === 'outage').length;
  const rep = op.lastReport;

  if (newSubs > 40 && newSubs > churned * 1.15) {
    const pct = (newSubs / base) * 100;
    cands.push({
      sentiment: pct > 4 ? 'love' : 'like',
      topic: 'Growth',
      weight: pct > 4 ? 9 : 7,
      message: pct > 4
        ? `Word is spreading! ${newSubs.toLocaleString()} new customers joined this month (+${pct.toFixed(1)}%).`
        : `${newSubs.toLocaleString()} new customers joined your network this month.`,
    });
  }
  if (churned > 40 && churned > newSubs * 1.15) {
    cands.push({
      sentiment: churned > base * 0.02 ? 'angry' : 'annoyed',
      topic: 'Churn',
      weight: 8,
      message: `${churned.toLocaleString()} customers left this month. They mention price and coverage.`,
    });
  } else if (churned > 20 && op.churnPct !== undefined && op.churnPct > 3) {
    cands.push({
      sentiment: 'annoyed',
      topic: 'Churn',
      weight: 5,
      message: `Churn is ${op.churnPct.toFixed(1)}% this month. Some customers say the offers are not attractive.`,
    });
  }
  if (sat >= 75) {
    cands.push({
      sentiment: 'love',
      topic: 'Satisfaction',
      weight: 6,
      message: `Customers rate your network ${sat}/100. "Fast and reliable" is a common comment.`,
    });
  } else if (sat < 45) {
    cands.push({
      sentiment: sat < 35 ? 'angry' : 'annoyed',
      topic: 'Satisfaction',
      weight: 8,
      message: `Customers are unhappy: satisfaction is only ${sat}/100. Improve coverage, speed or prices.`,
    });
  }
  if (outages > 0) {
    cands.push({
      sentiment: 'angry',
      topic: 'Outage',
      weight: 10,
      message: `${outages} site(s) are in outage. Customers in the area report lost signal.`,
    });
  }
  if (saCells.length > 0 && sat >= 55) {
    cands.push({
      sentiment: 'like',
      topic: '5G',
      weight: 5,
      message: `5G fans praise the new ${saCells.length} standalone cell(s) on your network.`,
    });
  }
  if (rep && rep.profit < 0 && op.cash < 0) {
    cands.push({
      sentiment: 'annoyed',
      topic: 'Finance',
      weight: 4,
      message: 'Customers worry that the company may cut service because of its financial problems.',
    });
  }
  const research = world.research?.operators?.[op.id];
  if (research) {
    const recent = Object.entries(research.completedAt ?? {}).filter(([, m]) => world.monthIndex - m <= 1);
    if (recent.length > 0) {
      cands.push({
        sentiment: 'like',
        topic: 'Technology',
        weight: 5,
        message: `Tech reviewers notice your new network features (${recent.length} research project(s) finished recently).`,
      });
    }
  }
  if (last && (last.complaints?.[op.id] ?? 0) > 0 && sat < 60) {
    cands.push({
      sentiment: 'annoyed',
      topic: 'Complaints',
      weight: 5,
      message: `${Math.round(last.complaints[op.id]).toLocaleString()} customer complaints were logged last month.`,
    });
  }
  if (cands.length === 0) {
    cands.push({
      sentiment: 'like',
      topic: 'Service',
      weight: 1,
      message: 'Customers say service is stable this month. Keep it up.',
    });
  }

  cands.sort((a, b) => b.weight - a.weight);
  for (const c of cands.slice(0, 2)) {
    const r: CustomerReaction = {
      id: nextId(world, 'rx'),
      time: world.date,
      month: world.monthIndex,
      operatorId: op.id,
      sentiment: c.sentiment,
      topic: c.topic,
      message: c.message,
    };
    list.unshift(r);
    created.push(r);
  }
  if (list.length > MAX_REACTIONS) list.length = MAX_REACTIONS;
  return created;
}
