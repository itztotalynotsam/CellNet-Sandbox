import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useApp, type PanelId } from './store/appStore';
import TopBar from './components/TopBar';
import Sidebar from './components/Sidebar';
import Workspace from './components/Workspace';
import RightPanel from './components/RightPanel';
import AdvisorDock from './components/AdvisorDock';
import BottomPanel from './components/BottomPanel';
import WorldModal, { NewWorldForm } from './components/WorldModal';
import SettingsModal from './components/SettingsModal';
import HelpModal from './components/HelpModal';
import { Btn, Badge } from './components/ui';
import { getCountry } from './data/countries';

const PANELS: Record<PanelId, () => Promise<{ default: React.ComponentType }>> = {
  overview: () => import('./components/panels/OverviewPanel'),
  infrastructure: () => import('./components/panels/InfrastructurePanel'),
  operators: () => import('./components/panels/OperatorsPanel'),
  roaming: () => import('./components/panels/RoamingPanel'),
  spectrum: () => import('./components/panels/SpectrumPanel'),
  auctions: () => import('./components/panels/AuctionsPanel'),
  technologies: () => import('./components/panels/TechPanel'),
  backhaul: () => import('./components/panels/BackhaulPanel'),
  subscribers: () => import('./components/panels/SubscribersPanel'),
  customers: () => import('./components/panels/CustomersPanel'),
  economy: () => import('./components/panels/EconomyPanel'),
  analytics: () => import('./components/panels/AnalyticsPanel'),
  construction: () => import('./components/panels/ConstructionPanel'),
  career: () => import('./components/panels/CareerPanel'),
  fixedbroadband: () => import('./components/panels/FixedBroadbandPanel'),
  mobileapp: () => import('./components/panels/MobileAppPanel'),
  advertising: () => import('./components/panels/AdvertisingPanel'),
  stats: () => import('./components/panels/StatsPanel'),
  research: () => import('./components/panels/ResearchPanel'),
  partners: () => import('./components/panels/PartnersPanel'),
  branding: () => import('./components/panels/BrandingPanel'),
};

const LazyPanels: Record<PanelId, React.LazyExoticComponent<React.ComponentType>> = {
  overview: lazy(PANELS.overview),
  infrastructure: lazy(PANELS.infrastructure),
  operators: lazy(PANELS.operators),
  roaming: lazy(PANELS.roaming),
  spectrum: lazy(PANELS.spectrum),
  auctions: lazy(PANELS.auctions),
  technologies: lazy(PANELS.technologies),
  backhaul: lazy(PANELS.backhaul),
  subscribers: lazy(PANELS.subscribers),
  customers: lazy(PANELS.customers),
  economy: lazy(PANELS.economy),
  analytics: lazy(PANELS.analytics),
  construction: lazy(PANELS.construction),
  career: lazy(PANELS.career),
  fixedbroadband: lazy(PANELS.fixedbroadband),
  mobileapp: lazy(PANELS.mobileapp),
  advertising: lazy(PANELS.advertising),
  stats: lazy(PANELS.stats),
  research: lazy(PANELS.research),
  partners: lazy(PANELS.partners),
  branding: lazy(PANELS.branding),
};

function Toasts() {
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismissToast);
  if (toasts.length === 0) return null;
  return (
    <div className="pointer-events-none fixed bottom-[150px] right-3 z-[60] flex w-[320px] flex-col gap-1.5">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-start gap-2 rounded-md border px-2.5 py-2 text-[11px] leading-snug shadow-xl backdrop-blur ${
            t.kind === 'success'
              ? 'border-emerald-600/60 bg-emerald-950/90 text-emerald-100'
              : t.kind === 'error'
                ? 'border-red-600/60 bg-red-950/90 text-red-100'
                : 'border-slate-600/70 bg-slate-900/95 text-slate-200'
          }`}
        >
          <span className="min-w-0 flex-1">{t.text}</span>
          <button className="shrink-0 text-slate-400 hover:text-white" onClick={() => dismiss(t.id)} title="Dismiss">✕</button>
        </div>
      ))}
    </div>
  );
}

function WelcomeScreen() {
  const worlds = useApp((s) => s.worlds);
  const loadWorld = useApp((s) => s.loadWorld);
  return (
    <div className="cn-scroll h-full overflow-y-auto">
      <div className="mx-auto grid max-w-[1020px] gap-4 p-6 lg:grid-cols-[1fr_360px]">
        <div className="cn-card rounded-2xl p-5">
          <div className="mb-1 flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-500 text-lg font-black text-slate-950 shadow-[0_0_24px_rgba(34,211,238,0.35)]">C</span>
            <h1 className="text-xl font-bold tracking-tight cn-title-gradient">CellNet Sandbox</h1>
          </div>
          <p className="mb-3 text-[12px] leading-relaxed text-slate-400">
            Create, operate and manage cellular networks anywhere in the world on real OpenStreetMap geography with real terrain and persistent buildings. Build 2G, 3G, 4G and 5G networks, acquire spectrum, share infrastructure, inspect signal and speed, and watch subscribers and economics evolve.
          </p>
          <NewWorldForm />
        </div>
        <div className="space-y-3">
          <div className="cn-card rounded-2xl p-4">
            <h2 className="mb-2 text-sm font-semibold text-slate-100">Saved worlds</h2>
            {worlds.length === 0 ? (
              <p className="text-[11px] text-slate-500">No worlds saved yet. Create your first world on the left — the default is Slovakia with LTE Band 3 starter spectrum.</p>
            ) : (
              <div className="space-y-1.5">
                {worlds.map((w) => (
                  <div key={w.id} className="flex items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950/40 px-2 py-1.5">
                    <div className="min-w-0">
                      <div className="truncate text-[12px] font-medium text-slate-200">{w.name}</div>
                      <div className="text-[10px] text-slate-500">{getCountry(w.countryCode).flag} {getCountry(w.countryCode).name} · {new Date(w.updatedAt ?? Date.now()).toLocaleDateString()}</div>
                    </div>
                    <Btn tone="primary" onClick={() => void loadWorld(w.id)}>Load</Btn>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="cn-card rounded-2xl p-4 text-[11px] leading-relaxed text-slate-400">
            <h2 className="mb-2 text-sm font-semibold text-slate-100">Company types</h2>
            <div className="space-y-1.5">
              <div><Badge tone="accent">MNO</Badge> Own sites, spectrum, core and cells; sell tariffs; host sharing partners.</div>
              <div><Badge>Infra</Badge> Build towers, rooftops and backhaul; lease them to mobile operators.</div>
              <div><Badge tone="good">MVNO</Badge> Brand and tariffs on a host MNO’s network; you do not need radio sites.</div>
            </div>
            <p className="mt-2 text-[10px] text-slate-500">Data: OpenStreetMap via OpenFreeMap, AWS Terrain Tiles (SRTM). Documented fallbacks apply when a data source is unavailable. Reference operators and spectrum data are simulation entities, not claims about real companies.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const world = useApp((s) => s.world);
  const loading = useApp((s) => s.loading);
  const modal = useApp((s) => s.modal);
  const activePanel = useApp((s) => s.activePanel);
  const quality = useApp((s) => s.world?.settings.graphicsQuality ?? 'normal');
  const init = useApp((s) => s.init);
  const tick = useApp((s) => s.tick);
  const saveNow = useApp((s) => s.saveNow);
  const cancelPlacing = useApp((s) => s.cancelPlacing);
  const clearSelection = useApp((s) => s.clearSelection);
  const selectedPoint = useApp((s) => s.selectedPoint);
  const selectedSiteId = useApp((s) => s.selectedSiteId);
  const selectedCellId = useApp((s) => s.selectedCellId);
  const selectedBuildingId = useApp((s) => s.selectedBuildingId);
  // Mobile drawers: panel drawer (left) and inspector drawer (right).
  const [panelOpen, setPanelOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const selectionKey = selectedPoint
    ? `point:${selectedPoint.lat},${selectedPoint.lng}`
    : selectedCellId
      ? `cell:${selectedCellId}`
      : selectedBuildingId
        ? `building:${selectedBuildingId}`
        : selectedSiteId
          ? `site:${selectedSiteId}`
          : '';
  useEffect(() => {
    if (selectionKey) setInspectorOpen(true);
  }, [selectionKey]);
  const initedRef = useRef(false);

  useEffect(() => {
    if (initedRef.current) return;
    initedRef.current = true;
    void init();
  }, [init]);

  // simulation tick loop (300 ms), independent from map rendering
  useEffect(() => {
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(2000, now - last);
      last = now;
      if (dt > 0) tick(dt);
    }, 300);
    return () => window.clearInterval(id);
  }, [tick]);

  // autosave every 30 s when there are unsaved changes
  useEffect(() => {
    const id = window.setInterval(() => {
      const s = useApp.getState();
      if (s.world && s.dirty) void s.saveNow(true);
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  // Apply graphics quality preset to the document (CSS performance rules + glow).
  useEffect(() => {
    document.documentElement.dataset.quality = quality;
  }, [quality]);

  // Esc: cancel map placement first, otherwise clear selection
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const s = useApp.getState();
      if (s.placingSiteType) s.cancelPlacing();
      else if (s.selectedPoint || s.selectedSiteId || s.selectedCellId || s.selectedBuildingId) s.clearSelection();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // save on tab close/hide (best effort)
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        const s = useApp.getState();
        if (s.world && s.dirty) void s.saveNow(true);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  void cancelPlacing, clearSelection, saveNow;

  const PanelComp = LazyPanels[activePanel];

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden text-slate-200">
      <div className="cn-glow" aria-hidden />
      {world ? (
        <>
          <TopBar onOpenInspector={() => setInspectorOpen(true)} />
          <div className="relative z-[1] flex min-h-0 flex-1">
            <Sidebar onNavigate={() => setPanelOpen(true)} />
            {panelOpen && (
              <div className="fixed inset-0 z-30 bg-black/60 md:hidden" onClick={() => setPanelOpen(false)} />
            )}
            <aside
              className={`cn-panel fixed inset-y-0 left-[58px] z-40 flex w-[min(360px,calc(100vw-58px))] flex-col overflow-hidden border-r border-slate-800/60 transition-transform duration-200 md:static md:z-auto md:w-[344px] md:translate-x-0 xl:w-[392px] ${
                panelOpen ? 'translate-x-0' : '-translate-x-[120%] md:translate-x-0'
              }`}
            >
              <div className="flex items-center justify-between border-b border-slate-800/60 px-3 py-2 md:hidden">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Panel</span>
                <button className="rounded-lg border border-slate-700/70 bg-slate-800/50 px-2 py-1 text-[11px] text-slate-300" onClick={() => setPanelOpen(false)}>
                  ✕ Close
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-hidden">
                <Suspense fallback={<div className="p-4 text-xs text-slate-500">Loading panel…</div>}>
                  <PanelComp />
                </Suspense>
              </div>
            </aside>
            <main className="flex min-w-0 flex-1 flex-col">
              <div className="min-h-0 flex-1">
                <Workspace />
              </div>
              <BottomPanel />
            </main>
            {inspectorOpen && (
              <div className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={() => setInspectorOpen(false)} />
            )}
            <aside
              className={`cn-panel fixed inset-y-0 right-0 z-40 flex w-[min(380px,calc(100vw-44px))] flex-col overflow-hidden border-l border-slate-800/60 transition-transform duration-200 lg:static lg:z-auto lg:w-[330px] lg:translate-x-0 xl:w-[356px] ${
                inspectorOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
              }`}
            >
              <div className="flex items-center justify-between border-b border-slate-800/60 px-3 py-2 pt-[env(safe-area-inset-top)] lg:hidden">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Inspector</span>
                <button className="rounded-lg border border-slate-700/70 bg-slate-800/50 px-2 py-1 text-[11px] text-slate-300" onClick={() => setInspectorOpen(false)}>
                  ✕ Close
                </button>
              </div>
              <AdvisorDock />
              <div className="min-h-0 flex-1 overflow-hidden">
                <RightPanel />
              </div>
            </aside>
          </div>
        </>
      ) : loading ? (
        <div className="flex h-full items-center justify-center">
          <div className="text-center">
            <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-cyan-400" />
            <div className="text-sm text-slate-400">Loading CellNet Sandbox…</div>
          </div>
        </div>
      ) : (
        <WelcomeScreen />
      )}
      <Toasts />
      {modal === 'world' && <WorldModal />}
      {modal === 'settings' && <SettingsModal />}
      {modal === 'help' && <HelpModal />}
    </div>
  );
}
