import { useMemo, useState } from 'react';
import { useApp } from '../../store/appStore';
import { BACKHAUL_SPECS } from '../../sim/construction';
import { computeBackhaul, cellTheoreticalPeakMbps } from '../../sim/radio';
import { fmtMoney, fmtMbps } from '../../sim/geo';
import { Panel, Card, Btn, Field, Select, Note, Badge, Empty, KV } from '../ui';
import type { BackhaulType } from '../../sim/types';

export default function BackhaulPanel() {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const addLink = useApp((s) => s.addBackhaulAction);
  const removeLink = useApp((s) => s.removeBackhaulAction);
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const [fromSiteId, setFromSiteId] = useState('');
  const [type, setType] = useState<BackhaulType>('fibre');
  const [cap, setCap] = useState(1000);
  const [target, setTarget] = useState('pop');

  const bh = useMemo(() => (world ? computeBackhaul(world) : {}), [world, revision]);
  if (!world) return null;
  const player = world.operators.find((o) => o.id === world.companyId)!;
  const siteById = new Map(world.sites.map((s) => [s.id, s]));
  const opById = new Map(world.operators.map((o) => [o.id, o]));
  const links = world.backhaul.filter((l) => scope === 'all' || l.ownerId === world.companyId || l.leasedTo === world.companyId);
  const mySites = world.sites.filter((s) => s.ownerId === world.companyId);
  const hostedSites = world.sites.filter((s) => s.ownerId !== world.companyId && world.agreements.some((a) => a.type === 'passive' && a.active && a.tenantId === world.companyId && a.hostId === s.ownerId && (a.siteIds.length === 0 || a.siteIds.includes(s.id))));
  const selectableSites = [...mySites, ...hostedSites];
  const fromSite = siteById.get(fromSiteId) ?? selectableSites[0];
  const spec = BACKHAUL_SPECS[type];

  // sites without any backhaul path (for the site's own cells or owners)
  const unconnected = selectableSites.filter((s) => {
    const hasCell = world.cells.some((c) => c.siteId === s.id && c.operatorId === world.companyId);
    if (hasCell) return !bh[`${world.companyId}:${s.id}`] && s.status !== 'outage';
    if (s.ownerId === world.companyId) return !bh[`${world.companyId}:${s.id}`] && s.status !== 'outage';
    return false;
  });

  const siteLoad = (siteId: string) => {
    const cells = world.cells.filter((c) => c.siteId === siteId);
    const demand = cells.reduce((sum, c) => sum + (world.cellLoad[c.id] ?? 0) * cellTheoreticalPeakMbps(c) * c.sectors, 0);
    return demand;
  };

  const submit = () => {
    if (!fromSite) return;
    const input = target === 'pop'
      ? { fromSiteId: fromSite.id, type, capacityMbps: cap, toPopOf: world.companyId }
      : { fromSiteId: fromSite.id, type, capacityMbps: cap, toSiteId: target };
    const res = addLink(input);
    if (res.ok && target !== 'pop') setTarget('pop');
  };

  return (
    <Panel title="Backhaul" subtitle="Cell sites need a path to a core PoP. Insufficient backhaul limits user throughput.">
      <div className="flex items-center gap-1.5">
        <Btn tone={scope === 'mine' ? 'primary' : 'default'} onClick={() => setScope('mine')}>My links</Btn>
        <Btn tone={scope === 'all' ? 'primary' : 'default'} onClick={() => setScope('all')}>All links ({world.backhaul.length})</Btn>
      </div>

      {unconnected.length > 0 && (
        <Card title={`Sites without backhaul for your network (${unconnected.length})`}>
          <div className="space-y-1">
            {unconnected.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950/40 px-2 py-1 text-[11px]">
                <span className="min-w-0 truncate text-slate-300">{s.name}</span>
                <Btn tone="primary" onClick={() => addLink({ fromSiteId: s.id, type: 'fibre', capacityMbps: 1000, toPopOf: world.companyId })}>Connect fibre 1 Gbps</Btn>
              </div>
            ))}
          </div>
          <p className="mt-1 text-[10px] leading-snug text-slate-500">Fibre route length is the straight-line distance from the site to your core PoP (cost grows with distance). Use the form below for microwave or satellite.</p>
        </Card>
      )}

      <Card title="Add backhaul link">
        {selectableSites.length === 0 ? (
          <Empty>Build or share a site first.</Empty>
        ) : (
          <>
            <Field label="From site">
              <Select value={fromSite?.id ?? ''} onChange={(e) => setFromSiteId(e.target.value)}>
                {selectableSites.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}{s.ownerId !== world.companyId ? ' (hosted)' : ''}</option>
                ))}
              </Select>
            </Field>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              <Field label="Backhaul type">
                <Select value={type} onChange={(e) => { const t = e.target.value as BackhaulType; setType(t); setCap(BACKHAUL_SPECS[t].defaultCapacity); }}>
                  {(Object.keys(BACKHAUL_SPECS) as BackhaulType[]).map((t) => (
                    <option key={t} value={t}>{BACKHAUL_SPECS[t].label}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Capacity">
                <Select value={cap} onChange={(e) => setCap(Number(e.target.value))}>
                  {spec.capacityOptions.map((c) => (
                    <option key={c} value={c}>{c} Mbps</option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Route to">
              <Select value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="pop">My core PoP (headquarters)</option>
                {selectableSites.filter((s) => s.id !== fromSite?.id).map((s) => (
                  <option key={s.id} value={s.id}>Relay via site: {s.name}</option>
                ))}
              </Select>
            </Field>
            <p className="mt-1 text-[10px] leading-snug text-slate-500">{spec.description} Microwave checks terrain line-of-sight and is rejected when blocked (unless experimental mode is on). Satellite has ~550 ms latency.</p>
            <Btn tone="primary" className="mt-2 w-full" onClick={submit}>Install {spec.label} · {cap} Mbps</Btn>
          </>
        )}
      </Card>

      <Card title={`Backhaul links (${links.length})`}>
        {links.length === 0 ? (
          <Empty>No backhaul links yet.</Empty>
        ) : (
          <div className="max-h-[300px] space-y-1 overflow-y-auto">
            {[...links].reverse().map((l) => {
              const from = siteById.get(l.fromSiteId);
              const to = l.toSiteId ? siteById.get(l.toSiteId)?.name : opById.get(l.toPopOf ?? l.ownerId)?.shortName + ' PoP';
              const owner = opById.get(l.ownerId);
              const leased = l.leasedTo ? opById.get(l.leasedTo) : null;
              const active = l.active && !l.obstructed;
              return (
                <div key={l.id} className="rounded border border-slate-800 bg-slate-950/40 px-2 py-1.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-slate-200">
                      <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: owner?.color }} /> {from?.name ?? '?'} → {to}
                    </span>
                    <Badge tone={l.obstructed ? 'bad' : active ? 'good' : 'warn'}>{l.obstructed ? 'obstructed' : active ? 'active' : l.outageUntil ? 'failure' : 'inactive'}</Badge>
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-2 text-[10px] text-slate-500 cn-num">
                    <span className="uppercase">{l.type}</span>
                    <span>{l.capacityMbps} Mbps</span>
                    <span>{l.latencyMs} ms</span>
                    <span>{l.distanceKm} km</span>
                    <span>{fmtMoney(l.monthlyCost)}/mo</span>
                    {leased && <span className="text-cyan-300">leased to {leased.shortName}</span>}
                  </div>
                  {l.ownerId === world.companyId && (
                    <button className="mt-1 rounded border border-red-800/70 bg-red-950/30 px-1.5 py-0.5 text-[10px] text-red-300 hover:bg-red-900/40" onClick={() => removeLink(l.id)}>
                      Remove link
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card title="Connectivity summary (your sites)">
        {mySites.length === 0 ? (
          <Empty>No owned sites.</Empty>
        ) : (
          <div className="space-y-1">
            {mySites.map((s) => {
              const b = bh[`${world.companyId}:${s.id}`];
              const cells = world.cells.filter((c) => c.siteId === s.id);
              const demand = siteLoad(s.id);
              const util = b && b.capacityMbps > 0 ? demand / b.capacityMbps : 0;
              return (
                <div key={s.id} className="flex items-center justify-between gap-2 border-b border-slate-800/60 py-1 text-[11px] last:border-b-0">
                  <span className="min-w-0 flex-1 truncate text-slate-300">{s.name} <span className="text-slate-600">· {cells.length} cell(s)</span></span>
                  {b ? (
                    <span className="cn-num text-right text-[10px] text-slate-400">
                      {b.type} · {fmtMbps(b.capacityMbps)} · {b.latencyMs} ms · <span className={util > 0.85 ? 'text-red-300' : util > 0.6 ? 'text-amber-300' : 'text-emerald-300'}>load {(util * 100).toFixed(0)}%</span>
                    </span>
                  ) : (
                    <Badge tone="bad">no path</Badge>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Note tone="info">
        Backhaul capacity is shared by all traffic on the site. If the backhaul cannot carry the cell’s traffic, user speeds are capped in the speed calculator and coverage layers. Links leased from an infrastructure provider are paid monthly to the owner.
      </Note>
      <KV k="Links total" v={world.backhaul.length} />
    </Panel>
  );
}
