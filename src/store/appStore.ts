// Application state (zustand). The world object is mutated in place by the simulation
// engine and actions; `revision` / `coverageRev` are incremented to notify React.

import { create } from 'zustand';
import type {
  AIProfile, AutoBuildConfig, BackhaulType, Cell, CompanyType, Site, SiteType, Tariff, TariffInput, WorldState,
} from '../sim/types';
import type { CoverageLayer, CoverageGridData, RadioContext } from '../sim/radio';
import { computeBackhaul, getAccessibleCells, type AccessCell, evaluatePoint } from '../sim/radio';
import type { ElevationGrid } from '../sim/elevation';
import { sampleElevation, buildElevationGrid } from '../sim/elevation';
import {
  createWorld, refreshSiteElevations, setWorldView, validateAndMigrateWorld, type CreateWorldOptions,
} from '../sim/world';
import { advanceWorld, updateRuntimeLoads } from '../sim/engine';
import {
  addBackhaulLink, decommissionSite, deployCell, placeSite, refreshSiteStatuses, removeBackhaulLink, removeCell,
  validateCellDeployment, upgradeSitePower, type CellConfigInput, type NewBackhaulInput, type NewSiteInput,
} from '../sim/construction';
import { buyFromPool, findLicenseFor, grantExperimentalLicense, nextId } from '../sim/spectrum';
import { minNextBid, placeBid, scheduleAuction, sellLicense } from '../sim/auctions';
import { makeAIProfile } from '../sim/operatorAI';
import {
  claimProgression, type ClaimResult,
  deployFixedWireless, deployFiberToHome, proposeFixedWholesale, terminateFixedWholesale,
  type FixedDeploymentInput, type FixedWholesaleInput,
} from '../sim/progression';
import {
  joinRoamingZone, leaveRoamingZone, signRoamingPartner, signInboundRoamingAgreement, terminateRoamingPartner,
  type PartnerDealInput, type InboundDealInput,
} from '../sim/roaming';
import { runAutoBuildTick } from '../sim/autoBuild';
import { updateRuntimeLoads as recalcLoads } from '../sim/engine';
import { getOperator } from '../sim/core';
import { startResearch } from '../sim/research';
import { signContract, cancelContract } from '../sim/partners';
import { ensureMarketing } from '../sim/marketing';
import { proposeAgreement, terminateAgreement, type AgreementResult, type NewAgreementInput } from '../sim/sharing';
import { defaultCenterFreq, getBand, getBand as bandById } from '../data/bands';
import { getCountry } from '../data/countries';
import { fmtMoney } from '../sim/geo';
import {
  deleteWorldFromDb, getLastWorldId, listWorldSummaries, loadWorldFromDb, parseWorldImport, saveWorldToDb,
  setLastWorldId, type WorldExportFile, type WorldSummary,
} from './db';
import {
  allBuildingRecords, findBuildingAt, initBuildingStore, setBuildingFloorHeight, toBuildingLite,
  getBuildingStoreMeta, subscribeBuildings,
} from '../map/buildingStore';

export type PanelId =
  | 'overview' | 'infrastructure' | 'operators' | 'roaming' | 'spectrum' | 'auctions' | 'technologies'
  | 'backhaul' | 'subscribers' | 'customers' | 'economy' | 'analytics' | 'construction' | 'career' | 'fixedbroadband' | 'mobileapp' | 'advertising' | 'stats' | 'research' | 'partners' | 'branding';

export type MapMode = '2d' | '3d';
export type ModalKind = 'none' | 'world' | 'settings' | 'help';

export interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'success' | 'error';
}

export interface ActionResult {
  ok: boolean;
  error?: string;
  message?: string;
}

interface AppState {
  world: WorldState | null;
  revision: number;
  coverageRev: number;
  worlds: WorldSummary[];
  loading: boolean;
  activePanel: PanelId;
  mapMode: MapMode;
  modal: ModalKind;
  placingSiteType: SiteType | null;
  placingDefaults: { towerHeightM: number | null; autoBackhaul: boolean; backhaulType: BackhaulType; backhaulCapacityMbps: number | null };
  selectedSiteId: string | null;
  selectedCellId: string | null;
  selectedBuildingId: string | null;
  selectedPoint: { lat: number; lng: number } | null;
  inspectOperatorId: string;
  inspectDeviceId: string;
  coverageLayer: CoverageLayer | null;
  coverageOperatorId: string;
  coverageDeviceId: string;
  coverageResult: { data: CoverageGridData | null; computing: boolean; error?: string; key?: string; progress?: number };
  elevation: ElevationGrid | null;
  elevationKey: string;
  terrainInfo: { gridSource: 'terrarium' | 'mixed' | 'synthetic'; tilesOk: number; tilesTotal: number; updatedAt: number } | null;
  viewBounds: { west: number; south: number; east: number; north: number } | null;
  buildingsVersion: number;
  showSpectrumMap: boolean;
  coverageFastMode: boolean;
  showElevationMap: boolean;
  toasts: Toast[];
  dirty: boolean;
  savedAt: number | null;

  // lifecycle
  init: () => Promise<void>;
  refreshWorlds: () => Promise<void>;
  newWorld: (opts: CreateWorldOptions) => Promise<void>;
  loadWorld: (id: string) => Promise<void>;
  deleteWorld: (id: string) => Promise<void>;
  renameWorld: (id: string, name: string) => Promise<void>;
  saveNow: (silent?: boolean) => Promise<void>;
  exportWorld: () => void;
  importWorld: (text: string) => Promise<ActionResult>;
  closeWorld: () => void;

  // UI state
  openModal: (m: ModalKind) => void;
  setPanel: (p: PanelId) => void;
  setMapMode: (m: MapMode) => void;
  setInspectOperator: (id: string) => void;
  setInspectDevice: (id: string) => void;
  setCoverageLayer: (l: CoverageLayer | null) => void;
  setCoverageOperator: (id: string) => void;
  setCoverageDevice: (id: string) => void;
  setCoverageResult: (r: AppState['coverageResult']) => void;
  bumpCoverage: () => void;
  selectSite: (id: string | null) => void;
  selectCell: (id: string | null) => void;
  selectBuilding: (id: string | null) => void;
  selectPoint: (lat: number, lng: number) => void;
  clearSelection: () => void;
  startPlacing: (type: SiteType) => void;
  cancelPlacing: () => void;
  setPlacingDefaults: (p: Partial<AppState['placingDefaults']>) => void;
  setSpeed: (speed: number) => void;
  updateSettings: (patch: Partial<WorldState['settings']>) => void;
  setViewBounds: (b: AppState['viewBounds']) => void;
  setElevation: (grid: ElevationGrid | null, key: string) => void;
  tick: (dtMs: number) => void;
  toast: (text: string, kind?: Toast['kind']) => void;
  dismissToast: (id: number) => void;
  bump: (coverage?: boolean) => void;

  // construction & management
  placeSiteOnMap: (lat: number, lng: number) => ActionResult;
  quickDeployCell: (siteId: string, cfg: CellConfigInput) => ActionResult;
  removeCellAction: (cellId: string) => ActionResult;
  decommissionSiteAction: (siteId: string) => ActionResult;
  updateSiteAction: (siteId: string, patch: Partial<Pick<Site, 'name' | 'towerHeightM' | 'powerCapacityW'>>) => ActionResult;
  upgradeSitePowerAction: (siteId: string) => ActionResult;
  updateCellAction: (cellId: string, patch: Partial<Pick<Cell, 'name' | 'bandId' | 'bandwidthMHz' | 'azimuthDeg' | 'tiltDeg' | 'txPowerDbm' | 'sectors' | 'antennaGainDbi' | 'beamwidthDeg' | 'mimoLayers' | 'massiveMimo' | 'active'>>) => ActionResult;
  buySpectrumAction: (poolId: string, bandwidthMHz: number) => ActionResult;
  grantExperimentalAction: (bandId: string, bandwidthMHz: number) => ActionResult;
  bidAuctionAction: (auctionId: string, lotId: string, amount?: number) => ActionResult;
  scheduleAuctionAction: (frontierOnly?: boolean) => ActionResult;
  sellLicenseAction: (licenseId: string) => ActionResult;
  updateAIAction: (operatorId: string, patch: Partial<Pick<AIProfile, 'strategy' | 'enabled' | 'aggression' | 'decisionIntervalDays' | 'capexBudgetPct' | 'priceSensitivity'>>) => ActionResult;
  setShowSpectrumMap: (v: boolean) => void;
  setCoverageFastMode: (v: boolean) => void;
  setShowElevationMap: (v: boolean) => void;
  deployCoreAction: (field: 'epc' | 'fiveGC' | 'ims' | 'gsm' | 'umts') => ActionResult;
  startResearchAction: (projectId: string) => ActionResult;
  setMarketingNameAction: (key: 'umts' | 'lte' | 'nrNsa' | 'nrSa', name: string) => ActionResult;
  signContractAction: (offerId: string) => ActionResult;
  cancelContractAction: (contractId: string) => ActionResult;
  addTariffAction: (input: TariffInput) => ActionResult;
  updateTariffAction: (id: string, patch: Partial<TariffInput>) => ActionResult;
  removeTariffAction: (id: string) => void;
  proposeAgreementAction: (input: NewAgreementInput) => AgreementResult;
  terminateAgreementAction: (id: string) => ActionResult;
  addBackhaulAction: (input: NewBackhaulInput) => ActionResult;
  removeBackhaulAction: (id: string) => void;
  refreshAllElevations: () => Promise<void>;
  claimProgressionAction: () => ClaimResult;
  repayDebtAction: (amount: number) => ActionResult;
  deployFixedWirelessAction: (cityName: string) => ActionResult;
  deployFiberAction: (cityName: string, homesPassed: number) => ActionResult;
  proposeFixedWholesaleAction: (input: FixedWholesaleInput) => ActionResult;
  terminateFixedWholesaleAction: (id: string) => ActionResult;
  // roaming
  joinRoamingZoneAction: () => ActionResult;
  leaveRoamingZoneAction: () => ActionResult;
  signRoamingPartnerAction: (input: Omit<PartnerDealInput, 'operatorId'>) => ActionResult;
  signInboundRoamingAction: (input: Omit<InboundDealInput, 'operatorId'>) => ActionResult;
  terminateRoamingPartnerAction: (dealId: string) => ActionResult;
  // automated construction
  updateAutoBuildAction: (patch: Partial<AutoBuildConfig>) => void;
  runAutoBuildNowAction: () => ActionResult;
}

let toastSeq = 1;
let buildingsSubscribed = false;

function nonNeg(v: unknown, fallback = 0, max = Infinity): number {
  const n = Number(v);
  if (!isFinite(n) || n < 0) return fallback;
  return Math.min(max, n);
}

/** Fill every persisted Tariff field from a validated user input (no field silently dropped). */
function buildTariffFromInput(world: WorldState, opId: string, input: TariffInput): Tariff | null {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) return null;
  const type = input.type === 'prepaid' ? 'prepaid' : 'postpaid';
  const serviceType = input.serviceType === 'fwa' || input.serviceType === 'ftth' ? input.serviceType : 'mobile';
  const fixed = serviceType !== 'mobile';
  const fee = Number(input.monthlyFee);
  if (!isFinite(fee) || fee < 0) return null;
  const isFwa = serviceType === 'fwa';
  const downloadMbps = fixed ? nonNeg(input.downloadMbps, isFwa ? 50 : 1000, 100_000) : undefined;
  const uploadMbps = fixed ? nonNeg(input.uploadMbps, isFwa ? 20 : 500, 100_000) : undefined;
  const latency = input.latencyTier === 'low' || input.latencyTier === 'gaming' ? input.latencyTier : 'standard';
  const tariff: Tariff = {
    id: nextId(world, 'tariff'), operatorId: opId, name, type, serviceType,
    monthlyFee: Math.min(100_000, fee),
    dataGb: fixed ? 0 : nonNeg(input.dataGb, 0, 1_000_000),
    voiceMinutes: fixed ? 0 : nonNeg(input.voiceMinutes, 0, 1_000_000),
    sms: fixed ? 0 : nonNeg(input.sms, 0, 1_000_000),
    roaming: !fixed && !!input.roaming,
    active: input.active !== false,
    unlimited: !!input.unlimited,
    speedCapMbps: input.speedCapMbps === undefined ? undefined : nonNeg(input.speedCapMbps, 0, 100_000),
    fiveG: input.fiveG === undefined ? undefined : !!input.fiveG,
    contractMonths: Math.round(nonNeg(input.contractMonths, 0, 60)),
    promoDiscountPct: nonNeg(input.promoDiscountPct, 0, 90),
    unlimitedData: !!input.unlimitedData,
    unlimitedVoice: !!input.unlimitedVoice,
    unlimitedSms: !!input.unlimitedSms,
  };
  if (fixed) {
    tariff.downloadMbps = downloadMbps;
    tariff.uploadMbps = uploadMbps;
    tariff.dataCapGb = Math.round(nonNeg(input.dataCapGb, 0, 10_000_000));
    tariff.fairUseThresholdGb = Math.round(nonNeg(input.fairUseThresholdGb, 0, 10_000_000));
    tariff.setupFee = nonNeg(input.setupFee, 0, 1_000_000);
    tariff.routerIncluded = !!input.routerIncluded;
    tariff.routerDeposit = nonNeg(input.routerDeposit, 0, 1_000_000);
    tariff.staticIp = !!input.staticIp;
    tariff.prioritySupport = !!input.prioritySupport;
    tariff.symmetricSpeed = !!input.symmetricSpeed;
    tariff.latencyTier = latency;
  }
  return tariff;
}

function applyTariffPatch(t: Tariff, patch: Partial<TariffInput>): void {
  if (patch.name !== undefined) {
    const n = patch.name.trim();
    if (n) t.name = n;
  }
  if (patch.type !== undefined) t.type = patch.type === 'prepaid' ? 'prepaid' : 'postpaid';
  if (patch.monthlyFee !== undefined) t.monthlyFee = nonNeg(patch.monthlyFee, t.monthlyFee, 100_000);
  if (patch.serviceType !== undefined && (patch.serviceType === 'mobile' || patch.serviceType === 'fwa' || patch.serviceType === 'ftth')) {
    t.serviceType = patch.serviceType;
  }
  const fixed = (t.serviceType ?? 'mobile') !== 'mobile';
  if (patch.dataGb !== undefined && !fixed) t.dataGb = nonNeg(patch.dataGb, t.dataGb, 1_000_000);
  if (patch.voiceMinutes !== undefined && !fixed) t.voiceMinutes = nonNeg(patch.voiceMinutes, t.voiceMinutes, 1_000_000);
  if (patch.sms !== undefined && !fixed) t.sms = nonNeg(patch.sms, t.sms, 1_000_000);
  if (patch.roaming !== undefined) t.roaming = !!patch.roaming && !fixed;
  if (patch.active !== undefined) t.active = !!patch.active;
  if (patch.unlimited !== undefined) t.unlimited = !!patch.unlimited;
  if (patch.unlimitedData !== undefined) t.unlimitedData = !!patch.unlimitedData;
  if (patch.unlimitedVoice !== undefined) t.unlimitedVoice = !!patch.unlimitedVoice;
  if (patch.unlimitedSms !== undefined) t.unlimitedSms = !!patch.unlimitedSms;
  if (patch.fiveG !== undefined) t.fiveG = !!patch.fiveG;
  if (patch.speedCapMbps !== undefined) t.speedCapMbps = nonNeg(patch.speedCapMbps, t.speedCapMbps ?? 0, 100_000);
  if (patch.contractMonths !== undefined) t.contractMonths = Math.round(nonNeg(patch.contractMonths, t.contractMonths ?? 0, 60));
  if (patch.promoDiscountPct !== undefined) t.promoDiscountPct = nonNeg(patch.promoDiscountPct, t.promoDiscountPct ?? 0, 90);
  if (fixed) {
    if (patch.downloadMbps !== undefined) t.downloadMbps = nonNeg(patch.downloadMbps, t.downloadMbps ?? 50, 100_000);
    if (patch.uploadMbps !== undefined) t.uploadMbps = nonNeg(patch.uploadMbps, t.uploadMbps ?? 20, 100_000);
    if (patch.dataCapGb !== undefined) t.dataCapGb = Math.round(nonNeg(patch.dataCapGb, t.dataCapGb ?? 0, 10_000_000));
    if (patch.fairUseThresholdGb !== undefined) t.fairUseThresholdGb = Math.round(nonNeg(patch.fairUseThresholdGb, t.fairUseThresholdGb ?? 0, 10_000_000));
    if (patch.setupFee !== undefined) t.setupFee = nonNeg(patch.setupFee, t.setupFee ?? 0, 1_000_000);
    if (patch.routerIncluded !== undefined) t.routerIncluded = !!patch.routerIncluded;
    if (patch.routerDeposit !== undefined) t.routerDeposit = nonNeg(patch.routerDeposit, t.routerDeposit ?? 0, 1_000_000);
    if (patch.staticIp !== undefined) t.staticIp = !!patch.staticIp;
    if (patch.prioritySupport !== undefined) t.prioritySupport = !!patch.prioritySupport;
    if (patch.symmetricSpeed !== undefined) t.symmetricSpeed = !!patch.symmetricSpeed;
    if (patch.latencyTier !== undefined) t.latencyTier = patch.latencyTier === 'low' || patch.latencyTier === 'gaming' ? patch.latencyTier : 'standard';
  }
}

function currentBackhaul(world: WorldState) {
  return computeBackhaul(world);
}

function radioContextFor(world: WorldState, elevation: ElevationGrid | null): RadioContext {
  return {
    world,
    elevation,
    buildings: toBuildingLite(3000),
    backhaulBySite: computeBackhaul(world),
    cellLoad: world.cellLoad,
    cellUsers: world.cellUsers,
  };
}

export const useApp = create<AppState>((set, get) => {
  const bump = (coverage = true) => {
    set((s) => ({ revision: s.revision + 1, coverageRev: s.coverageRev + (coverage ? 1 : 0), dirty: true }));
  };

  return {
    world: null,
    revision: 0,
    coverageRev: 0,
    worlds: [],
    loading: true,
    activePanel: 'overview',
    mapMode: '2d',
    modal: 'none',
    placingSiteType: null,
    placingDefaults: { towerHeightM: null, autoBackhaul: true, backhaulType: 'fibre', backhaulCapacityMbps: null },
    selectedSiteId: null,
    selectedCellId: null,
    selectedBuildingId: null,
    selectedPoint: null,
    inspectOperatorId: 'player',
    inspectDeviceId: 'mid-range',
    coverageLayer: '4g',
    coverageOperatorId: 'player',
    coverageDeviceId: 'mid-range',
    coverageResult: { data: null, computing: false },
    elevation: null,
    elevationKey: '',
    terrainInfo: null,
    viewBounds: null,
    buildingsVersion: 0,
    showSpectrumMap: false,
    coverageFastMode: false,
    showElevationMap: false,
    toasts: [],
    dirty: false,
    savedAt: null,

    init: async () => {
      if (!buildingsSubscribed) {
        buildingsSubscribed = true;
        subscribeBuildings(() => {
          const w = get().world;
          set((s) => ({
            buildingsVersion: s.buildingsVersion + 1,
            coverageRev: s.coverageRev + 1,
            revision: s.revision + 1,
            dirty: s.dirty || !!w,
          }));
        });
      }
      const worlds = await listWorldSummaries();
      const last = getLastWorldId();
      const chosen = (last && worlds.some((w) => w.id === last) ? last : worlds[0]?.id) ?? null;
      if (chosen) {
        await get().loadWorld(chosen);
      } else {
        set({ worlds, loading: false });
      }
    },

    refreshWorlds: async () => {
      set({ worlds: await listWorldSummaries() });
    },

    newWorld: async (opts) => {
      try {
        const w = createWorld(opts);
        updateRuntimeLoads(w);
        setBuildingFloorHeight(w.settings.floorHeightM);
        await saveWorldToDb(w, []);
        setLastWorldId(w.id);
        initBuildingStore(w.id, [], w.settings.floorHeightM);
        set({
          world: w, revision: get().revision + 1, coverageRev: get().coverageRev + 1,
          worlds: await listWorldSummaries(), loading: false, modal: 'none',
          activePanel: 'overview', mapMode: '2d', placingSiteType: null,
          selectedSiteId: null, selectedCellId: null, selectedBuildingId: null, selectedPoint: null,
          inspectOperatorId: 'player', coverageOperatorId: 'player', coverageLayer: '4g',
          coverageResult: { data: null, computing: false }, elevation: null, elevationKey: '',
          terrainInfo: null, viewBounds: null, showSpectrumMap: false, coverageFastMode: false, showElevationMap: false,
          dirty: false, savedAt: Date.now(),
        });
        get().toast(`World "${w.name}" created in ${getCountry(w.countryCode).name}`, 'success');
      } catch (e) {
        get().toast(`Could not create world: ${e instanceof Error ? e.message : String(e)}`, 'error');
      }
    },

    loadWorld: async (id) => {
      set({ loading: true });
      const loaded = await loadWorldFromDb(id);
      if (!loaded) {
        set({ loading: false });
        get().toast('Could not load the world from local storage', 'error');
        return;
      }
      const v = validateAndMigrateWorld(loaded.world);
      if (!v.ok || !v.world) {
        set({ loading: false });
        get().toast(`Saved world is invalid: ${v.errors[0] ?? 'unknown error'}`, 'error');
        return;
      }
      const w = v.world;
      setBuildingFloorHeight(w.settings.floorHeightM);
      initBuildingStore(w.id, loaded.buildings, w.settings.floorHeightM);
      updateRuntimeLoads(w);
      setLastWorldId(w.id);
      const player = w.operators.find((o) => o.id === w.companyId);
      set({
        world: w, revision: get().revision + 1, coverageRev: get().coverageRev + 1,
        worlds: await listWorldSummaries(), loading: false, modal: 'none', activePanel: 'overview',
        placingSiteType: null, selectedSiteId: null, selectedCellId: null, selectedBuildingId: null,
        selectedPoint: null, inspectOperatorId: w.companyId, inspectDeviceId: 'mid-range',
        coverageOperatorId: w.companyId, coverageLayer: '4g', coverageResult: { data: null, computing: false },
        elevation: null, elevationKey: '', terrainInfo: null, viewBounds: null, showSpectrumMap: false,
        coverageFastMode: false, showElevationMap: false,
        dirty: false, savedAt: loaded.world.updatedAt ?? Date.now(),
      });
      void player;
    },

    deleteWorld: async (id) => {
      await deleteWorldFromDb(id);
      const worlds = await listWorldSummaries();
      if (get().world?.id === id) {
        initBuildingStore(null, [], 3.2);
        set({ world: null, worlds, selectedSiteId: null, selectedCellId: null, selectedPoint: null, elevation: null, coverageResult: { data: null, computing: false } });
      } else {
        set({ worlds });
      }
      get().toast('World deleted', 'info');
    },

    renameWorld: async (id, name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const cur = get().world;
      if (cur && cur.id === id) {
        cur.name = trimmed;
        await saveWorldToDb(cur, allBuildingRecords());
        set((s) => ({ revision: s.revision + 1, savedAt: Date.now(), worlds: s.worlds }));
        await get().refreshWorlds();
      } else {
        const loaded = await loadWorldFromDb(id);
        if (loaded) {
          loaded.world.name = trimmed;
          await saveWorldToDb(loaded.world, loaded.buildings);
          await get().refreshWorlds();
        }
      }
    },

    saveNow: async (silent = false) => {
      const w = get().world;
      if (!w) return;
      try {
        await saveWorldToDb(w, allBuildingRecords());
        set((s) => ({ savedAt: Date.now(), dirty: false, worlds: s.worlds }));
        await get().refreshWorlds();
        if (!silent) get().toast('World saved to local storage', 'success');
      } catch (e) {
        if (!silent) get().toast(`Save failed: ${e instanceof Error ? e.message : String(e)}`, 'error');
      }
    },

    exportWorld: () => {
      const w = get().world;
      if (!w) return;
      const file: WorldExportFile = {
        app: 'cellnet-sandbox', format: 'world-export', exportedAt: new Date().toISOString(),
        world: structuredClone(w), buildings: allBuildingRecords(),
      };
      const json = JSON.stringify(file);
      const filename = `${w.name.replace(/[^a-z0-9-_]+/gi, '_')}.cellnet.json`;
      // The Android WebView cannot download blob links. On native platforms save the
      // export to the app cache and open the system share sheet instead.
      void (async () => {
        try {
          const { Capacitor } = await import('@capacitor/core');
          if (Capacitor.isNativePlatform()) {
            const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
            const { Share } = await import('@capacitor/share');
            const res = await Filesystem.writeFile({ path: filename, data: json, directory: Directory.Cache, encoding: Encoding.UTF8 });
            await Share.share({ title: filename, text: 'CellNet Sandbox world export', url: res.uri, dialogTitle: 'Export world' });
            get().toast('World export ready to share', 'success');
            return;
          }
        } catch (e) {
          get().toast(`Export failed: ${e instanceof Error ? e.message : String(e)}`, 'error');
          return;
        }
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        get().toast('World exported as JSON', 'success');
      })();
    },

    importWorld: async (text) => {
      const parsed = parseWorldImport(text);
      if (!parsed.ok || !parsed.world) {
        const msg = parsed.errors[0] ?? 'Invalid world file';
        get().toast(`Import failed: ${msg}`, 'error');
        return { ok: false, error: msg };
      }
      const w = parsed.world;
      w.id = `world-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      w.updatedAt = Date.now();
      try {
        await saveWorldToDb(w, parsed.buildings ?? []);
        set({ modal: 'none' });
        await get().loadWorld(w.id);
        get().toast(`Imported world "${w.name}" (${parsed.buildings?.length ?? 0} buildings)`, 'success');
        return { ok: true, message: 'Imported' };
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        get().toast(`Import failed: ${msg}`, 'error');
        return { ok: false, error: msg };
      }
    },

    closeWorld: () => {
      initBuildingStore(null, [], 3.2);
      set({ world: null, selectedSiteId: null, selectedCellId: null, selectedBuildingId: null, selectedPoint: null, elevation: null, coverageResult: { data: null, computing: false }, placingSiteType: null });
      try {
        localStorage.removeItem('cellnet.lastWorld');
      } catch {
        /* ignore */
      }
    },

    openModal: (m) => set({ modal: m }),
    setPanel: (p) => set({ activePanel: p }),
    setMapMode: (m) => set({ mapMode: m }),
    setInspectOperator: (id) => set({ inspectOperatorId: id }),
    setInspectDevice: (id) => set({ inspectDeviceId: id }),
    setCoverageLayer: (l) => {
      set({ coverageLayer: l });
      if (l) get().bumpCoverage();
    },
    setCoverageOperator: (id) => {
      set({ coverageOperatorId: id });
      get().bumpCoverage();
    },
    setCoverageDevice: (id) => {
      set({ coverageDeviceId: id });
      get().bumpCoverage();
    },
    setCoverageResult: (r) => set({ coverageResult: r }),
    bumpCoverage: () => {
      const w = get().world;
      if (w) updateRuntimeLoads(w);
      set((s) => ({ coverageRev: s.coverageRev + 1, revision: s.revision + 1 }));
    },
    selectSite: (id) => set({ selectedSiteId: id, selectedCellId: null, selectedBuildingId: id ? null : get().selectedBuildingId, selectedPoint: id ? null : get().selectedPoint }),
    selectCell: (id) => {
      const w = get().world;
      const cell = id && w ? w.cells.find((c) => c.id === id) : null;
      set({ selectedCellId: id, selectedSiteId: cell ? cell.siteId : get().selectedSiteId, selectedPoint: null });
    },
    selectBuilding: (id) => set({ selectedBuildingId: id, selectedSiteId: id ? null : get().selectedSiteId, selectedCellId: id ? null : get().selectedCellId, selectedPoint: id ? null : get().selectedPoint }),
    selectPoint: (lat, lng) => set({ selectedPoint: { lat, lng }, selectedSiteId: null, selectedCellId: null, selectedBuildingId: null }),
    clearSelection: () => set({ selectedSiteId: null, selectedCellId: null, selectedBuildingId: null, selectedPoint: null }),
    startPlacing: (type) => set({ placingSiteType: type, activePanel: 'construction' }),
    cancelPlacing: () => set({ placingSiteType: null }),
    setPlacingDefaults: (p) => set((s) => ({ placingDefaults: { ...s.placingDefaults, ...p } })),
    setSpeed: (speed) => {
      const w = get().world;
      if (!w) return;
      w.speed = speed;
      bump(false);
    },
    updateSettings: (patch) => {
      const w = get().world;
      if (!w) return;
      const nextPatch: Partial<WorldState['settings']> = { ...patch };
      if (patch.autoBuild) {
        nextPatch.autoBuild = { ...w.settings.autoBuild, ...patch.autoBuild };
      }
      w.settings = { ...w.settings, ...nextPatch };
      if (patch.autoBuild && w.settings.autoBuild) {
        const ab = w.settings.autoBuild;
        ab.enabled = !!ab.enabled;
        ab.monthlyBudget = Math.max(0, isFinite(ab.monthlyBudget) ? ab.monthlyBudget : 0);
        ab.maxSitesPerMonth = Math.max(1, Math.min(20, Math.round(isFinite(ab.maxSitesPerMonth) ? ab.maxSitesPerMonth : 1)));
      }
      if (patch.floorHeightM !== undefined) setBuildingFloorHeight(patch.floorHeightM);
      bump(true);
    },
    setViewBounds: (b) => {
      const cur = get().viewBounds;
      if (cur && b && Math.abs(cur.west - b.west) < 1e-4 && Math.abs(cur.east - b.east) < 1e-4 && Math.abs(cur.south - b.south) < 1e-4 && Math.abs(cur.north - b.north) < 1e-4) return;
      set({ viewBounds: b });
    },
    setElevation: (grid, key) => {
      const w = get().world;
      let updated = 0;
      if (w && grid) {
        updated = refreshSiteElevations(w, grid);
        if (updated > 0) {
          updateRuntimeLoads(w);
          get().toast(`Terrain elevations updated for ${updated} site(s)`, 'info');
        }
      }
      set((s) => ({
        elevation: grid, elevationKey: key,
        terrainInfo: grid ? { gridSource: grid.source, tilesOk: grid.tilesOk, tilesTotal: grid.tilesTotal, updatedAt: Date.now() } : null,
        revision: s.revision + 1, coverageRev: s.coverageRev + (updated > 0 ? 1 : 0),
      }));
    },
    tick: (dtMs) => {
      const w = get().world;
      if (!w || w.speed <= 0) return;
      let months = 0;
      try {
        months = advanceWorld(w, dtMs, get().elevation);
      } catch (e) {
        // keep the app alive; surface the error once
        get().toast(`Simulation error: ${e instanceof Error ? e.message : String(e)}`, 'error');
        w.speed = 0;
      }
      set((s) => ({ revision: s.revision + 1, coverageRev: s.coverageRev + (months > 0 ? 1 : 0), dirty: true }));
    },
    toast: (text, kind = 'info') => {
      const id = toastSeq++;
      set((s) => ({ toasts: [...s.toasts.slice(-4), { id, text, kind }] }));
      setTimeout(() => {
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
      }, 5500);
    },
    dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

    placeSiteOnMap: (lat, lng) => {
      const { world: w, placingSiteType, placingDefaults } = get();
      if (!w) return { ok: false, error: 'No world loaded' };
      if (!placingSiteType) return { ok: false, error: 'Choose a site type first' };
      const elev = sampleElevation(get().elevation, lat, lng);
      const building = placingSiteType === 'rooftop' ? findBuildingAt(lng, lat) : null;
      if (placingSiteType === 'rooftop' && !building) {
        const msg = 'Rooftop site: click on a mapped building footprint (zoom in to level 15+ in 2D mode to load building footprints)';
        get().toast(msg, 'error');
        return { ok: false, error: msg };
      }
      const eref = placingSiteType === 'rooftop' && building ? building.groundElevM : elev.value;
      const input: NewSiteInput = {
        type: placingSiteType, lat, lng,
        groundElevM: Math.round(eref * 10) / 10,
        groundElevSource: building ? (building.groundElevSource === 'terrarium' ? 'terrarium' : 'synthetic') : (elev.source === 'terrarium' ? 'terrarium' : 'synthetic'),
        towerHeightM: placingDefaults.towerHeightM ?? undefined,
        buildingId: building?.id,
        buildingHeightM: building?.heightM,
        autoBackhaul: placingDefaults.autoBackhaul && w.settings.autoBackhaul,
        backhaulType: placingDefaults.backhaulType,
        backhaulCapacityMbps: placingDefaults.backhaulCapacityMbps ?? undefined,
      };
      const res = placeSite(w, w.companyId, input);
      if (!res.ok || !res.site) {
        get().toast(res.error ?? 'Could not place site', 'error');
        return { ok: false, error: res.error };
      }
      updateRuntimeLoads(w);
      bump(true);
      set({ selectedSiteId: res.site.id, selectedCellId: null, selectedPoint: null, selectedBuildingId: null });
      get().toast(`Site placed: ${res.site.name}${building ? ` on a ${building.heightM.toFixed(1)} m building` : ''}`, 'success');
      return { ok: true };
    },

    quickDeployCell: (siteId, cfg) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const res = deployCell(w, w.companyId, siteId, cfg);
      if (!res.ok) {
        get().toast(res.error ?? 'Could not deploy cell', 'error');
        return { ok: false, error: res.error };
      }
      updateRuntimeLoads(w);
      bump(true);
      set({ selectedCellId: res.cell?.id ?? null, selectedSiteId: siteId, selectedPoint: null });
      get().toast(`Cell deployed: ${res.cellName ?? ''}`, 'success');
      return { ok: true };
    },

    removeCellAction: (cellId) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const res = removeCell(w, cellId, w.companyId);
      if (!res.ok) {
        get().toast(res.error ?? 'Could not remove cell', 'error');
        return { ok: false, error: res.error };
      }
      updateRuntimeLoads(w);
      set({ selectedCellId: null });
      bump(true);
      get().toast('Cell removed', 'info');
      return { ok: true };
    },

    decommissionSiteAction: (siteId) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const res = decommissionSite(w, siteId, w.companyId);
      if (!res.ok) {
        get().toast(res.error ?? 'Could not remove site', 'error');
        return { ok: false, error: res.error };
      }
      updateRuntimeLoads(w);
      set({ selectedSiteId: null, selectedCellId: null });
      bump(true);
      get().toast('Site decommissioned', 'info');
      return { ok: true };
    },

    updateSiteAction: (siteId, patch) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const site = w.sites.find((s) => s.id === siteId);
      if (!site) return { ok: false, error: 'Site not found' };
      if (site.ownerId !== w.companyId) return { ok: false, error: 'You can only edit your own sites' };
      if (patch.towerHeightM !== undefined) {
        if (!isFinite(patch.towerHeightM) || patch.towerHeightM < 0 || patch.towerHeightM > 90) {
          return { ok: false, error: 'Mast height must be between 0 and 90 m above the roof/ground' };
        }
        site.towerHeightM = patch.towerHeightM;
      }
      if (patch.name !== undefined && patch.name.trim()) site.name = patch.name.trim();
      if (patch.powerCapacityW !== undefined && isFinite(patch.powerCapacityW)) site.powerCapacityW = Math.max(200, patch.powerCapacityW);
      bump(true);
      return { ok: true };
    },

    upgradeSitePowerAction: (siteId) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const res = upgradeSitePower(w, w.companyId, siteId);
      get().toast(res.ok ? res.message : res.error ?? 'Could not upgrade site power', res.ok ? 'success' : 'error');
      if (res.ok) {
        recalcLoads(w);
        bump(true);
      }
      return { ok: res.ok, error: res.error, message: res.message };
    },

    updateCellAction: (cellId, patch) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const cell = w.cells.find((c) => c.id === cellId);
      if (!cell) return { ok: false, error: 'Cell not found' };
      if (cell.operatorId !== w.companyId) return { ok: false, error: 'You can only edit your own cells' };
      const next = { ...cell, ...patch };
      const band = getBand(next.bandId);
      if (!band) return { ok: false, error: 'Unknown band' };
      if (patch.bandId !== undefined || patch.bandwidthMHz !== undefined) {
        const cfg: CellConfigInput = {
          tech: cell.tech, nrMode: cell.nrMode, bandId: next.bandId, bandwidthMHz: next.bandwidthMHz,
          presetId: 'macro3',
        };
        const check = validateCellDeployment(w, w.companyId, cell.siteId, cfg);
        if (!check.canDeploy) {
          const msg = check.issues.find((i) => i.level === 'error')?.message ?? 'Invalid band/bandwidth';
          get().toast(msg, 'error');
          return { ok: false, error: msg };
        }
        const lic = findLicenseFor(w, w.companyId, next.bandId, next.bandwidthMHz);
        next.licenseId = lic?.id ?? '';
        const c = defaultCenterFreq(band, next.bandwidthMHz);
        next.dlCenterMHz = c.dl;
        next.ulCenterMHz = c.ul;
      }
      if (patch.azimuthDeg !== undefined) next.azimuthDeg = ((patch.azimuthDeg % 360) + 360) % 360;
      if (patch.tiltDeg !== undefined) next.tiltDeg = Math.max(0, Math.min(20, patch.tiltDeg));
      if (patch.txPowerDbm !== undefined) next.txPowerDbm = Math.max(0, Math.min(60, patch.txPowerDbm));
      if (patch.sectors !== undefined) next.sectors = Math.max(1, Math.min(6, Math.round(patch.sectors)));
      if (patch.mimoLayers !== undefined) next.mimoLayers = Math.max(1, Math.min(8, Math.round(patch.mimoLayers)));
      if (patch.antennaGainDbi !== undefined) next.antennaGainDbi = Math.max(0, Math.min(30, patch.antennaGainDbi));
      if (patch.beamwidthDeg !== undefined) next.beamwidthDeg = Math.max(10, Math.min(360, patch.beamwidthDeg));
      if (patch.name !== undefined && patch.name.trim()) next.name = patch.name.trim();
      Object.assign(cell, next);
      updateRuntimeLoads(w);
      bump(true);
      return { ok: true };
    },

    buySpectrumAction: (poolId, bandwidthMHz) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const res = buyFromPool(w, w.companyId, poolId, bandwidthMHz);
      get().toast(res.ok ? res.message : res.error ?? 'Purchase failed', res.ok ? 'success' : 'error');
      if (res.ok) {
        updateRuntimeLoads(w);
        bump(true);
      }
      return { ok: res.ok, error: res.error, message: res.message };
    },

    grantExperimentalAction: (bandId, bandwidthMHz) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const res = grantExperimentalLicense(w, w.companyId, bandId, bandwidthMHz);
      get().toast(res.ok ? res.message : res.error ?? 'Could not grant license', res.ok ? 'success' : 'error');
      if (res.ok) bump(true);
      return { ok: res.ok, error: res.error, message: res.message };
    },

    bidAuctionAction: (auctionId, lotId, amount) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const res = placeBid(w, w.companyId, auctionId, lotId, amount);
      get().toast(res.ok ? res.message : res.error ?? 'Bid failed', res.ok ? 'success' : 'error');
      if (res.ok) {
        recalcLoads(w);
        bump(true);
      }
      return { ok: res.ok, error: res.error, message: res.message };
    },

    scheduleAuctionAction: (frontierOnly) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      if (w.auctions.some((a) => a.status !== 'ended')) {
        get().toast('An auction is already announced or running', 'error');
        return { ok: false, error: 'Auction already active' };
      }
      const a = scheduleAuction(w, frontierOnly
        ? { startInHours: 24, maxRounds: 8, roundHours: 24, frontierOnly: true, title: undefined }
        : { startInHours: 24, maxRounds: 8, roundHours: 24 });
      if (!a) {
        get().toast(frontierOnly ? 'No frontier bands available' : 'No spectrum left in the pool to auction', 'error');
        return { ok: false, error: 'No spectrum left to auction' };
      }
      bump(false);
      get().toast(`${a.title} announced: ${a.lots.length} lot(s), bidding starts in 24 h`, 'success');
      return { ok: true, message: a.title };
    },

    sellLicenseAction: (licenseId) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const res = sellLicense(w, w.companyId, licenseId);
      get().toast(res.ok ? res.message : res.error ?? 'Sale failed', res.ok ? 'success' : 'error');
      if (res.ok) {
        recalcLoads(w);
        bump(true);
      }
      return { ok: res.ok, error: res.error, message: res.message };
    },

    updateAIAction: (operatorId, patch) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const op = getOperator(w, operatorId);
      if (!op || !op.ai) return { ok: false, error: 'This operator has no AI profile' };
      if (op.isPlayer) return { ok: false, error: 'You control your own company directly' };
      const ai = op.ai;
      if (patch.strategy && patch.strategy !== ai.strategy) {
        const np = makeAIProfile(patch.strategy, Math.max(op.cash, 60e6));
        op.ai = {
          ...np, debt: ai.debt, creditLimit: Math.max(ai.creditLimit, np.creditLimit), decisions: ai.decisions,
          status: ai.status, bankrupt: ai.bankrupt, enabled: ai.enabled, lastDecisionDay: ai.lastDecisionDay,
        };
        op.reputation = patch.strategy === 'premium' ? 64 : patch.strategy === 'budget' ? 48 : 55;
      }
      Object.assign(op.ai, patch);
      if (patch.aggression !== undefined) op.ai.aggression = Math.max(0.1, Math.min(1, patch.aggression));
      if (patch.decisionIntervalDays !== undefined) op.ai.decisionIntervalDays = Math.max(1, Math.min(30, Math.round(patch.decisionIntervalDays)));
      if (patch.capexBudgetPct !== undefined) op.ai.capexBudgetPct = Math.max(0.05, Math.min(0.8, patch.capexBudgetPct));
      if (patch.priceSensitivity !== undefined) op.ai.priceSensitivity = Math.max(0, Math.min(1, patch.priceSensitivity));
      bump(true);
      return { ok: true };
    },

    setShowSpectrumMap: (v) => {
      set({ showSpectrumMap: v });
      bump(false);
    },
    setCoverageFastMode: (v) => {
      set({ coverageFastMode: !!v });
      get().bumpCoverage();
    },
    setShowElevationMap: (v) => {
      set({ showElevationMap: !!v });
      bump(false);
    },

    startResearchAction: (projectId) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const res = startResearch(w, w.companyId, projectId);
      if (!res.ok) {
        get().toast(res.error ?? 'Cannot start research', 'error');
        return { ok: false, error: res.error };
      }
      bump();
      get().toast(res.message ?? 'Research started', 'success');
      return { ok: true, message: res.message };
    },

    setMarketingNameAction: (key, name) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      ensureMarketing(w);
      const trimmed = String(name ?? '').trim().slice(0, 24);
      if (!trimmed) return { ok: false, error: 'Name cannot be empty' };
      w.marketing = { ...w.marketing!, [key]: trimmed };
      bump(false);
      return { ok: true };
    },

    signContractAction: (offerId) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const res = signContract(w, w.companyId, offerId);
      if (!res.ok) {
        get().toast(res.error ?? 'Cannot sign contract', 'error');
        return { ok: false, error: res.error };
      }
      bump();
      get().toast(res.message ?? 'Contract signed', 'success');
      return { ok: true, message: res.message };
    },

    cancelContractAction: (contractId) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const res = cancelContract(w, w.companyId, contractId);
      if (!res.ok) {
        get().toast(res.error ?? 'Cannot cancel contract', 'error');
        return { ok: false, error: res.error };
      }
      bump();
      get().toast(res.message ?? 'Contract cancelled', 'info');
      return { ok: true, message: res.message };
    },

    deployCoreAction: (field) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const op = getOperator(w, w.companyId);
      if (!op) return { ok: false, error: 'Operator not found' };
      if (op.core[field]) return { ok: false, error: 'Already deployed' };
      if (op.type !== 'mno' && !(op.type === 'mvno' && op.mvnoModel === 'full')) {
        return { ok: false, error: 'Light MVNOs use the host core; only MNOs and full MVNOs deploy core functions' };
      }
      if (op.type === 'mvno' && (field === 'gsm' || field === 'umts') && op.mvnoModel !== 'full') {
        return { ok: false, error: 'This core function is not available for MVNOs' };
      }
      const costs: Record<string, number> = { gsm: 4e6, umts: 6e6, epc: 10e6, fiveGC: 15e6, ims: 7e6 };
      const names: Record<string, string> = { gsm: '2G core', umts: '3G core', epc: '4G EPC', fiveGC: '5G Core (AMF/SMF/UPF)', ims: 'IMS (VoLTE/VoNR)' };
      const cost = costs[field];
      if (!w.settings.creativeMode && op.cash < cost) {
        const msg = `Not enough funds. ${names[field]} costs €${cost.toLocaleString()}`;
        get().toast(msg, 'error');
        return { ok: false, error: msg };
      }
      if (!w.settings.creativeMode) op.cash -= cost;
      op.core[field] = true;
      w.events.unshift({
        id: nextId(w, 'ev'), time: w.date, severity: 'info', category: 'Core', operatorId: op.id,
        message: `${names[field]} deployed${w.settings.creativeMode ? '' : ` for €${cost.toLocaleString()}`}`,
      });
      updateRuntimeLoads(w);
      bump(true);
      get().toast(`${names[field]} deployed`, 'success');
      return { ok: true };
    },

    addTariffAction: (input) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const op = getOperator(w, w.companyId);
      if (!op) return { ok: false, error: 'Operator not found' };
      if (op.type === 'infra') return { ok: false, error: 'Infrastructure providers do not sell retail tariffs' };
      const serviceType = input.serviceType === 'fwa' || input.serviceType === 'ftth' ? input.serviceType : 'mobile';
      if (serviceType !== 'mobile' && op.type === 'mvno' && !w.agreements.some((a) => a.type === 'mvno_wholesale' && a.active && a.status === 'active' && a.tenantId === op.id)) {
        // MVNOs can prepare fixed plans; resale needs capacity. Still allow creating the plan (it simply sells nothing until capacity exists).
      }
      if (!input.name || !input.name.trim()) {
        get().toast('Tariff name is required', 'error');
        return { ok: false, error: 'Tariff name is required' };
      }
      if (!isFinite(Number(input.monthlyFee)) || Number(input.monthlyFee) < 0) {
        get().toast('Monthly fee must be a non-negative number', 'error');
        return { ok: false, error: 'Invalid monthly fee' };
      }
      if (serviceType === 'mobile') {
        if (Number(input.dataGb ?? 0) < 0 || Number(input.voiceMinutes ?? 0) < 0 || Number(input.sms ?? 0) < 0) {
          get().toast('Allowances must be non-negative numbers', 'error');
          return { ok: false, error: 'Invalid allowance values' };
        }
      }
      const tariff = buildTariffFromInput(w, op.id, { ...input, serviceType });
      if (!tariff) {
        get().toast('Could not add tariff: check the values', 'error');
        return { ok: false, error: 'Invalid tariff values' };
      }
      op.tariffs.push(tariff);
      bump(true);
      get().toast(`${tariff.serviceType === 'mobile' ? 'Mobile tariff' : tariff.serviceType === 'fwa' ? 'FWA broadband plan' : 'FTTH broadband plan'} added: ${tariff.name}`, 'success');
      return { ok: true };
    },

    updateTariffAction: (id, patch) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const op = getOperator(w, w.companyId);
      const t = op?.tariffs.find((x) => x.id === id);
      if (!t) return { ok: false, error: 'Tariff not found' };
      applyTariffPatch(t, patch);
      bump(true);
      return { ok: true };
    },

    removeTariffAction: (id) => {
      const w = get().world;
      if (!w) return;
      const op = getOperator(w, w.companyId);
      if (!op) return;
      op.tariffs = op.tariffs.filter((t) => t.id !== id);
      bump(true);
    },

    proposeAgreementAction: (input) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded', message: 'No world loaded' };
      const res = proposeAgreement(w, input);
      get().toast(res.ok ? res.message : res.error ?? 'Agreement rejected', res.ok ? 'success' : 'error');
      if (res.ok) {
        updateRuntimeLoads(w);
        bump(true);
      }
      return res;
    },

    terminateAgreementAction: (id) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const res = terminateAgreement(w, id, w.companyId);
      if (!res.ok) get().toast(res.error ?? 'Could not terminate agreement', 'error');
      else {
        updateRuntimeLoads(w);
        bump(true);
        get().toast('Agreement terminated', 'info');
      }
      return res;
    },

    addBackhaulAction: (input) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const res = addBackhaulLink(w, w.companyId, input, get().elevation);
      if (!res.ok) {
        get().toast(res.error ?? 'Could not add backhaul link', 'error');
        return { ok: false, error: res.error };
      }
      updateRuntimeLoads(w);
      bump(true);
      get().toast(`Backhaul link added (${input.type}, ${input.capacityMbps} Mbps)`, 'success');
      return { ok: true };
    },

    removeBackhaulAction: (id) => {
      const w = get().world;
      if (!w) return;
      const res = removeBackhaulLink(w, id, w.companyId);
      if (!res.ok) get().toast(res.error ?? 'Could not remove link', 'error');
      else {
        updateRuntimeLoads(w);
        bump(true);
        get().toast('Backhaul link removed', 'info');
      }
    },

    refreshAllElevations: async () => {
      const w = get().world;
      if (!w) return;
      const country = getCountry(w.countryCode);
      const [s, n] = country.bounds;
      // whole country at reduced resolution
      const grid = await buildElevationGrid(s[1], s[0], n[1], n[0], 32, 40);
      const updated = refreshSiteElevations(w, grid);
      updateRuntimeLoads(w);
      bump(true);
      get().toast(`Country terrain sampled (${grid.source}, ${grid.tilesOk}/${grid.tilesTotal} tiles): ${updated} site elevation(s) updated`, grid.source === 'synthetic' ? 'error' : 'success');
    },

    claimProgressionAction: () => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded', message: 'No world loaded' };
      const res = claimProgression(w);
      if (res.ok) {
        get().toast(res.message, 'success');
        bump(true);
      } else {
        get().toast(res.error ?? 'Could not claim', 'error');
      }
      return res;
    },

    repayDebtAction: (amount) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const player = w.operators.find((o) => o.id === w.companyId);
      if (!player) return { ok: false, error: 'Player company not found' };
      const debt = player.debt ?? 0;
      if (debt <= 0) return { ok: false, error: 'No debt to repay', message: 'No debt to repay' };
      const actual = Math.min(amount, player.cash, debt);
      if (actual <= 0) return { ok: false, error: 'Insufficient funds', message: 'Insufficient funds' };
      player.cash -= actual;
      player.debt = debt - actual;
      bump(true);
      return { ok: true, message: `Repaid ${actual.toLocaleString()} of legacy debt` };
    },

    deployFixedWirelessAction: (cityName) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const res = deployFixedWireless(w, w.companyId, cityName);
      if (!res.ok) {
        get().toast(res.error ?? 'Could not deploy FWA', 'error');
        return { ok: false, error: res.error };
      }
      bump(true);
      get().toast(`Fixed Wireless deployed in ${cityName}`, 'success');
      return { ok: true };
    },

    deployFiberAction: (cityName, homesPassed) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const res = deployFiberToHome(w, w.companyId, cityName, homesPassed);
      if (!res.ok) {
        get().toast(res.error ?? 'Could not deploy FTTH', 'error');
        return { ok: false, error: res.error };
      }
      bump(true);
      get().toast(`Fiber deployed in ${cityName} (${homesPassed.toLocaleString()} homes passed)`, 'success');
      return { ok: true };
    },

    proposeFixedWholesaleAction: (input) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded', message: 'No world loaded' };
      const res = proposeFixedWholesale(w, input);
      get().toast(res.ok ? res.message : res.error ?? 'Agreement rejected', res.ok ? 'success' : 'error');
      if (res.ok) bump(true);
      return res;
    },

    terminateFixedWholesaleAction: (id) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const res = terminateFixedWholesale(w, id, w.companyId);
      if (res.ok) {
        bump(true);
        get().toast(res.message, 'info');
      } else {
        get().toast(res.error ?? 'Could not terminate agreement', 'error');
      }
      return res;
    },

    joinRoamingZoneAction: () => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const res = joinRoamingZone(w, w.companyId);
      if (res.ok) {
        bump(true);
        get().toast(res.fee ? `${res.message} (fee ${fmtMoney(res.fee)})` : res.message, 'success');
      } else {
        get().toast(res.error ?? 'Could not join roaming zone', 'error');
      }
      return { ok: res.ok, error: res.error, message: res.message };
    },

    leaveRoamingZoneAction: () => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const res = leaveRoamingZone(w, w.companyId);
      if (res.ok) {
        bump(true);
        get().toast(res.message, 'info');
      } else {
        get().toast(res.error ?? 'Could not leave roaming zone', 'error');
      }
      return { ok: res.ok, error: res.error, message: res.message };
    },

    signRoamingPartnerAction: (input) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const res = signRoamingPartner(w, { ...input, operatorId: w.companyId });
      if (res.ok) {
        bump(true);
        get().toast(res.message, 'success');
      } else {
        get().toast(res.error ?? 'Roaming partner rejected the offer', 'error');
      }
      return { ok: res.ok, error: res.error, message: res.message };
    },

    signInboundRoamingAction: (input) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const res = signInboundRoamingAgreement(w, { ...input, operatorId: w.companyId });
      if (res.ok) {
        bump(true);
        get().toast(res.message, 'success');
      } else {
        get().toast(res.error ?? 'Roaming partner rejected the inbound offer', 'error');
      }
      return { ok: res.ok, error: res.error, message: res.message };
    },

    terminateRoamingPartnerAction: (dealId) => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      const res = terminateRoamingPartner(w, w.companyId, dealId);
      if (res.ok) {
        bump(true);
        get().toast(res.message, 'info');
      } else {
        get().toast(res.error ?? 'Could not terminate roaming agreement', 'error');
      }
      return { ok: res.ok, error: res.error, message: res.message };
    },

    updateAutoBuildAction: (patch) => {
      const w = get().world;
      if (!w) return;
      if (!w.settings.autoBuild) {
        w.settings.autoBuild = {
          enabled: false, monthlyBudget: 2_000_000, strategy: 'balanced', siteType: 'auto', maxSitesPerMonth: 2,
          techPreference: ['nr', 'lte', 'umts', 'gsm'],
        };
      }
      const cfg = w.settings.autoBuild;
      if (patch.enabled !== undefined) cfg.enabled = !!patch.enabled;
      if (patch.monthlyBudget !== undefined && isFinite(patch.monthlyBudget)) cfg.monthlyBudget = Math.max(0, Math.round(patch.monthlyBudget));
      if (patch.strategy === 'coverage' || patch.strategy === 'capacity' || patch.strategy === 'balanced' || patch.strategy === 'rural') cfg.strategy = patch.strategy;
      if (patch.siteType === 'auto' || patch.siteType === 'greenfield' || patch.siteType === 'monopole' || patch.siteType === 'lattice' || patch.siteType === 'smallcell') cfg.siteType = patch.siteType;
      if (patch.maxSitesPerMonth !== undefined && isFinite(patch.maxSitesPerMonth)) cfg.maxSitesPerMonth = Math.max(1, Math.min(20, Math.round(patch.maxSitesPerMonth)));
      if (patch.techPreference !== undefined) {
        const valid = patch.techPreference.filter((t): t is 'gsm' | 'umts' | 'lte' | 'nr' => t === 'gsm' || t === 'umts' || t === 'lte' || t === 'nr');
        cfg.techPreference = [...new Set(valid)];
      }
      bump(true);
    },

    runAutoBuildNowAction: () => {
      const w = get().world;
      if (!w) return { ok: false, error: 'No world loaded' };
      try {
        const res = runAutoBuildTick(w, get().elevation);
        if (res.built > 0) updateRuntimeLoads(w);
        bump(true);
        get().toast(res.built > 0 ? res.message : (w.settings.autoBuild?.lastMessage || res.message || 'Auto-build ran: no site built'), res.built > 0 ? 'success' : 'info');
        return { ok: true, message: res.message };
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        get().toast(`Auto-build failed: ${msg}`, 'error');
        return { ok: false, error: msg };
      }
    },
    bump,
  };
});

export function getRadioContext(): RadioContext | null {
  const s = useApp.getState();
  if (!s.world) return null;
  return radioContextFor(s.world, s.elevation);
}

export { evaluatePoint as evaluatePointAt, getAccessibleCells };
export type { AccessCell };
