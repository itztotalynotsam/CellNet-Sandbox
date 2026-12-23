import { useApp } from '../../store/appStore';
import { getCountry, COUNTRIES } from '../../data/countries';
import { BAND_DB, SIMULATED_BAND_COUNT } from '../../data/bands';
import { fmtMoney, fmtNumber, fmtMbps } from '../../sim/geo';
import { coreSummary } from '../../sim/core';
import { buildProgression } from '../../sim/progression';
import { RESEARCH_PROJECTS, getResearch, researchProject } from '../../sim/research';
import { activeContractMonthlyRevenue, ensurePartners } from '../../sim/partners';
import ReactionFeed from '../ReactionFeed';
import { Panel, Card, Stat, KV, Btn, Note, Badge } from '../ui';

export default function OverviewPanel() {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const setPanel = useApp((s) => s.setPanel);
  const openModal = useApp((s) => s.openModal);
  const refreshAllElevations = useApp((s) => s.refreshAllElevations);
  const terrainInfo = useApp((s) => s.terrainInfo);
  const elevationKey = useApp((s) => s.elevationKey);
  void elevationKey;
  if (!world) return null;
  const country = getCountry(world.countryCode);
  const player = world.operators.find((o) => o.id === world.companyId)!;
  const mySites = world.sites.filter((s) => s.ownerId === player.id);
  const myCells = world.cells.filter((c) => c.operatorId === player.id);
  const myLicenses = world.licenses.filter((l) => l.operatorId === player.id);
  const agreements = world.agreements.filter((a) => a.active && a.status === 'active' && (a.hostId === player.id || a.tenantId === player.id));
  const activeSites = world.sites.filter((s) => s.status === 'active').length;
  const outages = world.sites.filter((s) => s.status === 'outage').length;
  const lastReport = player.lastReport;
  const lastMonth = world.customers?.lastMonth;
  const coverage = world.coveragePct[player.id] ?? 0;
  const subsShare = player.type === 'infra' ? 0
    : lastMonth ? (lastMonth.marketShare[player.id] ?? 0) * 100
      : (player.subscribers / (country.population * 0.88)) * 100;
  const marketSubs = lastMonth?.totalSubscribers ?? world.operators.filter((o) => o.type !== 'infra').reduce((s, o) => s + o.subscribers, 0);
  const activeCellTypes = new Set(myCells.filter((c) => c.active).map((c) => c.tech));
  const referenceOps = world.operators.filter((o) => o.reference && o.type === 'mno').length;
  const runningAuction = world.auctions.find((a) => a.status === 'running');
  const nextAuction = world.auctions.find((a) => a.status === 'upcoming');
  const myResearch = getResearch(world, player.id);
  const activeResearch = researchProject(myResearch.activeId);
  const myContracts = ensurePartners(world).contracts.filter((c) => c.operatorId === player.id && c.status === 'active');
  const contractMonthly = activeContractMonthlyRevenue(world, player.id);
  const latestReaction = (world.reactions ?? []).find((r) => r.operatorId === player.id);
  const mode = world.mode ?? 'sandbox';
  const progression = buildProgression(world);
  const isTurnaround = mode === 'turnaround';
  const isCareer = mode === 'career';

  return (
    <Panel title="Overview" subtitle={`${country.flag} ${country.name} · ${country.regulator}`}>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Company" value={player.name} sub={player.type === 'mno' ? 'Mobile network operator' : player.type === 'infra' ? 'Infrastructure provider' : `MVNO (${player.mvnoModel ?? 'light'} model)`} />
        <Stat label="Balance" value={world.settings.creativeMode ? '∞ creative' : fmtMoney(player.cash)} sub={lastReport ? `last month ${lastReport.profit >= 0 ? '+' : ''}${fmtMoney(lastReport.profit)}` : 'no monthly report yet'} tone={(lastReport?.profit ?? 1) >= 0 ? 'good' : 'bad'} />
        <Stat label="Subscribers" value={player.type === 'infra' ? '—' : fmtNumber(player.subscribers)} sub={player.type === 'infra' ? 'not applicable' : `${subsShare.toFixed(1)}% of ${fmtNumber(marketSubs)} market subs · satisfaction ${Math.round(player.satisfaction)}%`} />
        <Stat label="Fixed broadband" value={player.type === 'infra' ? '—' : fmtNumber(player.fixedSubscribers ?? 0)} sub={player.type === 'infra' ? 'infra provider' : `${fmtMoney(player.fixedRevenue ?? 0)}/mo · FWA + FTTH + resale`} tone={(player.fixedSubscribers ?? 0) > 0 ? 'good' : 'default'} />
        <Stat label="Roaming partners" value={((world.roaming?.zoneMembers?.[player.id] ? 1 : 0) + (world.roaming?.partnerDeals?.filter((d) => d.operatorId === player.id && d.active && d.status === 'active').length ?? 0))} sub={`${world.roaming?.zoneMembers?.[player.id] ? 'RLAH zone member' : 'not in RLAH zone'} · bilateral deals`} tone={world.roaming?.zoneMembers?.[player.id] ? 'good' : 'default'} />
        <Stat label="Population coverage" value={player.type === 'infra' ? '—' : `${coverage.toFixed(1)}%`} sub="weighted by city population (monthly)" />
        <Stat label="Your sites" value={`${mySites.length}`} sub={`${activeSites} active in world · ${outages} outage(s)`} />
        <Stat label="Your cells" value={`${myCells.length}`} sub={myCells.length ? `${myCells.filter((c) => c.active).length} active · ${Array.from(activeCellTypes).join('/')}` : 'none deployed'} />
        <Stat label="Research" value={`${myResearch.completed.length}/${RESEARCH_PROJECTS.length}`} sub={activeResearch ? `${activeResearch.name} · ${Math.min(myResearch.activeMonths, activeResearch.months)}/${activeResearch.months} mo` : 'lab idle'} tone={activeResearch ? 'warn' : 'default'} />
        <Stat label="B2B contracts" value={myContracts.length} sub={myContracts.length ? `${fmtMoney(contractMonthly)}/mo active` : 'rail, airport, venue & enterprise'} tone={myContracts.length ? 'good' : 'default'} />
        <Stat label="Customer mood" value={latestReaction ? latestReaction.sentiment : '—'} sub={latestReaction ? latestReaction.message.slice(0, 64) : 'no reactions yet'} tone={latestReaction ? latestReaction.sentiment === 'love' || latestReaction.sentiment === 'like' ? 'good' : 'warn' : 'default'} />
        <Stat label="Reference incumbents" value={referenceOps} sub="simulated national operators (Operators panel)" />
        <Stat label="Spectrum auction" value={runningAuction ? `Round ${runningAuction.round}` : nextAuction ? 'Announced' : 'None active'} sub={runningAuction ? `${runningAuction.lots.filter((l) => l.status === 'open').length} open lots · bid in Auctions` : nextAuction ? `starts ${new Date(nextAuction.startAt).toISOString().slice(0, 16).replace('T', ' ')} UTC` : 'regulator schedules the next one'} tone={runningAuction ? 'warn' : 'default'} />
      </div>

      {isTurnaround && progression.activeStage && (
        <Card title="Turnaround status" right={<span className="text-[10px] text-slate-500">{progression.canClaim ? 'Ready to claim' : 'In progress'}</span>}>
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            <KV k="Debt" v={fmtMoney(progression.debt)} tone={progression.debt > 0 ? 'warn' : 'good'} />
            <KV k="Interest rate" v={`${progression.interestRatePct.toFixed(1)}%/yr`} />
            <KV k="Satisfaction" v={`${Math.round(player.satisfaction)}%`} tone={player.satisfaction >= 58 ? 'good' : 'warn'} />
            <KV k="Coverage" v={`${coverage.toFixed(1)}%`} tone={coverage >= 45 ? 'good' : 'warn'} />
            <KV k="NR cells" v={myCells.filter((c) => c.active && c.tech === 'nr').length} tone={myCells.filter((c) => c.active && c.tech === 'nr').length >= 2 ? 'good' : 'warn'} />
            <KV k="Subscribers" v={fmtNumber(player.subscribers)} tone={player.subscribers >= (progression.activeStage.objectives.find((o) => o.kind === 'subscribers')?.target ?? 0) ? 'good' : 'warn'} />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <Badge tone={progression.allComplete ? 'good' : progression.canClaim ? 'good' : 'accent'}>
              {progression.allComplete ? 'Turnaround complete' : progression.canClaim ? 'All objectives met — claim bonus' : 'Restructuring in progress'}
            </Badge>
            {progression.canClaim && !progression.allComplete && (
              <Btn tone="good" onClick={() => useApp.getState().claimProgressionAction()}>
                Claim bonus: +{fmtMoney(progression.reward)}
              </Btn>
            )}
          </div>
        </Card>
      )}

      {isCareer && !progression.allComplete && progression.activeStage && (
        <Card title={`Career: Stage ${progression.currentStage + 1} — ${progression.activeStage.title}`} right={<span className="text-[10px] text-slate-500">{progression.canClaim ? 'Ready to claim' : 'In progress'}</span>}>
          <p className="mb-2 text-[11px] text-slate-400">{progression.activeStage.description}</p>
          <div className="space-y-1">
            {progression.activeStage.objectives.map((obj) => (
              <div key={obj.id} className={`flex items-center justify-between text-[11px] p-1.5 rounded ${obj.done ? 'bg-emerald-500/10' : 'bg-slate-900/30'}`}>
                <span className={`${obj.done ? 'text-emerald-300' : 'text-slate-300'}`}>{obj.label}</span>
                <span className="text-slate-100 font-medium">{obj.currentText} / {obj.goalText}</span>
              </div>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <Badge tone={progression.canClaim ? 'good' : 'accent'}>
              {progression.canClaim ? 'All objectives met — claim promotion' : `${Math.round((progression.activeStage.objectives.filter((o) => o.done).length / progression.activeStage.objectives.length) * 100)}% complete`}
            </Badge>
            {progression.canClaim && (
              <Btn tone="good" onClick={() => useApp.getState().claimProgressionAction()}>
                Claim promotion: +{fmtMoney(progression.reward)}
              </Btn>
            )}
          </div>
        </Card>
      )}

      {isCareer && progression.allComplete && (
        <Card title="Career complete!" right={<Badge tone="good">Finished</Badge>}>
          <p className="text-[11px] text-slate-300">You have completed all 5 stages of the career campaign.</p>
          <div className="mt-2 text-sm font-semibold text-emerald-300">Total career rewards: +{fmtMoney(progression.stages.reduce((s, st) => s + st.reward, 0))}</div>
        </Card>
      )}

      {lastReport && (
        <Card title="Last monthly report" right={<span className="text-[10px] text-slate-500">month {lastReport.month}</span>}>
          <KV k="Revenue" v={fmtMoney(lastReport.revenue)} tone="good" />
          <KV k="Operating expenses" v={fmtMoney(lastReport.opex)} tone="warn" />
          <KV k="Profit" v={fmtMoney(lastReport.profit)} tone={lastReport.profit >= 0 ? 'good' : 'bad'} />
          <KV k="Churn (modelled)" v={`${lastReport.churnPct.toFixed(2)}% / month`} />
        </Card>
      )}

      <ReactionFeed limit={3} />

      <Card title="Getting started">
        <div className="grid grid-cols-2 gap-1.5">
          <Btn tone="primary" onClick={() => setPanel('construction')}>✚ Build infrastructure</Btn>
          <Btn onClick={() => setPanel('spectrum')}>≋ Acquire spectrum</Btn>
          <Btn onClick={() => setPanel('technologies')}>⌁ Core & technologies</Btn>
          <Btn onClick={() => setPanel('operators')}>⚑ Agreements & market</Btn>
          <Btn onClick={() => setPanel('subscribers')}>☺ Tariffs</Btn>
          <Btn onClick={() => setPanel('customers')}>◍ Customers & market share</Btn>
          <Btn onClick={() => setPanel('auctions')}>⚖ Spectrum auctions</Btn>
          <Btn onClick={() => setPanel('analytics')}>▥ Analytics</Btn>
          <Btn onClick={() => setPanel('research')}>🔬 Research</Btn>
          <Btn onClick={() => setPanel('stats')}>⧉ Stats &amp; copy report</Btn>
          <Btn onClick={() => setPanel('partners')}>🤝 Contracts</Btn>
          <Btn onClick={() => setPanel('branding')}>🏷 Branding</Btn>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
          Click any point on the map to open the speed and signal calculator in the right panel. Choose a site type in Construction and click the map to place it.
        </p>
      </Card>

      <Card title="Data sources & status">
        <KV k="Base map" v="OpenFreeMap (OpenStreetMap vector tiles)" />
        <KV k="Terrain" v={
          terrainInfo
            ? terrainInfo.gridSource === 'terrarium' ? 'AWS Terrain Tiles (real elevation)'
              : terrainInfo.gridSource === 'mixed' ? `Mixed real + synthetic fallback (${terrainInfo.tilesOk}/${terrainInfo.tilesTotal} tiles)`
              : 'Synthetic fallback (NOT real terrain)'
            : 'grid loading…'
        } tone={terrainInfo?.gridSource === 'synthetic' ? 'bad' : terrainInfo?.gridSource === 'mixed' ? 'warn' : 'good'} />
        <KV k="Band database" v={`${BAND_DB.length} bands · 3GPP standards + ${SIMULATED_BAND_COUNT} simulated exotic sandbox bands`} />
        <KV k="Countries" v={`${COUNTRIES.length} selectable countries`} />
        <KV k="Spectrum data" v="indicative reference data — verify with the national regulator" />
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <Badge tone="accent">{country.mcc}</Badge>
          <Badge>Core: {coreSummary(player.core)}</Badge>
          <Badge tone={agreements.length ? 'good' : 'muted'}>{agreements.length} active agreement(s)</Badge>
          <Badge>{myLicenses.length} license(s)</Badge>
        </div>
        <div className="mt-2">
          <Btn className="w-full" onClick={() => void refreshAllElevations()} title="Load a coarse terrain grid for the whole country and update all site elevations">
            Sample country terrain elevation for all sites
          </Btn>
        </div>
      </Card>

      <Note tone="info">
        <strong>Simulation scope:</strong> radio propagation, throughput, load, backhaul, sharing, subscribers and economy are simplified engineering models for gameplay. They use real formulas and public data where noted, but this is not certified planning software.
      </Note>
      <div className="text-[10px] text-slate-600">revision {revision} · speed {world.speed}× · {fmtMbps(0).slice(0, 0)}</div>
    </Panel>
  );
}


