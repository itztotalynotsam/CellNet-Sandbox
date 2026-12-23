// Advisor helper: simple next-step suggestions computed from the current world state.

import type { WorldState } from './types';
import { getOperator } from './core';
import { RESEARCH_PROJECTS, getResearch, researchEffectsFor } from './research';
import { ensurePartners, hasCityPresence } from './partners';
import { isMobileTariff } from './customers';

export interface AdvisorTip {
  id: string;
  urgency: 'urgent' | 'tip' | 'done';
  text: string;
  actionPanel?: string;
  actionLabel?: string;
}

/** Compute a short ordered list of suggested next steps for the player. */
export function buildAdvisorTips(world: WorldState): AdvisorTip[] {
  const op = getOperator(world, world.companyId);
  if (!op) return [];
  const tips: AdvisorTip[] = [];
  const mySites = world.sites.filter((s) => s.ownerId === op.id);
  const myCells = world.cells.filter((c) => c.operatorId === op.id && c.active);
  const activeTariffs = op.tariffs.filter((t) => t.active && isMobileTariff(t));
  const creative = world.settings.creativeMode;

  if (op.type !== 'infra') {
    if (mySites.length === 0) {
      tips.push({ id: 'first-site', urgency: 'urgent', text: 'You have no sites. Place your first site to start building a network.', actionPanel: 'construction', actionLabel: 'Build site' });
    } else if (myCells.length === 0) {
      tips.push({ id: 'first-cell', urgency: 'urgent', text: 'You have a site but no active cells. Deploy a cell to serve customers.', actionPanel: 'construction', actionLabel: 'Deploy cell' });
    }
    if (activeTariffs.length === 0) {
      tips.push({ id: 'first-tariff', urgency: 'urgent', text: 'You have no active mobile tariff. Create a plan to sell to customers.', actionPanel: 'subscribers', actionLabel: 'Open tariffs' });
    }
    if (op.type === 'mno' && myCells.length === 0 && world.licenses.filter((l) => l.operatorId === op.id).length === 0) {
      tips.push({ id: 'spectrum', urgency: 'tip', text: 'You need spectrum to deploy cells. Buy a license or win an auction.', actionPanel: 'spectrum', actionLabel: 'Spectrum' });
    }
  }
  if (!creative && op.cash < 0) {
    tips.push({ id: 'cash-negative', urgency: 'urgent', text: `Your cash is negative (${Math.round(op.cash).toLocaleString()} €). Cut costs or raise revenue now.`, actionPanel: 'economy', actionLabel: 'Economy' });
  }
  const running = world.auctions.find((a) => a.status === 'running');
  if (running) {
    const leading = running.lots.some((l) => l.leaderId === op.id);
    if (!leading) {
      tips.push({ id: 'auction', urgency: 'tip', text: `Spectrum auction "${running.title}" is in round ${running.round}. Place a bid before it ends.`, actionPanel: 'auctions', actionLabel: 'Auctions' });
    }
  }
  const rs = getResearch(world, op.id);
  if (!rs.activeId && rs.completed.length < RESEARCH_PROJECTS.length) {
    const next = RESEARCH_PROJECTS.find((p) => !rs.completed.includes(p.id) && p.requires.every((r) => rs.completed.includes(r)));
    if (next && (creative || op.cash >= next.cost)) {
      tips.push({ id: 'research', urgency: 'tip', text: `Your research lab is idle. Start "${next.name}" for ${Math.round(next.cost / 1e5) / 10}M €.`, actionPanel: 'research', actionLabel: 'Research' });
    }
  }
  if (op.type !== 'infra') {
    const ps = ensurePartners(world);
    const offer = ps.offers.find((o) => !o.signed && world.date < o.expiresAt && hasCityPresence(world, op.id, o.lat, o.lng));
    if (offer) {
      tips.push({ id: 'contract', urgency: 'tip', text: `Contract offer available in ${offer.cityName}: ${offer.clientName} pays ${Math.round(offer.monthlyFee).toLocaleString()} €/month.`, actionPanel: 'partners', actionLabel: 'Contracts' });
    }
  }
  if (op.type !== 'infra' && op.subscribers > 500 && op.satisfaction < 50) {
    tips.push({ id: 'satisfaction', urgency: 'urgent', text: `Customer satisfaction is low (${Math.round(op.satisfaction)}/100). Improve coverage, speed or prices before subscribers leave.`, actionPanel: 'subscribers', actionLabel: 'Plans' });
  }
  if (op.type !== 'infra' && myCells.length > 0 && (world.coveragePct[op.id] ?? 0) < 30 && myCells.filter((c) => c.tech === 'lte' || c.tech === 'nr').length > 0) {
    tips.push({ id: 'coverage', urgency: 'tip', text: `Population coverage is ${(world.coveragePct[op.id] ?? 0).toFixed(1)}%. Add sites or higher-power cells in cities.`, actionPanel: 'customers', actionLabel: 'Coverage' });
  }
  if (op.type === 'mno' && myCells.length > 0 && !myCells.some((c) => c.tech === 'nr') && !myCells.some((c) => c.tech === 'lte')) {
    tips.push({ id: 'upgrade-tech', urgency: 'tip', text: 'You only run 2G/3G. Deploy LTE for faster data and lower cost per GB.', actionPanel: 'technologies', actionLabel: 'Network tech' });
  }
  if (tips.length === 0) {
    tips.push({ id: 'all-good', urgency: 'done', text: 'Your network looks healthy. Watch events and expand where demand grows.' });
  }
  const order = { urgent: 0, tip: 1, done: 2 } as const;
  tips.sort((a, b) => order[a.urgency] - order[b.urgency]);
  void researchEffectsFor;
  return tips.slice(0, 6);
}
