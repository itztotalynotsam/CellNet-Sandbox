import { useApp } from '../../store/appStore';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import { fmtMoney } from '../../sim/geo';
import { Panel, Card, Stat, Note, KV, Btn, Empty } from '../ui';
import type { WorldState } from '../../sim/types';

function ownedBackhaulCost(world: WorldState, opId: string): number {
  return (world.backhaul ?? []).filter((l) => l.ownerId === opId && !l.leasedTo).reduce((s, l) => s + l.monthlyCost, 0);
}

function Bar({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="py-0.5">
      <div className="flex justify-between text-[11px]">
        <span className="text-slate-400">{label}</span>
        <span className="cn-num text-slate-300">{fmtMoney(value)}</span>
      </div>
      <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded bg-slate-800">
        <div className="h-full rounded" style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  );
}

export default function EconomyPanel() {
  const world = useApp((s) => s.world);
  void useApp((s) => s.revision);
  const openModal = useApp((s) => s.openModal);
  if (!world) return null;
  const player = world.operators.find((o) => o.id === world.companyId)!;
  const report = player.lastReport;
  const creative = world.settings.creativeMode;
  const hist = player.subHistory.map((h) => ({ m: h.month, revenue: Math.round(h.revenue), opex: Math.round(h.opex), subs: h.subs }));

  return (
    <Panel title="Economy" subtitle="Monthly profit and loss, revenue streams and operating costs.">
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Cash balance" value={creative && player.isPlayer ? '∞ (creative)' : fmtMoney(player.cash)} sub={creative ? 'Creative mode: costs are tracked, cash is not limited' : 'Updated every simulation month'} tone="good" />
        <Stat label="Last month profit" value={report ? fmtMoney(report.profit) : '—'} sub={report ? `month ${report.month} · ${report.subscribers.toLocaleString()} subscribers` : 'Advance time to get the first report'} tone={report && report.profit < 0 ? 'bad' : 'good'} />
        <Stat label="Monthly revenue" value={report ? fmtMoney(report.revenue) : '—'} tone="good" />
        <Stat label="Monthly opex" value={report ? fmtMoney(report.opex) : '—'} tone="warn" />
      </div>

      {!report ? (
        <Empty>No monthly report yet. Run the simulation (play button in the top bar) for one simulation month (30 days). At 1× one month takes 12 minutes real time; higher speeds finish faster.</Empty>
      ) : (
        <>
          <Card title="Revenue breakdown">
            {(() => {
              const rd = report.revenueBreakdown;
              const items: [string, number, string][] = [
                ['Subscriptions (mobile)', rd.subscriptions, '#34d399'],
                ['Out-of-bundle data', rd.dataOverage, '#22d3ee'],
                ['Fixed broadband (FWA/FTTH/resale)', rd.fixedBroadband ?? 0, '#10b981'],
                ['Wholesale (MOCN/MVNO/fixed host)', rd.wholesale, '#60a5fa'],
                ['Roaming income', rd.roamingIncome, '#818cf8'],
                ['Site leases', rd.leases, '#a78bfa'],
                ['Backhaul leases', rd.backhaulLeases, '#f472b6'],
              ];
              const max = Math.max(1, ...items.map((i) => i[1]));
              return items.map(([l, v, c]) => <Bar key={l} label={l} value={v} max={max} color={c} />);
            })()}
          </Card>
          <Card title="Operating expenses">
            {(() => {
              const od = report.opexBreakdown;
              const items: [string, number, string][] = [
                ['Site rental / maintenance', od.sites, '#f97316'],
                ['Cell power', od.power, '#f59e0b'],
                ['Backhaul', od.backhaul, '#eab308'],
                ['Employees', od.employees, '#fb7185'],
                ['Variable subscriber ops', od.variableOps, '#f43f5e'],
                ['Fixed broadband amortization & maintenance', Math.max(0, od.backhaul - ownedBackhaulCost(world, player.id)), '#14b8a6'],
                ['Wholesale / MVNO cost', od.wholesaleCost, '#e879f9'],
                ['Roaming cost', od.roamingCost, '#f472b6'],
                ['Site leases paid', od.leases, '#c084fc'],
                ['Debt interest', od.interest, '#fb923c'],
                ['Spectrum admin fees', od.spectrumFees, '#94a3b8'],
              ];
              const max = Math.max(1, ...items.map((i) => i[1]));
              return items.map(([l, v, c]) => <Bar key={l} label={l} value={v} max={max} color={c} />);
            })()}
          </Card>
        </>
      )}

      <Card title="Revenue vs opex history">
        {hist.length < 2 ? (
          <Empty>At least two monthly reports are needed for a chart.</Empty>
        ) : (
          <div className="h-[170px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={hist} margin={{ top: 5, right: 6, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                <XAxis dataKey="m" stroke="#64748b" tick={{ fontSize: 10 }} />
                <YAxis stroke="#64748b" tick={{ fontSize: 10 }} tickFormatter={(v: number) => fmtMoney(v)} />
                <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155', fontSize: 11 }} formatter={(v) => fmtMoney(Number(v))} labelFormatter={(l) => `Month ${l}`} />
                <Legend wrapperStyle={{ fontSize: 10 }} />
                <Line type="monotone" dataKey="revenue" name="Revenue" stroke="#34d399" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="opex" name="Opex" stroke="#f97316" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card title="Cost reference">
        <KV k="Site monthly cost" v="€80 – €800 depending on type" />
        <KV k="Cell power" v="€90 / cell / month" />
        <KV k="Employees" v={`${player.employees} × €4,500 / month`} />
        <KV k="Variable subscriber ops" v={player.type === 'mno' ? '€5.5 / mobile subscriber / month · €3.0 / fixed subscriber' : player.type === 'mvno' ? '€2.5 / mobile subscriber / month · €1.5 / fixed subscriber' : '—'} />
        <KV k="Fibre backhaul" v="€350 + €5/km / month" />
        <KV k="Microwave backhaul" v="€180 + €1.5/km / month" />
        <KV k="Satellite backhaul" v="€400 + €2.5 per Mbps / month" />
      </Card>

      {creative && player.isPlayer && (
        <Note tone="info">
          Creative mode is active: you cannot go bankrupt, but the simulation still records all costs and revenues so you can study the economics. Turn it off in Settings for a real budget limit.
          <Btn className="ml-2" tone="primary" onClick={() => openModal('settings')}>Open settings</Btn>
        </Note>
      )}
      {!creative && player.isPlayer && player.cash < 0 && (
        <Note tone="bad">Your balance is negative. Cut costs, raise tariffs or add coverage to recover. You can enable creative mode in Settings if you want to experiment without budget pressure.</Note>
      )}
    </Panel>
  );
}
