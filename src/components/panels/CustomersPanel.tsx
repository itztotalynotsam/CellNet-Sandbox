import { useMemo, useState } from 'react';
import { useApp } from '../../store/appStore';
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend, BarChart, Bar,
} from 'recharts';
import { CUSTOMER_SEGMENTS, SEGMENTS_BY_ID } from '../../data/segments';
import { inspectArea, isMobileTariff, tariffAllowanceGb, tariffEffectiveFee } from '../../sim/customers';
import { getCountry } from '../../data/countries';
import { fmtMoney, fmtNumber } from '../../sim/geo';
import { Panel, Card, Stat, Field, Select, Note, Empty, Badge, KV, Btn } from '../ui';
import type { SegmentId } from '../../sim/types';
import ReactionFeed from '../ReactionFeed';

const TOOLTIP_STYLE = { background: '#0f172a', border: '1px solid #334155', fontSize: 11 };

export default function CustomersPanel() {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const selectedPoint = useApp((s) => s.selectedPoint);
  const [opFilter, setOpFilter] = useState<string>('all');
  const [segmentFilter, setSegmentFilter] = useState<'all' | SegmentId>('all');
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [areaId, setAreaId] = useState<string | null>(null);

  const country = world ? getCountry(world.countryCode) : null;
  const cities = useMemo(() => {
    if (!world) return [] as string[];
    return Array.from(new Set(world.customers.areas.map((a) => a.cityName)));
  }, [world, revision]);

  if (!world || !country) return null;
  const m = world.customers;
  const last = m.lastMonth;
  const player = world.operators.find((o) => o.id === world.companyId)!;
  const consumerOps = world.operators.filter((o) => o.type !== 'infra');
  const tradeOps = consumerOps.filter((o) => !o.bankrupt && !o.ai?.bankrupt);
  const population = country.population;
  const totalSubs = last?.totalSubscribers ?? tradeOps.reduce((s, o) => s + o.subscribers, 0);
  const playerShare = last?.marketShare[player.id] ?? 0;

  // area inspector: explicit selection or the nearest area to the clicked map point
  let inspectTarget: string | null = areaId;
  if (!inspectTarget && selectedPoint) {
    const near = inspectArea(world, selectedPoint.lat, selectedPoint.lng);
    inspectTarget = near?.area.id ?? null;
  }
  const inspection = inspectTarget ? (() => {
    const a = m.areas.find((x) => x.id === inspectTarget);
    return a ? inspectArea(world, a.lat, a.lng) : null;
  })() : null;

  // market share chart
  const historyData = m.history.map((h) => {
    const row: Record<string, number | string> = { m: h.month };
    for (const o of consumerOps) row[o.id] = Math.round((h.share[o.id] ?? 0) * 1000) / 10;
    return row;
  });
  const chartOps = consumerOps.filter((o) => !o.bankrupt && !o.ai?.bankrupt).slice(0, 8);

  // filtered areas for regional analytics
  const areas = m.areas.filter((a) => cityFilter === 'all' || a.cityName === cityFilter);
  const segFilter = segmentFilter === 'all' ? null : SEGMENTS_BY_ID[segmentFilter];

  const filteredOp = opFilter === 'all' ? null : world.operators.find((o) => o.id === opFilter) ?? null;
  const tariffsShown = (filteredOp ? filteredOp.tariffs : player.tariffs).filter(isMobileTariff).filter((t) => t.active);

  // segment chart data for filtered operator
  const segChart = CUSTOMER_SEGMENTS.map((s) => {
    const row: Record<string, number | string> = { name: s.name.replace(' customers', '').replace('Young & student', 'Students') };
    const ops = filteredOp ? [filteredOp] : chartOps;
    for (const o of ops) row[o.id] = Math.round((last?.segmentSubs?.[o.id]?.[s.id] ?? 0) / 1000);
    return row;
  });

  return (
    <Panel title="Customers & population" subtitle="Simulated customer cohorts (area × segment × operator × tariff) choose an operator each month using real network quality, price, data fit, brand and reliability. All customer statistics are simulation outputs — no real personal data.">
      <Note tone="info">
        Population areas are estimates built from the country city list (urban core 55%, suburbs 25%, rural district 20% + residual population). Segment weights and usage are configurable simulated market research. Click any point on the map to inspect the nearest population area below.
      </Note>

      <div className="grid grid-cols-2 gap-2">
        <Stat label="Total population" value={fmtNumber(population)} sub={`${m.areas.length} population areas (estimates)`} />
        <Stat label="Addressable market" value={fmtNumber(last?.addressable ?? population * 0.88)} sub="population × 88% mobile penetration" />
        <Stat label="Mobile subscribers" value={fmtNumber(totalSubs)} sub={last ? `month ${last.month} · ${(last.totalSubscribers / Math.max(1, last.addressable) * 100).toFixed(1)}% adoption` : 'first monthly report pending'} />
        <Stat label="Your market share" value={player.type === 'infra' ? '—' : `${(playerShare * 100).toFixed(2)}%`} sub={player.type === 'infra' ? 'infrastructure company' : `${fmtNumber(player.subscribers)} subscribers`} tone="accent" />
        <Stat label="Your satisfaction" value={player.type === 'infra' ? '—' : `${player.satisfaction}%`} sub="cohort-weighted, gradual" tone={player.satisfaction >= 65 ? 'good' : player.satisfaction >= 45 ? 'warn' : 'bad'} />
        <Stat label="Your monthly churn" value={player.type === 'infra' ? '—' : `${(last?.churnPct[player.id] ?? 0).toFixed(2)}%`} sub={last ? `${last.newSubs[player.id] ?? 0} new · ${last.churnedSubs[player.id] ?? 0} lost` : '—'} tone={(last?.churnPct[player.id] ?? 0) > 3 ? 'bad' : 'default'} />
        <Stat label="Your ARPU" value={player.type === 'infra' ? '—' : fmtMoney(last?.arpu[player.id] ?? 0)} sub="average revenue per user (subscription fees)" />
        <Stat label="Average data use" value={`${(last?.avgUsageGb[player.id] ?? 0).toFixed(1)} GB`} sub={`your subscribers, per month`} />
        <Stat label="Your data traffic" value={`${fmtNumber(Math.round(last?.dataTrafficGb[player.id] ?? 0))} GB`} sub="monthly, drives cell load" />
        <Stat label="Complaints (modelled)" value={fmtNumber(last?.complaints[player.id] ?? 0)} sub="subscribers with satisfaction < 45%" tone={(last?.complaints[player.id] ?? 0) > 0 ? 'warn' : 'default'} />
        <Stat label="Coverage dissatisfaction" value={`${(last?.coverageDissatisfaction[player.id] ?? 0).toFixed(1)}%`} sub="subscribers with congested or poor-SINR service" tone={(last?.coverageDissatisfaction[player.id] ?? 0) > 10 ? 'bad' : 'default'} />
        <Stat label="Outage exposure" value={`${last?.outageHours ?? 0} area-hours`} sub="area outage time accumulated last month" />
      </div>

      <Card title="Operators & market position (last month)">
        {!last ? (
          <Empty>Run the simulation until the first monthly close (30 days) to fill customer analytics.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px]">
              <thead className="text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-1">Operator</th><th className="text-right">Subs</th><th className="text-right">Share</th>
                  <th className="text-right">ARPU</th><th className="text-right">Sat.</th><th className="text-right">Churn</th>
                  <th className="text-right">New</th><th className="text-right">Lost</th><th className="text-right">GB/sub</th>
                </tr>
              </thead>
              <tbody>
                {tradeOps.slice().sort((a, b) => b.subscribers - a.subscribers).map((o) => (
                  <tr key={o.id} className="border-t border-slate-800/70">
                    <td className="py-1">
                      <span className="inline-flex items-center gap-1 text-slate-200">
                        <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: o.color }} />
                        {o.shortName}{o.isPlayer ? ' (you)' : ''}
                      </span>
                      {o.ai && <span className="ml-1 text-[9px] uppercase text-slate-500">{o.ai.strategy}</span>}
                    </td>
                    <td className="text-right cn-num text-slate-300">{fmtNumber(o.subscribers)}</td>
                    <td className="text-right cn-num text-slate-300">{((last.marketShare[o.id] ?? 0) * 100).toFixed(1)}%</td>
                    <td className="text-right cn-num text-slate-400">{fmtMoney(last.arpu[o.id] ?? 0)}</td>
                    <td className="text-right cn-num text-slate-400">{last.satisfaction[o.id] ?? o.satisfaction}%</td>
                    <td className="text-right cn-num text-slate-400">{(last.churnPct[o.id] ?? 0).toFixed(2)}%</td>
                    <td className="text-right cn-num text-emerald-300/80">{last.newSubs[o.id] ?? 0}</td>
                    <td className="text-right cn-num text-red-300/80">{last.churnedSubs[o.id] ?? 0}</td>
                    <td className="text-right cn-num text-slate-400">{(last.avgUsageGb[o.id] ?? 0).toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-1.5 text-[10px] leading-snug text-slate-500">
          Churn is the share of subscribers who left during the monthly step (switching to another operator or leaving the market when no operator covers their area). Every change comes from the choice model, not from random gains.
        </p>
      </Card>

      <Card title="Market share over time (%)">
        {historyData.length < 2 ? (
          <Empty>Market share history builds up after two monthly closes.</Empty>
        ) : (
          <div className="h-[170px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={historyData} margin={{ top: 5, right: 6, left: -10, bottom: 0 }}>
                <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                <XAxis dataKey="m" stroke="#64748b" tick={{ fontSize: 10 }} />
                <YAxis stroke="#64748b" tick={{ fontSize: 10 }} tickFormatter={(v: number) => `${v}%`} />
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v, n) => [`${Number(v).toFixed(1)}%`, world.operators.find((o) => o.id === n)?.shortName ?? String(n)]} labelFormatter={(l) => `Month ${l}`} />
                <Legend wrapperStyle={{ fontSize: 10 }} formatter={(id) => world.operators.find((o) => o.id === id)?.shortName ?? id} />
                {chartOps.map((o) => (
                  <Line key={o.id} type="monotone" dataKey={o.id} stroke={o.color} strokeWidth={o.isPlayer ? 3 : 1.8} dot={false} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card title="Customer segments">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[450px] text-left text-[11px]">
            <thead className="text-[10px] uppercase tracking-wider text-slate-500">
              <tr><th className="py-1">Segment</th><th className="text-right">Pop. share</th><th className="text-right">Use GB</th><th>Buying priorities</th><th className="text-right">{filteredOp ? filteredOp.shortName : player.shortName} subs</th></tr>
            </thead>
            <tbody>
              {CUSTOMER_SEGMENTS.map((s) => {
                const w = s.weights;
                const top = (Object.keys(w) as (keyof typeof w)[]).sort((a, b) => w[b] - w[a]).slice(0, 3);
                const label: Record<string, string> = { coverage: 'coverage', speed: 'speed', price: 'price', data: 'data', brand: 'brand', reliability: 'reliability', fiveG: '5G' };
                const subs = (filteredOp ?? player).segmentSubs?.[s.id] ?? 0;
                return (
                  <tr key={s.id} className="border-t border-slate-800/70 align-top">
                    <td className="py-1 text-slate-200" title={s.description}>{s.name}</td>
                    <td className="py-1 text-right cn-num text-slate-400">{(s.weight * 100).toFixed(0)}%</td>
                    <td className="py-1 text-right cn-num text-slate-400">{s.usageGb}</td>
                    <td className="py-1 text-[10px] text-slate-500">{top.map((t) => `${label[t]} ${(w[t] * 100).toFixed(0)}`).join(' · ')}</td>
                    <td className="py-1 text-right cn-num text-slate-300">{fmtNumber(subs)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-1 text-[10px] leading-snug text-slate-500">
          Segment shares are base weights; rural areas weight rural and light customers higher, cities weight premium, business and student customers higher. Each segment uses its own weights for coverage, speed, price, data, brand, reliability and 5G.
        </div>
      </Card>

      <Card title="Tariffs & plan choice">
        <div className="mb-1.5 grid grid-cols-2 gap-1.5">
          <Field label="Operator">
            <Select value={opFilter} onChange={(e) => setOpFilter(e.target.value)}>
              <option value="all">All operators</option>
              {consumerOps.map((o) => <option key={o.id} value={o.id}>{o.shortName}{o.isPlayer ? ' (you)' : ''}</option>)}
            </Select>
          </Field>
          <Field label="Segment filter (chart below)">
            <Select value={segmentFilter} onChange={(e) => setSegmentFilter(e.target.value as 'all' | SegmentId)}>
              <option value="all">All segments</option>
              {CUSTOMER_SEGMENTS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
        </div>
        {filteredOp ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px]">
              <thead className="text-[10px] uppercase tracking-wider text-slate-500">
                <tr><th className="py-1">Plan</th><th className="text-right">Effective fee</th><th className="text-right">Data</th><th>5G</th><th>Contract</th><th className="text-right">Subs</th></tr>
              </thead>
              <tbody>
                {filteredOp.tariffs.filter(isMobileTariff).map((t) => (
                  <tr key={t.id} className="border-t border-slate-800/70">
                    <td className="py-1 text-slate-200">{t.name} {!t.active && <Badge tone="muted">inactive</Badge>}</td>
                    <td className="py-1 text-right cn-num text-slate-300">{fmtMoney(tariffEffectiveFee(t))}{t.promoDiscountPct ? <span className="text-emerald-300/80"> (−{t.promoDiscountPct}%)</span> : null}</td>
                    <td className="py-1 text-right cn-num text-slate-300">{t.unlimited ? 'unlimited' : `${tariffAllowanceGb(t)} GB`}{t.speedCapMbps ? ` · ≤${t.speedCapMbps} Mbps` : ''}</td>
                    <td className="py-1 text-slate-400">{t.fiveG === false ? 'no' : 'yes'}</td>
                    <td className="py-1 text-slate-400">{t.contractMonths ? `${t.contractMonths} mo` : 'none'}</td>
                    <td className="py-1 text-right cn-num text-slate-300">{fmtNumber(filteredOp.tariffSubs?.[t.id] ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-[11px] text-slate-400">Showing your plans: {tariffsShown.map((t) => t.name).join(', ') || 'none'}. Select an operator to compare plan subscribers.</div>
        )}
        <p className="mt-1 text-[10px] leading-snug text-slate-500">
          Each segment picks the plan with the best fit between its price sensitivity and data need. Unlimited data, 5G access, speed caps, contracts and promotional discounts change the choice and the revenue. Only cellular plans compete for mobile subscribers — broadband plans are sold separately in the Fixed Broadband panel. Edit your cellular plans in Subscribers → Cellular plans.
        </p>
      </Card>

      <Card title="Subscribers by segment (thousands)">
        {chartOps.length === 0 ? (
          <Empty>No operator data yet.</Empty>
        ) : (
          <div className="h-[160px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={segChart} margin={{ top: 5, right: 6, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                <XAxis dataKey="name" stroke="#64748b" tick={{ fontSize: 9 }} />
                <YAxis stroke="#64748b" tick={{ fontSize: 10 }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v, n) => [`${Number(v).toFixed(1)}k`, world.operators.find((o) => o.id === n)?.shortName ?? String(n)]} />
                <Legend wrapperStyle={{ fontSize: 10 }} formatter={(id) => world.operators.find((o) => o.id === id)?.shortName ?? id} />
                {(filteredOp ? [filteredOp] : chartOps).map((o) => (
                  <Bar key={o.id} dataKey={o.id} stackId="a" fill={o.color} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card title="Regional analytics (population areas)">
        <div className="mb-1.5">
          <Field label="City filter">
            <Select value={cityFilter} onChange={(e) => { setCityFilter(e.target.value); setAreaId(null); }}>
              <option value="all">All cities</option>
              {cities.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </Field>
        </div>
        <div className="cn-scroll max-h-[230px] overflow-y-auto">
          <table className="w-full text-left text-[11px]">
            <thead className="sticky top-0 bg-[#0b1524] text-[10px] uppercase tracking-wider text-slate-500">
              <tr><th className="py-1">Area</th><th className="text-right">Population</th><th className="text-right">Subs</th><th className="text-right">Adoption</th><th className="text-right">Sat.</th><th className="text-right">Quality</th></tr>
            </thead>
            <tbody>
              {areas.map((a) => {
                const cohorts = m.cohorts.filter((c) => c.areaId === a.id);
                const subs = cohorts.reduce((s, c) => s + c.subscribers, 0);
                const sat = subs > 0 ? cohorts.reduce((s, c) => s + c.satisfaction * c.subscribers, 0) / subs : 0;
                const qs = world.operators.map((o) => ({ o, q: m.quality?.[o.id]?.[a.id] })).filter((x) => x.q?.found);
                const best = qs.slice().sort((x, y) => (y.q?.dlMbps ?? 0) - (x.q?.dlMbps ?? 0))[0];
                const active = areaId === a.id;
                return (
                  <tr
                    key={a.id}
                    className={`cursor-pointer border-t border-slate-800/70 ${active ? 'bg-cyan-500/10' : 'hover:bg-slate-800/40'}`}
                    onClick={() => setAreaId(active ? null : a.id)}
                  >
                    <td className="py-1 text-slate-200">{a.name} <span className="text-[9px] uppercase text-slate-500">{a.kind}</span></td>
                    <td className="py-1 text-right cn-num text-slate-400">{fmtNumber(a.population)}</td>
                    <td className="py-1 text-right cn-num text-slate-300">{fmtNumber(Math.round(subs))}</td>
                    <td className="py-1 text-right cn-num text-slate-400">{(subs / Math.max(1, a.population) * 100).toFixed(1)}%</td>
                    <td className="py-1 text-right cn-num text-slate-400">{sat.toFixed(0)}%</td>
                    <td className="py-1 text-right text-[10px] text-slate-500">{best?.q ? `${best.o.shortName} ${best.q.dlMbps.toFixed(0)} Mbps${best.q.has5G ? ' 5G' : ''}` : 'no coverage'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-1 text-[10px] text-slate-500">Click a row (or click the map) to inspect the area and representative fictional customers.</div>
      </Card>

      {inspection && (
        <Card title={`Area inspection — ${inspection.area.name}`} right={<Btn tone="ghost" onClick={() => setAreaId(null)}>✕</Btn>}>
          <KV k="Area type" v={inspection.area.kind} />
          <KV k="Population (estimate)" v={fmtNumber(inspection.area.population)} />
          <KV k="Mobile subscribers" v={`${fmtNumber(Math.round(inspection.subscribers))} (adoption ${(inspection.mobileAdoption * 100).toFixed(1)}%)`} />
          <KV k="Average satisfaction" v={`${inspection.avgSatisfaction.toFixed(0)}%`} />
          <KV k="Average monthly usage" v={`${inspection.avgUsageGb.toFixed(1)} GB`} />
          <KV k="Outage hours this month" v={`${inspection.outageHours.toFixed(0)} h`} />
          <div className="mt-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Operator shares in this area</div>
          {inspection.marketShares.length === 0 ? (
            <div className="text-[11px] text-slate-500">No subscribers in this area.</div>
          ) : (
            <div className="mt-1 space-y-1">
              {inspection.marketShares.map((s) => {
                const op = world.operators.find((o) => o.id === s.operatorId);
                return (
                  <div key={s.operatorId} className="flex items-center gap-2 text-[11px]">
                    <span className="w-24 shrink-0 truncate text-slate-300">{op?.shortName}{op?.isPlayer ? ' (you)' : ''}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded bg-slate-800">
                      <div className="h-full rounded" style={{ width: `${s.share * 100}%`, background: op?.color ?? '#64748b' }} />
                    </div>
                    <span className="w-12 shrink-0 text-right cn-num text-slate-400">{(s.share * 100).toFixed(1)}%</span>
                  </div>
                );
              })}
            </div>
          )}
          <div className="mt-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Network quality available here (last monthly evaluation)</div>
          <div className="mt-1 space-y-1">
            {inspection.quality.map(({ operatorId, q }) => {
              const op = world.operators.find((o) => o.id === operatorId);
              return (
                <div key={operatorId} className="rounded border border-slate-800 bg-slate-950/40 px-2 py-1 text-[10px] text-slate-400">
                  <span className="inline-flex items-center gap-1 text-slate-200">
                    <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: op?.color }} />
                    {op?.shortName}{op?.isPlayer ? ' (you)' : ''}
                  </span>{' '}
                  {q.found
                    ? <>· {q.tech} · DL {q.dlMbps.toFixed(1)} Mbps · UL {q.ulMbps.toFixed(1)} Mbps · {q.latencyMs.toFixed(0)} ms · RSRP {q.rsrp.toFixed(0)} dBm · load {(q.load * 100).toFixed(0)}%{q.has5G ? ' · 5G' : ''}</>
                    : <>· no usable coverage</>}
                </div>
              );
            })}
          </div>
          <div className="mt-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Dominant segments</div>
          <div className="mt-1 flex flex-wrap gap-1">
            {inspection.dominantSegments.slice(0, 4).map((d) => (
              <Badge key={d.segment.id}>{d.segment.name.replace(' customers', '')} · {Math.round(d.subscribers).toLocaleString()}</Badge>
            ))}
          </div>
          {inspection.representatives.length > 0 && (
            <>
              <div className="mt-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Representative customers (fictional profiles)</div>
              <div className="mt-1 space-y-1">
                {inspection.representatives.map((r, i) => {
                  const op = world.operators.find((o) => o.id === r.operatorId);
                  return (
                    <div key={i} className="rounded border border-slate-800 bg-slate-950/40 px-2 py-1 text-[10px] leading-snug text-slate-400">
                      <div className="text-slate-200">{r.label}</div>
                      <div>
                        {r.segment.name} · {op?.shortName ?? r.operatorId} · plan “{r.tariffName}” · {r.usageGb} GB/month · satisfaction {r.satisfaction}% · main reason: {r.reason}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </Card>
      )}

      <ReactionFeed limit={10} />

      <Note tone="info">
        <strong>What is simplified:</strong> customers are cohorts, not individual agents. Mobility is represented by time-of-day traffic shifting from suburban/rural areas to the city-centre area during work hours; there is no per-person route simulation. Population areas are estimates (city list + fixed 55/25/20 split). Outages affect satisfaction gradually through accumulated outage hours. Model parameters (segment weights, usage, fair fees, choice sensitivity) are in <code>src/data/segments.ts</code> and <code>src/sim/customers.ts</code>.
      </Note>
      <div className="hidden">{revision}</div>
    </Panel>
  );
}
