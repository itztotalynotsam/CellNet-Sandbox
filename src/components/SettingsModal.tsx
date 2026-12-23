import { useApp } from '../store/appStore';
import { getCountry } from '../data/countries';
import { Btn, Field, Select, NumInput, Toggle, Note, KV, Badge } from './ui';
import { fmtMoney } from '../sim/geo';

export default function SettingsModal() {
  const world = useApp((s) => s.world);
  // Settings mutations bump the store revision without replacing the world object,
  // so subscribe to revision to keep the toggles controlled and in sync.
  const revision = useApp((s) => s.revision);
  const openModal = useApp((s) => s.openModal);
  const updateSettings = useApp((s) => s.updateSettings);
  const refreshAllElevations = useApp((s) => s.refreshAllElevations);
  const terrainInfo = useApp((s) => s.terrainInfo);
  const buildingsVersion = useApp((s) => s.buildingsVersion);
  if (!world) return null;
  const s = world.settings;
  void revision;
  const country = getCountry(world.countryCode);
  const buildingCount = useApp.getState().world ? undefined : undefined;
  void buildingCount, buildingsVersion;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={() => openModal('none')}>
      <div className="cn-scroll cn-card max-h-[88vh] w-full max-w-[600px] overflow-y-auto rounded-2xl p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold tracking-tight cn-title-gradient">Settings — {world.name}</h2>
          <Btn tone="ghost" onClick={() => openModal('none')}>✕ Close</Btn>
        </div>

        <div className="space-y-3">
          <section className="rounded-xl border border-cyan-900/50 bg-gradient-to-br from-cyan-950/30 to-indigo-950/20 p-3">
            <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-cyan-300">Graphics & interface</h3>
            <div className="grid grid-cols-3 gap-1.5">
              {([
                { id: 'performance' as const, label: 'Performance', hint: 'Fastest' },
                { id: 'normal' as const, label: 'Normal', hint: 'Balanced' },
                { id: 'high' as const, label: 'High-end', hint: 'Best visuals' },
              ]).map((q) => {
                const on = s.graphicsQuality === q.id;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => updateSettings({ graphicsQuality: q.id })}
                    className={`rounded-xl border px-2 py-2 text-left transition ${on ? 'border-cyan-400/70 bg-cyan-500/15 text-cyan-100 shadow-[0_0_20px_-8px_rgba(34,211,238,0.6)]' : 'border-slate-700/80 bg-slate-950/40 text-slate-300 hover:border-slate-500 hover:bg-slate-900/60'}`}
                  >
                    <div className="text-[12px] font-semibold">{q.label}</div>
                    <div className="text-[10px] text-slate-500">{q.hint}</div>
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[10px] leading-snug text-slate-500">
              <strong className="text-slate-400">Performance</strong>: lower coverage grid resolution, reduced 3D render resolution, no blur, shadows or animations.{' '}
              <strong className="text-slate-400">Normal</strong>: balanced grid and 3D resolution.{' '}
              <strong className="text-slate-400">High-end</strong>: full grid resolution, full 3D resolution, glass blur and glow effects.
            </p>
            <div className="mt-2 border-t border-slate-800/70 pt-2">
              <Toggle
                checked={s.advisorEnabled}
                onChange={(v) => updateSettings({ advisorEnabled: v })}
                label="Advisor helper"
                hint="Shows suggested next steps in a helper box at the top of the right panel. Turn off to hide it."
              />
            </div>
          </section>
          <section className="rounded-lg border border-slate-800 bg-slate-900/50 p-2.5">
            <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Sandbox modes</h3>
            <Toggle checked={s.creativeMode} onChange={(v) => updateSettings({ creativeMode: v })} label="Creative mode (unlimited funds)" hint="Purchases and costs are still recorded in the economy report, but negative cash does not block construction." />
            <Toggle checked={s.experimentalMode} onChange={(v) => updateSettings({ experimentalMode: v })} label="Experimental sandbox mode" hint="Warnings instead of errors for: missing licenses, missing cores, unlicensed bands, non-standard channel bandwidths, obstructed microwave links. Clearly flagged as experimental." />
          </section>

          <section className="rounded-lg border border-slate-800 bg-slate-900/50 p-2.5">
            <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Buildings & terrain</h3>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Floor height estimate" hint="building:levels × this value (m). Applies to new estimates; existing stored heights are kept unless they were level-based.">
                <NumInput value={s.floorHeightM} min={2} max={6} step={0.1} suffix="m" onChange={(v) => updateSettings({ floorHeightM: Math.max(2, Math.min(6, v)) })} />
              </Field>
              <Field label="3D terrain exaggeration" hint="Vertical scale of terrain in Cesium (1 = true scale).">
                <Select value={s.terrainExaggeration} onChange={(e) => updateSettings({ terrainExaggeration: Number(e.target.value) })}>
                  {[1, 1.2, 1.5, 2, 2.5].map((x) => (
                    <option key={x} value={x}>{x}×</option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="mt-1.5 grid grid-cols-3 gap-1">
              <Toggle checked={s.showBuildings} onChange={(v) => updateSettings({ showBuildings: v })} label="Buildings" />
              <Toggle checked={s.showTowers} onChange={(v) => updateSettings({ showTowers: v })} label="Towers" />
              <Toggle checked={s.showCoverage} onChange={(v) => updateSettings({ showCoverage: v })} label="Coverage" />
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <Btn onClick={() => void refreshAllElevations()}>Refresh country site elevations</Btn>
              {terrainInfo && (
                <Badge tone={terrainInfo.gridSource === 'synthetic' ? 'bad' : terrainInfo.gridSource === 'mixed' ? 'warn' : 'good'}>
                  current view terrain: {terrainInfo.gridSource} ({terrainInfo.tilesOk}/{terrainInfo.tilesTotal} tiles)
                </Badge>
              )}
            </div>
          </section>

          <section className="rounded-lg border border-slate-800 bg-slate-900/50 p-2.5">
            <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Competition & market simulation</h3>
            <Toggle
              checked={s.aiEnabled}
              onChange={(v) => updateSettings({ aiEnabled: v })}
              label="Reference AI operators"
              hint="Reference incumbent operators evaluate their network daily: build sites, deploy/upgrade cells, buy spectrum, adjust tariffs, lease infrastructure, borrow or cut investment. Turn off to freeze their decisions (they keep serving their networks)."
            />
            <Toggle
              checked={s.auctionsEnabled}
              onChange={(v) => updateSettings({ auctionsEnabled: v })}
              label="Spectrum auctions by the national regulator"
              hint="The regulator announces auctions from the country spectrum pool, runs bidding rounds and awards licenses. Turn off to pause auction scheduling and bidding rounds."
            />
            <Toggle
              checked={s.frontierSpectrum}
              onChange={(v) => updateSettings({ frontierSpectrum: v })}
              label="Non-standard frontier bands in auctions"
              hint="Adds simulated lots for bands that are not normally sold in the country: 410/450/600 MHz, L-band satellite, unlicensed 5/6 GHz, 4.5–6 GHz, 26–47 GHz mmWave and 60 GHz, plus deliberately unrealistic bands (150 MHz VHF, 10/23/32 GHz microwave links, 77 GHz radar, 140/300 GHz sub-THz). They do not use pool spectrum and have very different coverage and capacity."
            />
            <Toggle
              checked={s.bankruptcyEnabled}
              onChange={(v) => updateSettings({ bankruptcyEnabled: v })}
              label="Bankruptcy & restructuring"
              hint="Insolvent AI operators can be declared bankrupt after two monthly closes (network shut down, spectrum returned to the pool). Turn off to let them stay in a distressed state and sell assets first."
            />
          </section>

          <section className="rounded-lg border border-slate-800 bg-slate-900/50 p-2.5">
            <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Construction defaults</h3>
            <Toggle checked={s.autoBackhaul} onChange={(v) => updateSettings({ autoBackhaul: v })} label="Automatic backhaul when placing a site" hint="Adds a default fibre 1 Gbps link to your core PoP when a site is placed. You can add or remove links in the Backhaul panel." />
          </section>

          <section className="rounded-lg border border-slate-800 bg-slate-900/50 p-2.5">
            <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">World</h3>
            <KV k="World" v={world.name} />
            <KV k="Country" v={`${country.flag} ${country.name} · MCC ${country.mcc}`} />
            <KV k="Simulation" v={`month ${world.monthIndex} · speed ${world.speed}×`} />
            <KV k="Operators" v={`${world.operators.length} total · ${world.operators.filter((o) => o.ai).length} AI-controlled`} />
            <KV k="Auctions" v={`${world.auctions.filter((a) => a.status === 'running').length} running · ${world.auctions.filter((a) => a.status === 'upcoming').length} upcoming · ${world.auctions.filter((a) => a.status === 'ended').length} ended`} />
            <KV k="Customer model" v={`${world.customers.areas.length} population areas · ${world.customers.cohorts.length} cohorts`} />
            <KV k="Auto-build towers" v={s.autoBuild?.enabled ? `On · ${s.autoBuild.strategy} · budget ${fmtMoney(s.autoBuild.monthlyBudget)}/mo · max ${s.autoBuild.maxSitesPerMonth} sites/mo` : 'Off (configure in Construction)'} tone={s.autoBuild?.enabled ? 'good' : 'default'} />
            <KV k="Save format version" v={world.version} />
            <KV k="Spectrum data" v={`indicative reference data as of ${country.pool[0]?.asOf ?? '2025'}`} />
          </section>

          <Note tone="info">
            <strong>Documented fallbacks:</strong> terrain uses AWS Terrain Tiles (SRTM-derived) via a Terrarium elevation provider; if tile requests fail, a clearly labelled synthetic fallback terrain is used and radio terrain effects become approximate. Buildings come from OpenStreetMap footprints loaded near the current 2D view (zoom ≥ 14.4); heights are OSM height → levels × floor height → type estimate → procedural and are stored persistently. Optional Overpass fetch is used in 3D mode for the current view; if unavailable, the 2D-ingested persistent store is used. Base map: OpenFreeMap (OSM data).
          </Note>
        </div>
      </div>
    </div>
  );
}
