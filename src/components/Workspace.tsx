// Central map workspace: hosts the 2D and 3D views, computes terrain grids and coverage
// grids (in a Web Worker), and renders the map-mode / coverage-layer controls.

import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import Map2D from '../map/Map2D';
import { useApp } from '../store/appStore';
import { buildElevationGrid, sampleElevation } from '../sim/elevation';
import { computeBackhaul, type CoverageGridData, type CoverageRequest } from '../sim/radio';
import { toBuildingLite, refreshBuildingGroundElevations } from '../map/buildingStore';
import { COVERAGE_LAYERS, LAYER_BY_ID, formatLayerValue } from '../sim/coverage';
import type { CoverageLayer } from '../sim/radio';
import { DEVICE_DB } from '../data/devices';
import { fmtMbps } from '../sim/geo';

const Map3D = lazy(() => import('../map/Map3D'));

/** Pick grid resolution from the visible longitude span and the graphics quality preset. */
function gridDimsForBounds(b: { west: number; east: number }, quality: 'performance' | 'normal' | 'high' = 'normal'): { cols: number; rows: number } {
  const span = Math.abs(b.east - b.west);
  let cols = 96, rows = 60;
  if (span > 8) { cols = 48; rows = 30; }
  else if (span > 2) { cols = 64; rows = 40; }
  else if (span > 0.6) { cols = 80; rows = 50; }
  const f = quality === 'performance' ? 0.55 : quality === 'normal' ? 0.75 : 1;
  return { cols: Math.max(16, Math.round(cols * f)), rows: Math.max(12, Math.round(rows * f)) };
}

function fmtArea(km2: number): string {
  if (km2 >= 10000) return `${Math.round(km2).toLocaleString('en-US')} km²`;
  if (km2 >= 100) return `${km2.toFixed(0)} km²`;
  return `${km2.toFixed(1)} km²`;
}

function techMixText(t: { gsm: number; umts: number; lte: number; 'nr-nsa': number; 'nr-sa': number }): string {
  const parts: string[] = [];
  if (t.gsm) parts.push(`2G ${t.gsm}`);
  if (t.umts) parts.push(`3G ${t.umts}`);
  if (t.lte) parts.push(`4G ${t.lte}`);
  if (t['nr-nsa']) parts.push(`5G NSA ${t['nr-nsa']}`);
  if (t['nr-sa']) parts.push(`5G SA ${t['nr-sa']}`);
  return parts.length ? parts.join(' · ') : 'none';
}

export default function Workspace() {
  const mapMode = useApp((s) => s.mapMode);
  const setMapMode = useApp((s) => s.setMapMode);
  const viewBounds = useApp((s) => s.viewBounds);
  const worldId = useApp((s) => s.world?.id);
  const coverageLayer = useApp((s) => s.coverageLayer);
  const coverageRev = useApp((s) => s.coverageRev);
  const coverageOperatorId = useApp((s) => s.coverageOperatorId);
  const coverageDeviceId = useApp((s) => s.coverageDeviceId);
  const coverageResult = useApp((s) => s.coverageResult);
  const elevationKey = useApp((s) => s.elevationKey);
  const terrainInfo = useApp((s) => s.terrainInfo);
  const showCoverage = useApp((s) => s.world?.settings.showCoverage ?? true);
  const showTowers = useApp((s) => s.world?.settings.showTowers ?? true);
  const showBuildings = useApp((s) => s.world?.settings.showBuildings ?? true);
  const placing = useApp((s) => s.placingSiteType);
  const coverageFastMode = useApp((s) => s.coverageFastMode);
  const setCoverageFastMode = useApp((s) => s.setCoverageFastMode);
  const graphicsQuality = useApp((s) => s.world?.settings.graphicsQuality ?? 'normal');
  const showElevationMap = useApp((s) => s.showElevationMap);
  const setShowElevationMap = useApp((s) => s.setShowElevationMap);
  const [ever3d, setEver3d] = useState(mapMode === '3d');
  const workerRef = useRef<Worker | null>(null);
  const seqRef = useRef(0);
  const covTimerRef = useRef(0);

  useEffect(() => {
    if (mapMode === '3d') setEver3d(true);
  }, [mapMode]);

  useEffect(() => {
    return () => {
      window.clearTimeout(covTimerRef.current);
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
    };
  }, []);

  // ---- terrain elevation grid for the current view ----
  useEffect(() => {
    if (!viewBounds || !worldId) return;
    const cur = useApp.getState().elevation;
    if (
      cur &&
      cur.minLng <= viewBounds.west + 0.0002 && cur.maxLng >= viewBounds.east - 0.0002 &&
      cur.minLat <= viewBounds.south + 0.0002 && cur.maxLat >= viewBounds.north - 0.0002
    ) {
      return;
    }
    const cx = (viewBounds.west + viewBounds.east) / 2;
    const cy = (viewBounds.south + viewBounds.north) / 2;
    const hw = ((viewBounds.east - viewBounds.west) / 2) * 1.3;
    const hh = ((viewBounds.north - viewBounds.south) / 2) * 1.3;
    const west = Math.max(-180, cx - hw);
    const east = Math.min(180, cx + hw);
    const south = Math.max(-85, cy - hh);
    const north = Math.min(85, cy + hh);
    const key = `${west.toFixed(2)},${south.toFixed(2)},${east.toFixed(2)},${north.toFixed(2)}`;
    const timer = window.setTimeout(async () => {
      try {
        const grid = await buildElevationGrid(west, south, east, north, 48, 64);
        const s = useApp.getState();
        if (!s.world || s.world.id !== worldId) return;
        s.setElevation(grid, key);
        refreshBuildingGroundElevations(
          (lat, lng) => sampleElevation(grid, lat, lng),
          { minLat: grid.minLat, maxLat: grid.maxLat, minLng: grid.minLng, maxLng: grid.maxLng },
        );
        if (grid.source === 'synthetic') {
          s.toast('Terrain elevation service unavailable: using documented synthetic fallback terrain. Radio terrain effects are approximate.', 'error');
        }
      } catch (e) {
        useApp.getState().toast(`Terrain grid failed: ${e instanceof Error ? e.message : String(e)}`, 'error');
      }
    }, 900);
    return () => window.clearTimeout(timer);
  }, [viewBounds, worldId]);

  // ---- coverage grid (Web Worker, debounced) ----
  useEffect(() => {
    const st = useApp.getState();
    if (!worldId || !coverageLayer || !showCoverage || !viewBounds) {
      seqRef.current++;
      window.clearTimeout(covTimerRef.current);
      if (st.coverageResult.data || st.coverageResult.computing) st.setCoverageResult({ data: null, computing: false });
      return;
    }
    const seq = ++seqRef.current;
    st.setCoverageResult({ data: st.coverageResult.data, computing: true, progress: 0 });
    window.clearTimeout(covTimerRef.current);
    covTimerRef.current = window.setTimeout(() => {
      const s = useApp.getState();
      const w = s.world;
      if (!w) return;
      if (!workerRef.current) {
        workerRef.current = new Worker(new URL('../workers/coverageWorker.ts', import.meta.url), { type: 'module' });
        workerRef.current.onerror = (ev) => {
          const cur = useApp.getState();
          cur.setCoverageResult({ data: null, computing: false, error: ev.message || 'Coverage worker error' });
        };
      }
      const worker = workerRef.current;
      if (!worker) return;
      worker.onmessage = (e: MessageEvent<{ id: number; grid?: CoverageGridData; error?: string; progress?: number }>) => {
        if (e.data.id !== seqRef.current) return;
        const cur = useApp.getState();
        if (typeof e.data.progress === 'number') {
          cur.setCoverageResult({ ...cur.coverageResult, computing: true, progress: e.data.progress });
          return;
        }
        if (e.data.grid) cur.setCoverageResult({ data: e.data.grid, computing: false, progress: 1 });
        else cur.setCoverageResult({ data: null, computing: false, error: e.data.error ?? 'Coverage computation failed' });
      };
      const b = viewBounds;
      const dims = gridDimsForBounds(b, graphicsQuality);
      const req: CoverageRequest = {
        world: w,
        elevation: s.elevation,
        buildings: toBuildingLite(5000),
        operatorId: s.coverageOperatorId,
        deviceId: s.coverageDeviceId,
        bounds: { west: b.west, south: b.south, east: b.east, north: b.north },
        cols: dims.cols,
        rows: dims.rows,
        backhaulBySite: computeBackhaul(w),
        fastMode: coverageFastMode,
      };
      try {
        worker.postMessage({ id: seq, req });
      } catch (err) {
        s.setCoverageResult({ data: null, computing: false, error: err instanceof Error ? err.message : String(err) });
      }
    }, 600);
    return () => window.clearTimeout(covTimerRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coverageRev, coverageLayer, coverageOperatorId, coverageDeviceId, elevationKey, viewBounds, worldId, showCoverage, coverageFastMode, graphicsQuality]);

  const world = useApp((s) => s.world);
  const setCoverageLayer = useApp((s) => s.setCoverageLayer);
  const setCoverageOperator = useApp((s) => s.setCoverageOperator);
  const setCoverageDevice = useApp((s) => s.setCoverageDevice);
  const bumpCoverage = useApp((s) => s.bumpCoverage);
  const cancelPlacing = useApp((s) => s.cancelPlacing);

  const spec = coverageLayer ? LAYER_BY_ID[coverageLayer] : null;
  const grid = coverageResult.data;
  const gridDims = viewBounds ? gridDimsForBounds(viewBounds, graphicsQuality) : null;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#070d17]">
      <Map2D visible={mapMode === '2d'} />
      {ever3d && (
        <Suspense fallback={<div className="absolute inset-0 flex items-center justify-center bg-[#070d17] text-sm text-slate-400">Loading 3D engine (CesiumJS)…</div>}>
          <Map3D visible={mapMode === '3d'} />
        </Suspense>
      )}

      {/* top-left: map mode + coverage controls */}
      <div className="pointer-events-none absolute left-3 top-3 z-10 flex max-w-[calc(100%-1.5rem)] flex-wrap items-start gap-2">
        <div className="pointer-events-auto flex overflow-hidden rounded-lg border border-slate-700/80 bg-[#0b1524]/95 shadow-lg backdrop-blur">
          <button
            className={`px-3 py-1.5 text-xs font-semibold transition ${mapMode === '2d' ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400 hover:text-slate-200'}`}
            onClick={() => setMapMode('2d')}
            title="Top-down 2D map (MapLibre GL, OpenStreetMap data)"
          >
            2D Map
          </button>
          <button
            className={`px-3 py-1.5 text-xs font-semibold transition ${mapMode === '3d' ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400 hover:text-slate-200'}`}
            onClick={() => setMapMode('3d')}
            title="3D terrain and buildings (CesiumJS, real elevation)"
          >
            3D Terrain
          </button>
        </div>

        <div className="pointer-events-auto flex max-w-full flex-wrap items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#0b1524]/95 px-2 py-1.5 shadow-lg backdrop-blur">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Coverage</span>
          <select
            className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs text-slate-200 outline-none"
            value={coverageLayer ?? 'none'}
            onChange={(e) => setCoverageLayer(e.target.value === 'none' ? null : (e.target.value as CoverageLayer))}
            title="Coverage visualisation layer"
          >
            <option value="none">Off</option>
            {COVERAGE_LAYERS.map((l) => (
              <option key={l.id} value={l.id}>{l.label}</option>
            ))}
          </select>
          <select
            className="max-w-[140px] rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs text-slate-200 outline-none"
            value={coverageOperatorId}
            onChange={(e) => setCoverageOperator(e.target.value)}
            title="Operator whose network is evaluated"
          >
            {world?.operators.map((o) => (
              <option key={o.id} value={o.id}>{o.shortName}</option>
            ))}
          </select>
          <select
            className="max-w-[130px] rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs text-slate-200 outline-none"
            value={coverageDeviceId}
            onChange={(e) => setCoverageDevice(e.target.value)}
            title="Device used for coverage evaluation"
          >
            {DEVICE_DB.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
          <button
            className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-300 hover:border-cyan-500/60 hover:text-cyan-200"
            onClick={() => bumpCoverage()}
            title="Recompute coverage with current network load"
          >
            Refresh
          </button>
          <label className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-slate-200 cursor-pointer" title="Fast mode: skip buildings/terrain for quick overview">
            <input type="checkbox" checked={coverageFastMode} onChange={(e) => setCoverageFastMode(e.target.checked)} />
            <span>Fast</span>
          </label>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#0b1524]/95 px-2 py-1.5 shadow-lg backdrop-blur">
          <label className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-slate-200 cursor-pointer" title="Show terrain elevation hillshade from real SRTM tiles for tower placement">
            <input type="checkbox" checked={showElevationMap} onChange={(e) => setShowElevationMap(e.target.checked)} />
            <span>Elevation</span>
          </label>
        </div>
      </div>

      {/* placing hint */}
      {placing && (
        <div className="absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-lg border border-amber-500/60 bg-amber-950/90 px-3 py-2 text-xs text-amber-100 shadow-xl">
          Placing: <strong>{placing}</strong> site — click on the map at the desired location
          {placing === 'rooftop' && ' (on a building footprint for rooftop sites)'}.
          <button className="ml-3 rounded bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-100 hover:bg-amber-500/30" onClick={cancelPlacing}>
            Cancel
          </button>
        </div>
      )}

      {/* legend (bottom-center above panels) */}
      {coverageLayer && spec && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 w-[min(620px,calc(100%-1.5rem))] -translate-x-1/2 rounded-lg border border-slate-700/80 bg-[#0b1524]/95 px-3 py-2 shadow-lg backdrop-blur">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-200">{spec.label}</span>
            <span className="text-[10px] text-slate-500">{spec.description}</span>
          </div>
          {spec.id === 'all-tech' ? (
            <div className="flex flex-wrap gap-2 text-[10px] text-slate-300">
              {([['2G', '#dc2626'], ['3G', '#f97316'], ['4G', '#facc15'], ['5G NSA', '#22d3ee'], ['5G SA', '#3b82f6']] as const).map(([label, color]) => (
                <span key={label} className="flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: color }} />
                  {label}
                </span>
              ))}
            </div>
          ) : (
            <>
              <div className="flex h-2.5 w-full overflow-hidden rounded">
                {spec.stops.map((s, i) => (
                  <div
                    key={i}
                    className="flex-1"
                    style={{
                      background: `linear-gradient(90deg, ${s.color} 0%, ${spec.stops[i + 1]?.color ?? s.color} 100%)`,
                    }}
                  />
                ))}
              </div>
              <div className="mt-0.5 flex justify-between text-[10px] text-slate-400 cn-num">
                {spec.stops.map((s, i) => (
                  <span key={i}>{formatLayerValue(spec.id, s.v)}</span>
                ))}
              </div>
            </>
          )}
          {grid && (
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 border-t border-slate-800 pt-1 text-[10px] text-slate-400 cn-num">
              <span>Covered <span className="text-slate-100">{(grid.summary.coveredFraction * 100).toFixed(1)}%</span> of view</span>
              <span>Area <span className="text-slate-100">{fmtArea(grid.summary.areaKm2)}</span></span>
              {grid.summary.avgDlMbps !== null && <span>Avg DL <span className="text-slate-100">{fmtMbps(grid.summary.avgDlMbps)}</span></span>}
              {grid.summary.bestDlMbps !== null && <span>Best DL <span className="text-slate-100">{fmtMbps(grid.summary.bestDlMbps)}</span></span>}
              {grid.summary.avgRsrp !== null && <span>Avg RSRP <span className="text-slate-100">{grid.summary.avgRsrp.toFixed(1)} dBm</span></span>}
              {grid.summary.avgSinr !== null && <span>Avg SINR <span className="text-slate-100">{grid.summary.avgSinr.toFixed(1)} dB</span></span>}
              <span>Tech <span className="text-slate-100">{techMixText(grid.summary.techCounts)}</span></span>
            </div>
          )}
        </div>
      )}

      {/* status: bottom-left (desktop only) */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-10 hidden flex-col gap-1 text-[10px] text-slate-400 md:flex">
        <div className="rounded border border-slate-800/80 bg-[#0b1524]/85 px-2 py-1 backdrop-blur">
          Terrain:{' '}
          {terrainInfo ? (
            <span className={terrainInfo.gridSource === 'synthetic' ? 'text-red-300' : terrainInfo.gridSource === 'mixed' ? 'text-amber-300' : 'text-emerald-300'}>
              {terrainInfo.gridSource === 'terrarium' ? 'SRTM/AWS terrain tiles' : terrainInfo.gridSource === 'mixed' ? `mixed (real + synthetic fallback, ${terrainInfo.tilesOk}/${terrainInfo.tilesTotal} tiles)` : 'synthetic fallback (NOT real terrain)'}
            </span>
          ) : (
            <span className="text-slate-500">loading…</span>
          )}
        </div>
        <div className="rounded border border-slate-800/80 bg-[#0b1524]/85 px-2 py-1 backdrop-blur">
          {coverageResult.computing ? (
            <span className="text-cyan-300">
              Computing coverage grid ({Math.round((coverageResult.progress ?? 0) * 100)}% · {gridDims ? `${gridDims.cols}×${gridDims.rows}` : '…'} points, worker)…
              <span className="mt-1 block h-1 w-44 overflow-hidden rounded bg-slate-800">
                <span className="block h-full bg-cyan-400 transition-[width] duration-150" style={{ width: `${Math.round((coverageResult.progress ?? 0) * 100)}%` }} />
              </span>
            </span>
          ) : coverageResult.error ? (
            <span className="text-red-300">Coverage error: {coverageResult.error}</span>
          ) : grid ? (
            <span>
              Coverage grid: {grid.cols}×{grid.rows} points in {grid.durationMs} ms · device {grid.deviceId}
            </span>
          ) : (
            <span>Coverage overlay off</span>
          )}
        </div>
        <div className="rounded border border-slate-800/80 bg-[#0b1524]/85 px-2 py-1 backdrop-blur">
          Layers: towers {showTowers ? 'on' : 'off'} · buildings {showBuildings ? 'on' : 'off'} · elevation {showElevationMap ? 'on' : 'off'} · coverage {coverageFastMode ? 'fast (no terrain/buildings)' : 'full'}
        </div>
      </div>
    </div>
  );
}
