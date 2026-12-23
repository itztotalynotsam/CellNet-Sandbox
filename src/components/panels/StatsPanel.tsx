import { useMemo, useState } from 'react';
import { useApp } from '../../store/appStore';
import { getCountry } from '../../data/countries';
import { getBand } from '../../data/bands';
import { coreSummary } from '../../sim/core';
import {
  RESEARCH_PROJECTS, formatResearchEffects, getResearch, researchEffectsFor, researchProject,
} from '../../sim/research';
import { fmtMoney, fmtNumber } from '../../sim/geo';
import { techMarketingName } from '../../sim/marketing';
import ReactionFeed from '../ReactionFeed';
import type { Operator, WorldState } from '../../sim/types';
import { Panel, Card, KV, Btn, Note, Badge, Empty } from '../ui';

const TECH_LABEL: Record<string, string> = { gsm: '2G', umts: '3G', lte: '4G', nr: '5G NR' };

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* use the fallback below */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function buildReport(world: WorldState, player: Operator): string {
  const country = getCountry(world.countryCode);
  const mySites = world.sites.filter((s) => s.ownerId === player.id);
  const myCells = world.cells.filter((c) => c.operatorId === player.id);
  const myBackhaul = world.backhaul.filter((l) => l.ownerId === player.id);
  const myLicenses = world.licenses.filter((l) => l.operatorId === player.id);
  const activeAgreements = world.agreements.filter((a) => a.active && a.status === 'active' && (a.hostId === player.id || a.tenantId === player.id));
  const lastReport = player.lastReport;
  const lastMonth = world.customers?.lastMonth;
  const marketShare = lastMonth ? (lastMonth.marketShare[player.id] ?? 0) * 100 : 0;
  const byTech = { gsm: 0, umts: 0, lte: 0, nrSa: 0, nrNsa: 0 };
  for (const c of myCells) {
    if (c.tech === 'nr') { if (c.nrMode === 'sa') byTech.nrSa++; else byTech.nrNsa++; }
    else byTech[c.tech]++;
  }
  const activeBw = myLicenses.filter((l) => l.expiresAt === null || l.expiresAt > world.date).reduce((s, l) => s + l.bandwidthMHz, 0);
  const fixedCities = Object.values(player.fixedDeployments ?? {});
  const lines: string[] = [];
  const add = (s = '') => lines.push(s);
  const kv = (k: string, v: string | number) => add(`${k}: ${v}`);

  add('CellNet Sandbox — Statistics report');
  add(`Generated: ${new Date().toISOString()}`);
  add();
  add('== WORLD ==');
  kv('World', world.name);
  kv('Country', `${country.name} (${world.countryCode}) · ${country.regulator}`);
  kv('Simulation date', new Date(world.date).toISOString().slice(0, 10));
  kv('Month index', world.monthIndex);
  kv('Game mode', world.mode ?? 'sandbox');
  kv('Creative mode', world.settings.creativeMode ? 'yes' : 'no');
  kv('Experimental mode', world.settings.experimentalMode ? 'yes' : 'no');
  kv('Marketing names', `3G: ${world.marketing?.umts ?? '3G'}; 4G: ${world.marketing?.lte ?? '4G'}; 5G NSA: ${world.marketing?.nrNsa ?? '5G'}; 5G SA: ${world.marketing?.nrSa ?? '5G'}`);
  kv('Graphics quality', world.settings.graphicsQuality ?? 'normal');
  add();
  add('== COMPANY ==');
  kv('Company', player.name);
  kv('Type', player.type === 'mno' ? 'MNO' : player.type === 'infra' ? 'Infrastructure provider' : `MVNO (${player.mvnoModel ?? 'light'})`);
  kv('Cash', fmtMoney(player.cash));
  kv('Debt', fmtMoney(player.debt ?? 0));
  kv('Employees', fmtNumber(player.employees));
  add();
  add('== FINANCE ==');
  kv('Total revenue', fmtMoney(player.totalRevenue));
  kv('Total opex', fmtMoney(player.totalOpex));
  if (lastReport) {
    kv('Last month', lastReport.month);
    kv('Last month revenue', fmtMoney(lastReport.revenue));
    kv('Last month opex', fmtMoney(lastReport.opex));
    kv('Last month profit', fmtMoney(lastReport.profit));
    kv('Last month churn', `${lastReport.churnPct.toFixed(2)}%`);
  } else {
    kv('Last monthly report', 'none yet');
  }
  kv('Fixed broadband revenue (last month)', fmtMoney(player.fixedRevenue ?? 0));
  {
    const contracts = (world.partners?.contracts ?? []).filter((c) => c.operatorId === player.id && c.status === 'active');
    kv('Active B2B contracts', contracts.length ? contracts.map((c) => `${c.clientName} (${fmtMoney(c.monthlyFee)}/mo, ${c.monthsLeft}/${c.monthsTotal} months left)`).join(' | ') : 'none');
    kv('Contract revenue (last month)', fmtMoney(lastReport?.revenueBreakdown?.contracts ?? 0));
  }
  add();
  add('== SUBSCRIBERS ==');
  kv('Mobile subscribers', fmtNumber(player.subscribers));
  kv('Mobile market share', `${marketShare.toFixed(2)}%`);
  kv('Fixed broadband subscribers', fmtNumber(player.fixedSubscribers ?? 0));
  kv('Customer satisfaction', `${Math.round(player.satisfaction)}%`);
  kv('Reputation', player.reputation !== undefined ? `${Math.round(player.reputation)}%` : '—');
  if (player.newSubs !== undefined) kv('New subscribers (last month)', fmtNumber(player.newSubs));
  if (player.churnedSubs !== undefined) kv('Churned subscribers (last month)', fmtNumber(player.churnedSubs));
  if (player.churnPct !== undefined) kv('Monthly churn', `${player.churnPct.toFixed(2)}%`);
  if (lastMonth?.arpu[player.id] !== undefined) kv('ARPU', fmtMoney(lastMonth.arpu[player.id]));
  {
    const rx = (world.reactions ?? []).filter((r) => r.operatorId === player.id).slice(0, 4);
    kv('Customer reactions', rx.length ? rx.map((r) => `[${r.sentiment}] ${r.message}`).join(' | ') : 'none');
  }
  add();
  add('== NETWORK ==');
  kv('Population coverage', `${(world.coveragePct[player.id] ?? 0).toFixed(1)}%`);
  kv('Sites', `${mySites.length} (active ${mySites.filter((s) => s.status === 'active').length}, no backhaul ${mySites.filter((s) => s.status === 'no_backhaul').length}, outage ${mySites.filter((s) => s.status === 'outage').length})`);
  kv('Cells', `${myCells.length} (active ${myCells.filter((c) => c.active).length})`);
  kv('Backhaul links', myBackhaul.length);
  kv('Active agreements', activeAgreements.length);
  kv('Fixed broadband cities', `${fixedCities.length} (FWA ${fixedCities.filter((c) => c.fwaActive).length}, FTTH ${fixedCities.filter((c) => c.ftthActive).length})`);
  kv('Tariffs', `${player.tariffs.length} (active ${player.tariffs.filter((t) => t.active).length})`);
  add();
  add('== TECHNOLOGIES ==');
  kv('Core network', coreSummary(player.core));
  kv('2G core (CS + PS)', player.core.gsm ? 'deployed' : 'not deployed');
  kv('3G core', player.core.umts ? 'deployed' : 'not deployed');
  kv('4G EPC', player.core.epc ? 'deployed' : 'not deployed');
  kv('5G Core', player.core.fiveGC ? 'deployed' : 'not deployed');
  kv('IMS (VoLTE / VoNR)', player.core.ims ? 'deployed' : 'not deployed');
  kv('2G cells', byTech.gsm);
  kv(`3G cells (marketed as ${techMarketingName(world, 'umts')})`, byTech.umts);
  kv(`4G cells (marketed as ${techMarketingName(world, 'lte')})`, byTech.lte);
  kv(`5G NR SA cells (marketed as ${techMarketingName(world, 'nr', 'sa')})`, byTech.nrSa);
  kv(`5G NR NSA cells (marketed as ${techMarketingName(world, 'nr', 'nsa')})`, byTech.nrNsa);
  kv('5G SA ready', player.core.fiveGC ? 'yes' : 'no');
  kv('VoLTE / VoNR ready', player.core.ims && player.core.epc ? 'yes' : 'no');
  {
    const rs = getResearch(world, player.id);
    const done = rs.completed.map((id) => researchProject(id)).filter((p): p is NonNullable<typeof p> => !!p);
    const active = researchProject(rs.activeId);
    kv('Research completed', `${done.length}/${RESEARCH_PROJECTS.length}`);
    kv('Researched projects', done.length ? done.map((p) => `${p.name} (${formatResearchEffects(p.effects).join(', ')})`).join(' | ') : 'none');
    kv('Research in progress', active ? `${active.name} (${Math.min(rs.activeMonths, active.months)}/${active.months} months)` : 'none');
    kv('Research bonuses', formatResearchEffects(researchEffectsFor(world, player.id)).join('; ') || 'none');
  }
  if (player.mobileApp) {
    kv('Mobile app', `${player.mobileApp.name} v${player.mobileApp.version} (${player.mobileApp.features.length} features)`);
    kv('App features', player.mobileApp.features.map((f) => f.name).join(', '));
  } else {
    kv('Mobile app', 'none');
  }
  add();
  add(`== SPECTRUM (${myLicenses.length} licenses, ${activeBw} MHz active) ==`);
  if (myLicenses.length === 0) add('- none');
  for (const l of myLicenses) {
    const band = getBand(l.bandId);
    const status = l.expiresAt === null ? 'no expiry' : l.expiresAt > world.date ? `expires ${new Date(l.expiresAt).toISOString().slice(0, 10)}` : 'expired';
    add(`- ${band?.name ?? l.bandId} [${l.bandId}] · ${TECH_LABEL[l.tech] ?? l.tech} · ${l.bandwidthMHz} MHz · DL ${l.dlLowMHz.toFixed(1)}–${l.dlHighMHz.toFixed(1)} MHz · ${l.experimental ? 'experimental' : 'licensed'} · ${status} · source: ${l.source}`);
  }
  add();
  add('== YOUR CELLS ==');
  if (myCells.length === 0) add('- none');
  for (const c of myCells) {
    const band = getBand(c.bandId);
    add(`- ${c.name} · ${TECH_LABEL[c.tech] ?? c.tech}${c.tech === 'nr' ? ` ${(c.nrMode ?? 'nsa').toUpperCase()}` : ''} · ${band?.name ?? c.bandId} · ${c.bandwidthMHz} MHz · ${c.sectors} sector(s) · ${c.txPowerDbm} dBm · ${c.active ? 'active' : 'disabled'}`);
  }
  return lines.join('\n');
}

export default function StatsPanel() {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle');
  const report = useMemo(() => {
    if (!world) return '';
    const p = world.operators.find((o) => o.id === world.companyId);
    return p ? buildReport(world, p) : '';
  }, [world, revision]);

  if (!world) return null;
  const player = world.operators.find((o) => o.id === world.companyId);
  if (!player) return null;

  const country = getCountry(world.countryCode);
  const mySites = world.sites.filter((s) => s.ownerId === player.id);
  const myCells = world.cells.filter((c) => c.operatorId === player.id);
  const myLicenses = world.licenses.filter((l) => l.operatorId === player.id);
  const lastReport = player.lastReport;
  const lastMonth = world.customers?.lastMonth;
  const marketShare = lastMonth ? (lastMonth.marketShare[player.id] ?? 0) * 100 : 0;
  const byTech = { gsm: 0, umts: 0, lte: 0, nrSa: 0, nrNsa: 0 };
  for (const c of myCells) {
    if (c.tech === 'nr') { if (c.nrMode === 'sa') byTech.nrSa++; else byTech.nrNsa++; }
    else byTech[c.tech]++;
  }
  const totalBw = myLicenses.filter((l) => l.expiresAt === null || l.expiresAt > world.date).reduce((s, l) => s + l.bandwidthMHz, 0);
  const rs = getResearch(world, player.id);
  const resEff = researchEffectsFor(world, player.id);
  const resActive = researchProject(rs.activeId);
  const resDone = rs.completed.map((id) => researchProject(id)).filter((p): p is NonNullable<typeof p> => !!p);
  const mkNames = world.marketing ?? { umts: '3G', lte: '4G', nrNsa: '5G', nrSa: '5G' };

  const doCopy = async () => {
    const ok = await copyText(report);
    setCopied(ok ? 'ok' : 'fail');
    useApp.getState().toast(ok ? 'Statistics copied to clipboard' : 'Could not copy to clipboard', ok ? 'success' : 'error');
    window.setTimeout(() => setCopied('idle'), 2500);
  };

  return (
    <Panel title="Stats" subtitle="Every company statistic, deployed technology and spectrum license in one page.">
      <Btn tone="primary" className="w-full" onClick={() => void doCopy()}>
        {copied === 'ok' ? '✓ Copied to clipboard' : copied === 'fail' ? 'Copy failed — try again' : '⧉ Copy all stats to clipboard'}
      </Btn>
      <Note tone="info">
        The copy button puts one plain-text report on the clipboard. It contains all stats, your core and radio technologies, and all spectrum licenses.
      </Note>

      <Card title="World & company">
        <KV k="World" v={world.name} />
        <KV k="Country" v={`${country.flag} ${country.name}`} />
        <KV k="Date" v={new Date(world.date).toISOString().slice(0, 10)} />
        <KV k="Mode" v={world.mode ?? 'sandbox'} />
        <KV k="Company" v={player.name} />
        <KV k="Type" v={player.type === 'mno' ? 'MNO' : player.type === 'infra' ? 'Infrastructure provider' : `MVNO (${player.mvnoModel ?? 'light'})`} />
        <KV k="Cash" v={world.settings.creativeMode ? '∞ creative' : fmtMoney(player.cash)} tone={(player.cash ?? 0) >= 0 ? 'good' : 'bad'} />
        <KV k="Debt" v={fmtMoney(player.debt ?? 0)} tone={(player.debt ?? 0) > 0 ? 'warn' : 'default'} />
        <KV k="Employees" v={fmtNumber(player.employees)} />
      </Card>

      <Card title="Finance">
        <KV k="Total revenue" v={fmtMoney(player.totalRevenue)} tone="good" />
        <KV k="Total opex" v={fmtMoney(player.totalOpex)} tone="warn" />
        {lastReport ? (
          <>
            <KV k={`Revenue (month ${lastReport.month})`} v={fmtMoney(lastReport.revenue)} />
            <KV k="Opex (last month)" v={fmtMoney(lastReport.opex)} />
            <KV k="Profit (last month)" v={fmtMoney(lastReport.profit)} tone={lastReport.profit >= 0 ? 'good' : 'bad'} />
            <KV k="Churn (last month)" v={`${lastReport.churnPct.toFixed(2)}%`} />
          </>
        ) : (
          <Empty>No monthly report yet. Run the simulation to the first monthly close.</Empty>
        )}
      </Card>

      <Card title="Partners & contracts">
        {(() => {
          const active = (world.partners?.contracts ?? []).filter((c) => c.operatorId === player.id && c.status === 'active');
          const monthly = active.reduce((s, c) => s + c.monthlyFee, 0);
          return (
            <>
              <KV k="Active contracts" v={active.length} />
              <KV k="Monthly fees" v={`${fmtMoney(monthly)}/mo`} tone={monthly > 0 ? 'good' : 'default'} />
              <KV k="Contract revenue (last month)" v={fmtMoney(lastReport?.revenueBreakdown?.contracts ?? 0)} />
              {active.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {active.map((c) => (
                    <Badge key={c.id} tone="good">{c.clientName} · {c.monthsLeft} mo</Badge>
                  ))}
                </div>
              )}
            </>
          );
        })()}
      </Card>

      <Card title="Subscribers">
        <KV k="Mobile subscribers" v={fmtNumber(player.subscribers)} />
        <KV k="Market share (mobile)" v={`${marketShare.toFixed(2)}%`} />
        <KV k="Fixed broadband subscribers" v={fmtNumber(player.fixedSubscribers ?? 0)} />
        <KV k="Satisfaction" v={`${Math.round(player.satisfaction)}%`} tone={player.satisfaction >= 60 ? 'good' : 'warn'} />
        <KV k="Reputation" v={player.reputation !== undefined ? `${Math.round(player.reputation)}%` : '—'} />
        {lastMonth?.arpu[player.id] !== undefined && <KV k="ARPU" v={fmtMoney(lastMonth.arpu[player.id])} />}
        {player.churnPct !== undefined && <KV k="Monthly churn" v={`${player.churnPct.toFixed(2)}%`} />}
      </Card>

      <Card title="Network">
        <KV k="Population coverage" v={`${(world.coveragePct[player.id] ?? 0).toFixed(1)}%`} />
        <KV k="Sites" v={mySites.length} />
        <KV k="Active sites" v={mySites.filter((s) => s.status === 'active').length} tone="good" />
        <KV k="Cells" v={`${myCells.length} (${myCells.filter((c) => c.active).length} active)`} />
        <KV k="2G / 3G / 4G cells" v={`${byTech.gsm} / ${byTech.umts} / ${byTech.lte}`} />
        <KV k="5G NR cells" v={`${byTech.nrSa} SA · ${byTech.nrNsa} NSA`} />
        <KV k="Backhaul links" v={world.backhaul.filter((l) => l.ownerId === player.id).length} />
        <KV k="Tariffs" v={`${player.tariffs.length} (${player.tariffs.filter((t) => t.active).length} active)`} />
      </Card>

      <Card title="Technologies (core & radio)">
        <KV k="Core network" v={coreSummary(player.core)} />
        <KV k="Marketing names" v={`3G → ${mkNames.umts} · 4G → ${mkNames.lte} · 5G NSA → ${mkNames.nrNsa} · 5G SA → ${mkNames.nrSa}`} />
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <Badge tone={player.core.gsm ? 'good' : 'muted'}>2G core {player.core.gsm ? '✓' : '—'}</Badge>
          <Badge tone={player.core.umts ? 'good' : 'muted'}>3G core {player.core.umts ? '✓' : '—'}</Badge>
          <Badge tone={player.core.epc ? 'good' : 'muted'}>4G EPC {player.core.epc ? '✓' : '—'}</Badge>
          <Badge tone={player.core.fiveGC ? 'good' : 'muted'}>5G Core {player.core.fiveGC ? '✓' : '—'}</Badge>
          <Badge tone={player.core.ims ? 'good' : 'muted'}>IMS {player.core.ims ? '✓' : '—'}</Badge>
        </div>
        <div className="mt-1.5">
          <KV k="5G SA ready" v={player.core.fiveGC ? 'yes' : 'no'} tone={player.core.fiveGC ? 'good' : 'warn'} />
          <KV k="VoLTE / VoNR ready" v={player.core.ims && player.core.epc ? 'yes' : 'no'} tone={player.core.ims && player.core.epc ? 'good' : 'warn'} />
          <KV k="Mobile app" v={player.mobileApp ? `${player.mobileApp.name} v${player.mobileApp.version} · ${player.mobileApp.features.length} features` : 'none'} />
        </div>
        {player.mobileApp && player.mobileApp.features.length > 0 && (
          <div className="mt-1 text-[10px] leading-snug text-slate-400">
            Features: {player.mobileApp.features.map((f) => f.name).join(', ')}
          </div>
        )}
      </Card>

      <Card title={`Research (${resDone.length}/${RESEARCH_PROJECTS.length} projects)`} right={<span className="text-[10px] text-slate-500">spent {fmtMoney(rs.totalSpent)}</span>}>
        <KV k="Lab" v={resActive ? `${resActive.name} · ${Math.min(rs.activeMonths, resActive.months)}/${resActive.months} mo` : 'idle'} tone={resActive ? 'warn' : 'default'} />
        <KV k="Downlink throughput" v={`+${resEff.capacityPct}%`} />
        <KV k="3G (HSPA) throughput" v={`+${resEff.umtsCapacityPct}%`} />
        <KV k="Receiver sensitivity" v={`+${resEff.sensitivityDb} dB`} />
        <KV k="Network latency" v={`-${resEff.latencyPct}%`} />
        <KV k="Power cost" v={`-${resEff.powerOpexPct}%`} />
        <KV k="Staff cost" v={`-${resEff.staffOpexPct}%`} />
        <KV k="Variable operations cost" v={`-${resEff.variableOpexPct}%`} />
        {resDone.length === 0 ? (
          <div className="mt-1 text-[10px] text-slate-500">No projects finished yet. Open the Research panel to start one.</div>
        ) : (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {resDone.map((p) => (
              <Badge key={p.id} tone="good">{p.name}</Badge>
            ))}
          </div>
        )}
      </Card>

      <Card title={`Spectrum (${myLicenses.length} licenses · ${totalBw} MHz active)`}>
        {myLicenses.length === 0 ? (
          <Empty>No spectrum licenses yet.</Empty>
        ) : (
          <div className="space-y-1.5">
            {myLicenses.map((l) => {
              const band = getBand(l.bandId);
              const expired = l.expiresAt !== null && l.expiresAt < world.date;
              return (
                <div key={l.id} className="rounded-md border border-slate-800 bg-slate-950/40 p-2">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <Badge tone="accent">{TECH_LABEL[l.tech] ?? l.tech}</Badge>
                      <span className="truncate text-[11px] font-medium text-slate-100">{band?.name ?? l.bandId}</span>
                    </span>
                    <span className="cn-num shrink-0 text-[11px] text-slate-300">{l.bandwidthMHz} MHz</span>
                  </div>
                  <div className="mt-1 text-[10px] leading-snug text-slate-500">
                    DL {l.dlLowMHz.toFixed(1)}–{l.dlHighMHz.toFixed(1)} MHz · {l.experimental ? 'experimental' : 'licensed'} ·{' '}
                    {l.expiresAt === null ? 'no expiry' : expired ? 'expired' : `expires ${new Date(l.expiresAt).toISOString().slice(0, 10)}`}
                  </div>
                  <div className="mt-0.5 truncate text-[9px] text-slate-600" title={l.source}>{l.source}</div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <ReactionFeed limit={8} />

      <Card title="Plain-text preview">
        <pre className="cn-scroll max-h-64 overflow-auto whitespace-pre-wrap break-words rounded bg-slate-950/70 p-2 text-[10px] leading-snug text-slate-300">{report}</pre>
      </Card>
      <div className="hidden">{revision}</div>
    </Panel>
  );
}
