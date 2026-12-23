import { useMemo, useState } from 'react';
import { useApp } from '../../store/appStore';
import { getCountry } from '../../data/countries';
import { fmtMoney, fmtNumber } from '../../sim/geo';
import {
  FIXED_WHOLESALE_BENCHMARKS, activeFixedTariffs, cityHouseholds, cityKey, ftthCostPerHome,
} from '../../sim/fixed';
import { formatSimDate } from '../TopBar';
import { Panel, Card, KV, Btn, Badge, Note, Stat, Field, NumInput, Select, Empty, Toggle } from '../ui';
import type { FixedDeployment, FixedWholesaleAgreement, Operator } from '../../sim/types';

const TYPE_LABEL: Record<FixedWholesaleAgreement['type'], string> = {
  ftth_duct: 'FTTH duct access',
  ftth_fiber: 'FTTH fiber unbundling',
  fwa_resale: 'FWA resale',
};

function supportedTypes(dep: FixedDeployment | undefined): FixedWholesaleAgreement['type'][] {
  if (!dep) return [];
  const out: FixedWholesaleAgreement['type'][] = [];
  if (dep.ftthActive) out.push('ftth_duct', 'ftth_fiber');
  if (dep.fwaActive) out.push('fwa_resale');
  return out;
}

function hasActiveFixedDep(o: Operator | undefined): boolean {
  if (!o) return false;
  return Object.values(o.fixedDeployments ?? {}).some((d) => d.ftthActive || d.fwaActive);
}

export default function FixedBroadbandPanel() {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const setPanel = useApp((s) => s.setPanel);
  const deployFixedWirelessAction = useApp((s) => s.deployFixedWirelessAction);
  const deployFiberAction = useApp((s) => s.deployFiberAction);
  const proposeFixedWholesaleAction = useApp((s) => s.proposeFixedWholesaleAction);
  const terminateFixedWholesaleAction = useApp((s) => s.terminateFixedWholesaleAction);
  void revision;

  const [homesPassed, setHomesPassed] = useState(5000);
  const [ftthCity, setFtthCity] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // fixed wholesale form state (two-sided: player can be host or tenant)
  const [wRole, setWRole] = useState<'host' | 'tenant'>('host');
  const [wHostId, setWHostId] = useState('');
  const [wTenantId, setWTenantId] = useState('');
  const [wCityId, setWCityId] = useState('');
  const [wType, setWType] = useState<FixedWholesaleAgreement['type']>('ftth_duct');
  const [wFee, setWFee] = useState(5);
  const [wSetup, setWSetup] = useState(10000);
  const [wDuration, setWDuration] = useState(24);
  const [wLimitCapacity, setWLimitCapacity] = useState(false);
  const [wMaxSubs, setWMaxSubs] = useState(500);

  const country = world ? getCountry(world.countryCode) : null;
  const player = world?.operators.find((o) => o.id === world.companyId);

  const eligibleHosts = useMemo(() => {
    if (!world) return [];
    return world.operators.filter((o) => o.id !== world.companyId && o.type !== 'mvno' && !o.bankrupt && !o.ai?.bankrupt && hasActiveFixedDep(o));
  }, [world, revision]);

  const tenantCandidates = useMemo(() => {
    if (!world) return [];
    return world.operators.filter((o) => o.id !== world.companyId && o.type !== 'infra' && !o.bankrupt && !o.ai?.bankrupt);
  }, [world, revision]);

  if (!world || !country || !player) return null;

  const cities = country.cities;
  const fixedDeployments = player.fixedDeployments ?? {};
  const coverage = world.coveragePct[player.id] ?? 0;
  const deps = Object.values(fixedDeployments);
  const fwaCities = deps.filter((d) => d.fwaActive).length;
  const ftthCities = deps.filter((d) => d.ftthActive).length;
  const totalFtthCost = deps.reduce((s, d) => s + (d.ftthCost ?? 0), 0);
  const ownSubs = deps.reduce((s, d) => s + (d.subscribers ?? 0), 0);
  const ownFwaSubs = deps.reduce((s, d) => s + (d.fwaSubscribers ?? 0), 0);
  const ownFtthSubs = deps.reduce((s, d) => s + (d.ftthSubscribers ?? 0), 0);
  const ownAdds = deps.reduce((s, d) => s + (d.adds ?? 0), 0);
  const ownChurned = deps.reduce((s, d) => s + (d.churned ?? 0), 0);
  const fwaPlanCount = activeFixedTariffs(player, 'fwa').length;
  const ftthPlanCount = activeFixedTariffs(player, 'ftth').length;
  const resaleSubs = player.fixedWholesaleSubs ?? 0;
  const resaleRevenue = player.fixedWholesaleRevenue ?? 0;
  const totalFixedSubs = player.fixedSubscribers ?? 0;
  const totalFixedRevenue = player.fixedRevenue ?? 0;
  const lastFixedRev = player.lastReport?.revenueBreakdown.fixedBroadband;

  // Cities where FWA can be deployed (global mobile coverage > 10% and not already deployed)
  const availableForFwa = cities.filter((city) => coverage > 10 && !fixedDeployments[cityKey(city.name)]?.fwaActive);
  // Cities where FTTH can be deployed (not already deployed)
  const availableForFtth = cities.filter((city) => !fixedDeployments[cityKey(city.name)]?.ftthActive);
  const selectedFtthCity = availableForFtth.find((c) => c.name === ftthCity) ?? availableForFtth[0];
  const ftthMaxHomes = selectedFtthCity ? cityHouseholds(selectedFtthCity.population) : 0;
  const ftthClampedHomes = selectedFtthCity ? Math.max(100, Math.min(Math.round(homesPassed), ftthMaxHomes)) : 0;
  const ftthEstCost = selectedFtthCity ? ftthClampedHomes * ftthCostPerHome(selectedFtthCity.population) : 0;

  // All fixed wholesale agreements involving the player (active + history)
  const fixedAgreements = (world.fixedWholesaleAgreements ?? []).filter(
    (a) => a.hostId === player.id || a.tenantId === player.id,
  );
  const opName = (id: string) => world.operators.find((o) => o.id === id)?.shortName ?? id;
  const cityNameFor = (ag: FixedWholesaleAgreement) => {
    const hostDep = world.operators.find((o) => o.id === ag.hostId)?.fixedDeployments?.[ag.cityId];
    return hostDep?.cityName ?? ag.cityId.replace(/_/g, ' ');
  };

  // ---- wholesale form derivation (real eligibility rules from proposeFixedWholesale) ----
  const playerCanHost = player.type !== 'mvno' && deps.some((d) => d.ftthActive || d.fwaActive);
  const playerCanTenant = player.type !== 'infra';
  const effectiveRole: 'host' | 'tenant' = wRole === 'host' && !playerCanHost ? 'tenant' : wRole === 'tenant' && !playerCanTenant ? 'host' : wRole;
  const hostOp = effectiveRole === 'host' ? player : (world.operators.find((o) => o.id === wHostId && eligibleHosts.some((h) => h.id === o.id)) ?? eligibleHosts[0]);
  const tenantOp = effectiveRole === 'tenant' ? player : (world.operators.find((o) => o.id === wTenantId && tenantCandidates.some((h) => h.id === o.id)) ?? tenantCandidates[0]);
  const hostDeps = Object.values(hostOp?.fixedDeployments ?? {}).filter((d) => d.ftthActive || d.fwaActive);
  const chosenDep = hostDeps.find((d) => d.cityId === wCityId) ?? hostDeps[0];
  const allowedTypes = supportedTypes(chosenDep);
  const effType: FixedWholesaleAgreement['type'] = allowedTypes.includes(wType) ? wType : (allowedTypes[0] ?? 'ftth_duct');
  const bench = FIXED_WHOLESALE_BENCHMARKS[effType];
  const hostIsAI = !!hostOp?.ai;
  const tenantIsAI = !!tenantOp?.ai;
  const suggestedFee = effectiveRole === 'tenant' ? bench.hostMin : bench.tenantMax;
  const needKind: 'fwa' | 'ftth' = effType === 'fwa_resale' ? 'fwa' : 'ftth';
  const hostHasPlan = hostOp ? activeFixedTariffs(hostOp, needKind).length > 0 : false;
  const tenantHasPlan = tenantOp ? activeFixedTariffs(tenantOp, needKind).length > 0 : false;
  const feeFloor = hostIsAI ? bench.hostMin : 0;
  const feeCeil = tenantIsAI ? bench.tenantMax : Infinity;
  const feeOk = isFinite(wFee) && wFee >= feeFloor - 1e-9 && wFee <= feeCeil + 1e-9;
  const setupOk = isFinite(wSetup) && wSetup >= 0 && wSetup <= 100_000;
  const durationOk = isFinite(wDuration) && Math.round(wDuration) >= 12 && Math.round(wDuration) <= 120;
  const capacityOk = !wLimitCapacity || (isFinite(wMaxSubs) && wMaxSubs > 0);
  const canSubmit = !!hostOp && !!tenantOp && !!chosenDep && allowedTypes.length > 0 && feeOk && setupOk && durationOk && capacityOk;

  const submitWholesale = () => {
    if (!hostOp || !tenantOp || !chosenDep) {
      setFeedback({ ok: false, text: 'Choose a valid host, tenant and city with active infrastructure.' });
      return;
    }
    const res = proposeFixedWholesaleAction({
      hostId: hostOp.id, tenantId: tenantOp.id, cityId: chosenDep.cityId, type: effType,
      monthlyFeePerSub: wFee, setupFee: wSetup, maxSubscribers: wLimitCapacity ? Math.round(wMaxSubs) : undefined,
      durationMonths: Math.round(wDuration),
    });
    setFeedback(res.ok
      ? { ok: true, text: res.message ?? 'Agreement signed' }
      : { ok: false, text: res.error ?? 'Agreement rejected' });
  };

  const handleDeployFwa = (cityName: string) => {
    const res = deployFixedWirelessAction(cityName);
    setFeedback(res.ok ? { ok: true, text: `FWA deployed in ${cityName}. A default FWA plan was added if you had none.` } : { ok: false, text: res.error ?? 'Failed to deploy FWA' });
  };

  const handleDeployFtth = (cityName: string) => {
    const res = deployFiberAction(cityName, ftthClampedHomes);
    setFeedback(res.ok
      ? { ok: true, text: `FTTH deployed in ${cityName} (${ftthClampedHomes.toLocaleString()} homes passed). A default FTTH plan was added if you had none.` }
      : { ok: false, text: res.error ?? 'Failed to deploy FTTH' });
  };

  const handleTerminateWholesale = (id: string) => {
    const res = terminateFixedWholesaleAction(id);
    if (!res.ok) setFeedback({ ok: false, text: res.error ?? 'Failed to terminate' });
    else setFeedback({ ok: true, text: res.message ?? 'Agreement terminated' });
  };

  return (
    <Panel title="Fixed Broadband" subtitle={`${country.flag} ${country.name} — FWA & FTTH deployment, retail plans and wholesale access`}>
      {/* Overview stats — all from the fixed broadband engine */}
      <Card title="Overview">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Stat label="Fixed subscribers" value={fmtNumber(totalFixedSubs)} sub={`${fmtNumber(ownSubs)} own (${fmtNumber(ownFwaSubs)} FWA · ${fmtNumber(ownFtthSubs)} FTTH) + ${fmtNumber(resaleSubs)} resale`} tone={totalFixedSubs > 0 ? 'good' : 'default'} />
          <Stat label="Fixed revenue / month" value={fmtMoney(totalFixedRevenue)} sub={lastFixedRev !== undefined ? `booked last month: ${fmtMoney(lastFixedRev)}` : 'first monthly close pending'} tone="good" />
          <Stat label="Deployments" value={`${fwaCities} FWA · ${ftthCities} FTTH`} sub={`FTTH investment ${fmtMoney(totalFtthCost)}`} />
          <Stat label="Retail plans" value={`${fwaPlanCount} FWA · ${ftthPlanCount} FTTH`} sub={`Active plans — manage in Subscribers → Broadband`} />
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {(fwaCities > 0 && fwaPlanCount === 0) || (ftthCities > 0 && ftthPlanCount === 0) ? (
            <Note tone="warn">You have deployments without an active matching broadband plan — they earn nothing until you add a plan in Subscribers → Broadband plans.</Note>
          ) : null}
          <Btn onClick={() => setPanel('subscribers')}>Open Broadband plans →</Btn>
        </div>
        <p className="mt-1.5 text-[10px] leading-snug text-slate-500">
          Every month the fixed broadband engine estimates real demand per city: FWA from city households × mobile network coverage × plan appeal × brand × competition; FTTH from homes passed × plan appeal × brand × competition. Subscribers ramp up, churn, and pay the plan fee plus setup fees. Wholesale tenants resell access under their own matching broadband plan; hosts receive the per-subscriber fee.
        </p>
      </Card>

      {feedback && (
        <div className={`rounded-md border px-2.5 py-1.5 text-[11px] leading-snug ${feedback.ok ? 'border-emerald-800/70 bg-emerald-950/30 text-emerald-200' : 'border-red-800/70 bg-red-950/30 text-red-200'}`}>
          {feedback.text}
        </div>
      )}

      {/* FWA Deployment */}
      <Card title="Fixed Wireless Access (FWA) — €50k per city">
        <p className="mb-2 text-[11px] leading-snug text-slate-400">
          Uses your existing 4G/5G radio coverage; no new infrastructure is built. Requires at least 10% national population coverage (yours: {coverage.toFixed(1)}%). Cost: €50,000 per city (waived in creative mode).
        </p>
        {coverage <= 10 ? (
          <Note tone="warn">Insufficient radio coverage for FWA (need more than 10% population coverage). Build sites and deploy cells first.</Note>
        ) : availableForFwa.length === 0 ? (
          <div className="text-[11px] text-slate-500">All cities already have FWA, or no cities are available.</div>
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5">
              {availableForFwa.slice(0, 12).map((city) => (
                <Btn key={city.name} onClick={() => handleDeployFwa(city.name)} title={`Deploy FWA in ${city.name} — ~${fmtNumber(cityHouseholds(city.population))} households`}>
                  📡 {city.name} ({fmtNumber(city.population)} pop)
                </Btn>
              ))}
            </div>
            {availableForFwa.length > 12 && <p className="mt-1 text-[10px] text-slate-500">+{availableForFwa.length - 12} more cities available…</p>}
          </>
        )}
      </Card>

      {/* FTTH Deployment */}
      <Card title="Fiber to the Home (FTTH)">
        <p className="mb-2 text-[11px] leading-snug text-slate-400">
          Build fiber infrastructure. Cost per home passed depends on city density: €1,800 (cities &gt;500k), €2,200 (&gt;100k), €2,500 (smaller). Households ≈ 45% of city population.
        </p>
        {availableForFtth.length === 0 ? (
          <div className="text-[11px] text-slate-500">All cities already have FTTH.</div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <Field label="City">
                <Select value={selectedFtthCity?.name ?? ''} onChange={(e) => setFtthCity(e.target.value)}>
                  {availableForFtth.slice(0, 40).map((c) => (
                    <option key={c.name} value={c.name}>{c.name} ({fmtNumber(c.population)})</option>
                  ))}
                </Select>
              </Field>
              <Field label="Homes passed" hint={`100 – ${ftthMaxHomes.toLocaleString()} (45% of city population)`}>
                <NumInput value={homesPassed} min={100} max={Math.max(100, ftthMaxHomes)} step={500} onChange={(v) => setHomesPassed(Math.max(0, v))} />
              </Field>
              <Field label="Estimated build cost">
                <div className="rounded-md border border-slate-800 bg-slate-950/50 px-2 py-1.5 text-xs font-semibold text-cyan-200 cn-num">
                  {selectedFtthCity ? fmtMoney(ftthEstCost) : '—'}
                </div>
              </Field>
              <Field label="&nbsp;">
                <Btn tone="primary" className="w-full" disabled={!selectedFtthCity} onClick={() => selectedFtthCity && handleDeployFtth(selectedFtthCity.name)}>
                  🌐 Deploy FTTH in {selectedFtthCity?.name ?? 'city'}
                </Btn>
              </Field>
            </div>
            {selectedFtthCity && (
              <p className="mt-1 text-[10px] leading-snug text-slate-500">
                Effective build: {ftthClampedHomes.toLocaleString()} homes × {fmtMoney(ftthCostPerHome(selectedFtthCity.population))}/home = {fmtMoney(ftthEstCost)}.
                {availableForFtth.length > 40 ? ` Showing first 40 of ${availableForFtth.length} available cities.` : ''}
              </p>
            )}
          </>
        )}
      </Card>

      {/* Deployed Cities */}
      {deps.length > 0 && (
        <Card title={`Deployed cities (${deps.length})`}>
          <div className="space-y-1.5 max-h-80 overflow-y-auto">
            {deps.map((dep) => (
              <div key={dep.cityId} className="rounded border border-slate-800 bg-slate-900/40 p-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium text-slate-100">{dep.cityName}</span>
                    {dep.fwaActive && <Badge tone="accent">FWA</Badge>}
                    {dep.ftthActive && <Badge tone="good">FTTH</Badge>}
                    {dep.ftthActive && <span className="text-[10px] text-slate-500">{fmtNumber(dep.ftthHomesPassed)} homes passed</span>}
                  </div>
                  <div className="text-right">
                    <div className="text-[12px] font-semibold text-slate-200 cn-num">{fmtNumber(dep.subscribers)} subs</div>
                    <div className="text-[10px] text-emerald-300 cn-num">{fmtMoney(dep.revenue)}/mo</div>
                  </div>
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-slate-400">
                  {dep.fwaActive && <span>FWA: {fmtNumber(dep.fwaSubscribers ?? 0)} subs · {fmtMoney(dep.fwaRevenue ?? 0)}/mo</span>}
                  {dep.ftthActive && <span>FTTH: {fmtNumber(dep.ftthSubscribers ?? 0)} subs · {fmtMoney(dep.ftthRevenue ?? 0)}/mo</span>}
                  <span>Adds {(dep.adds ?? 0).toFixed(1)} · Churn {(dep.churned ?? 0).toFixed(1)}</span>
                  {dep.ftthActive && dep.ftthCost > 0 && <span>Build {fmtMoney(dep.ftthCost)}</span>}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 text-[10px] text-slate-500">
            <span>Total own retail subs: {fmtNumber(ownSubs)}</span>
            <span>Monthly adds: {ownAdds.toFixed(1)}</span>
            <span>Monthly churn: {ownChurned.toFixed(1)}</span>
            {resaleSubs > 0 && <span>Wholesale resale subs: {fmtNumber(resaleSubs)} ({fmtMoney(resaleRevenue)}/mo)</span>}
          </div>
        </Card>
      )}

      {/* Fixed Wholesale Agreements */}
      <Card title={`Fixed wholesale agreements (${fixedAgreements.length})`} right={<Badge tone="accent">Two-sided: host or tenant</Badge>}>
        <p className="mb-2 text-[11px] leading-snug text-slate-400">
          Lease FTTH ducts, unbundled fiber or FWA capacity to other operators as <strong>host</strong> (earn €/subscriber/month from simulated wholesale subscribers), or buy access as a <strong>tenant</strong> and resell it under your own broadband plan.
        </p>
        {fixedAgreements.length === 0 ? (
          <Empty>No fixed wholesale agreements yet.</Empty>
        ) : (
          <div className="space-y-1.5">
            {fixedAgreements.map((ag) => {
              const isHost = ag.hostId === player.id;
              const active = ag.active && ag.status === 'active';
              const other = isHost ? ag.tenantId : ag.hostId;
              const payment = ag.monthlyPayment ?? 0;
              return (
                <div key={ag.id} className={`rounded border p-2 ${active ? 'border-slate-800 bg-slate-900/40' : 'border-slate-800/60 bg-slate-950/20 opacity-75'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={isHost ? 'good' : 'accent'}>{isHost ? '🏠 Host' : '📥 Tenant'}</Badge>
                        <span className="truncate text-[12px] font-medium text-slate-100">
                          {isHost ? `${player.shortName} → ${opName(other)}` : `${opName(other)} → ${player.shortName}`}
                        </span>
                        <Badge>{TYPE_LABEL[ag.type]}</Badge>
                        <Badge tone={active ? 'good' : 'default'}>{ag.status}</Badge>
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        {cityNameFor(ag)} · €{ag.monthlyFeePerSub.toFixed(2)}/sub/mo · setup {fmtMoney(ag.setupFee)} · {ag.durationMonths} months
                        {ag.maxSubscribers ? ` · cap ${fmtNumber(ag.maxSubscribers)}` : ''}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {ag.startDate ? `Started ${formatSimDate(ag.startDate)}` : ''}{active ? ` · ends ${formatSimDate(ag.startDate + ag.durationMonths * 30.44 * 86400000)}` : ''}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 text-[11px]">
                        <span className="text-slate-400">Wholesale subscribers: <span className="cn-num text-slate-200">{fmtNumber(ag.subscribers ?? 0)}</span></span>
                        <span className="text-slate-400">Monthly payment: <span className={`cn-num ${isHost ? 'text-emerald-300' : 'text-amber-300'}`}>{fmtMoney(payment)}</span></span>
                      </div>
                      {isHost && active && (ag.subscribers ?? 0) <= 0 && (
                        <div className="mt-0.5 text-[10px] text-amber-300/90">No wholesale demand yet: the tenant needs an active {ag.type === 'fwa_resale' ? 'FWA' : 'FTTH'} retail plan to resell the access.</div>
                      )}
                    </div>
                    {active && <Btn tone="danger" onClick={() => handleTerminateWholesale(ag.id)}>Terminate</Btn>}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Create new wholesale agreement */}
        <div className="mt-3 border-t border-slate-800 pt-3">
          <h4 className="mb-2 text-sm font-semibold text-slate-100">Create agreement</h4>
          <div className="mb-2 grid grid-cols-2 gap-1.5">
            <button
              className={`rounded-md border px-2 py-1.5 text-left text-[11px] transition ${effectiveRole === 'host' ? 'border-cyan-500/70 bg-cyan-500/10 text-cyan-100' : 'border-slate-800 bg-slate-950/40 text-slate-300 hover:border-slate-600'} ${!playerCanHost ? 'opacity-50' : ''}`}
              onClick={() => { if (playerCanHost) { setWRole('host'); setWCityId(''); setWFee(FIXED_WHOLESALE_BENCHMARKS[effType].tenantMax); } }}
              title={!playerCanHost ? 'Deploy FWA or FTTH first (MVNOs cannot host)' : undefined}
            >
              <div className="font-semibold">I am the host</div>
              <div className="text-[10px] text-slate-500">Sell capacity from my FWA/FTTH deployments{!playerCanHost ? ' (needs a deployment, not available to MVNOs)' : ''}</div>
            </button>
            <button
              className={`rounded-md border px-2 py-1.5 text-left text-[11px] transition ${effectiveRole === 'tenant' ? 'border-cyan-500/70 bg-cyan-500/10 text-cyan-100' : 'border-slate-800 bg-slate-950/40 text-slate-300 hover:border-slate-600'} ${!playerCanTenant ? 'opacity-50' : ''}`}
              onClick={() => { if (playerCanTenant) { setWRole('tenant'); setWCityId(''); setWFee(FIXED_WHOLESALE_BENCHMARKS[effType].hostMin); } }}
              title={!playerCanTenant ? 'Infrastructure providers cannot resell retail broadband' : undefined}
            >
              <div className="font-semibold">I am the tenant</div>
              <div className="text-[10px] text-slate-500">Buy capacity from another operator and resell under my broadband plan{!playerCanTenant ? ' (not available to infrastructure providers)' : ''}</div>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {effectiveRole === 'tenant' && (
              <Field label="Host operator (owns infrastructure)">
                <Select value={hostOp?.id ?? ''} onChange={(e) => { setWHostId(e.target.value); setWCityId(''); }}>
                  {eligibleHosts.length === 0 && <option value="">No operators with fixed infrastructure</option>}
                  {eligibleHosts.map((o) => <option key={o.id} value={o.id}>{o.shortName} ({o.type === 'infra' ? 'Infra' : 'MNO'})</option>)}
                </Select>
              </Field>
            )}
            {effectiveRole === 'host' && (
              <Field label="Tenant operator (reseller)">
                <Select value={tenantOp?.id ?? ''} onChange={(e) => setWTenantId(e.target.value)}>
                  {tenantCandidates.length === 0 && <option value="">No eligible tenant operators</option>}
                  {tenantCandidates.map((o) => <option key={o.id} value={o.id}>{o.shortName} ({o.type === 'mvno' ? 'MVNO' : 'MNO'})</option>)}
                </Select>
              </Field>
            )}
            <Field label="City (with host infrastructure)">
              <Select value={chosenDep?.cityId ?? ''} onChange={(e) => setWCityId(e.target.value)}>
                {hostDeps.length === 0 && <option value="">No active FWA/FTTH deployment</option>}
                {hostDeps.map((d) => (
                  <option key={d.cityId} value={d.cityId}>
                    {d.cityName} ({[d.ftthActive ? 'FTTH' : null, d.fwaActive ? 'FWA' : null].filter(Boolean).join(' + ')})
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Agreement type">
              <Select value={effType} onChange={(e) => { const t = e.target.value as FixedWholesaleAgreement['type']; setWType(t); setWFee(effectiveRole === 'tenant' ? FIXED_WHOLESALE_BENCHMARKS[t].hostMin : FIXED_WHOLESALE_BENCHMARKS[t].tenantMax); }}>
                {allowedTypes.length === 0 && <option value="">Select a city first</option>}
                {allowedTypes.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
              </Select>
            </Field>
            <Field label="Fee €/subscriber/month" hint={`${bench.label}: AI host accepts ≥ €${bench.hostMin} · AI tenant pays ≤ €${bench.tenantMax}`}>
              <NumInput value={wFee} min={0} step={0.5} onChange={setWFee} />
            </Field>
            <Field label="Setup fee € (max 100,000)">
              <NumInput value={wSetup} min={0} max={100000} step={1000} onChange={setWSetup} />
            </Field>
            <Field label="Duration months (12–120)">
              <NumInput value={wDuration} min={12} max={120} step={6} onChange={setWDuration} />
            </Field>
            <Field label="Capacity limit">
              <div className="flex items-center gap-2">
                <Toggle checked={wLimitCapacity} onChange={setWLimitCapacity} label="Limit" />
                {wLimitCapacity && <NumInput value={wMaxSubs} min={1} step={50} onChange={setWMaxSubs} />}
              </div>
            </Field>
          </div>

          <div className="mt-2 rounded border border-slate-800 bg-slate-950/40 p-2 text-[10px] leading-snug text-slate-400">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>Benchmarks for {bench.label}: <span className="cn-num text-slate-200">host min €{bench.hostMin}/sub</span> · <span className="cn-num text-slate-200">tenant max €{bench.tenantMax}/sub</span></span>
              <button type="button" className="text-cyan-300 underline hover:text-cyan-200" onClick={() => setWFee(suggestedFee)}>
                Use suggested fee €{suggestedFee}
              </button>
            </div>
            <div className="mt-1 grid grid-cols-1 sm:grid-cols-2 gap-1">
              <div>
                <span className="text-slate-500">Host {hostOp?.shortName ?? '—'}: </span>
                {chosenDep ? <span className="text-slate-300">{chosenDep.cityName}</span> : <span className="text-red-300">no city</span>}
                {' · '}
                {hostHasPlan ? <span className="text-emerald-300">has active {needKind === 'fwa' ? 'FWA' : 'FTTH'} plan</span> : <span className="text-amber-300">no active {needKind === 'fwa' ? 'FWA' : 'FTTH'} retail plan</span>}
              </div>
              <div>
                <span className="text-slate-500">Tenant {tenantOp?.shortName ?? '—'}: </span>
                {tenantHasPlan ? <span className="text-emerald-300">has active {needKind === 'fwa' ? 'FWA' : 'FTTH'} plan</span> : <span className="text-amber-300">needs an active {needKind === 'fwa' ? 'FWA' : 'FTTH'} plan to resell</span>}
              </div>
            </div>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px]">
              <span className={feeOk ? 'text-emerald-300' : 'text-red-300'}>
                Fee €{isFinite(wFee) ? wFee.toFixed(2) : '—'}: {feeOk ? 'acceptable' : hostIsAI && wFee < bench.hostMin ? `below host minimum €${bench.hostMin}` : `above tenant maximum €${bench.tenantMax}`}
              </span>
              <span className={durationOk ? 'text-emerald-300' : 'text-red-300'}>Term {Math.round(wDuration)} mo: {durationOk ? 'OK (≥12)' : 'must be 12–120'}</span>
              <span className={setupOk ? 'text-emerald-300' : 'text-red-300'}>Setup {fmtMoney(wSetup)}: {setupOk ? 'OK' : 'max €100,000'}</span>
            </div>
            {effectiveRole === 'host' && !tenantHasPlan && (
              <p className="mt-1 text-amber-300/90">
                {tenantOp?.shortName} has no active {needKind === 'fwa' ? 'FWA' : 'FTTH'} broadband plan, so it cannot resell your access yet. It will only buy wholesale capacity after adding a matching plan (AI operators add plans over time). Your agreement still activates; wholesale subscribers stay at 0 until then.
              </p>
            )}
            {effectiveRole === 'tenant' && !playerHasPlanFor(needKind) && (
              <p className="mt-1 text-amber-300/90">
                You have no active {needKind === 'fwa' ? 'FWA' : 'FTTH'} retail plan. You will pay nothing until wholesale subscribers arrive, but you cannot resell without a matching plan — add one in Subscribers → Broadband plans.
              </p>
            )}
            {effectiveRole === 'tenant' && hostIsAI && (
              <p className="mt-1 text-slate-500">AI host acceptance: {hostOp?.shortName} requires at least €{bench.hostMin}/sub/month; offers above that are accepted and start settling from the next monthly close.</p>
            )}
            {effectiveRole === 'host' && tenantIsAI && (
              <p className="mt-1 text-slate-500">AI tenant acceptance: {tenantOp?.shortName} will pay at most €{bench.tenantMax}/sub/month; lower offers are accepted.</p>
            )}
          </div>

          {feedback && (
            <div className={`mt-2 rounded border px-2 py-1 text-[11px] leading-snug ${feedback.ok ? 'border-emerald-800/70 bg-emerald-950/30 text-emerald-200' : 'border-red-800/70 bg-red-950/30 text-red-200'}`}>
              {feedback.text}
            </div>
          )}

          <Btn tone="primary" className="mt-2 w-full" disabled={!canSubmit} onClick={submitWholesale}>
            {canSubmit ? `Sign ${bench.label} agreement: ${hostOp?.shortName} → ${tenantOp?.shortName}` : 'Complete the agreement terms'}
          </Btn>
        </div>
      </Card>

      <Note tone="info">
        <strong>FWA:</strong> uses existing radio coverage; €50k per city; demand scales with city households, your mobile coverage, broadband plan appeal, brand and local competition.
        <br /><strong>FTTH:</strong> fiber build cost €1,800–2,500 per home passed; demand scales with homes passed and plan appeal. Creates a wholesale asset.
        <br /><strong>Wholesale:</strong> tenant resale requires a matching retail plan; wholesale subscribers ramp toward the physical/agreed capacity and the tenant's brand strength. Host receives the per-subscriber fee + amortized setup fee; tenant books it as wholesale cost.
      </Note>
    </Panel>
  );

  function playerHasPlanFor(kind: 'fwa' | 'ftth'): boolean {
    return activeFixedTariffs(player!, kind).length > 0;
  }
}
