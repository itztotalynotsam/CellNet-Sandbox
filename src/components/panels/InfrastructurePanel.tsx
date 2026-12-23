import { useMemo, useState } from 'react';
import { useApp } from '../../store/appStore';
import { SITE_SPEC_BY_TYPE, cellPowerDrawW, nextPowerUpgrade } from '../../sim/construction';
import { cellTheoreticalPeakMbps } from '../../sim/radio';
import { fmtMbps, fmtMoney } from '../../sim/geo';
import { Panel, Card, Btn, Field, TextInput, NumInput, Note, Badge, Empty, KV } from '../ui';

export default function InfrastructurePanel() {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const selectedSiteId = useApp((s) => s.selectedSiteId);
  const selectSite = useApp((s) => s.selectSite);
  const selectCell = useApp((s) => s.selectCell);
  const removeCellAction = useApp((s) => s.removeCellAction);
  const decommissionSite = useApp((s) => s.decommissionSiteAction);
  const updateSite = useApp((s) => s.updateSiteAction);
  const upgradePower = useApp((s) => s.upgradeSitePowerAction);
  const setPanel = useApp((s) => s.setPanel);
  const selectedCellId = useApp((s) => s.selectedCellId);
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [mastDraft, setMastDraft] = useState<number | null>(null);
  const [editErr, setEditErr] = useState<string | null>(null);

  const sites = useMemo(() => {
    if (!world) return [];
    const list = world.sites.filter((s) => scope === 'all' || s.ownerId === world.companyId || world.cells.some((c) => c.siteId === s.id && c.operatorId === world.companyId));
    return [...list].sort((a, b) => (a.ownerId === world.companyId ? 0 : 1) - (b.ownerId === world.companyId ? 0 : 1) || a.name.localeCompare(b.name));
  }, [world, revision, scope]);

  if (!world) return null;
  const player = world.operators.find((o) => o.id === world.companyId)!;
  const cellCount = (siteId: string) => world.cells.filter((c) => c.siteId === siteId).length;
  const opOf = (id: string) => world.operators.find((o) => o.id === id);
  const site = selectedSiteId ? world.sites.find((s) => s.id === selectedSiteId) : null;
  const siteCells = site ? world.cells.filter((c) => c.siteId === site.id) : [];
  const myOwnership = site && site.ownerId === player.id;
  const drawW = site ? siteCells.reduce((s, c) => s + cellPowerDrawW(c.txPowerDbm) * c.sectors, 0) : 0;
  const powerQuote = site ? nextPowerUpgrade(site) : null;
  const selectedCell = selectedCellId ? world.cells.find((c) => c.id === selectedCellId) : null;

  return (
    <Panel title="Infrastructure" subtitle="Cell sites, towers, rooftop sites and deployed cells.">
      <div className="flex items-center gap-1.5">
        <Btn tone={scope === 'mine' ? 'primary' : 'default'} onClick={() => setScope('mine')}>My sites & hosted</Btn>
        <Btn tone={scope === 'all' ? 'primary' : 'default'} onClick={() => setScope('all')}>All operators ({world.sites.length})</Btn>
        <Btn className="ml-auto" tone="primary" onClick={() => setPanel('construction')}>✚ New site</Btn>
      </div>

      {sites.length === 0 ? (
        <Empty>No sites yet. Open Construction to place your first site.</Empty>
      ) : (
        <div className="max-h-[260px] overflow-y-auto rounded-lg border border-slate-800">
          <table className="w-full text-left text-[11px]">
            <thead className="sticky top-0 bg-slate-900 text-[10px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-2 py-1">Site</th><th className="px-2 py-1">Type</th><th className="px-2 py-1">Owner</th>
                <th className="px-2 py-1 text-right">Cells</th><th className="px-2 py-1">Status</th><th className="px-2 py-1"></th>
              </tr>
            </thead>
            <tbody>
              {sites.map((s) => {
                const owner = opOf(s.ownerId);
                return (
                  <tr
                    key={s.id}
                    onClick={() => selectSite(s.id)}
                    className={`cursor-pointer border-t border-slate-800/70 ${selectedSiteId === s.id ? 'bg-cyan-500/10' : 'hover:bg-slate-800/40'}`}
                  >
                    <td className="max-w-[140px] truncate px-2 py-1 text-slate-200" title={`${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}`}>{s.name}</td>
                    <td className="px-2 py-1 text-slate-400">{SITE_SPEC_BY_TYPE[s.type]?.label.split(' ')[0] ?? s.type}</td>
                    <td className="px-2 py-1">
                      <span className="inline-flex items-center gap-1 text-slate-300">
                        <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: owner?.color }} />
                        {owner?.shortName ?? '?'}
                      </span>
                    </td>
                    <td className="px-2 py-1 text-right cn-num text-slate-300">{cellCount(s.id)}</td>
                    <td className="px-2 py-1">
                      {s.status === 'active' && <Badge tone="good">active</Badge>}
                      {s.status === 'no_backhaul' && <Badge tone="warn">no backhaul</Badge>}
                      {s.status === 'outage' && <Badge tone="bad">outage</Badge>}
                    </td>
                    <td className="px-2 py-1 text-right">
                      {s.ownerId === world.companyId && (
                        <button
                          className="rounded border border-red-800/70 bg-red-950/30 px-1.5 py-0.5 text-[10px] text-red-300 hover:bg-red-900/40"
                          title={`Remove ${s.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (confirm(`Remove tower ${s.name} and its ${cellCount(s.id)} cell(s)? This cannot be undone.`)) decommissionSite(s.id);
                          }}
                        >
                          Remove
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {site && (
        <Card title={`Selected site · ${site.name}`} right={<Badge tone={site.status === 'active' ? 'good' : site.status === 'outage' ? 'bad' : 'warn'}>{site.status.replace('_', ' ')}</Badge>}>
          <KV k="Owner" v={opOf(site.ownerId)?.name ?? '?'} />
          <KV k="Type" v={SITE_SPEC_BY_TYPE[site.type]?.label ?? site.type} />
          <KV k="Position" v={`${site.lat.toFixed(5)}, ${site.lng.toFixed(5)}`} />
          <KV k="Ground elevation" v={`${site.groundElevM.toFixed(1)} m (${site.groundElevSource})`} />
          {site.type === 'rooftop' && (
            <>
              <KV k="Building height" v={site.buildingHeightM ? `${site.buildingHeightM.toFixed(1)} m` : '—'} />
              <KV k="Building ID" v={site.buildingId ?? '—'} />
            </>
          )}
          <KV k="Mast height" v={`${site.towerHeightM.toFixed(1)} m`} />
          <KV k="Antenna top elevation" v={`${(site.groundElevM + (site.buildingHeightM ?? 0) + site.towerHeightM).toFixed(1)} m ASL`} />
          <KV k="Power capacity" v={`${site.powerCapacityW} W${(site.powerUpgradeLevel ?? 0) > 0 ? ` (upgrade level ${site.powerUpgradeLevel})` : ''}`} />
          <KV k="Estimated power draw" v={`${Math.round(drawW)} W / ${site.powerCapacityW} W`} tone={drawW > site.powerCapacityW ? 'warn' : 'default'} />
          <KV k="Monthly site cost" v={fmtMoney(site.monthlyCost)} />
          {site.outageUntil && site.outageUntil > world.date && (
            <KV k="Outage until" v={new Date(site.outageUntil).toISOString().slice(5, 16).replace('T', ' ')} tone="bad" />
          )}

          {myOwnership && (
            <div className="mt-2 space-y-1.5 border-t border-slate-800 pt-2">
              <div className="grid grid-cols-2 gap-1.5">
                <Field label="Site name">
                  <TextInput
                    value={nameDraft ?? site.name}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const r = updateSite(site.id, { name: nameDraft ?? site.name });
                        setEditErr(r.ok ? null : r.error ?? 'Error');
                        setNameDraft(null);
                      }
                    }}
                  />
                </Field>
                <Field label="Mast height AGL">
                  <NumInput value={mastDraft ?? site.towerHeightM} min={site.type === 'rooftop' ? 1 : 2} max={90} suffix="m" onChange={(v) => setMastDraft(v)} />
                </Field>
              </div>
              {editErr && <div className="text-[10px] text-red-300">{editErr}</div>}
              <div className="flex gap-1.5">
                <Btn
                  tone="primary"
                  className="flex-1"
                  onClick={() => {
                    const patch: { name?: string; towerHeightM?: number } = {};
                    if (nameDraft !== null) patch.name = nameDraft;
                    if (mastDraft !== null) patch.towerHeightM = mastDraft;
                    const r = updateSite(site.id, patch);
                    setEditErr(r.ok ? null : r.error ?? 'Error');
                    if (r.ok) { setNameDraft(null); setMastDraft(null); }
                  }}
                >
                  Apply changes
                </Btn>
                <Btn tone="primary" onClick={() => setPanel('construction')}>Deploy cell here</Btn>
                <Btn tone="danger" onClick={() => { if (confirm(`Decommission ${site.name} and all its cells?`)) decommissionSite(site.id); }}>Remove</Btn>
              </div>
              {site.type === 'rooftop' && mastDraft !== null && mastDraft < 0 && <div className="text-[10px] text-red-300">The antenna cannot be placed below the roof surface.</div>}
              <div className="rounded border border-slate-800 bg-slate-950/40 p-1.5">
                <div className="mb-1 text-[10px] leading-snug text-slate-400">
                  Power upgrade: more rectifiers, batteries and cabling. Each level raises capacity and the site monthly cost.
                </div>
                {powerQuote ? (
                  <Btn
                    tone="primary"
                    onClick={() => upgradePower(site.id)}
                    disabled={!world.settings.creativeMode && player.cash < powerQuote.cost}
                  >
                    Upgrade power to {powerQuote.nextCapacityW.toLocaleString()} W · {world.settings.creativeMode ? 'free (creative)' : fmtMoney(powerQuote.cost)} (+{fmtMoney(Math.max(0, powerQuote.monthlyCostDelta))}/mo)
                  </Btn>
                ) : (
                  <div className="text-[10px] text-slate-500">Power capacity is at the maximum level ({site.powerCapacityW} W).</div>
                )}
              </div>
            </div>
          )}

          <div className="mt-2 border-t border-slate-800 pt-2">
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Cells on this site ({siteCells.length})</div>
            {siteCells.length === 0 ? (
              <div className="text-[11px] text-slate-500">No cells on this site{site.status === 'no_backhaul' ? ' · site has no backhaul path yet' : ''}.</div>
            ) : (
              <div className="space-y-1">
                {siteCells.map((c) => (
                  <div
                    key={c.id}
                    onClick={() => selectCell(c.id)}
                    className={`cursor-pointer rounded border px-2 py-1 text-[11px] ${selectedCellId === c.id ? 'border-cyan-500/60 bg-cyan-500/10' : 'border-slate-800 bg-slate-950/40 hover:border-slate-600'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-slate-200">{c.name}</span>
                      <span className="shrink-0 cn-num text-[10px] text-slate-500">{fmtMbps(cellTheoreticalPeakMbps(c))} peak</span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-500">
                      <Badge tone="accent">{c.tech === 'nr' ? `5G ${c.nrMode === 'sa' ? 'SA' : 'NSA'}` : c.tech === 'lte' ? '4G' : c.tech === 'umts' ? '3G' : '2G'}</Badge>
                      <span>{c.bandId} · {c.bandwidthMHz} MHz · {c.sectors} sector(s)</span>
                      <span className="ml-auto">load {((world.cellLoad[c.id] ?? 0) * 100).toFixed(0)}%</span>
                    </div>
                    {c.operatorId === world.companyId && (
                      <div className="mt-1 flex gap-1">
                        <button
                          className="rounded border border-red-800/70 bg-red-950/30 px-1.5 py-0.5 text-[10px] text-red-300 hover:bg-red-900/40"
                          onClick={(e) => { e.stopPropagation(); removeCellAction(c.id); }}
                        >
                          Remove cell
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      )}

      {!site && selectedCell && (
        <Note tone="info">
          Selected cell: <strong>{selectedCell.name}</strong> — inspect and edit it in the right panel, or select its site in the list above.
        </Note>
      )}

      <Note tone="default">
        Building costs: {Object.values(SITE_SPEC_BY_TYPE).map((s) => `${s.label.split(' ')[0]} ${fmtMoney(s.installCost)}`).join(' · ')}. Monthly site costs cover power, maintenance and site rental; each cell adds {fmtMoney(90)}/month power. Rooftop antennas always sit on top of the building: elevation = ground + building height + mast height.
      </Note>
    </Panel>
  );
}
