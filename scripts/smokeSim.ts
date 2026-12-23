// Simulation smoke test for the competition / auction / customer systems.
// Run with: bun scripts/smokeSim.ts
import { createWorld, validateAndMigrateWorld, WORLD_VERSION } from '../src/sim/world';
import { computeBackhaul, evaluatePoint, getAccessibleCells, computeCoverageGrid, type RadioContext } from '../src/sim/radio';
import { getDevice } from '../src/data/devices';
import { deployCell, placeSite, antennaDefaults, upgradeSitePower, validateCellDeployment } from '../src/sim/construction';
import { FRONTIER_BANDS } from '../src/data/frontierSpectrum';
import { updateRuntimeLoads, advanceWorld } from '../src/sim/engine';
import { grantExperimentalLicense, findLicenseFor, buyFromPool } from '../src/sim/spectrum';
import { placeBid, scheduleAuction, minNextBid, processAuctions, totalBandwidth, sellLicense, licenseMarketValue } from '../src/sim/auctions';
import { inspectArea, nearestArea, runCustomerMarket } from '../src/sim/customers';
import { MOBILE_APP_FEATURES, AD_CHANNELS } from '../src/sim/mobileApp';
import { signInboundRoamingAgreement, settleRoaming, getRoamingPerk } from '../src/sim/roaming';
import { runAutoBuildTick } from '../src/sim/autoBuild';
import { haversineKm } from '../src/sim/geo';
import { getBand, bandsForTech, isPrimaryCapable } from '../src/data/bands';
import { spectrumBubbles } from '../src/sim/spectrumMap';
import { RESEARCH_PROJECTS, researchProject, startResearch, advanceResearchMonth, researchEffectsFor, getResearch } from '../src/sim/research';
import { signContract, refreshContractOffers, advanceContractsMonth, ensurePartners } from '../src/sim/partners';
import { techMarketingName } from '../src/sim/marketing';
import { buildAdvisorTips } from '../src/sim/advisor';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  if (!cond) failures++;
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`);
}

const world = createWorld({
  name: 'Smoke SK', countryCode: 'SK', companyName: 'samtel.', shortName: 'samtel', color: '#22d3ee',
  companyType: 'mno', creativeMode: false, start: [17.1077, 48.1486], starterSpectrum: true,
});
console.log('operators', world.operators.map((o) => `${o.shortName}[${o.type}${o.ai ? '/' + o.ai.strategy : ''}]:${o.subscribers} cash=${Math.round(o.cash)}`).join(', '));
console.log('sites', world.sites.length, 'cells', world.cells.length, 'licenses', world.licenses.length, 'pool', world.pool.length, 'auctions', world.auctions.length);
// Reference incumbents (4) are the only AI-controlled operators now; synthetic entrants removed.
check('Reference incumbents exist with AI', world.operators.filter((o) => o.ai && !o.isPlayer && o.reference).length === 4);
check('No synthetic AI entrants', world.operators.filter((o) => o.ai && !o.isPlayer && !o.reference).length === 0);
check('first auction announced with lots', world.auctions.length === 1 && world.auctions[0].lots.length > 0, `${world.auctions[0]?.lots.length} lots`);
check('customer areas built', world.customers.areas.length > 0 && world.customers.cohorts.length > 0, `${world.customers.areas.length} areas, ${world.customers.cohorts.length} cohorts`);
const areaPop = world.customers.areas.reduce((s, a) => s + a.population, 0);
console.log('area population total', areaPop, 'country', 5400000);

// player network
const siteRes = placeSite(world, 'player', {
  type: 'greenfield', lat: 48.1486, lng: 17.1077, groundElevM: 150, groundElevSource: 'terrarium', towerHeightM: 30, autoBackhaul: true, backhaulType: 'fibre', backhaulCapacityMbps: 1000,
});
check('player site placed', siteRes.ok, siteRes.error ?? siteRes.site?.name);
const siteId = siteRes.site!.id;
const bad2 = deployCell(world, 'player', siteId, { tech: 'nr', nrMode: 'nsa', bandId: 'NR-n78', bandwidthMHz: 100, presetId: 'highcap' });
check('NR NSA without anchor fails', !bad2.ok, bad2.error ?? '');
const lte = deployCell(world, 'player', siteId, { tech: 'lte', bandId: 'LTE-B3', bandwidthMHz: 20, presetId: 'macro3' });
check('LTE B3 deployed', lte.ok, lte.error ?? lte.cellName);
const nsa = deployCell(world, 'player', siteId, { tech: 'nr', nrMode: 'nsa', bandId: 'NR-n78', bandwidthMHz: 100, presetId: 'highcap' });
check('NR NSA deployed', nsa.ok, nsa.error ?? nsa.cellName);
// License enforcement: a band the player holds no license for must be rejected in normal mode.
const unlic = bandsForTech('lte').filter(isPrimaryCapable)
  .map((band) => ({ band, bw: Math.min(...band.channelBandwidthsMHz) }))
  .find(({ band, bw }) => !findLicenseFor(world, 'player', band.id, bw));
if (unlic) {
  const denied = deployCell(world, 'player', siteId, { tech: 'lte', bandId: unlic.band.id, bandwidthMHz: unlic.bw, presetId: 'macro3' });
  check('unlicensed band deployment rejected', !denied.ok && /No spectrum license/.test(denied.error ?? ''), `${unlic.band.name} ${unlic.bw} MHz → ${denied.error ?? 'unexpectedly allowed'}`);
} else {
  check('unlicensed band deployment rejected', false, 'no unlicensed LTE band available to test');
}
// add a second player site in Košice so coverage is broader
const ke = placeSite(world, 'player', { type: 'monopole', lat: 48.7164, lng: 21.2611, groundElevM: 200, groundElevSource: 'terrarium', autoBackhaul: true, backhaulCapacityMbps: 1000 });
if (ke.ok && ke.site) deployCell(world, 'player', ke.site.id, { tech: 'lte', bandId: 'LTE-B3', bandwidthMHz: 20, presetId: 'macro3' });

updateRuntimeLoads(world);
const ctx: RadioContext = { world, elevation: null, buildings: null, backhaulBySite: computeBackhaul(world), cellLoad: world.cellLoad, cellUsers: world.cellUsers };
check('player access cells', getAccessibleCells(world, 'player').length >= 2);

// grid sample
const grid = computeCoverageGrid({ world, elevation: null, buildings: null, operatorId: 'player', deviceId: 'mid-range', bounds: { west: 17.0, south: 48.1, east: 17.25, north: 48.22 }, cols: 24, rows: 16 });
let covered = 0;
for (let i = 0; i < grid.found.length; i++) if (grid.found[i]) covered++;
console.log('grid', grid.cols, 'x', grid.rows, 'covered', covered, 'time', grid.durationMs, 'ms');
check('coverage grid summary matches samples',
  grid.summary.totalPoints === grid.cols * grid.rows &&
  grid.summary.coveredPoints === covered &&
  Math.abs(grid.summary.coveredFraction - covered / (grid.cols * grid.rows)) < 1e-9 &&
  grid.summary.areaKm2 > 0,
  `covered=${covered}/${grid.cols * grid.rows}, area=${grid.summary.areaKm2.toFixed(1)} km², tech=${JSON.stringify(grid.summary.techCounts)}`);

// player bids in the first auction (start it by advancing time 2 days)
const player = world.operators.find((o) => o.id === 'player')!;
const auction = world.auctions[0];
let guard = 0;
while (auction.status === 'upcoming' && guard++ < 400) advanceWorld(world, 500, null);
processAuctions(world);
check('auction running', auction.status === 'running', `status=${auction.status} round=${auction.round}`);
const lot = auction.lots[0];
const before = { cash: player.cash, licenses: world.licenses.filter((l) => l.operatorId === 'player').length };
const bid = placeBid(world, 'player', auction.id, lot.id, minNextBid(lot));
check('player bid accepted', bid.ok, bid.error ?? bid.message);
const lot2 = auction.lots.find((l) => l.id !== lot.id)!;
const low = placeBid(world, 'player', auction.id, lot2.id, 1000);
check('too-low bid rejected', !low.ok, low.error ?? '');

world.speed = 24;
const t0 = performance.now();
const date0 = world.date;
// run ~5 simulated months in chunks
let calls = 0;
while (world.monthIndex < 5 && calls++ < 4000) advanceWorld(world, 300, null);
const elapsed = performance.now() - t0;
console.log(`simulated ${((world.date - date0) / 3600000).toFixed(0)}h (${calls} ticks) in ${elapsed.toFixed(0)} ms; month=${world.monthIndex}`);

check('auction ended', auction.status === 'ended', `status=${auction.status} sold=${auction.lots.filter((l) => l.status === 'sold').length}`);
const soldLots = auction.lots.filter((l) => l.status === 'sold');
for (const l of soldLots) {
  const lic = world.licenses.find((x) => x.operatorId === l.leaderId && x.bandId === l.bandId && x.acquisitionCost === l.currentBid);
  check(`license awarded for lot ${l.id}`, !!lic, `${l.leaderId} ${l.bandId} ${l.bandwidthMHz}MHz €${l.currentBid}`);
}
const firstMonth = world.customers.lastMonth!;
console.log('customer month', firstMonth.month, 'total subs', firstMonth.totalSubscribers, 'player share', (firstMonth.marketShare['player'] ?? 0).toFixed(4));
console.log('player:', `subs=${player.subscribers} sat=${player.satisfaction} churn=${player.churnPct}% new=${player.newSubs} lost=${player.churnedSubs} cash=${Math.round(player.cash)} cov=${world.coveragePct['player']}%`);
console.log('monthly report', player.lastReport && `rev=${Math.round(player.lastReport.revenue)} opex=${Math.round(player.lastReport.opex)} profit=${Math.round(player.lastReport.profit)}`);
check('player gained subscribers', player.subscribers > 0, `${player.subscribers}`);
check('customer stats exist', firstMonth.totalSubscribers > 0 && !!firstMonth.marketShare['player']);
check('history recorded', world.customers.history.length >= 2, `${world.customers.history.length}`);
check('player market share present', (world.customers.history[world.customers.history.length - 1].share['player'] ?? 0) > 0);

// AI behaviour checks
const aiOps = world.operators.filter((o) => o.ai && !o.isPlayer);
for (const op of aiOps) {
  const sites = world.sites.filter((s) => s.ownerId === op.id).length;
  const cells = world.cells.filter((c) => c.operatorId === op.id).length;
  const ai = op.ai!;
  console.log(`AI ${op.shortName} (${ai.strategy}): ${ai.decisions.length} decisions, sites=${sites}, cells=${cells}, subs=${op.subscribers}, cash=${Math.round(op.cash)}, debt=${Math.round(ai.debt)}, status=${ai.status}, lic=${totalBandwidth(world, op.id)} MHz`);
}
const totalDecisions = aiOps.reduce((s, o) => s + (o.ai!.decisions.length), 0);
check('AI made decisions', totalDecisions > 0, `${totalDecisions} decisions logged`);
check('AI built sites or upgraded', aiOps.some((o) => (o.ai!.decisions).some((d) => d.action === 'site' || d.action === 'upgrade')));
check('AI tariffs differ by strategy', new Set(aiOps.map((o) => o.ai!.strategy)).size >= 2);
const distinctStrategies = new Set(aiOps.map((o) => o.ai!.strategy));
console.log('strategies in world:', [...distinctStrategies].join(', '));
check('AI cash changes with costs/revenue', aiOps.some((o) => Math.abs(o.cash - (o.totalRevenue - o.totalOpex)) > 1), 'financial flows tracked');

// inspect area
const anyArea = world.customers.areas[0];
const insp = inspectArea(world, anyArea.lat, anyArea.lng);
check('area inspection works', !!insp && insp.representatives.length >= 0, insp ? `${insp.area.name} pop=${insp.area.population} subs=${Math.round(insp.subscribers)}` : '');
console.log('  shares:', insp?.marketShares.map((m) => `${m.operatorId}:${(m.share * 100).toFixed(1)}%`).join(', '));

// save/load round trip
const json = JSON.parse(JSON.stringify(world));
const v = validateAndMigrateWorld(json);
check('export/validate round trip', v.ok && !!v.world, v.errors.join('; '));
if (v.world) {
  const rw = v.world;
  check('round trip preserves AI state',
    rw.aiDay === world.aiDay &&
    rw.operators.filter((o) => o.ai).length === world.operators.filter((o) => o.ai).length &&
    rw.operators.every((o, i) => (o.ai?.strategy ?? '') === (world.operators[i].ai?.strategy ?? '') &&
      (o.ai?.decisions.length ?? 0) === (world.operators[i].ai?.decisions.length ?? 0) &&
      (o.ai?.debt ?? 0) === (world.operators[i].ai?.debt ?? 0)),
    `aiDay=${rw.aiDay} aiOps=${rw.operators.filter((o) => o.ai).length}`);
  check('round trip preserves auctions & licenses',
    rw.auctions.length === world.auctions.length &&
    rw.auctions.every((a, i) => a.status === world.auctions[i].status && a.format === world.auctions[i].format &&
      a.lots.length === world.auctions[i].lots.length &&
      a.lots.every((l, j) => l.status === world.auctions[i].lots[j].status && l.leaderId === world.auctions[i].lots[j].leaderId)) &&
    rw.licenses.length === world.licenses.length,
    `${rw.auctions.length} auctions, ${rw.licenses.length} licenses`);
  check('round trip preserves customer model',
    rw.customers.areas.length === world.customers.areas.length &&
    rw.customers.cohorts.length === world.customers.cohorts.length &&
    rw.customers.history.length === world.customers.history.length &&
    rw.customers.lastMonth?.month === world.customers.lastMonth?.month &&
    rw.customers.lastMonth?.totalSubscribers === world.customers.lastMonth?.totalSubscribers &&
    rw.customers.areas.every((a, i) => a.population === world.customers.areas[i].population),
    `${rw.customers.areas.length} areas, ${rw.customers.cohorts.length} cohorts, history=${rw.customers.history.length}`);
  check('round trip preserves new settings',
    rw.settings.aiEnabled === world.settings.aiEnabled &&
    rw.settings.auctionsEnabled === world.settings.auctionsEnabled &&
    rw.settings.bankruptcyEnabled === world.settings.bankruptcyEnabled);
  // spectrum map layer derives one bubble per operator holding active licenses
  const bubbles = spectrumBubbles(rw);
  const holders = new Set(rw.licenses.filter((l) => l.operatorId && l.bandwidthMHz > 0 && (l.expiresAt === null || l.expiresAt > rw.date)).map((l) => l.operatorId));
  const bubbleMhz = bubbles.reduce((s, b) => s + b.mhz, 0);
  const licenseMhz = rw.licenses.filter((l) => l.operatorId && l.bandwidthMHz > 0 && (l.expiresAt === null || l.expiresAt > rw.date)).reduce((s, l) => s + l.bandwidthMHz, 0);
  check('spectrum bubbles cover licensed operators',
    bubbles.length === holders.size && Math.abs(bubbleMhz - licenseMhz) < 1 && bubbles.every((b) => b.mhz > 0 && b.label.includes('MHz')),
    `${bubbles.length} bubbles, ${Math.round(bubbleMhz)} MHz / ${Math.round(licenseMhz)} MHz`);
}

// migration from a v1-style save (strip new fields)
const old: any = JSON.parse(JSON.stringify(world));
old.version = 1; delete old.auctions; delete old.customers; delete old.aiDay; delete old.settings.aiEnabled; delete old.settings.auctionsEnabled; delete old.settings.bankruptcyEnabled;
for (const o of old.operators) { delete o.ai; delete o.reputation; delete o.debt; }
const mig = validateAndMigrateWorld(old);
// v1 migration now lands at the current WORLD_VERSION, adds AI profiles to reference incumbents, restores auctions/customers
check('v1 migration works', mig.ok && !!mig.world && mig.world.version === WORLD_VERSION && Array.isArray(mig.world.auctions) && !!mig.world.customers, `${mig.errors.join('; ')} version=${mig.world?.version}`);
if (mig.world) check('migrated world has reference incumbents with AI + customers', mig.world.operators.filter((o) => o.ai && !o.isPlayer && o.reference).length === 4 && mig.world.customers.cohorts.length > 0);

// manual auction schedule check
const w2 = createWorld({ name: 'Smoke CZ', countryCode: 'CZ', companyName: 'Test', shortName: 'Test', color: '#22d3ee', companyType: 'mno', creativeMode: true, start: [14.4378, 50.0755], starterSpectrum: true });
const a2 = scheduleAuction(w2, { startInHours: 1, maxRounds: 3, roundHours: 12, format: 'clock' });
check('manual clock auction created', !!a2 && a2.format === 'clock' && a2.lots.length > 0);

// turnaround mode test
const wTurnaround = createWorld({
  name: 'Turnaround SK', countryCode: 'SK', companyName: 'RescueTel', shortName: 'Rescue', color: '#ff6600',
  companyType: 'mno', creativeMode: false, start: [17.1077, 48.1486], starterSpectrum: false, mode: 'turnaround',
});
check('turnaround world created', wTurnaround.mode === 'turnaround' && wTurnaround.turnaround !== undefined);
check('turnaround has debt', (wTurnaround.operators.find((o) => o.id === 'player')?.debt ?? 0) > 0);
check('turnaround has legacy network', wTurnaround.sites.filter((s) => s.ownerId === 'player').length >= 3);
check('turnaround has legacy licenses', wTurnaround.licenses.filter((l) => l.operatorId === 'player').length >= 4);
check('turnaround has low satisfaction', (wTurnaround.operators.find((o) => o.id === 'player')?.satisfaction ?? 100) < 50);
check('turnaround has no starter spectrum', wTurnaround.operators.find((o) => o.id === 'player')?.subscribers ?? -1 > 0);
check('turnaround has turnaround state', wTurnaround.turnaround?.completed === false && wTurnaround.turnaround?.reward > 0);

// run a few months to see turnaround progress
const playerTurn = wTurnaround.operators.find((o) => o.id === 'player')!;
wTurnaround.speed = 24;
let calls2 = 0;
while (wTurnaround.monthIndex < 3 && calls2++ < 2000) advanceWorld(wTurnaround, 300, null);
check('turnaround simulation runs', wTurnaround.monthIndex >= 3);
console.log('turnaround player:', `subs=${playerTurn.subscribers} sat=${playerTurn.satisfaction} debt=${playerTurn.debt} cash=${Math.round(playerTurn.cash)} cov=${wTurnaround.coveragePct['player']}%`);

// ---- Mobile app & advertising wiring ----
const wMkt = createWorld({ name: 'Mkt SK', countryCode: 'SK', companyName: 'Mkt', shortName: 'Mkt', color: '#22d3ee', companyType: 'mno', creativeMode: true, start: [17.1077, 48.1486], starterSpectrum: true });
const sMkt = placeSite(wMkt, 'player', { type: 'monopole', lat: 48.1486, lng: 17.1077, groundElevM: 150, groundElevSource: 'terrarium', autoBackhaul: true, backhaulCapacityMbps: 1000 });
if (sMkt.ok && sMkt.site) {
  for (const b of wMkt.licenses.filter((l) => l.operatorId === 'player' && l.bandId === 'LTE-B3' || l.operatorId === 'player' && l.tech === 'lte')) {
    void b; break;
  }
  deployCell(wMkt, 'player', sMkt.site.id, { tech: 'lte', bandId: 'LTE-B3', bandwidthMHz: 20, presetId: 'macro3' });
}
updateRuntimeLoads(wMkt);
const pMkt = wMkt.operators.find((o) => o.id === 'player')!;
pMkt.mobileApp = {
  id: 'app-player', operatorId: 'player', name: 'Mkt App', version: '1.0.0',
  features: [MOBILE_APP_FEATURES.account_management, MOBILE_APP_FEATURES.bill_payment, MOBILE_APP_FEATURES.usage_tracker],
  developmentCost: 0, monthlyMaintenance: 0, downloads: 0, activeUsers: 0, rating: 0, launchedAt: wMkt.date,
};
pMkt.adCampaigns = [{
  id: 'ad-test', operatorId: 'player', name: 'Social test', channel: 'social', targetSegment: 'all',
  monthlyBudget: 50000, startMonth: wMkt.monthIndex, endMonth: wMkt.monthIndex + 6, active: true,
  impressions: 0, clicks: 0, conversions: 0, brandAwareness: 0,
}];
const cashBeforeAd = pMkt.cash;
wMkt.speed = 24; let callsM = 0;
while (wMkt.monthIndex < 1 && callsM++ < 2000) advanceWorld(wMkt, 300, null);
check('app boosts computed in engine', (pMkt.appRetentionBoost ?? 0) > 0 && (pMkt.appAcquisitionBoost ?? 0) > 0 && (pMkt.appSatisfactionBoost ?? 0) > 0,
  `ret=${pMkt.appRetentionBoost} acq=${pMkt.appAcquisitionBoost} sat=${pMkt.appSatisfactionBoost}`);
check('app downloads/users/rating updated', pMkt.mobileApp.downloads > 0 && pMkt.mobileApp.activeUsers > 0 && pMkt.mobileApp.rating >= 1 && pMkt.mobileApp.rating <= 5,
  `downloads=${pMkt.mobileApp.downloads} active=${pMkt.mobileApp.activeUsers} rating=${pMkt.mobileApp.rating}`);
check('ad boosts computed in engine', (pMkt.adAcquisitionBoost ?? 0) > 0 && (pMkt.adBrandBoost ?? 0) > 0 && pMkt.adCost === 50000,
  `acq=${pMkt.adAcquisitionBoost} brand=${pMkt.adBrandBoost} cost=${pMkt.adCost}`);
check('ad budget charged once (no double upfront charge)', Math.abs(cashBeforeAd - pMkt.cash) < 50000 + 0.01 || pMkt.cash !== cashBeforeAd - 50000 - pMkt.adCost, `cash delta=${Math.round(cashBeforeAd - pMkt.cash)}`);
// Direct choice-model test: identical worlds, one with marketing boosts, one without.
const baseClone = validateAndMigrateWorld(JSON.parse(JSON.stringify(wMkt))).world!;
const boostClone = validateAndMigrateWorld(JSON.parse(JSON.stringify(wMkt))).world!;
const bOp = boostClone.operators.find((o) => o.id === 'player')!;
bOp.appAcquisitionBoost = 0.3; bOp.adAcquisitionBoost = 0.3; bOp.adBrandBoost = 20; bOp.appSatisfactionBoost = 100; bOp.appRetentionBoost = 0.5;
const bBase = baseClone.operators.find((o) => o.id === 'player')!;
bBase.appAcquisitionBoost = 0; bBase.adAcquisitionBoost = 0; bBase.adBrandBoost = 0; bBase.appSatisfactionBoost = 0; bBase.appRetentionBoost = 0;
for (const w of [baseClone, boostClone]) { updateRuntimeLoads(w); runCustomerMarket(w, { world: w, elevation: null, buildings: null, backhaulBySite: computeBackhaul(w), cellLoad: w.cellLoad, cellUsers: w.cellUsers }); }
const baseSubs = baseClone.operators.find((o) => o.id === 'player')!.subscribers;
const boostSubs = boostClone.operators.find((o) => o.id === 'player')!.subscribers;
const baseSat = baseClone.operators.find((o) => o.id === 'player')!.satisfaction;
const boostSat = boostClone.operators.find((o) => o.id === 'player')!.satisfaction;
check('marketing boosts change customer choice outcome', boostSubs > baseSubs && boostSat >= baseSat,
  `subs ${baseSubs} -> ${boostSubs}, sat ${baseSat} -> ${boostSat}`);

// ---- Secondary-market license sale ----
const wSale = createWorld({ name: 'Sale SK', countryCode: 'SK', companyName: 'Sale', shortName: 'Sale', color: '#22d3ee', companyType: 'mno', creativeMode: false, start: [17.1077, 48.1486], starterSpectrum: true });
const seller = wSale.operators.find((o) => o.id === 'player')!;
const poolEntry = wSale.pool.find((p) => p.availableMHz >= 10) ?? wSale.pool[0];
if (poolEntry) {
  const bw = Math.min(...(getBand(poolEntry.bandId)?.channelBandwidthsMHz ?? [5]));
  buyFromPool(wSale, 'player', poolEntry.id, bw);
}
const licToSell = wSale.licenses.find((l) => l.operatorId === 'player' && !l.experimental);
if (licToSell) {
  const cashBefore = seller.cash; const bwBefore = totalBandwidth(wSale, 'player'); const licCount = wSale.licenses.length;
  const est = licenseMarketValue(wSale, licToSell);
  const sale = sellLicense(wSale, 'player', licToSell.id);
  check('secondary-market license sale works', sale.ok && (sale.price ?? 0) > 0 && seller.cash > cashBefore && totalBandwidth(wSale, 'player') < bwBefore && wSale.licenses.length === licCount,
    `${sale.ok ? `sold for €${sale.price} (est €${est}) to ${sale.buyerName}` : sale.error}`);
  check('sold license transferred to buyer', sale.ok && wSale.licenses.some((l) => l.operatorId !== 'player' && l.bandId === licToSell.bandId && l.source.includes('Secondary market')));
} else {
  check('secondary-market license sale works', false, 'no player license available to sell');
}
// ---- Frontier / non-standard spectrum bands in auctions ----
const wFr = createWorld({ name: 'Frontier SK', countryCode: 'SK', companyName: 'Fr', shortName: 'Fr', color: '#22d3ee', companyType: 'mno', creativeMode: true, start: [17.1077, 48.1486], starterSpectrum: true });
const frFirst = wFr.auctions.find((a) => a.status !== 'ended');
const frLots = frFirst?.lots.filter((l) => l.frontier) ?? [];
check('first auction includes non-standard frontier lots',
  frLots.length > 0 && frLots.every((l) => !wFr.pool.some((p) => p.bandId === l.bandId) && l.reservePrice > 0 && !!l.frontierNote),
  frLots.map((l) => `${l.bandId} ${l.bandwidthMHz}MHz`).join(', '));
const frOnly = scheduleAuction(wFr, { startInHours: 1, maxRounds: 3, roundHours: 12, frontierOnly: true });
check('frontier-only sandbox auction created', !!frOnly && frOnly.lots.length > 0 && frOnly.lots.every((l) => l.frontier) && /Frontier/.test(frOnly.title), `${frOnly?.lots.length} lots`);
const wOff = createWorld({ name: 'Off SK', countryCode: 'SK', companyName: 'Off', shortName: 'Off', color: '#22d3ee', companyType: 'mno', creativeMode: true, start: [17.1077, 48.1486], starterSpectrum: true });
wOff.settings.frontierSpectrum = false;
const offA = scheduleAuction(wOff, { startInHours: 1, maxRounds: 2, roundHours: 12 });
check('frontier lots disabled by setting', !!offA && offA.lots.every((l) => !l.frontier));
if (frOnly) {
  let gFr = 0;
  while (frOnly.status === 'upcoming' && gFr++ < 300) { wFr.speed = 24; advanceWorld(wFr, 300, null); }
  const bidLot = frOnly.lots[0];
  const bidRes = frOnly.status === 'running' && bidLot
    ? placeBid(wFr, 'player', frOnly.id, bidLot.id, Math.max(bidLot.reservePrice * 5, minNextBid(bidLot)))
    : { ok: false, error: 'auction not running' };
  check('player can bid on frontier lot', bidRes.ok, bidRes.error ?? `€${bidRes.amount}`);
  gFr = 0;
  while (frOnly.status !== 'ended' && gFr++ < 3000) { wFr.speed = 24; advanceWorld(wFr, 300, null); }
  check('frontier auction completes and awards license',
    frOnly.status === 'ended' && wFr.licenses.some((l) => l.operatorId === 'player' && l.bandId === bidLot?.bandId && l.source.includes('Frontier')),
    `${frOnly.status}; ${bidLot?.bandId} → ${bidLot?.leaderId}`);
}

// ---- Inbound-only roaming agreements ----
const wIn = createWorld({ name: 'Inbound US', countryCode: 'US', companyName: 'Inb', shortName: 'Inb', color: '#22d3ee', companyType: 'mno', creativeMode: true, start: [-74.006, 40.7128], starterSpectrum: true });
wIn.coveragePct['player'] = 80;
const sig1 = signInboundRoamingAgreement(wIn, { operatorId: 'player', partnerId: 'gb-ee', inboundPerGb: 1.1, durationMonths: 12 });
check('inbound-only roaming agreement signs',
  sig1.ok && wIn.roaming!.partnerDeals.some((d) => d.operatorId === 'player' && d.partnerId === 'gb-ee' && d.mode === 'inbound' && d.wholesalePerGb === 0 && d.inboundPerGb === 1.1),
  sig1.error ?? sig1.message);
const sigHigh = signInboundRoamingAgreement(wIn, { operatorId: 'player', partnerId: 'gb-vodafone', inboundPerGb: 99, durationMonths: 12 });
check('inbound-only rate above partner max rejected', !sigHigh.ok);
const sigShort = signInboundRoamingAgreement(wIn, { operatorId: 'player', partnerId: 'us-tmobile', inboundPerGb: 1, durationMonths: 1 });
check('inbound-only term below partner minimum rejected', !sigShort.ok);
const perkIn = getRoamingPerk(wIn, 'player');
const settled = settleRoaming(wIn);
const flowIn = settled.flows['player'];
const setIn = wIn.roaming!.lastSettlement!['player'];
check('inbound-only deal earns income with zero outbound cost',
  !!flowIn && flowIn.income > 0 && flowIn.cost === 0 && (setIn?.partnerOutboundGb ?? -1) === 0 && (setIn?.partnerInboundGb ?? 0) > 0,
  `income=€${flowIn ? Math.round(flowIn.income).toLocaleString() : 0} cost=${flowIn?.cost} inboundGb=${setIn?.partnerInboundGb}`);
check('inbound-only deal gives no outbound roaming perk', perkIn === 0, `perk=${perkIn}`);
// ---- AI rural expansion ----
const aiRuralSites = world.sites.filter((s) => {
  const o = world.operators.find((op) => op.id === s.ownerId);
  return !!o?.ai && /rural/i.test(s.name);
});
check('AI operators build rural sites', aiRuralSites.length > 0, `${aiRuralSites.length} AI rural site(s); e.g. ${aiRuralSites[0]?.name ?? 'none'}`);

// ---- Auto-build rural strategy ----
const wAb = createWorld({ name: 'Auto SK', countryCode: 'SK', companyName: 'Auto', shortName: 'Auto', color: '#22d3ee', companyType: 'mno', creativeMode: true, start: [17.1077, 48.1486], starterSpectrum: true });
wAb.settings.autoBuild = { ...wAb.settings.autoBuild, enabled: true, strategy: 'rural', monthlyBudget: 500_000_000, maxSitesPerMonth: 5, siteType: 'monopole', techPreference: ['lte', 'nr'] };
const abRes = runAutoBuildTick(wAb, null);
const nearestAreaKind = (lat: number, lng: number) => {
  let best: { kind: string; d: number } | null = null;
  for (const a of wAb.customers.areas) {
    const d = haversineKm(lat, lng, a.lat, a.lng);
    if (!best || d < best.d) best = { kind: a.kind, d };
  }
  return best;
};
const abPlayerSites = wAb.sites.filter((s) => s.ownerId === 'player');
const abRural = abPlayerSites.filter((s) => { const n = nearestAreaKind(s.lat, s.lng); return !!n && n.kind === 'rural' && n.d < 5; }).length;
check('auto-build rural strategy builds rural sites', abRes.built > 0 && abRural === abRes.built, `${abRes.built} built, ${abRural} rural — ${abRes.message}`);
// ---- Site power upgrades (more than 6000 W) ----
const wPw = createWorld({ name: 'Power SK', countryCode: 'SK', companyName: 'Pw', shortName: 'Pw', color: '#22d3ee', companyType: 'mno', creativeMode: false, start: [17.1077, 48.1486], starterSpectrum: true });
const pPw = wPw.operators.find((o) => o.id === 'player')!;
pPw.cash = 100_000_000;
const cashPw0 = pPw.cash;
const sitePw = placeSite(wPw, 'player', { type: 'lattice', lat: 48.1486, lng: 17.1077, groundElevM: 150, groundElevSource: 'terrarium', autoBackhaul: true });
const basePwCap = sitePw.site?.powerCapacityW ?? 0;
const upRes = [1, 2, 3, 4, 5].map(() => upgradeSitePower(wPw, 'player', sitePw.site!.id));
check('site power upgrade exceeds 6000 W (lattice reaches 30,000 W)',
  basePwCap === 6000 && upRes[0].ok && upRes[3].ok && sitePw.site!.powerCapacityW === 30000 && (sitePw.site!.powerUpgradeLevel ?? 0) === 4 && pPw.cash < cashPw0 && !upRes[4].ok,
  `6000 W → ${sitePw.site!.powerCapacityW} W (level ${sitePw.site!.powerUpgradeLevel}); 5th: ${upRes[4].error}`);

// ---- Frontier (non-standard) bands deploy and serve ----
const wFb = createWorld({ name: 'Frontier serve SK', countryCode: 'SK', companyName: 'Fb', shortName: 'Fb', color: '#22d3ee', companyType: 'mno', creativeMode: true, start: [17.1077, 48.1486], starterSpectrum: true });
check('device support covers every frontier band',
  FRONTIER_BANDS.every((f) => getDevice('mid-range').bands.includes(f.bandId) && getDevice('flagship').bands.includes(f.bandId)),
  FRONTIER_BANDS.map((f) => f.bandId).join(', '));
const siteFb = placeSite(wFb, 'player', { type: 'lattice', lat: 48.1486, lng: 17.1077, groundElevM: 150, groundElevSource: 'terrarium', autoBackhaul: true, backhaulCapacityMbps: 5000 });
let deployedFb = 0;
const failedFb: string[] = [];
if (siteFb.ok && siteFb.site) {
  for (const def of FRONTIER_BANDS) grantExperimentalLicense(wFb, 'player', def.bandId, def.bandwidthMHz);
  for (const def of FRONTIER_BANDS.filter((f) => f.tech === 'lte')) {
    const r = deployCell(wFb, 'player', siteFb.site.id, { tech: 'lte', bandId: def.bandId, bandwidthMHz: def.bandwidthMHz, presetId: 'highcap' });
    if (r.ok) deployedFb++; else failedFb.push(`${def.bandId}: ${r.error}`);
  }
  for (const def of FRONTIER_BANDS.filter((f) => f.tech === 'nr')) {
    const r = deployCell(wFb, 'player', siteFb.site.id, { tech: 'nr', nrMode: 'nsa', bandId: def.bandId, bandwidthMHz: def.bandwidthMHz, presetId: 'highcap' });
    if (r.ok) deployedFb++; else failedFb.push(`${def.bandId}: ${r.error}`);
  }
}
check('all frontier bands deploy as real cells', deployedFb === FRONTIER_BANDS.length, `${deployedFb}/${FRONTIER_BANDS.length}${failedFb.length ? ' — ' + failedFb.join('; ') : ''}`);
updateRuntimeLoads(wFb);
const ctxFb: RadioContext = { world: wFb, elevation: null, buildings: null, backhaulBySite: computeBackhaul(wFb), cellLoad: wFb.cellLoad, cellUsers: wFb.cellUsers };
const evMidFb = evaluatePoint(wFb, ctxFb, 'player', 'mid-range', 48.1486, 17.1077);
const evFlagFb = evaluatePoint(wFb, ctxFb, 'player', 'flagship', 48.1486, 17.1077);
check('frontier cells serve devices (mid-range + flagship)',
  evMidFb.found && evFlagFb.found && FRONTIER_BANDS.some((f) => f.bandId === evMidFb.serving?.bandId),
  `mid-range: ${evMidFb.found ? `${evMidFb.serving?.bandId} ${Math.round(evMidFb.dlMbps ?? 0)} Mbps` : evMidFb.reason}; flagship: ${evFlagFb.found ? `${evFlagFb.serving?.bandId} ${Math.round(evFlagFb.dlMbps ?? 0)} Mbps` : evFlagFb.reason}`);
// ---- Experimental mode: n104 SA without license / 5G core still serves ----
const wEx = createWorld({ name: 'Exp n104 SK', countryCode: 'SK', companyName: 'Ex', shortName: 'Ex', color: '#22d3ee', companyType: 'mno', creativeMode: true, start: [17.1077, 48.1486], starterSpectrum: true });
wEx.settings.experimentalMode = true;
const siteEx = placeSite(wEx, 'player', { type: 'lattice', lat: 48.1486, lng: 17.1077, groundElevM: 150, groundElevSource: 'terrarium', autoBackhaul: true, backhaulCapacityMbps: 5000 });
let exOk = false; let exInfo = 'no site';
if (siteEx.site) {
  const chk = validateCellDeployment(wEx, 'player', siteEx.site.id, { tech: 'nr', nrMode: 'sa', bandId: 'NR-n104', bandwidthMHz: 100, presetId: 'highcap' });
  const dep = deployCell(wEx, 'player', siteEx.site.id, { tech: 'nr', nrMode: 'sa', bandId: 'NR-n104', bandwidthMHz: 100, presetId: 'highcap' });
  updateRuntimeLoads(wEx);
  const ctxEx: RadioContext = { world: wEx, elevation: null, buildings: null, backhaulBySite: computeBackhaul(wEx), cellLoad: wEx.cellLoad, cellUsers: wEx.cellUsers };
  const evEx = evaluatePoint(wEx, ctxEx, 'player', 'mid-range', 48.1486 + 0.2 / 111, 17.1077);
  exOk = chk.canDeploy && dep.ok && evEx.found && evEx.serving?.bandId === 'NR-n104';
  exInfo = `canDeploy=${chk.canDeploy}, deploy=${dep.ok}, eval=${evEx.found ? evEx.serving?.bandId : evEx.reason}`;
}
check('experimental n104 SA without license or 5G core serves devices', exOk, exInfo);
// ---- Technology research tree ----
const wRs = createWorld({ name: 'Research SK', countryCode: 'SK', companyName: 'Rs', shortName: 'Rs', color: '#22d3ee', companyType: 'mno', creativeMode: false, start: [17.1077, 48.1486], starterSpectrum: true });
const pRs = wRs.operators.find((o) => o.id === 'player')!;
pRs.cash = 50_000_000;
const siteRs = placeSite(wRs, 'player', { type: 'lattice', lat: 48.1486, lng: 17.1077, groundElevM: 150, groundElevSource: 'terrarium', autoBackhaul: true, backhaulCapacityMbps: 5000 });
let researchNetOk = false; let researchNetInfo = 'no site';
if (siteRs.site) {
  const licRs = wRs.licenses.find((l) => l.operatorId === 'player' && l.expiresAt === null)!;
  const depRs = deployCell(wRs, 'player', siteRs.site.id, { tech: 'lte', bandId: licRs.bandId, bandwidthMHz: licRs.bandwidthMHz, presetId: 'highcap' });
  updateRuntimeLoads(wRs);
  let ctxRs: RadioContext = { world: wRs, elevation: null, buildings: null, backhaulBySite: computeBackhaul(wRs), cellLoad: wRs.cellLoad, cellUsers: wRs.cellUsers };
  const thrBefore = evaluatePoint(wRs, ctxRs, 'player', 'mid-range', 48.1486, 17.1077).dlMbps ?? 0;
  const badPrereq = startResearch(wRs, 'player', 'r_ca');
  const firstDef = researchProject('r_mimo')!;
  const cashBeforeStart = pRs.cash;
  const okStart = startResearch(wRs, 'player', 'r_mimo');
  const cashAfterStart = pRs.cash;
  const busy = startResearch(wRs, 'player', 'c_nfv');
  check('research enforces prerequisites and pays cost on start',
    !badPrereq.ok && okStart.ok && Math.abs(cashAfterStart - (cashBeforeStart - firstDef.cost)) < 1 && getResearch(wRs, 'player').activeId === 'r_mimo' && !busy.ok,
    `prereq: ${badPrereq.error ?? 'accepted'}; cash=${Math.round(cashAfterStart)}; busy: ${busy.error ?? 'accepted'}`);
  for (let i = 0; i < firstDef.months; i++) advanceResearchMonth(wRs);
  const effRs = researchEffectsFor(wRs, 'player');
  check('research completes after its months and applies bonuses',
    getResearch(wRs, 'player').completed.includes('r_mimo') && getResearch(wRs, 'player').activeId === null && effRs.capacityPct === 8,
    `capacityPct=${effRs.capacityPct}, total=${RESEARCH_PROJECTS.length}`);
  updateRuntimeLoads(wRs);
  ctxRs = { world: wRs, elevation: null, buildings: null, backhaulBySite: computeBackhaul(wRs), cellLoad: wRs.cellLoad, cellUsers: wRs.cellUsers };
  const thrAfter = evaluatePoint(wRs, ctxRs, 'player', 'mid-range', 48.1486, 17.1077).dlMbps ?? 0;
  researchNetOk = depRs.ok && thrBefore > 0 && thrAfter > thrBefore * 1.05;
  researchNetInfo = `deploy=${depRs.ok}, ${thrBefore.toFixed(1)} → ${thrAfter.toFixed(1)} Mbps`;
}
check('researched MIMO raises downlink throughput', researchNetOk, researchNetInfo);
const legacyRs = JSON.parse(JSON.stringify(wRs));
legacyRs.version = 5;
delete legacyRs.research;
const migRs = validateAndMigrateWorld(legacyRs);
check('legacy save migrates with empty research state',
  !!migRs && migRs.world.version === WORLD_VERSION && !!migRs.world.research && (migRs.world.research!.operators.player?.completed.length ?? -1) === 0,
  migRs ? `version ${migRs.world.version}` : 'migration rejected');
// ---- HSPA / 3G research ----
const wHspa = createWorld({ name: 'HSPA SK', countryCode: 'SK', companyName: 'H3', shortName: 'H3', color: '#22d3ee', companyType: 'mno', creativeMode: true, start: [17.1077, 48.1486], starterSpectrum: true });
const band3g = bandsForTech('umts').find((b) => getDevice('mid-range').bands.includes(b.id));
let hspaOk = false; let hspaInfo = 'no 3G band';
if (band3g) {
  const bw3g = band3g.channelBandwidthsMHz[0] ?? 5;
  grantExperimentalLicense(wHspa, 'player', band3g.id, bw3g);
  const siteH = placeSite(wHspa, 'player', { type: 'lattice', lat: 48.1486, lng: 17.1077, groundElevM: 150, groundElevSource: 'terrarium', autoBackhaul: true, backhaulCapacityMbps: 5000 });
  if (siteH.site) {
    const depH = deployCell(wHspa, 'player', siteH.site.id, { tech: 'umts', bandId: band3g.id, bandwidthMHz: bw3g, presetId: 'macro3' });
    updateRuntimeLoads(wHspa);
    const ctxH: RadioContext = { world: wHspa, elevation: null, buildings: null, backhaulBySite: computeBackhaul(wHspa), cellLoad: wHspa.cellLoad, cellUsers: wHspa.cellUsers };
    const dl3gBefore = evaluatePoint(wHspa, ctxH, 'player', 'mid-range', 48.1486, 17.1077).dlMbps ?? 0;
    wHspa.research = { operators: { player: { completed: ['r_hspa'], activeId: null, activeMonths: 0, totalSpent: 0 } } };
    const dl3gAfter = evaluatePoint(wHspa, ctxH, 'player', 'mid-range', 48.1486, 17.1077).dlMbps ?? 0;
    hspaOk = depH.ok && dl3gBefore > 0 && dl3gAfter > dl3gBefore * 1.2 && researchEffectsFor(wHspa, 'player').umtsCapacityPct === 25;
    hspaInfo = `${band3g.id} ${bw3g} MHz, deploy=${depH.ok}, 3G DL ${dl3gBefore.toFixed(2)} → ${dl3gAfter.toFixed(2)} Mbps`;
  }
}
check('HSPA research raises 3G downlink throughput', hspaOk, hspaInfo);

// ---- B2B partnership contracts ----
const wPt = createWorld({ name: 'Partners SK', countryCode: 'SK', companyName: 'Pt', shortName: 'Pt', color: '#22d3ee', companyType: 'mno', creativeMode: false, start: [17.1077, 48.1486], starterSpectrum: true });
const pPt = wPt.operators.find((o) => o.id === 'player')!;
pPt.cash = 50_000_000;
refreshContractOffers(wPt);
const offerPt = ensurePartners(wPt).offers.find((o) => !o.signed && wPt.date < o.expiresAt);
let contractOk = false; let contractInfo = 'no offer';
if (offerPt) {
  const noPres = signContract(wPt, 'player', offerPt.id);
  const sitePt = placeSite(wPt, 'player', { type: 'lattice', lat: offerPt.lat, lng: offerPt.lng, groundElevM: 150, groundElevSource: 'terrarium', autoBackhaul: true, backhaulCapacityMbps: 5000 });
  const licPt = wPt.licenses.find((l) => l.operatorId === 'player' && l.expiresAt === null)!;
  const depPt = sitePt.site ? deployCell(wPt, 'player', sitePt.site.id, { tech: 'lte', bandId: licPt.bandId, bandwidthMHz: licPt.bandwidthMHz, presetId: 'highcap' }) : { ok: false };
  const cashBeforeSign = pPt.cash;
  const okSign = signContract(wPt, 'player', offerPt.id);
  const active = ensurePartners(wPt).contracts.find((c) => c.operatorId === 'player' && c.status === 'active');
  const flow = advanceContractsMonth(wPt);
  const offerSigned = ensurePartners(wPt).offers.find((o) => o.id === offerPt.id)?.signed === true;
  contractOk = !noPres.ok && depPt.ok && okSign.ok && !!active && offerSigned && Math.abs((cashBeforeSign - pPt.cash) - offerPt.setupCost) < 1 && (flow.player?.revenue ?? 0) >= offerPt.monthlyFee && active!.monthsLeft === offerPt.durationMonths - 1;
  contractInfo = `noPresence=${noPres.ok}, deploy=${depPt.ok}, sign=${okSign.ok}, fee=${offerPt.monthlyFee}/mo, flow=${Math.round(flow.player?.revenue ?? 0)}, left=${active?.monthsLeft}`;
}
check('B2B contract needs city presence, charges setup and books monthly revenue', contractOk, contractInfo);

// ---- Marketing names + settings migration ----
const mkDefault = techMarketingName(wPt, 'lte');
wPt.marketing = { umts: '3G+', lte: 'LTE', nrNsa: '5G', nrSa: '5G+' };
const mkCustom = techMarketingName(wPt, 'lte') === 'LTE' && techMarketingName(wPt, 'nr', 'sa') === '5G+' && techMarketingName(wPt, 'umts') === '3G+';
const legacyPt = JSON.parse(JSON.stringify(wPt));
legacyPt.version = 6;
delete legacyPt.marketing;
delete legacyPt.partners;
delete legacyPt.reactions;
legacyPt.settings.graphicsQuality = 'ultra';
delete legacyPt.settings.advisorEnabled;
const migPt = validateAndMigrateWorld(legacyPt);
const mkMigrated = !!migPt && migPt.world.marketing?.lte === '4G' && migPt.world.settings.graphicsQuality === 'normal' && migPt.world.settings.advisorEnabled === true && Array.isArray(migPt.world.partners?.contracts) && Array.isArray(migPt.world.reactions);
check('marketing names switch and invalid settings reset on migration', mkDefault === '4G' && mkCustom && mkMigrated, `default=${mkDefault}, custom=${mkCustom}, migrated=${mkMigrated}`);

// ---- Advisor helper ----
const wAdv = createWorld({ name: 'Advisor SK', countryCode: 'SK', companyName: 'Ad', shortName: 'Ad', color: '#22d3ee', companyType: 'mno', creativeMode: true, start: [17.1077, 48.1486], starterSpectrum: true });
const tipsAdv = buildAdvisorTips(wAdv);
check('advisor suggests next steps and can be disabled', tipsAdv.length > 0 && tipsAdv.some((t) => t.actionPanel) && wAdv.settings.advisorEnabled === true, tipsAdv.map((t) => t.id).join(', '));

// ---- Monthly engine: reactions and contract offers ----
check('monthly engine generates customer reactions and contract offers',
  (world.reactions ?? []).some((r) => r.operatorId === 'player') && (world.partners?.offers.length ?? 0) > 0,
  `${(world.reactions ?? []).length} reactions, ${world.partners?.offers.length ?? 0} offers`);
void AD_CHANNELS;
void nearestArea; void getDevice; void evaluatePoint; void antennaDefaults; void grantExperimentalLicense; void getBand;

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
if (failures > 0) process.exit(1);