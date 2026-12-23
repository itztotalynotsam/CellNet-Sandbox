import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../store/appStore';
import {
  ANTENNA_PRESETS, SITE_SPECS, SITE_SPEC_BY_TYPE, BACKHAUL_SPECS, antennaDefaults, validateCellDeployment,
  type AntennaPresetId, type CellConfigInput,
} from '../../sim/construction';
import { bandsForTech, isPrimaryCapable, getBand, type Tech } from '../../data/bands';
import { licenseCovers, licenseActive } from '../../sim/spectrum';
import { cellTheoreticalPeakMbps } from '../../sim/radio';
import { fmtMbps, fmtMoney, fmtNumber } from '../../sim/geo';
import { Panel, Card, Field, Select, NumInput, Btn, Note, Badge, Toggle, KV } from '../ui';
import type { BackhaulType, CellTech, SiteType } from '../../sim/types';

const AUTO_TECHS: { id: CellTech; label: string }[] = [
  { id: 'nr', label: '5G NR' },
  { id: 'lte', label: '4G LTE' },
  { id: 'umts', label: '3G UMTS' },
  { id: 'gsm', label: '2G GSM' },
];

function AutoBuildCard() {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const update = useApp((s) => s.updateAutoBuildAction);
  const runNow = useApp((s) => s.runAutoBuildNowAction);
  void revision;
  if (!world) return null;
  const player = world.operators.find((o) => o.id === world.companyId);
  const cfg = world.settings.autoBuild;
  if (!player || !cfg) return null;
  const ownSites = world.sites.filter((s) => s.ownerId === player.id).length;
  const ownCells = world.cells.filter((c) => c.operatorId === player.id).length;
  const pref = cfg.techPreference ?? [];
  const spentThisMonth = cfg.spentMonthIndex === world.monthIndex ? (cfg.spentThisMonth ?? 0) : 0;
  const sitesThisMonth = cfg.spentMonthIndex === world.monthIndex ? (cfg.sitesThisMonth ?? 0) : 0;
  const cellsThisMonth = cfg.spentMonthIndex === world.monthIndex ? (cfg.cellsThisMonth ?? 0) : 0;
  const free = !playerPays(world);
  const toggleTech = (t: CellTech) => {
    if (pref.includes(t)) update({ techPreference: pref.filter((x) => x !== t) });
    else update({ techPreference: [...pref, t] });
  };
  const moveTech = (t: CellTech, dir: -1 | 1) => {
    const i = pref.indexOf(t);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= pref.length) return;
    const next = [...pref];
    [next[i], next[j]] = [next[j], next[i]];
    update({ techPreference: next });
  };

  return (
    <Card
      title="Auto-build cell towers"
      right={<Badge tone={cfg.enabled ? 'good' : 'default'}>{cfg.enabled ? 'Enabled' : 'Off'}</Badge>}
    >
      <p className="mb-2 text-[11px] leading-snug text-slate-400">
        Automated daily construction for your MNO: picks real candidate cities for your strategy, places real sites/backhaul and deploys real cells from your licensed spectrum and deployed cores. Every site and cell appears on the map and in all network/load/economy calculations.
      </p>
      <div className="mb-2 rounded border border-slate-800 bg-slate-950/40 p-2">
        <Toggle
          checked={cfg.enabled}
          onChange={(v) => update({ enabled: v })}
          label="Enable automated tower construction"
          hint="Runs every simulated day. The monthly budget and monthly site cap reset at each month rollover."
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Strategy">
          <Select value={cfg.strategy} onChange={(e) => update({ strategy: e.target.value as typeof cfg.strategy })}>
            <option value="coverage">Coverage — reach uncovered cities and rural areas first</option>
            <option value="balanced">Balanced — close big coverage gaps, relieve congestion, add rural sites</option>
            <option value="capacity">Capacity — congested cities first</option>
            <option value="rural">Rural — build in uncovered rural areas first</option>
          </Select>
        </Field>
        <Field label="Site type">
          <Select value={cfg.siteType} onChange={(e) => update({ siteType: e.target.value as typeof cfg.siteType })}>
            <option value="auto">Auto (monopole, small cells for infill)</option>
            <option value="greenfield">Greenfield tower</option>
            <option value="monopole">Monopole mast</option>
            <option value="lattice">Lattice tower</option>
            <option value="smallcell">Small cell</option>
          </Select>
        </Field>
        <Field label="Monthly budget €" hint={free ? 'Creative mode: your investments are free, so the budget does not cap auto-build (still tracked).' : 'Stops building for the month once spent'}>
          <NumInput value={cfg.monthlyBudget} min={0} step={100000} onChange={(v) => update({ monthlyBudget: v })} />
        </Field>
        <Field label="Max new sites per month" hint="1–20 sites; monthly cap applies even in creative mode">
          <NumInput value={cfg.maxSitesPerMonth} min={1} max={20} step={1} onChange={(v) => update({ maxSitesPerMonth: v })} />
        </Field>
      </div>
      <div className="mt-2">
        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Technology preference (earlier = tried first)</div>
        <div className="flex flex-wrap gap-1.5">
          {AUTO_TECHS.map((t) => {
            const idx = pref.indexOf(t.id);
            const on = idx >= 0;
            const hasCore = t.id === 'gsm' ? player.core.gsm : t.id === 'umts' ? player.core.umts : t.id === 'lte' ? player.core.epc : (player.core.fiveGC || player.core.epc);
            return (
              <div key={t.id} className={`flex items-center gap-1 rounded border px-1.5 py-1 text-[10px] ${on ? 'border-cyan-600/70 bg-cyan-500/10 text-cyan-100' : 'border-slate-800 bg-slate-950/40 text-slate-400'}`}>
                <button type="button" onClick={() => toggleTech(t.id)} title={`${on ? 'Disable' : 'Enable'} ${t.label} for auto-build`}>
                  {on ? '✓' : '○'} {t.label}{on ? ` #${idx + 1}` : ''}
                </button>
                {!hasCore && <span className="text-amber-400" title="Matching core not deployed yet">!</span>}
                {on && (
                  <>
                    <button type="button" className="text-slate-400 hover:text-white disabled:opacity-30" disabled={idx === 0} onClick={() => moveTech(t.id, -1)} title="Move earlier">↑</button>
                    <button type="button" className="text-slate-400 hover:text-white disabled:opacity-30" disabled={idx === pref.length - 1} onClick={() => moveTech(t.id, 1)} title="Move later">↓</button>
                  </>
                )}
              </div>
            );
          })}
        </div>
        <p className="mt-1 text-[10px] leading-snug text-slate-500">
          Technologies without a deployed core are skipped automatically. 5G NSA needs an LTE anchor (4G EPC); 5G SA needs a 5G Core. Spectrum licenses must also cover the band.
        </p>
      </div>

      <div className="mt-2 rounded border border-slate-800 bg-slate-950/40 p-2 text-[11px]">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-slate-400">Network now: <span className="cn-num text-slate-200">{fmtNumber(ownSites)} sites · {fmtNumber(ownCells)} cells</span></span>
          <span className="text-slate-400">This month: <span className="cn-num text-slate-200">{sitesThisMonth}/{cfg.maxSitesPerMonth} sites · {cellsThisMonth} cells · {free ? 'free (creative)' : fmtMoney(spentThisMonth)}</span></span>
        </div>
        <div className="mt-1 grid grid-cols-2 gap-x-3 text-[10px] text-slate-400">
          <span>Lifetime: <span className="cn-num text-slate-200">{fmtNumber(cfg.totalSites ?? 0)} sites · {fmtNumber(cfg.totalCells ?? 0)} cells</span></span>
          <span>Lifetime spend: <span className="cn-num text-slate-200">{fmtMoney(cfg.totalSpent ?? 0)}</span></span>
        </div>
        {cfg.lastRunMonth !== undefined && (
          <div className="mt-1 text-[10px] text-slate-400">
            Last build (month {cfg.lastRunMonth}): <span className="cn-num text-emerald-300">{cfg.lastSites ?? 0} sites · {cfg.lastCells ?? 0} cells · {fmtMoney(cfg.lastSpent ?? 0)}</span>
          </div>
        )}
        {cfg.lastMessage && (
          <div className={`mt-1 rounded border px-1.5 py-1 text-[10px] leading-snug ${(cfg.lastSites ?? 0) > 0 ? 'border-emerald-800/60 bg-emerald-950/20 text-emerald-200' : 'border-slate-800 bg-slate-900/40 text-slate-300'}`}>
            {cfg.lastMessage}
          </div>
        )}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <Btn tone="primary" disabled={!cfg.enabled} onClick={() => runNow()} title={!cfg.enabled ? 'Enable auto-build first' : 'Run one auto-build pass immediately'}>
            Run auto-build now
          </Btn>
          <Btn onClick={() => update({ enabled: !cfg.enabled })}>{cfg.enabled ? 'Pause auto-build' : 'Enable auto-build'}</Btn>
          {!cfg.enabled && <span className="text-[10px] text-slate-500">Enable to run now or let it build daily.</span>}
        </div>
      </div>
    </Card>
  );
}

function playerPays(world: NonNullable<ReturnType<typeof useApp.getState>['world']>): boolean {
  const player = world.operators.find((o) => o.id === world.companyId);
  // Mirrors finance.operatorPays: player investments are free in creative mode; AI always pays.
  return !(player?.isPlayer && world.settings.creativeMode);
}

const TECH_TABS: { id: CellTech; label: string; sub: string }[] = [
  { id: 'gsm', label: '2G', sub: 'GSM/GPRS/EDGE' },
  { id: 'umts', label: '3G', sub: 'UMTS/HSPA+' },
  { id: 'lte', label: '4G', sub: 'LTE/LTE-A Pro' },
  { id: 'nr', label: '5G', sub: 'NR NSA/SA' },
];

function bandHasLicense(world: NonNullable<ReturnType<typeof useApp.getState>['world']>, opId: string, bandId: string): boolean {
  const band = getBand(bandId);
  if (!band) return false;
  const minBw = Math.min(...band.channelBandwidthsMHz);
  return world.licenses.some((l) => l.operatorId === opId && licenseActive(world, l) && licenseCovers(l, band, minBw));
}

function defaultBwFor(world: NonNullable<ReturnType<typeof useApp.getState>['world']>, opId: string, bandId: string): number {
  const band = getBand(bandId);
  if (!band) return 10;
  const lic = world.licenses.filter((l) => l.operatorId === opId && licenseActive(world, l) && licenseCovers(l, band, Math.min(...band.channelBandwidthsMHz))).sort((a, b) => b.bandwidthMHz - a.bandwidthMHz)[0];
  const cap = lic ? lic.bandwidthMHz : (band.tech === 'nr' && band.fr !== 'FR2' ? 20 : 20);
  const allowed = band.channelBandwidthsMHz.filter((x) => x <= cap + 0.001);
  return allowed.length ? Math.max(...allowed) : Math.min(...band.channelBandwidthsMHz);
}

export default function ConstructionPanel() {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const placing = useApp((s) => s.placingSiteType);
  const startPlacing = useApp((s) => s.startPlacing);
  const cancelPlacing = useApp((s) => s.cancelPlacing);
  const placingDefaults = useApp((s) => s.placingDefaults);
  const setPlacingDefaults = useApp((s) => s.setPlacingDefaults);
  const selectedSiteId = useApp((s) => s.selectedSiteId);
  const quickDeployCell = useApp((s) => s.quickDeployCell);
  const setPanel = useApp((s) => s.setPanel);
  const updateSettings = useApp((s) => s.updateSettings);

  const [siteType, setSiteType] = useState<SiteType>('greenfield');
  const [mastHeight, setMastHeight] = useState<number | null>(null);
  const [bhType, setBhType] = useState<BackhaulType>('fibre');
  const [bhCap, setBhCap] = useState<number>(1000);
  const [tech, setTech] = useState<CellTech>('lte');
  const [nrMode, setNrMode] = useState<'nsa' | 'sa'>('nsa');
  const [bandId, setBandId] = useState<string>('LTE-B3');
  const [bandwidth, setBandwidth] = useState<number>(20);
  const [presetId, setPresetId] = useState<AntennaPresetId>('macro3');
  const [siteId, setSiteId] = useState<string>('');
  const [showAdv, setShowAdv] = useState(false);
  const [adv, setAdv] = useState<{ azimuthDeg?: number; sectors?: number; txPowerDbm?: number; mimoLayers?: number; antennaGainDbi?: number; beamwidthDeg?: number; tiltDeg?: number; massiveMimo?: boolean }>({});
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const player = world?.operators.find((o) => o.id === world.companyId);
  const spec = SITE_SPEC_BY_TYPE[siteType];
  const canBuildSites = player?.type === 'mno' || player?.type === 'infra';
  const canBuildCells = player?.type === 'mno';

  // sites usable for deploying a cell (own sites + passively shared host sites)
  const siteOptions = useMemo(() => {
    if (!world || !player) return [];
    const out: { id: string; label: string }[] = [];
    for (const s of world.sites) {
      if (s.ownerId === world.companyId) out.push({ id: s.id, label: `${s.name} (${s.type}, ${s.status})` });
    }
    if (player.type === 'mno') {
      for (const ag of world.agreements) {
        if (ag.type !== 'passive' || !ag.active || ag.status !== 'active' || ag.tenantId !== world.companyId) continue;
        for (const s of world.sites) {
          if (s.ownerId !== ag.hostId) continue;
          if (ag.siteIds.length > 0 && !ag.siteIds.includes(s.id)) continue;
          if (!out.some((x) => x.id === s.id)) out.push({ id: s.id, label: `${s.name} (hosted on ${ag.hostId}, ${s.status})` });
        }
      }
    }
    return out;
  }, [world, revision, player]);

  useEffect(() => {
    if (selectedSiteId && siteOptions.some((o) => o.id === selectedSiteId)) setSiteId(selectedSiteId);
    else if (!siteOptions.some((o) => o.id === siteId)) setSiteId(siteOptions[0]?.id ?? '');
  }, [selectedSiteId, siteOptions, siteId]);

  const bands = useMemo(() => (world && player ? bandsForTech(tech).filter(isPrimaryCapable) : []), [tech, world, player, revision]);

  // choose a sensible band whenever the technology changes
  useEffect(() => {
    if (!world || !player) return;
    const current = getBand(bandId);
    if (current && current.tech === tech) return;
    const preferred = bands.find((b) => bandHasLicense(world, world.companyId, b.id)) ?? bands.find((b) => ['LTE-B3', 'GSM-900', 'UMTS-B1', 'NR-n78'].includes(b.id)) ?? bands[0];
    if (preferred) {
      setBandId(preferred.id);
      setBandwidth(defaultBwFor(world, world.companyId, preferred.id));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tech]);

  // preset should match small site types
  useEffect(() => {
    if (siteType === 'smallcell') setPresetId('smallcell');
    else if (siteType === 'indoor') setPresetId('indoor');
    else if (presetId === 'smallcell' || presetId === 'indoor') setPresetId('macro3');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteType]);

  useEffect(() => {
    if (!world || !player) return;
    setPlacingDefaults({
      towerHeightM: mastHeight,
      autoBackhaul: world?.settings.autoBackhaul ?? true,
      backhaulType: bhType,
      backhaulCapacityMbps: bhCap,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mastHeight, bhType, bhCap, world?.settings.autoBackhaul, revision]);

  if (!world || !player) return null;

  const band = getBand(bandId);
  const cfg: CellConfigInput = {
    tech, nrMode: tech === 'nr' ? nrMode : undefined, bandId, bandwidthMHz: bandwidth, presetId, ...adv,
  };
  const check = siteId ? validateCellDeployment(world, world.companyId, siteId, cfg) : { issues: [], canDeploy: false };
  const def = antennaDefaults(tech, tech === 'nr' ? nrMode : undefined, presetId);
  const fakeCell = {
    id: 'preview', siteId, operatorId: player.id, name: 'preview', tech, nrMode: tech === 'nr' ? nrMode : undefined,
    bandId, licenseId: '', bandwidthMHz: bandwidth, dlCenterMHz: 0, ulCenterMHz: 0,
    sectors: adv.sectors ?? def.sectors, azimuthDeg: adv.azimuthDeg ?? def.azimuthDeg,
    antennaGainDbi: adv.antennaGainDbi ?? def.antennaGainDbi, beamwidthDeg: adv.beamwidthDeg ?? def.beamwidthDeg,
    tiltDeg: adv.tiltDeg ?? def.tiltDeg, txPowerDbm: adv.txPowerDbm ?? def.txPowerDbm,
    mimoLayers: adv.mimoLayers ?? def.mimoLayers, massiveMimo: adv.massiveMimo ?? def.massiveMimo, active: true,
  };
  const peak = band ? cellTheoreticalPeakMbps(fakeCell) : 0;
  const bhSpec = BACKHAUL_SPECS[bhType];

  const deploy = () => {
    if (!siteId) return;
    const res = quickDeployCell(siteId, cfg);
    setResult(res.ok ? { ok: true, text: 'Cell deployed on air.' } : { ok: false, text: res.error ?? 'Deployment failed' });
  };

  if (player.type === 'mvno') {
    return (
      <Panel title="Construction" subtitle="MVNOs buy wholesale network access instead of building radio sites">
        <Note tone="info">
          Your company is a <strong>mobile virtual network operator</strong>. You do not own radio sites or spectrum. Your subscribers use the network of your wholesale host MNO(s).
        </Note>
        <Card title="What you can do">
          <ul className="list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-slate-300">
            <li>Manage tariffs and grow subscribers in the Subscribers panel.</li>
            <li>View all networks, sites and coverage on the map.</li>
            <li>Sign or switch wholesale agreements with MNOs in the Operators panel.</li>
            <li>For a more independent MVNO, create a new world with the “full MVNO” model (own 4G/5G core).</li>
          </ul>
          <div className="mt-2 flex gap-1.5">
            <Btn tone="primary" onClick={() => setPanel('operators')}>Open Operators</Btn>
            <Btn onClick={() => setPanel('subscribers')}>Open Subscribers</Btn>
          </div>
        </Card>
        <Note>The Construction panel is read-only for this business model by design.</Note>
      </Panel>
    );
  }

  return (
    <Panel title="Construction" subtitle="Place sites, choose technology/spectrum, deploy cells. Technical defaults are filled in automatically.">
      {player.type === 'mno' && <AutoBuildCard />}
      {/* ---------------- 1. place a new site ---------------- */}
      <Card title="1 · Place a new site">
        {!canBuildSites ? (
          <Note tone="warn">Your company type cannot build physical sites.</Note>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-1.5">
              {SITE_SPECS.map((s) => (
                <button
                  key={s.type}
                  onClick={() => setSiteType(s.type)}
                  title={s.description}
                  className={`rounded-md border px-2 py-1.5 text-left text-[11px] transition ${
                    siteType === s.type ? 'border-cyan-500/70 bg-cyan-500/10 text-cyan-100' : 'border-slate-800 bg-slate-950/40 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <div className="font-medium">{s.label}</div>
                  <div className="text-[10px] text-slate-500">{fmtMoney(s.installCost)} build · {fmtMoney(s.monthlyCost)}/mo</div>
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-slate-400">{spec.description}</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Field label={siteType === 'rooftop' ? 'Mast height above roof' : 'Mast / structure height'} hint={`Default ${spec.defaultTowerHeightM} m${siteType === 'rooftop' ? '; antenna is placed on top of the building, never below the roof' : ''}`}>
                <NumInput value={mastHeight ?? spec.defaultTowerHeightM} min={siteType === 'rooftop' ? 1 : 2} max={90} step={1} suffix="m" onChange={(v) => setMastHeight(v)} />
              </Field>
              <Field label="Backhaul on build">
                <Toggle
                  checked={world.settings.autoBackhaul}
                  onChange={(v) => updateSettings({ autoBackhaul: v })}
                  label="Automatic backhaul"
                  hint={world.settings.autoBackhaul ? 'A link to your core PoP is built with the site' : 'Off: connect the site in the Backhaul panel after placing'}
                />
              </Field>
              <Field label="Backhaul type">
                <Select value={bhType} onChange={(e) => { const t = e.target.value as BackhaulType; setBhType(t); setBhCap(BACKHAUL_SPECS[t].defaultCapacity); }}>
                  {(Object.keys(BACKHAUL_SPECS) as BackhaulType[]).map((t) => (
                    <option key={t} value={t}>{BACKHAUL_SPECS[t].label}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Backhaul capacity">
                <Select value={bhCap} onChange={(e) => setBhCap(Number(e.target.value))}>
                  {bhSpec.capacityOptions.map((c) => (
                    <option key={c} value={c}>{c} Mbps</option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="mt-2 flex items-center gap-1.5">
              {placing === siteType ? (
                <Btn tone="warn" className="flex-1" onClick={cancelPlacing}>Placing {SITE_SPEC_BY_TYPE[siteType].label} — click the map (cancel)</Btn>
              ) : (
                <Btn tone="primary" className="flex-1" onClick={() => startPlacing(siteType)}>Place {SITE_SPEC_BY_TYPE[siteType].label} on the map</Btn>
              )}
            </div>
            {siteType === 'rooftop' && (
              <p className="mt-1.5 text-[10px] leading-snug text-amber-300/80">
                Rooftop sites attach to a persistent building footprint. Zoom in (2D zoom 15+, or 3D close-up) so building footprints are loaded. Antenna elevation = ground + building height + mast height.
              </p>
            )}
          </>
        )}
      </Card>

      {/* ---------------- 2. deploy a cell ---------------- */}
      <Card title="2 · Deploy a cell on a site">
        {!canBuildCells ? (
          <Note tone="warn">Infrastructure providers cannot operate public radio cells. Use passive sharing agreements (Operators panel) to lease your sites to MNOs.</Note>
        ) : (
          <>
            <Field label="Site" hint={siteOptions.length === 0 ? 'You have no sites yet — place one above first.' : undefined}>
              <Select value={siteId} onChange={(e) => setSiteId(e.target.value)}>
                {siteOptions.length === 0 && <option value="">— no sites —</option>}
                {siteOptions.map((o) => (
                  <option key={o.id} value={o.id}>{o.label}</option>
                ))}
              </Select>
            </Field>
            <div className="mt-2 grid grid-cols-4 gap-1">
              {TECH_TABS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTech(t.id)}
                  className={`rounded-md border px-1 py-1.5 text-center transition ${
                    tech === t.id ? 'border-cyan-500/70 bg-cyan-500/10 text-cyan-100' : 'border-slate-800 bg-slate-950/40 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <div className="text-xs font-semibold">{t.label}</div>
                  <div className="text-[9px] text-slate-500">{t.sub}</div>
                </button>
              ))}
            </div>
            {tech === 'nr' && (
              <div className="mt-2 grid grid-cols-2 gap-1">
                <button
                  className={`rounded-md border px-2 py-1.5 text-left text-[11px] ${nrMode === 'nsa' ? 'border-cyan-500/70 bg-cyan-500/10 text-cyan-100' : 'border-slate-800 bg-slate-950/40 text-slate-300'}`}
                  onClick={() => setNrMode('nsa')}
                >
                  <div className="font-semibold">NSA</div>
                  <div className="text-[10px] text-slate-500">Non-standalone · needs LTE anchor + EPC</div>
                </button>
                <button
                  className={`rounded-md border px-2 py-1.5 text-left text-[11px] ${nrMode === 'sa' ? 'border-cyan-500/70 bg-cyan-500/10 text-cyan-100' : 'border-slate-800 bg-slate-950/40 text-slate-300'}`}
                  onClick={() => setNrMode('sa')}
                >
                  <div className="font-semibold">SA</div>
                  <div className="text-[10px] text-slate-500">Standalone · needs 5G Core</div>
                </button>
              </div>
            )}
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Field label="Band (3GPP standardized)" hint={band ? `${band.ref}${band.note ? ' · ' + band.note : ''}` : undefined}>
                <Select
                  value={bandId}
                  onChange={(e) => {
                    setBandId(e.target.value);
                    setBandwidth(defaultBwFor(world, world.companyId, e.target.value));
                  }}
                >
                  {bands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}{bandHasLicense(world, world.companyId, b.id) ? ' ✓' : ''}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Channel bandwidth" hint={band ? `${fmtRange(band.dlLowMHz, band.dlHighMHz)} · duplex ${band.duplex}` : ''}>
                <Select value={bandwidth} onChange={(e) => setBandwidth(Number(e.target.value))}>
                  {(band?.channelBandwidthsMHz ?? [5, 10, 20]).map((bw) => (
                    <option key={bw} value={bw}>{bw} MHz</option>
                  ))}
                </Select>
              </Field>
              <Field label="Antenna configuration">
                <Select value={presetId} onChange={(e) => setPresetId(e.target.value as AntennaPresetId)}>
                  {ANTENNA_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Estimated sector peak (theoretical)" hint="Full bandwidth, cell MIMO layers, 20 dB SINR. Not a guaranteed user speed.">
                <div className="rounded-md border border-slate-800 bg-slate-950/50 px-2 py-1.5 text-xs font-semibold text-cyan-200 cn-num">{fmtMbps(peak)}</div>
              </Field>
            </div>
            <button className="mt-1.5 text-[11px] text-cyan-300 hover:text-cyan-200" onClick={() => setShowAdv((v) => !v)}>
              {showAdv ? '▾ Hide' : '▸ Show'} advanced antenna settings (optional)
            </button>
            {showAdv && (
              <div className="mt-1.5 grid grid-cols-2 gap-2 rounded-md border border-slate-800 bg-slate-950/40 p-2">
                <Field label="Sectors"><NumInput value={adv.sectors ?? def.sectors} min={1} max={6} step={1} onChange={(v) => setAdv({ ...adv, sectors: v })} /></Field>
                <Field label="First azimuth"><NumInput value={adv.azimuthDeg ?? def.azimuthDeg} min={0} max={359} step={5} suffix="°" onChange={(v) => setAdv({ ...adv, azimuthDeg: v })} /></Field>
                <Field label="Tx power / sector"><NumInput value={adv.txPowerDbm ?? def.txPowerDbm} min={0} max={60} step={1} suffix="dBm" onChange={(v) => setAdv({ ...adv, txPowerDbm: v })} /></Field>
                <Field label="Antenna gain"><NumInput value={adv.antennaGainDbi ?? def.antennaGainDbi} min={0} max={30} step={1} suffix="dBi" onChange={(v) => setAdv({ ...adv, antennaGainDbi: v })} /></Field>
                <Field label="Beamwidth"><NumInput value={adv.beamwidthDeg ?? def.beamwidthDeg} min={10} max={360} step={5} suffix="°" onChange={(v) => setAdv({ ...adv, beamwidthDeg: v })} /></Field>
                <Field label="Downtilt"><NumInput value={adv.tiltDeg ?? def.tiltDeg} min={0} max={20} step={1} suffix="°" onChange={(v) => setAdv({ ...adv, tiltDeg: v })} /></Field>
                <Field label="MIMO layers (DL)"><NumInput value={adv.mimoLayers ?? def.mimoLayers} min={1} max={8} step={1} onChange={(v) => setAdv({ ...adv, mimoLayers: v })} /></Field>
                <Field label="Massive MIMO / beamforming">
                  <Toggle checked={adv.massiveMimo ?? def.massiveMimo} onChange={(v) => setAdv({ ...adv, massiveMimo: v })} label={tech === 'nr' ? 'Massive MIMO (+6 dB, narrower beam)' : 'Only meaningful for 5G NR'} />
                </Field>
                <div className="col-span-2">
                  <Btn className="w-full" onClick={() => setAdv({})} disabled={Object.keys(adv).length === 0}>Reset advanced settings to preset defaults</Btn>
                </div>
              </div>
            )}

            <div className="mt-2 space-y-1">
              {!bandHasLicense(world, world.companyId, bandId) && (
                <Note tone="warn">
                  No license covers {band?.name}. Acquire it in the <button className="underline" onClick={() => setPanel('spectrum')}>Spectrum panel</button> or grant an experimental license.
                </Note>
              )}
              {check.issues.map((iss, i) => (
                <div
                  key={i}
                  className={`rounded border px-2 py-1 text-[11px] leading-snug ${
                    iss.level === 'error' ? 'border-red-800/70 bg-red-950/30 text-red-200'
                      : iss.level === 'warning' ? 'border-amber-800/70 bg-amber-950/30 text-amber-200'
                      : 'border-slate-800 bg-slate-900/50 text-slate-400'
                  }`}
                >
                  {iss.message}
                </div>
              ))}
            </div>
            <Btn tone="primary" className="mt-2 w-full" disabled={!check.canDeploy || !siteId} onClick={deploy}>
              Deploy {tech === 'nr' ? `5G NR ${nrMode.toUpperCase()}` : tech.toUpperCase()} cell{band ? ` · ${band.name}` : ''}
            </Btn>
            {result && (
              <div className={`mt-1.5 rounded border px-2 py-1 text-[11px] ${result.ok ? 'border-emerald-800/70 bg-emerald-950/30 text-emerald-200' : 'border-red-800/70 bg-red-950/30 text-red-200'}`}>
                {result.text}
              </div>
            )}
            {world.settings.experimentalMode && (
              <p className="mt-1.5 text-[10px] leading-snug text-amber-300/80">Experimental sandbox mode is ON: incompatible configurations only produce warnings.</p>
            )}
          </>
        )}
      </Card>

      <Note tone="default">
        Building a cell does not add spectrum or core functions automatically. Checks cover: band/technology match, channel bandwidth, spectrum license, core prerequisites (EPC / 5G Core / IMS), site access (ownership or passive sharing), 5G NSA LTE anchor and site power budget.
      </Note>
    </Panel>
  );
}

function fmtRange(lo?: number, hi?: number): string {
  if (lo === undefined || hi === undefined) return '—';
  return `${lo}–${hi} MHz`;
}
