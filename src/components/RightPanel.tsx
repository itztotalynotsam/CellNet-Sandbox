// Right contextual panel: inspector for map points (speed & signal calculator),
// cells, sites and buildings, plus configuration controls for owned objects.

import { useMemo, useState } from 'react';
import { useApp } from '../store/appStore';
import { getRadioContext } from '../store/appStore';
import { evaluatePoint, getAccessibleCells, cellTheoreticalPeakMbps, type PointResult } from '../sim/radio';
import { DEVICE_DB, getDevice } from '../data/devices';
import { getBand, bandsForTech, isPrimaryCapable } from '../data/bands';
import { SITE_SPEC_BY_TYPE } from '../sim/construction';
import { HEIGHT_SOURCE_LABEL } from '../map/buildingTypes';
import { getBuildingById, setBuildingHeightManual } from '../map/buildingStore';
import { fmtMbps, fmtMoney } from '../sim/geo';
import { Card, Btn, Field, Select, NumInput, TextInput, Toggle, Note, KV, Badge, Stat } from './ui';

function PointInspector({ lat, lng }: { lat: number; lng: number }) {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const elevationKey = useApp((s) => s.elevationKey);
  const buildingsVersion = useApp((s) => s.buildingsVersion);
  const inspectOperatorId = useApp((s) => s.inspectOperatorId);
  const inspectDeviceId = useApp((s) => s.inspectDeviceId);
  const setInspectOperator = useApp((s) => s.setInspectOperator);
  const setInspectDevice = useApp((s) => s.setInspectDevice);
  const clearSelection = useApp((s) => s.clearSelection);

  const { result, comparison, errors } = useMemo(() => {
    const errors: string[] = [];
    const s = useApp.getState();
    const w = s.world;
    const ctx = getRadioContext();
    if (!w || !ctx) return { result: null as PointResult | null, comparison: [] as { opId: string; res: PointResult | null }[], errors };
    if (!w.operators.some((o) => o.id === inspectOperatorId)) return { result: null, comparison: [], errors: ['Unknown operator'] };
    const res = evaluatePoint(w, ctx, inspectOperatorId, inspectDeviceId, lat, lng);
    const comparison = w.operators.map((o) => {
      try {
        return { opId: o.id, res: evaluatePoint(w, ctx, o.id, inspectDeviceId, lat, lng) };
      } catch (e) {
        errors.push(e instanceof Error ? e.message : String(e));
        return { opId: o.id, res: null };
      }
    });
    return { result: res, comparison, errors };
  }, [world, revision, elevationKey, buildingsVersion, inspectOperatorId, inspectDeviceId, lat, lng]);

  if (!world) return null;
  const op = world.operators.find((o) => o.id === inspectOperatorId);
  const device = getDevice(inspectDeviceId);
  const r = result;
  const site = r?.serving ? world.sites.find((s) => s.id === r.serving!.siteId) : null;

  return (
    <div className="cn-scroll h-full space-y-3 p-3">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-slate-100">Location inspector</h2>
            <p className="text-[11px] text-slate-400 cn-num">{lat.toFixed(5)}, {lng.toFixed(5)}</p>
          </div>
          <Btn tone="ghost" onClick={clearSelection}>Clear</Btn>
        </div>
      </div>

      <Card title="Test device & operator">
        <Field label="Operator">
          <Select value={inspectOperatorId} onChange={(e) => setInspectOperator(e.target.value)}>
            {world.operators.map((o) => (
              <option key={o.id} value={o.id}>{o.name} ({o.type.toUpperCase()})</option>
            ))}
          </Select>
        </Field>
        <div className="mt-1.5">
          <Field label="Device profile" hint={device.note}>
            <Select value={inspectDeviceId} onChange={(e) => setInspectDevice(e.target.value)}>
              {DEVICE_DB.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </Select>
          </Field>
        </div>
      </Card>

      {errors.length > 0 && <Note tone="warn">Evaluation warning: {errors[0]}</Note>}

      {r && !r.found ? (
        <Card title="Result">
          <Note tone="warn">{r.reason ?? 'No service at this location.'}</Note>
          <div className="mt-1.5 text-[10px] text-slate-500">
            Environment: {r.env} · model {r.serving?.model ?? '—'} · terrain {r.serving?.los ? 'LOS' : 'NLOS'} ({r.serving ? r.serving.terrainLossDb.toFixed(1) : '0'} dB) · buildings {r.serving ? r.serving.buildingLossDb.toFixed(1) : '0'} dB · indoor {r.serving?.indoor ? `${r.serving.indoorLossDb.toFixed(1)} dB` : 'no'}
          </div>
        </Card>
      ) : r && r.found ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Download" value={r.dlMbps !== undefined ? fmtMbps(r.dlMbps) : '—'} sub={r.backhaulBottleneck ? 'limited by backhaul' : 'estimated user throughput'} tone="good" />
            <Stat label="Upload" value={r.ulMbps !== undefined ? fmtMbps(r.ulMbps) : '—'} sub="estimated user throughput" tone="accent" />
            <Stat label="Latency" value={r.latencyMs !== undefined ? `${r.latencyMs.toFixed(0)} ms` : '—'} sub={r.backhaulLatencyMs !== undefined ? `backhaul ${r.backhaulLatencyMs} ms` : ''} />
            <Stat label="Cell load" value={r.load !== undefined ? `${(r.load * 100).toFixed(0)}%` : '—'} sub={r.load !== undefined && r.load > 0.85 ? 'congested' : 'traffic / capacity'} tone={r.load !== undefined && r.load > 0.85 ? 'bad' : r.load !== undefined && r.load > 0.6 ? 'warn' : 'default'} />
          </div>

          <Card title="Serving cell">
            <KV k="Operator" v={<span className="inline-flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-full" style={{ background: op?.color }} />{op?.shortName}</span>} />
            <KV k="Serving site" v={site?.name ?? r.serving?.siteId ?? '—'} />
            <KV k="Serving cell" v={r.serving?.cellName ?? '—'} />
        <KV k="Serving signal model" v={r.serving ? `${r.serving.model} · path loss ${r.serving.pathLossDb.toFixed(1)} dB` : '—'} />
            <KV k="Access type" v={r.serving?.accessType === 'own' ? 'own RAN' : r.serving?.accessType === 'roaming' ? 'national roaming' : r.serving?.accessType === 'moran' ? 'MORAN' : r.serving?.accessType === 'mocn' ? 'MOCN' : r.serving?.accessType ?? '—'} />
            <KV k="Technology" v={r.tech ? (r.tech === 'nr' ? `5G NR ${r.nrMode === 'sa' ? 'SA' : 'NSA'}` : r.tech.toUpperCase()) : '—'} tone="accent" />
            <KV k="Signal (RSRP/RSCP)" v={r.rsrp !== undefined ? `${r.rsrp.toFixed(1)} dBm` : '—'} tone={r.rsrp !== undefined && r.rsrp > -95 ? 'good' : 'warn'} />
            {r.rsrq !== undefined && <KV k="RSRQ" v={`${r.rsrq.toFixed(1)} dB`} />}
            {r.rssi !== undefined && <KV k="RSSI" v={`${r.rssi.toFixed(1)} dBm`} />}
            <KV k="SINR" v={r.sinr !== undefined ? `${r.sinr.toFixed(1)} dB` : '—'} tone={r.sinr !== undefined && r.sinr > 8 ? 'good' : r.sinr !== undefined && r.sinr > 0 ? 'warn' : 'bad'} />
            <KV k="Modulation" v={r.modulation ?? '—'} />
            <KV k="MIMO layers used" v={r.layers ?? '—'} />
            <KV k="Used bandwidth" v={r.usedBandwidthMHz !== undefined ? `${r.usedBandwidthMHz} MHz` : '—'} />
            <KV k="Voice" v={r.voice ?? '—'} />
            {r.services && r.services.length > 0 && <KV k="Services" v={r.services.join(', ')} />}
          </Card>

          {r.carriers.length > 0 && (
            <Card title="Connected carriers / aggregation">
              <div className="space-y-1">
                {r.carriers.map((c, i) => (
                  <div key={i} className="rounded border border-slate-800 bg-slate-950/40 px-2 py-1 text-[10px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-slate-200">{c.bandId} · {c.bandwidthMHz} MHz</span>
                      <Badge tone={c.role === 'PCC' ? 'accent' : 'default'}>{c.role}</Badge>
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-2 text-slate-500 cn-num">
                      <span>{r.tech === 'nr' ? `NR ${r.nrMode === 'sa' ? 'SA' : 'NSA'}` : r.tech?.toUpperCase() ?? ''}</span>
                      <span>used {c.usedBandwidthMHz} MHz</span>
                      <span>{c.layers} layer(s)</span>
                      <span>{c.modulation}</span>
                      <span>SINR {c.sinrDb.toFixed(1)} dB</span>
                      <span>{fmtMbps(c.dlMbps)}</span>
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-1 text-[10px] leading-snug text-slate-500">Carrier aggregation (LTE CA / NR CA / EN-DC) uses the best carriers the device supports; the primary carrier is selected first, secondary carriers add capacity only when SINR allows.</p>
            </Card>
          )}

          <Card title="Capacity limits (theoretical vs actual)">
            <KV k="Cell theoretical sector peak" v={r.cellTheoreticalPeakMbps !== undefined ? fmtMbps(r.cellTheoreticalPeakMbps) : '—'} />
            <KV k="Estimated capacity per active user" v={r.cellUserPeakMbps !== undefined ? fmtMbps(r.cellUserPeakMbps) : '—'} />
            <KV k="Backhaul capacity" v={r.backhaulCapacityMbps !== undefined ? fmtMbps(r.backhaulCapacityMbps) : '—'} tone={r.backhaulBottleneck ? 'bad' : 'default'} />
            {r.backhaulBottleneck && <div className="mt-1 text-[10px] text-amber-300">Throughput is bottlenecked by backhaul capacity on this site.</div>}
            <p className="mt-1 text-[10px] leading-snug text-slate-500">These are estimates from the simulated radio conditions, not guaranteed real-world speeds.</p>
          </Card>

          {r.notes.length > 0 && (
            <Card title="Model notes">
              <ul className="list-disc space-y-0.5 pl-4 text-[10px] leading-snug text-slate-400">
                {r.notes.map((n, i) => <li key={i}>{n}</li>)}
              </ul>
            </Card>
          )}
        </>
      ) : (
        <Note tone="warn">Could not evaluate this location.</Note>
      )}

      <Card title="Operator comparison at this location">
        <p className="mb-1.5 text-[10px] leading-snug text-slate-500">Same device profile ({device.name}) evaluated against every operator network at this exact point.</p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[11px]">
            <thead className="text-[10px] uppercase tracking-wider text-slate-500">
              <tr><th className="py-1">Operator</th><th>Tech</th><th className="text-right">RSRP</th><th className="text-right">SINR</th><th className="text-right">DL</th></tr>
            </thead>
            <tbody>
              {comparison.map(({ opId, res }) => {
                const o = world.operators.find((x) => x.id === opId);
                if (!o) return null;
                const active = opId === inspectOperatorId;
                return (
                  <tr key={opId} className={`border-t border-slate-800/70 ${active ? 'bg-cyan-500/5' : ''}`}>
                    <td className="py-1">
                      <button className="inline-flex items-center gap-1 text-left text-slate-200 hover:text-cyan-200" onClick={() => setInspectOperator(opId)} title="Show this operator's result above">
                        <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: o.color }} />
                        {o.shortName}
                      </button>
                    </td>
                    <td className="text-[10px] text-slate-400">{res && res.found ? (res.tech === 'nr' ? `NR ${res.nrMode === 'sa' ? 'SA' : 'NSA'}` : res.tech?.toUpperCase()) : '—'}</td>
                    <td className="text-right cn-num text-slate-300">{res && res.found && res.rsrp !== undefined ? res.rsrp.toFixed(0) : '—'}</td>
                    <td className="text-right cn-num text-slate-400">{res && res.found && res.sinr !== undefined ? res.sinr.toFixed(1) : '—'}</td>
                    <td className="text-right cn-num text-emerald-300">{res && res.found && res.dlMbps !== undefined ? fmtMbps(res.dlMbps) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function OwnedCellEditor({ cellId }: { cellId: string }) {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const updateCell = useApp((s) => s.updateCellAction);
  const selectSite = useApp((s) => s.selectSite);
  const removeCell = useApp((s) => s.removeCellAction);
  const [err, setErr] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState<string | null>(null);

  const cell = world?.cells.find((c) => c.id === cellId);
  const site = cell ? world?.sites.find((s) => s.id === cell.siteId) : null;
  const myLicenses = useMemo(() => (world ? world.licenses.filter((l) => l.operatorId === world.companyId) : []), [world, revision]);
  if (!world || !cell || !site) return null;
  const own = cell.operatorId === world.companyId;
  const band = getBand(cell.bandId);
  const candidateBands = own ? bandsForTech(cell.tech).filter((b) => isPrimaryCapable(b) && myLicenses.some((l) => l.bandId === b.id)) : [];
  const peak = cellTheoreticalPeakMbps(cell);
  const load = world.cellLoad[cell.id] ?? 0;
  const users = world.cellUsers[cell.id] ?? 0;
  const op = world.operators.find((o) => o.id === cell.operatorId);
  const techLabel = cell.tech === 'nr' ? `5G NR ${cell.nrMode === 'sa' ? 'SA' : 'NSA'}` : cell.tech.toUpperCase();
  const onAir = own ? getAccessibleCells(world, world.companyId).some((a) => a.cell.id === cell.id) : false;

  const apply = (patch: Parameters<typeof updateCell>[1]) => {
    const res = updateCell(cell.id, patch);
    setErr(res.ok ? null : res.error ?? 'Update failed');
  };

  return (
    <div className="cn-scroll h-full space-y-3 p-3">
      <div>
        <h2 className="text-base font-semibold tracking-tight text-slate-100">Cell inspector</h2>
        <p className="break-words text-[11px] text-slate-400">{cell.name}</p>
      </div>

      <Card title="Overview" right={<Badge tone="accent">{techLabel}</Badge>}>
        <KV k="Operator" v={op?.name ?? '?'} />
        <KV k="Site" v={site.name} />
        <KV k="Status" v={cell.active ? 'active' : 'disabled'} tone={cell.active ? 'good' : 'warn'} />
        {own && <KV k="On air" v={cell.active ? (onAir ? 'yes' : 'no — missing license or core') : 'no (cell disabled)'} tone={cell.active && onAir ? 'good' : 'bad'} />}
        <KV k="Band" v={band ? `${band.name} (${band.duplex})` : cell.bandId} />
        <KV k="Channel" v={`${cell.bandwidthMHz} MHz · DL ${cell.dlCenterMHz.toFixed(1)} MHz${cell.ulCenterMHz > 0 ? ` / UL ${cell.ulCenterMHz.toFixed(1)} MHz` : ''}`} />
        <KV k="RSRP threshold" v="service depends on receiver signal" />
        <KV k="Theoretical sector peak" v={fmtMbps(peak)} tone="accent" />
        <KV k="Current load" v={`${(load * 100).toFixed(0)}% · ${Math.round(users)} users`} tone={load > 0.85 ? 'bad' : load > 0.6 ? 'warn' : 'default'} />
        <KV k="Sectors" v={cell.sectors} />
        <KV k="Massive MIMO / beamforming" v={cell.massiveMimo ? 'yes' : 'no'} />
        <div className="mt-1.5 flex gap-1.5">
          <Btn className="flex-1" onClick={() => selectSite(site.id)}>Open site</Btn>
          {own && <Btn tone="danger" onClick={() => { if (confirm(`Remove cell ${cell.name}?`)) removeCell(cell.id); }}>Remove cell</Btn>}
        </div>
      </Card>

      {own ? (
        <Card title="Radio configuration (you own this cell)">
          {err && <div className="mb-1.5 rounded border border-red-800/70 bg-red-950/30 px-2 py-1 text-[11px] text-red-200">{err}</div>}
          <Field label="Cell name">
            <div className="flex gap-1.5">
              <TextInput value={nameDraft ?? cell.name} onChange={(e) => setNameDraft(e.target.value)} />
              <Btn onClick={() => { apply({ name: nameDraft ?? cell.name }); setNameDraft(null); }} disabled={nameDraft === null}>Set</Btn>
            </div>
          </Field>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            <Field label="Band (licensed)">
              <Select value={cell.bandId} onChange={(e) => apply({ bandId: e.target.value })}>
                {!candidateBands.some((b) => b.id === cell.bandId) && <option value={cell.bandId}>{band?.name ?? cell.bandId} (current)</option>}
                {candidateBands.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Channel bandwidth">
              <Select value={cell.bandwidthMHz} onChange={(e) => apply({ bandwidthMHz: Number(e.target.value) })}>
                {(band?.channelBandwidthsMHz ?? [cell.bandwidthMHz]).map((bw) => (
                  <option key={bw} value={bw}>{bw} MHz</option>
                ))}
              </Select>
            </Field>
            <Field label="Sectors"><NumInput value={cell.sectors} min={1} max={6} step={1} onChange={(v) => apply({ sectors: Math.round(v) })} /></Field>
            <Field label="Azimuth (sector 0)"><NumInput value={cell.azimuthDeg} min={0} max={359} step={5} suffix="°" onChange={(v) => apply({ azimuthDeg: v })} /></Field>
            <Field label="Downtilt"><NumInput value={cell.tiltDeg} min={0} max={20} step={0.5} suffix="°" onChange={(v) => apply({ tiltDeg: v })} /></Field>
            <Field label="TX power / sector"><NumInput value={cell.txPowerDbm} min={0} max={60} step={0.5} suffix="dBm" onChange={(v) => apply({ txPowerDbm: v })} /></Field>
            <Field label="Antenna gain"><NumInput value={cell.antennaGainDbi} min={0} max={30} step={0.5} suffix="dBi" onChange={(v) => apply({ antennaGainDbi: v })} /></Field>
            <Field label="Horizontal beamwidth"><NumInput value={cell.beamwidthDeg} min={10} max={360} step={5} suffix="°" onChange={(v) => apply({ beamwidthDeg: v })} /></Field>
            <Field label="Max MIMO layers" hint="DL layers per sector in ideal conditions">
              <NumInput value={cell.mimoLayers} min={1} max={8} step={1} onChange={(v) => apply({ mimoLayers: Math.round(v) })} />
            </Field>
          </div>
          <div className="mt-1">
            <Toggle checked={cell.active} onChange={(v) => apply({ active: v })} label="Cell active" hint="Disabled cells do not radiate or carry traffic." />
            {cell.tech === 'nr' && <Toggle checked={cell.massiveMimo} onChange={(v) => apply({ massiveMimo: v })} label="Massive MIMO beamforming" hint="Adds beamforming gain and spatial multiplexing in 5G NR." />}
          </div>
          <p className="mt-1 text-[10px] leading-snug text-slate-500">Changing band or bandwidth re-validates your spectrum license. Other parameters update coverage, capacity and backhaul demand on the next map refresh.</p>
        </Card>
      ) : (
        <Note tone="info">This cell belongs to <strong>{op?.name}</strong>. You can inspect it but not edit it. Reference operators are configurable simulation entities.</Note>
      )}
    </div>
  );
}

function SiteSummary({ siteId }: { siteId: string }) {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const selectCell = useApp((s) => s.selectCell);
  const setPanel = useApp((s) => s.setPanel);
  const decommissionSite = useApp((s) => s.decommissionSiteAction);
  useApp((s) => s.buildingsVersion);
  if (!world) return null;
  const site = world.sites.find((s) => s.id === siteId);
  if (!site) return null;
  const owner = world.operators.find((o) => o.id === site.ownerId);
  const cells = world.cells.filter((c) => c.siteId === site.id);
  const own = site.ownerId === world.companyId;
  return (
    <div className="cn-scroll h-full space-y-3 p-3">
      <div>
        <h2 className="text-base font-semibold tracking-tight text-slate-100">{site.name}</h2>
        <p className="text-[11px] text-slate-400">{SITE_SPEC_BY_TYPE[site.type]?.label} · owned by {owner?.name}</p>
      </div>
      <Card title="Site" right={<Badge tone={site.status === 'active' ? 'good' : site.status === 'outage' ? 'bad' : 'warn'}>{site.status.replace('_', ' ')}</Badge>}>
        <KV k="Position" v={`${site.lat.toFixed(5)}, ${site.lng.toFixed(5)}`} />
        <KV k="Ground elevation" v={`${site.groundElevM.toFixed(1)} m`} />
        {site.type === 'rooftop' && <KV k="Building height" v={`${(site.buildingHeightM ?? 0).toFixed(1)} m`} />}
        <KV k="Mast height" v={`${site.towerHeightM.toFixed(1)} m`} />
        <KV k="Antenna top (ASL)" v={`${(site.groundElevM + (site.buildingHeightM ?? 0) + site.towerHeightM).toFixed(1)} m`} tone="accent" />
        <KV k="Monthly cost" v={fmtMoney(site.monthlyCost)} />
      </Card>
      <Card title={`Cells (${cells.length})`}>
        {cells.length === 0 ? (
          <div className="text-[11px] text-slate-500">No cells on this site yet.</div>
        ) : (
          <div className="space-y-1">
            {cells.map((c) => {
              const co = world.operators.find((o) => o.id === c.operatorId);
              return (
                <button key={c.id} onClick={() => selectCell(c.id)} className="block w-full rounded border border-slate-800 bg-slate-950/40 px-2 py-1 text-left text-[11px] text-slate-200 hover:border-cyan-500/50">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate">{c.name}</span>
                    <span className="shrink-0 text-[10px] text-slate-500">{co?.shortName}</span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-500">{c.bandId} · {c.bandwidthMHz} MHz · {fmtMbps(cellTheoreticalPeakMbps(c))} peak · load {(((world.cellLoad[c.id] ?? 0)) * 100).toFixed(0)}%</div>
                </button>
              );
            })}
          </div>
        )}
        <Btn className="mt-2 w-full" tone="primary" onClick={() => setPanel('construction')}>{own ? 'Deploy a cell on this site →' : 'Open Construction'}</Btn>
        {own && (
          <Btn
            className="mt-1.5 w-full"
            tone="danger"
            onClick={() => {
              if (confirm(`Remove tower ${site.name} and its ${cells.length} cell${cells.length === 1 ? '' : 's'}? This cannot be undone.`)) decommissionSite(site.id);
            }}
          >
            Remove tower (and {cells.length} cell{cells.length === 1 ? '' : 's'})
          </Btn>
        )}
        <p className="mt-1 text-[10px] text-slate-500">{own ? 'You can remove this tower here or in the Infrastructure panel. Site editing (name, mast height, power) is in the Infrastructure panel.' : 'Only the site owner can remove this tower.'}</p>
      </Card>
      <div className="hidden">{revision}</div>
    </div>
  );
}

function BuildingInspector({ buildingId }: { buildingId: string }) {
  const buildingsVersion = useApp((s) => s.buildingsVersion);
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const clearSelection = useApp((s) => s.clearSelection);
  const startPlacing = useApp((s) => s.startPlacing);
  const placeSiteOnMap = useApp((s) => s.placeSiteOnMap);
  const cancelPlacing = useApp((s) => s.cancelPlacing);
  const setPanel = useApp((s) => s.setPanel);
  const [draft, setDraft] = useState<number | null>(null);
  const b = useMemo(() => getBuildingById(buildingId), [buildingId, buildingsVersion]);
  if (!world) return null;
  if (!b) {
    return (
      <div className="p-4 text-[12px] text-slate-400">
        This building is no longer in the persistent building store.
        <Btn className="mt-2 w-full" onClick={clearSelection}>Clear selection</Btn>
      </div>
    );
  }
  const player = world.operators.find((o) => o.id === world.companyId)!;
  const canBuild = player.type === 'mno' || player.type === 'infra';
  const sitesHere = world.sites.filter((s) => s.buildingId === b.id || (Math.abs(s.lat - b.lat) < 1e-6 && Math.abs(s.lng - b.lng) < 1e-6 && s.type === 'rooftop'));
  const pending = draft !== null && Math.abs(draft - b.heightM) > 0.01;

  const placeRooftop = () => {
    if (!canBuild) return;
    startPlacing('rooftop');
    const res = placeSiteOnMap(b.lat, b.lng);
    cancelPlacing();
    if (!res.ok && res.error) useApp.getState().toast(res.error, 'error');
  };

  return (
    <div className="cn-scroll h-full space-y-3 p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-slate-100">Building</h2>
          <p className="text-[11px] text-slate-400">Persistent geographic object (OSM data)</p>
        </div>
        <Btn tone="ghost" onClick={clearSelection}>Clear</Btn>
      </div>
      <Card title="Building data">
        <KV k="ID" v={<span className="text-[10px] break-all">{b.id.replace(/^bld[:-]/, '').slice(0, 18)}</span>} />
        <KV k="Type" v={b.type} />
        <KV k="Rooftop" v={b.roof ?? 'flat (assumed)'} />
        <KV k="Levels" v={b.levels ?? 'unknown'} />
        <KV k="Height" v={`${b.heightM.toFixed(1)} m`} tone="accent" />
        <KV k="Height source" v={HEIGHT_SOURCE_LABEL[b.heightSource]} />
        <KV k="Ground elevation" v={`${b.groundElevM.toFixed(1)} m (${b.groundElevSource})`} />
        <KV k="Centre" v={`${b.lat.toFixed(5)}, ${b.lng.toFixed(5)}`} />
        <KV k="Footprint vertices" v={Math.max(0, b.ring.length - 1)} />
      </Card>

      <Card title="Manual height override">
        <p className="mb-1.5 text-[10px] leading-snug text-slate-500">A manual override is stored in the persistent building record and is never replaced by OSM or procedural estimates. It survives zooming, 2D/3D switching, reloads and saves.</p>
        <div className="flex items-end gap-1.5">
          <div className="flex-1">
            <Field label="Height (m)"><NumInput value={draft ?? b.heightM} min={2} max={500} step={0.5} onChange={setDraft} suffix="m" /></Field>
          </div>
          <Btn
            tone="primary"
            disabled={!pending}
            onClick={() => {
              if (draft === null) return;
              setBuildingHeightManual(b.id, draft);
              setDraft(null);
              useApp.getState().toast(`Building height set to ${Math.max(2, Math.min(500, draft)).toFixed(1)} m (manual)`, 'success');
            }}
          >
            Save height
          </Btn>
        </div>
      </Card>

      <Card title="Rooftop infrastructure">
        {sitesHere.length > 0 ? (
          <>
            {sitesHere.map((s) => (
              <KV key={s.id} k={s.name} v={`${s.type} · top ${(s.groundElevM + (s.buildingHeightM ?? 0) + s.towerHeightM).toFixed(1)} m ASL`} />
            ))}
            <Note tone="info">Antenna elevation on this roof = ground ({b.groundElevM.toFixed(1)} m) + building ({b.heightM.toFixed(1)} m) + mast height.</Note>
          </>
        ) : !canBuild ? (
          <Note tone="info">Your company type cannot build physical sites. {player.type === 'mvno' ? 'MVNOs buy wholesale network access instead.' : ''}</Note>
        ) : (
          <>
            <p className="mb-1.5 text-[11px] leading-snug text-slate-400">Place a rooftop site here. The antenna top is calculated as ground elevation + building height + mast height, and antennas can never go below the roof surface.</p>
            <Btn tone="primary" className="w-full" onClick={placeRooftop}>Place rooftop site on this building</Btn>
            <div className="mt-1 text-[10px] text-slate-500">Site cost from €{fmtMoney(SITE_SPEC_BY_TYPE.rooftop.installCost)} + backhaul. Mast height uses the default from Construction.</div>
          </>
        )}
      </Card>
      <div className="hidden">{revision}</div>
    </div>
  );
}

function EmptyInspector() {
  const world = useApp((s) => s.world);
  const setPanel = useApp((s) => s.setPanel);
  if (!world) return null;
  return (
    <div className="cn-scroll h-full space-y-3 p-3">
      <h2 className="text-base font-semibold tracking-tight text-slate-100">Inspector</h2>
      <Note tone="info">
        <strong>Click anywhere on the map</strong> to calculate the expected cellular performance at that location: serving operator, site and cell, technology, bands, carrier aggregation, RSRP/RSRQ/SINR, estimated download/upload speed and latency, load and backhaul limits — and compare operators and devices.
      </Note>
      <Card title="What you can select">
        <ul className="list-disc space-y-1 pl-4 text-[11px] leading-snug text-slate-400">
          <li><strong className="text-slate-200">Map location</strong> — speed & signal calculator and operator comparison.</li>
          <li><strong className="text-slate-200">Site or cell marker</strong> — view and edit your cell radio configuration; inspect other operators’ cells.</li>
          <li><strong className="text-slate-200">Building footprint</strong> (2D zoom 15+, or in 3D) — persistent height, height source, manual override and rooftop site placement.</li>
        </ul>
      </Card>
      <Card title="Selection tips">
        <KV k="Sites & cells" v="triangle markers on the map" />
        <KV k="Buildings" v="3D blocks in 3D mode / footprints at zoom 15+" />
        <KV k="Location inspect" v="click empty map area" />
      </Card>
      <Btn tone="primary" className="w-full" onClick={() => setPanel('construction')}>Open Construction → build a site</Btn>
    </div>
  );
}

export default function RightPanel() {
  const selectedPoint = useApp((s) => s.selectedPoint);
  const selectedCellId = useApp((s) => s.selectedCellId);
  const selectedSiteId = useApp((s) => s.selectedSiteId);
  const selectedBuildingId = useApp((s) => s.selectedBuildingId);

  if (selectedPoint) return <PointInspector lat={selectedPoint.lat} lng={selectedPoint.lng} />;
  if (selectedCellId) return <OwnedCellEditor cellId={selectedCellId} />;
  if (selectedBuildingId) return <BuildingInspector buildingId={selectedBuildingId} />;
  if (selectedSiteId) return <SiteSummary siteId={selectedSiteId} />;
  return <EmptyInspector />;
}
