import { useMemo, useState } from 'react';
import { useApp } from '../../store/appStore';
import {
  ResponsiveContainer, AreaChart, Area, LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend, Cell, PieChart, Pie,
} from 'recharts';
import { computeBackhaul, cellTheoreticalPeakMbps } from '../../sim/radio';
import { fmtMoney, fmtNumber, fmtMbps } from '../../sim/geo';
import { Panel, Card, Stat, Field, Select, Note, Empty, Badge } from '../ui';
import type { CellTech, Operator, OperatorSnapshot } from '../../sim/types';

const TECH_COLORS: Record<CellTech, string> = { gsm: '#f59e0b', umts: '#a78bfa', lte: '#22d3ee', nr: '#34d399' };
const TOOLTIP_STYLE = { background: '#0f172a', border: '1px solid #334155', fontSize: 11 };

const COMPARE_METRICS: { key: keyof OperatorSnapshot; label: string; fmt: (v: number) => string; short: (v: number) => string; }[] = [
  { key: 'subscribers', label: 'Mobile subscribers', fmt: fmtNumber, short: (v) => fmtNumber(v) },
  { key: 'fixedSubscribers', label: 'Fixed broadband subscribers', fmt: fmtNumber, short: (v) => fmtNumber(v) },
  { key: 'revenue', label: 'Monthly revenue', fmt: fmtMoney, short: (v) => fmtMoney(v) },
  { key: 'profit', label: 'Monthly profit', fmt: fmtMoney, short: (v) => fmtMoney(v) },
  { key: 'cash', label: 'Cash balance', fmt: fmtMoney, short: (v) => fmtMoney(v) },
  { key: 'marketShare', label: 'Mobile market share', fmt: (v) => `${(v * 100).toFixed(2)}%`, short: (v) => `${(v * 100).toFixed(1)}%` },
  { key: 'arpu', label: 'ARPU (mobile)', fmt: fmtMoney, short: (v) => fmtMoney(v) },
  { key: 'churnPct', label: 'Monthly churn', fmt: (v) => `${v.toFixed(2)}%`, short: (v) => `${v.toFixed(2)}%` },
  { key: 'coveragePct', label: 'Population coverage', fmt: (v) => `${v.toFixed(1)}%`, short: (v) => `${v.toFixed(1)}%` },
  { key: 'sites', label: 'Radio sites', fmt: fmtNumber, short: (v) => fmtNumber(v) },
  { key: 'cells', label: 'Deployed cells', fmt: fmtNumber, short: (v) => fmtNumber(v) },
  { key: 'fixedRevenue', label: 'Fixed broadband revenue', fmt: fmtMoney, short: (v) => fmtMoney(v) },
  { key: 'roamingIncome', label: 'Roaming income', fmt: fmtMoney, short: (v) => fmtMoney(v) },
  { key: 'roamingCost', label: 'Roaming cost', fmt: fmtMoney, short: (v) => fmtMoney(v) },
  { key: 'wholesaleRevenue', label: 'Wholesale revenue', fmt: fmtMoney, short: (v) => fmtMoney(v) },
  { key: 'satisfaction', label: 'Customer satisfaction', fmt: (v) => `${v.toFixed(1)}%`, short: (v) => `${v.toFixed(1)}%` },
];

// Snapshots are recorded per operator once per month close; the same month can appear
// more than once if a month close is retried, so the latest snapshot per (op, month) wins.
function latestByMonth(history: OperatorSnapshot[] | undefined): OperatorSnapshot[] {
  const map = new Map<number, OperatorSnapshot>();
  for (const s of history ?? []) map.set(s.month, s);
  return [...map.values()].sort((a, b) => a.month - b.month);
}

export default function AnalyticsPanel() {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const [operatorId, setOperatorId] = useState<string>(() => useApp.getState().world?.companyId ?? 'player');
  const [techFilter, setTechFilter] = useState<'all' | CellTech>('all');
  const [period, setPeriod] = useState<'6' | '12' | '24' | 'all'>('12');
  const [cmpMetric, setCmpMetric] = useState<string>('subscribers');
  const [cmpPeriod, setCmpPeriod] = useState<'6' | '12' | '24' | 'all'>('12');
  const [cmpView, setCmpView] = useState<'chart' | 'table'>('chart');

  const backhaul = useMemo(() => (world ? computeBackhaul(world) : {}), [world, revision]);
  const compare = useMemo(() => {
    if (!world) return { data: [] as Record<string, number | string | null>[], latest: [] as { op: Operator; snap: OperatorSnapshot }[], months: [] as number[] };
    const metric = COMPARE_METRICS.find((m) => m.key === cmpMetric) ?? COMPARE_METRICS[0];
    const months = cmpPeriod === 'all' ? Infinity : Number(cmpPeriod);
    const ops = world.operators.filter((o) => o.type !== 'infra');
    const perOp = new Map<string, OperatorSnapshot[]>();
    const allMonths = new Set<number>();
    for (const o of ops) {
      const hist = latestByMonth(o.history);
      const newest = hist.length ? hist[hist.length - 1].month : 0;
      const filtered = hist.filter((h) => newest - h.month < months);
      perOp.set(o.id, filtered);
      for (const h of filtered) allMonths.add(h.month);
    }
    const sortedMonths = [...allMonths].sort((a, b) => a - b);
    const data = sortedMonths.map((m) => {
      const row: Record<string, number | string | null> = { m };
      for (const o of ops) {
        const snap = perOp.get(o.id)?.find((h) => h.month === m);
        const v = snap ? snap[metric.key] : undefined;
        row[o.id] = typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 100 : null;
      }
      return row;
    });
    const latest = ops.map((op) => {
      const hist = latestByMonth(op.history);
      return { op, snap: hist[hist.length - 1] };
    }).filter((x): x is { op: Operator; snap: OperatorSnapshot } => !!x.snap)
      .sort((a, b) => Number(b.snap[metric.key]) - Number(a.snap[metric.key]));
    return { data, latest, months: sortedMonths };
  }, [world, revision, cmpMetric, cmpPeriod]);

  if (!world) return null;
  const player = world.operators.find((o) => o.id === world.companyId)!;
  const cmpDef = COMPARE_METRICS.find((m) => m.key === cmpMetric) ?? COMPARE_METRICS[0];
  const cmpOps = world.operators.filter((o) => o.type !== 'infra');
  const playerLatest = compare.latest.find((x) => x.op.id === player.id)?.snap;
  const playerValue = playerLatest ? Number(playerLatest[cmpDef.key]) : NaN;
  const op = world.operators.find((o) => o.id === operatorId) ?? player;
  const isPlayer = op.id === player.id;
  const cells = world.cells.filter((c) => c.operatorId === op.id && (techFilter === 'all' || c.tech === techFilter));
  const sites = world.sites.filter((s) => s.ownerId === op.id);
  const activeCells = cells.filter((c) => c.active).length;
  const loadVals = cells.map((c) => world.cellLoad[c.id] ?? 0);
  const avgUtil = loadVals.length ? loadVals.reduce((a, b) => a + b, 0) / loadVals.length : 0;
  const peakUtil = loadVals.length ? Math.max(...loadVals) : 0;
  const bhUtils = cells.map((c) => {
    const bh = backhaul[`${c.operatorId}:${c.siteId}`];
    if (!bh || bh.capacityMbps <= 0) return 0;
    return ((world.cellLoad[c.id] ?? 0) * cellTheoreticalPeakMbps(c) * c.sectors) / bh.capacityMbps;
  });
  const avgBhUtil = bhUtils.length ? bhUtils.reduce((a, b) => a + b, 0) / bhUtils.length : 0;
  const techMix = { gsm: 0, umts: 0, lte: 0, nr: 0 } as Record<CellTech, number>;
  for (const c of cells) techMix[c.tech]++;
  const pie = (Object.keys(techMix) as CellTech[]).filter((t) => techMix[t] > 0).map((t) => ({ name: t.toUpperCase(), value: techMix[t], color: TECH_COLORS[t] }));
  const lastHist = isPlayer ? world.history[world.history.length - 1] : undefined;
  const periodMonths = period === 'all' ? Infinity : Number(period);
  const subHist = op.subHistory.filter((h) => world.monthIndex - h.month < periodMonths).map((h) => ({ m: h.month, subscribers: h.subs, revenue: Math.round(h.revenue), opex: Math.round(h.opex) }));
  const networkHist = (isPlayer ? world.history : []).filter((h) => world.monthIndex - h.month < periodMonths)
    .map((h) => ({ m: h.month, coverage: h.coveragePct, dl: Math.round(h.avgDlMbps * 10) / 10, ul: Math.round(h.avgUlMbps * 10) / 10, sinr: Math.round(h.avgSinr * 10) / 10, cellUtil: Math.round(h.cellUtil * 100), bhUtil: Math.round(h.backhaulUtil * 100) }));
  const subsShare = op.type === 'infra' ? 0 : (op.subscribers / (world.operators.reduce((s, o) => s + o.subscribers, 0) || 1)) * 100;

  return (
    <Panel title="Analytics & monitoring" subtitle="KPIs, charts and network monitoring. History is recorded monthly for your company; each operator's subscriber and finance history is also recorded.">
      <Card title="Filters">
        <div className="grid grid-cols-3 gap-1.5">
          <Field label="Operator">
            <Select value={op.id} onChange={(e) => setOperatorId(e.target.value)}>
              {world.operators.map((o) => (
                <option key={o.id} value={o.id}>{o.shortName}{o.isPlayer ? ' (you)' : ''}</option>
              ))}
            </Select>
          </Field>
          <Field label="Technology">
            <Select value={techFilter} onChange={(e) => setTechFilter(e.target.value as 'all' | CellTech)}>
              <option value="all">All technologies</option>
              <option value="gsm">2G GSM</option>
              <option value="umts">3G UMTS</option>
              <option value="lte">4G LTE</option>
              <option value="nr">5G NR</option>
            </Select>
          </Field>
          <Field label="Period">
            <Select value={period} onChange={(e) => setPeriod(e.target.value as typeof period)}>
              <option value="6">Last 6 months</option>
              <option value="12">Last 12 months</option>
              <option value="24">Last 24 months</option>
              <option value="all">All recorded</option>
            </Select>
          </Field>
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <Badge tone="accent">{op.name}</Badge>
          {techFilter !== 'all' && <Badge>{techFilter.toUpperCase()} only</Badge>}
          {!isPlayer && <Badge tone="warn">Network quality history is recorded for your company only</Badge>}
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Stat label="Total sites" value={sites.length} sub={`${sites.filter((s) => s.status === 'active').length} active`} />
        <Stat label="Active cells" value={activeCells} sub={`${cells.length} total${techFilter !== 'all' ? ` · ${techFilter.toUpperCase()}` : ''}`} />
        <Stat label="Coverage (cities)" value={op.type === 'infra' ? '—' : `${(world.coveragePct[op.id] ?? 0).toFixed(1)}%`} sub="population-weighted, monthly" />
        <Stat label="Subscribers" value={op.type === 'infra' ? '—' : fmtNumber(op.subscribers)} sub={op.type === 'infra' ? 'infra company' : `${subsShare.toFixed(1)}% market share`} />
        <Stat label="Avg download" value={isPlayer && lastHist ? fmtMbps(lastHist.avgDlMbps) : '—'} sub={isPlayer ? 'monthly city-centre average' : 'player history only'} />
        <Stat label="Avg upload" value={isPlayer && lastHist ? fmtMbps(lastHist.avgUlMbps) : '—'} sub="monthly city-centre average" />
        <Stat label="Avg signal (RSRP/RSCP)" value={isPlayer && lastHist ? `${lastHist.avgRsrp.toFixed(1)} dBm` : '—'} tone={isPlayer && lastHist && lastHist.avgRsrp > -95 ? 'good' : 'warn'} />
        <Stat label="Avg SINR" value={isPlayer && lastHist ? `${lastHist.avgSinr.toFixed(1)} dB` : '—'} tone={isPlayer && lastHist && lastHist.avgSinr > 8 ? 'good' : 'warn'} />
        <Stat label="Cell utilisation" value={`${(avgUtil * 100).toFixed(0)}%`} sub={`peak ${(peakUtil * 100).toFixed(0)}%`} tone={peakUtil > 0.85 ? 'bad' : avgUtil > 0.6 ? 'warn' : 'good'} />
        <Stat label="Backhaul utilisation" value={`${(avgBhUtil * 100).toFixed(0)}%`} sub="traffic demand / backhaul capacity" tone={avgBhUtil > 0.85 ? 'bad' : avgBhUtil > 0.6 ? 'warn' : 'good'} />
        <Stat label="Monthly revenue" value={op.lastReport ? fmtMoney(op.lastReport.revenue) : '—'} tone="good" />
        <Stat label="Monthly opex" value={op.lastReport ? fmtMoney(op.lastReport.opex) : '—'} tone="warn" />
      </div>

      <Card title="Subscribers & finance over time — {op.shortName}">
        {subHist.length < 2 ? (
          <Empty>Run the simulation for a few months to build history.</Empty>
        ) : (
          <>
            <div className="h-[150px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={subHist} margin={{ top: 5, right: 6, left: -4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="subGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={op.color} stopOpacity={0.5} />
                      <stop offset="100%" stopColor={op.color} stopOpacity={0.05} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                  <XAxis dataKey="m" stroke="#64748b" tick={{ fontSize: 10 }} />
                  <YAxis stroke="#64748b" tick={{ fontSize: 10 }} tickFormatter={(v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(0)}k` : String(v))} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => fmtNumber(Number(v))} labelFormatter={(l) => `Month ${l}`} />
                  <Area type="monotone" dataKey="subscribers" name="Subscribers" stroke={op.color} fill="url(#subGrad)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 h-[140px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={subHist} margin={{ top: 5, right: 6, left: -12, bottom: 0 }}>
                  <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                  <XAxis dataKey="m" stroke="#64748b" tick={{ fontSize: 10 }} />
                  <YAxis stroke="#64748b" tick={{ fontSize: 10 }} tickFormatter={(v: number) => fmtMoney(v)} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => fmtMoney(Number(v))} labelFormatter={(l) => `Month ${l}`} />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  <Line type="monotone" dataKey="revenue" name="Revenue" stroke="#34d399" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="opex" name="Opex" stroke="#f97316" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Card title={`Technology distribution — ${op.shortName}`}>
          {pie.length === 0 ? (
            <Empty>No cells match the filter.</Empty>
          ) : (
            <div className="h-[140px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pie} dataKey="value" nameKey="name" innerRadius={28} outerRadius={52} paddingAngle={2} stroke="#0f172a">
                    {pie.map((p) => <Cell key={p.name} fill={p.color} />)}
                  </Pie>
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
        <Card title="Network quality history (player)">
          {networkHist.length < 2 ? (
            <Empty>Monthly network history builds up as the simulation runs.</Empty>
          ) : (
            <div className="h-[140px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={networkHist} margin={{ top: 5, right: 6, left: -12, bottom: 0 }}>
                  <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                  <XAxis dataKey="m" stroke="#64748b" tick={{ fontSize: 10 }} />
                  <YAxis stroke="#64748b" tick={{ fontSize: 10 }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} labelFormatter={(l) => `Month ${l}`} />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  <Bar dataKey="coverage" name="Coverage %" fill="#22d3ee" />
                  <Bar dataKey="cellUtil" name="Cell util %" fill="#f97316" />
                  <Bar dataKey="bhUtil" name="Backhaul util %" fill="#a78bfa" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      <Card
        title="Competitor history — compare operators over time"
        right={<Badge tone="accent">{compare.latest.length} operators tracked</Badge>}
      >
        <p className="mb-2 text-[11px] leading-snug text-slate-400">
          Every operator (you and all reference incumbents) records a monthly snapshot: subscribers, fixed broadband, revenue, profit, cash, market share, coverage, satisfaction, sites, roaming and wholesale.
          Choose a metric and period to see how the competition is doing compared with you. Snapshots are capped at the last 60 months per operator.
        </p>
        <div className="mb-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          <Field label="Metric">
            <Select value={cmpMetric} onChange={(e) => setCmpMetric(e.target.value)}>
              {COMPARE_METRICS.map((m) => <option key={String(m.key)} value={String(m.key)}>{m.label}</option>)}
            </Select>
          </Field>
          <Field label="Period">
            <Select value={cmpPeriod} onChange={(e) => setCmpPeriod(e.target.value as typeof cmpPeriod)}>
              <option value="6">Last 6 months</option>
              <option value="12">Last 12 months</option>
              <option value="24">Last 24 months</option>
              <option value="all">All recorded</option>
            </Select>
          </Field>
          <Field label="View">
            <Select value={cmpView} onChange={(e) => setCmpView(e.target.value as 'chart' | 'table')}>
              <option value="chart">Line chart</option>
              <option value="table">Comparison table</option>
            </Select>
          </Field>
          <Field label="Your latest snapshot">
            <div className="rounded-md border border-slate-800 bg-slate-950/50 px-2 py-1.5 text-xs font-semibold text-cyan-200 cn-num">
              {playerLatest ? cmpDef.fmt(playerValue) : '—'}
            </div>
          </Field>
        </div>

        {compare.data.length === 0 ? (
          <Empty>No operator history yet. Snapshots are written at each monthly close — run the simulation for at least one month.</Empty>
        ) : cmpView === 'chart' ? (
          <>
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={compare.data} margin={{ top: 5, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                  <XAxis dataKey="m" stroke="#64748b" tick={{ fontSize: 10 }} />
                  <YAxis stroke="#64748b" tick={{ fontSize: 10 }} width={58} tickFormatter={(v: number) => cmpDef.short(Number(v))} />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    labelFormatter={(l) => `Month ${l}`}
                    formatter={((v: number | string, name: string) => [cmpDef.fmt(Number(v)), cmpOps.find((o) => o.id === name)?.shortName ?? String(name)]) as never}
                  />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  {cmpOps.map((o) => (
                    <Line
                      key={o.id}
                      type="monotone"
                      dataKey={o.id}
                      name={o.shortName}
                      stroke={o.color}
                      strokeWidth={o.isPlayer ? 3 : 1.7}
                      dot={false}
                      connectNulls
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {cmpOps.map((o) => (
                <span key={o.id} className="inline-flex items-center gap-1 rounded border border-slate-800 bg-slate-950/50 px-1.5 py-0.5 text-[10px] text-slate-300">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ background: o.color }} />
                  {o.shortName}{o.isPlayer ? ' (you)' : ''}{o.bankrupt || o.ai?.bankrupt ? ' · bankrupt' : ''}
                </span>
              ))}
            </div>
          </>
        ) : (
          <div className="space-y-1.5">
            {cmpOps.map((o) => {
              const hist = latestByMonth(o.history);
              if (hist.length === 0) {
                return (
                  <div key={o.id} className="rounded border border-slate-800/70 bg-slate-950/30 px-2 py-1.5 text-[11px] text-slate-500">
                    {o.shortName}{o.isPlayer ? ' (you)' : ''} — no snapshots yet
                  </div>
                );
              }
              const latest = hist[hist.length - 1];
              const first = hist[0];
              const val = Number(latest[cmpDef.key]);
              const prev = Number(first[cmpDef.key]);
              const deltaPct = isFinite(playerValue) && Math.abs(playerValue) > 1e-9
                ? ((val - playerValue) / Math.abs(playerValue)) * 100
                : NaN;
              const trendPct = isFinite(prev) && Math.abs(prev) > 1e-9 ? ((val - prev) / Math.abs(prev)) * 100 : NaN;
              return (
                <div key={o.id} className={`rounded border px-2 py-1.5 ${o.isPlayer ? 'border-cyan-700/70 bg-cyan-950/20' : 'border-slate-800 bg-slate-950/40'}`}>
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: o.color }} />
                      <span className="truncate text-[12px] font-medium text-slate-100">{o.shortName}{o.isPlayer ? ' (you)' : ''}</span>
                      <Badge tone={o.bankrupt || o.ai?.bankrupt ? 'bad' : o.ai?.status === 'insolvent' ? 'bad' : o.ai?.status === 'stressed' ? 'warn' : 'default'}>{o.bankrupt || o.ai?.bankrupt ? 'bankrupt' : o.ai?.status ?? 'player'}</Badge>
                      <span className="text-[10px] text-slate-500">latest month {latest.month} · {hist.length} snapshots</span>
                    </div>
                    <div className="flex items-center gap-2 text-right">
                      <span className="text-[13px] font-semibold text-slate-100 cn-num">{cmpDef.fmt(val)}</span>
                      {o.id !== player.id && isFinite(deltaPct) && (
                        <span className={`text-[10px] cn-num ${deltaPct >= 0 ? 'text-amber-300' : 'text-emerald-300'}`} title={`${cmpDef.label} compared with you (${cmpDef.fmt(playerValue)})`}>
                          {deltaPct >= 0 ? '+' : ''}{deltaPct.toFixed(1)}% vs you
                        </span>
                      )}
                      {isFinite(trendPct) && hist.length > 1 && (
                        <span className={`text-[10px] cn-num ${trendPct >= 0 ? 'text-emerald-300' : 'text-red-300'}`} title={`Change over the displayed period (first snapshot month ${first.month} → ${latest.month})`}>
                          {trendPct >= 0 ? '▲' : '▼'} {Math.abs(trendPct).toFixed(1)}% in period
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="mt-1 grid grid-cols-3 gap-x-3 text-[10px] text-slate-400 sm:grid-cols-6">
                    <span>Subs <span className="cn-num text-slate-200">{fmtNumber(latest.subscribers)}</span></span>
                    <span>Fixed <span className="cn-num text-slate-200">{fmtNumber(latest.fixedSubscribers)}</span></span>
                    <span>Rev <span className="cn-num text-slate-200">{fmtMoney(latest.revenue)}</span></span>
                    <span>Profit <span className={`cn-num ${latest.profit >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>{fmtMoney(latest.profit)}</span></span>
                    <span>Cash <span className="cn-num text-slate-200">{fmtMoney(latest.cash)}</span></span>
                    <span>Coverage <span className="cn-num text-slate-200">{latest.coveragePct.toFixed(1)}%</span></span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {compare.latest.length > 0 && (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-[10px]">
              <thead className="text-slate-500">
                <tr className="border-b border-slate-800">
                  <th className="py-1 pr-2 font-medium">Latest snapshot · {cmpDef.label}</th>
                  {cmpOps.map((o) => (
                    <th key={o.id} className="py-1 pr-2 text-right font-medium whitespace-nowrap">
                      <span className="inline-flex items-center gap-1"><span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: o.color }} />{o.shortName}{o.isPlayer ? ' ★' : ''}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="text-slate-300">
                {[
                  { label: 'Mobile subs', get: (s: OperatorSnapshot) => fmtNumber(s.subscribers) },
                  { label: 'Fixed BB subs', get: (s: OperatorSnapshot) => fmtNumber(s.fixedSubscribers) },
                  { label: 'Revenue / mo', get: (s: OperatorSnapshot) => fmtMoney(s.revenue) },
                  { label: 'Profit / mo', get: (s: OperatorSnapshot) => fmtMoney(s.profit) },
                  { label: 'Cash', get: (s: OperatorSnapshot) => fmtMoney(s.cash) },
                  { label: 'Market share', get: (s: OperatorSnapshot) => `${(s.marketShare * 100).toFixed(1)}%` },
                  { label: 'Coverage', get: (s: OperatorSnapshot) => `${s.coveragePct.toFixed(1)}%` },
                  { label: 'Satisfaction', get: (s: OperatorSnapshot) => `${s.satisfaction.toFixed(0)}%` },
                  { label: 'Sites / cells', get: (s: OperatorSnapshot) => `${s.sites} / ${s.cells}` },
                  { label: 'Roaming net', get: (s: OperatorSnapshot) => fmtMoney(s.roamingIncome - s.roamingCost) },
                ].map((row) => (
                  <tr key={row.label} className="border-b border-slate-800/50">
                    <td className="py-0.5 pr-2 text-slate-500 whitespace-nowrap">{row.label}</td>
                    {cmpOps.map((o) => {
                      const snap = compare.latest.find((x) => x.op.id === o.id)?.snap;
                      return (
                        <td key={o.id} className={`py-0.5 pr-2 text-right cn-num whitespace-nowrap ${o.isPlayer ? 'font-semibold text-cyan-200' : ''}`}>
                          {snap ? row.get(snap) : '—'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Note tone="info">
          <strong>Reading the comparison:</strong> percentages show how far each rival is from your latest value on the selected metric (amber = rival ahead, green = you ahead for “good” metrics; for churn/cost higher is usually worse).
          Snapshots are also exported with your save, so competitor history survives export/import.
        </Note>
      </Card>

      <Card title="Market share (subscribers)">
        <div className="space-y-1">
          {[...world.operators].filter((o) => o.type !== 'infra').sort((a, b) => b.subscribers - a.subscribers).map((o) => {
            const total = world.operators.reduce((s, x) => s + x.subscribers, 0) || 1;
            const pct = (o.subscribers / total) * 100;
            return (
              <div key={o.id} className="flex items-center gap-2 text-[11px]">
                <span className="w-24 shrink-0 truncate text-slate-300">{o.shortName}</span>
                <div className="h-2 flex-1 overflow-hidden rounded bg-slate-800">
                  <div className="h-full rounded" style={{ width: `${pct}%`, background: o.color }} />
                </div>
                <span className="w-12 shrink-0 text-right cn-num text-slate-400">{pct.toFixed(1)}%</span>
              </div>
            );
          })}
        </div>
      </Card>

      <Note tone="info">
        Cell utilisation = traffic demand / cell capacity on the cells matching the filter. Backhaul utilisation = estimated traffic / backhaul capacity. Quality history (coverage, average speeds, average RSRP/SINR) is recorded for your company at each monthly close; per-operator subscriber and finance history is recorded for every operator.
      </Note>
    </Panel>
  );
}
