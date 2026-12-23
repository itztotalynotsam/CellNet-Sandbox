// 3D map view (CesiumJS): real terrain elevation (terrarium tiles), extruded building
// footprints from the persistent building store, lightweight tower models, backhaul links
// and the coverage overlay. All geographic data comes from the same shared stores as 2D.

import { useEffect, useRef, useState } from 'react';
import * as Cesium from 'cesium';
import { useApp } from '../store/appStore';
import { TerrariumTerrainProvider } from './terrariumTerrain';
import {
  allBuildingRecords, fetchBuildingsFromOverpass, findBuildingAt, subscribeBuildings,
} from './buildingStore';
import { sampleElevation, gridBoundsForView } from '../sim/elevation';
import { layerValueAt } from '../sim/radio';
import { colorForValue, LAYER_BY_ID, type CoverageLayerSpec } from '../sim/coverage';
import { setWorldView } from '../sim/world';
import { spectrumBubbles } from '../sim/spectrumMap';
import { clamp, haversineKm } from '../sim/geo';
import type { WorldState } from '../sim/types';

function altitudeForZoom(zoom: number, lat: number): number {
  return clamp(((40075000 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom) * 0.85, 280, 12000000);
}

const BUILDING_STOPS: CoverageLayerSpec = {
  id: 'rsrp', label: 'Building height', unit: 'm', description: '', higherIsBetter: true,
  stops: [
    { v: 0, color: '#334155' }, { v: 10, color: '#475569' }, { v: 20, color: '#64748b' },
    { v: 45, color: '#94a3b8' }, { v: 120, color: '#cbd5e1' },
  ],
};

function towersSignature(world: WorldState, selectedSiteId: string | null, selectedPoint: { lat: number; lng: number } | null): string {
  const parts: string[] = [selectedSiteId ?? '', selectedPoint ? `${selectedPoint.lat},${selectedPoint.lng}` : ''];
  for (const s of world.sites) parts.push(`${s.id}:${s.ownerId}:${s.type}:${s.towerHeightM}:${s.groundElevM}:${s.buildingHeightM ?? 0}:${s.status}:${s.lat}:${s.lng}`);
  for (const c of world.cells) parts.push(`${c.id}:${c.siteId}:${c.operatorId}:${c.tech}`);
  parts.push(`bh${world.backhaul.length}`, `ops${world.operators.length}`);
  return parts.join('|');
}

export default function Map3D({ visible }: { visible: boolean }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<Cesium.Viewer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const quality = useApp((s) => s.world?.settings.graphicsQuality ?? 'normal');

  useEffect(() => {
    const container = containerRef.current;
    const initialWorld = useApp.getState().world;
    if (!container || !initialWorld) return;

    let viewer: Cesium.Viewer;
    const terrain = new TerrariumTerrainProvider();
    const towersDS = new Cesium.CustomDataSource('cn-towers');
    const linksDS = new Cesium.CustomDataSource('cn-links');
    const buildingsDS = new Cesium.CustomDataSource('cn-buildings');
    const markersDS = new Cesium.CustomDataSource('cn-markers');
    const spectrumDS = new Cesium.CustomDataSource('cn-spectrum');
    let cover: Cesium.PointPrimitiveCollection | null = null;

    try {
      const osm = new Cesium.OpenStreetMapImageryProvider({ url: 'https://tile.openstreetmap.org/' });
      viewer = new Cesium.Viewer(container, {
        baseLayer: new Cesium.ImageryLayer(osm),
        terrainProvider: terrain as unknown as Cesium.TerrainProvider,
        baseLayerPicker: false,
        geocoder: false,
        homeButton: false,
        sceneModePicker: false,
        navigationHelpButton: false,
        animation: false,
        timeline: false,
        fullscreenButton: false,
        infoBox: false,
        selectionIndicator: false,
        requestRenderMode: true,
        maximumRenderTimeChange: 2.0,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setLoading(false);
      return;
    }

    viewerRef.current = viewer;
    const scene = viewer.scene;
    scene.globe.baseColor = Cesium.Color.fromCssColorString('#0b1220');
    scene.globe.depthTestAgainstTerrain = false;
    scene.fog.enabled = false;
    scene.screenSpaceCameraController.minimumZoomDistance = 30;
    scene.screenSpaceCameraController.maximumZoomDistance = 20000000;
    void viewer.dataSources.add(towersDS);
    void viewer.dataSources.add(linksDS);
    void viewer.dataSources.add(buildingsDS);
    void viewer.dataSources.add(markersDS);
    void viewer.dataSources.add(spectrumDS);
    cover = scene.primitives.add(new Cesium.PointPrimitiveCollection());

    // initial camera
    {
      const w = initialWorld;
      const [lng, lat] = w.mapCenter;
      const range = altitudeForZoom(w.mapZoom, lat);
      viewer.camera.lookAt(
        Cesium.Cartesian3.fromDegrees(lng, lat, 0),
        new Cesium.HeadingPitchRange(0, Cesium.Math.toRadians(-48), range),
      );
      viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
    }

    const requestRender = () => {
      try {
        scene.requestRender();
      } catch {
        /* viewer may be destroyed */
      }
    };

    // ---------------- towers & links ----------------
    let lastTowerSig = '';
    const rebuildTowers = () => {
      const st = useApp.getState();
      const w = st.world;
      if (!w) return;
      const sig = towersSignature(w, st.selectedSiteId, st.selectedPoint);
      if (sig === lastTowerSig) return;
      lastTowerSig = sig;
      towersDS.entities.removeAll();
      linksDS.entities.removeAll();
      markersDS.entities.removeAll();
      const opColor = new Map(w.operators.map((o) => [o.id, o.color]));
      const opById = new Map(w.operators.map((o) => [o.id, o]));
      const siteById = new Map(w.sites.map((s) => [s.id, s]));

      if (w.settings.showTowers) {
        for (const s of w.sites) {
          const color = Cesium.Color.fromCssColorString(opColor.get(s.ownerId) ?? '#22d3ee');
          const base = s.groundElevM + (s.type === 'rooftop' && s.buildingHeightM ? s.buildingHeightM : 0);
          const mastH = Math.max(2, s.towerHeightM);
          const isSelected = s.id === st.selectedSiteId;
          const top = base + mastH;
          const alpha = s.status === 'outage' ? 0.4 : 0.92;
          towersDS.entities.add({
            id: 'site:' + s.id,
            name: s.name,
            position: Cesium.Cartesian3.fromDegrees(s.lng, s.lat, base + mastH / 2),
            cylinder: {
              length: mastH, topRadius: isSelected ? 1.8 : 0.9, bottomRadius: isSelected ? 2.8 : 1.6,
              material: color.withAlpha(alpha), outline: false,
            },
          });
          towersDS.entities.add({
            id: 'sitetop:' + s.id,
            name: s.name,
            position: Cesium.Cartesian3.fromDegrees(s.lng, s.lat, top + 1.5),
            point: {
              pixelSize: isSelected ? 14 : 9, color: color.withAlpha(alpha),
              outlineColor: Cesium.Color.fromCssColorString('#f8fafc'), outlineWidth: 1.5,
              disableDepthTestDistance: 6000,
            },
          });
        }
        for (const l of w.backhaul) {
          const a = siteById.get(l.fromSiteId);
          if (!a) continue;
          let bLat: number, bLng: number, bElev: number;
          if (l.toSiteId) {
            const b = siteById.get(l.toSiteId);
            if (!b) continue;
            bLat = b.lat; bLng = b.lng; bElev = b.groundElevM + (b.buildingHeightM ?? 0) + b.towerHeightM;
          } else {
            const pop = opById.get(l.toPopOf ?? l.ownerId);
            if (!pop) continue;
            bLat = pop.hq.lat; bLng = pop.hq.lng; bElev = 35;
          }
          const aLng = a.lng, aLat = a.lat;
          const aElev = a.groundElevM + (a.buildingHeightM ?? 0) + a.towerHeightM;
          const midLng = (aLng + bLng) / 2, midLat = (aLat + bLat) / 2;
          const midElev = Math.max(aElev, bElev) + 120;
          linksDS.entities.add({
            id: 'link:' + l.id,
            polyline: {
              positions: [
                Cesium.Cartesian3.fromDegrees(aLng, aLat, aElev + 4),
                Cesium.Cartesian3.fromDegrees(midLng, midLat, midElev),
                Cesium.Cartesian3.fromDegrees(bLng, bLat, bElev),
              ],
              width: 2,
              material: Cesium.Color.fromCssColorString(opColor.get(l.ownerId) ?? '#38bdf8').withAlpha(l.active ? 0.8 : 0.3),
              arcType: Cesium.ArcType.NONE,
            },
          });
        }
      }

      if (st.selectedPoint) {
        const grid = st.elevation;
        const ground = sampleElevation(grid, st.selectedPoint.lat, st.selectedPoint.lng).value;
        markersDS.entities.add({
          id: 'inspect-point',
          position: Cesium.Cartesian3.fromDegrees(st.selectedPoint.lng, st.selectedPoint.lat, ground + 35),
          point: {
            pixelSize: 13, color: Cesium.Color.fromCssColorString('#f472b6'),
            outlineColor: Cesium.Color.WHITE, outlineWidth: 2, disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
          polyline: {
            positions: [
              Cesium.Cartesian3.fromDegrees(st.selectedPoint.lng, st.selectedPoint.lat, ground),
              Cesium.Cartesian3.fromDegrees(st.selectedPoint.lng, st.selectedPoint.lat, ground + 70),
            ],
            width: 3, material: Cesium.Color.fromCssColorString('#f472b6'),
          },
        });
      }
      if (st.selectedSiteId) {
        const s = siteById.get(st.selectedSiteId);
        if (s) {
          markersDS.entities.add({
            id: 'selected-ring',
            position: Cesium.Cartesian3.fromDegrees(s.lng, s.lat, s.groundElevM + (s.buildingHeightM ?? 0) + s.towerHeightM + 18),
            point: {
              pixelSize: 16, color: Cesium.Color.TRANSPARENT,
              outlineColor: Cesium.Color.fromCssColorString('#f8fafc'), outlineWidth: 2, disableDepthTestDistance: 6000,
            },
          });
        }
      }
      requestRender();
    };

    // ---------------- spectrum ownership bubbles (2D/3D parity) ----------------
    let lastSpectrumSig = '';
    const rebuildSpectrum = () => {
      const st = useApp.getState();
      const w = st.world;
      if (!w) return;
      const bubbles = st.showSpectrumMap ? spectrumBubbles(w) : [];
      const sig = bubbles.map((b) => `${b.operatorId}:${b.mhz}:${b.lat.toFixed(4)},${b.lng.toFixed(4)}`).join('|') + (st.showSpectrumMap ? '|on' : '|off');
      if (sig === lastSpectrumSig) return;
      lastSpectrumSig = sig;
      spectrumDS.entities.removeAll();
      const elev = st.elevation;
      for (const b of bubbles) {
        const ground = elev ? sampleElevation(elev, b.lat, b.lng).value : 0;
        const radiusPx = Math.min(48, Math.max(12, 8 + Math.sqrt(b.mhz) * 1.7));
        spectrumDS.entities.add({
          id: 'spectrum:' + b.operatorId,
          name: b.shortName,
          position: Cesium.Cartesian3.fromDegrees(b.lng, b.lat, ground + 80),
          point: {
            pixelSize: radiusPx,
            color: Cesium.Color.fromCssColorString(b.color).withAlpha(0.28),
            outlineColor: Cesium.Color.fromCssColorString(b.color),
            outlineWidth: 2,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
          label: {
            text: `${b.shortName} · ${Math.round(b.mhz)} MHz`,
            font: '600 12px system-ui, sans-serif',
            fillColor: Cesium.Color.fromCssColorString('#f1f5f9'),
            outlineColor: Cesium.Color.fromCssColorString('#020617'),
            outlineWidth: 2,
            style: Cesium.LabelStyle.FILL_AND_OUTLINE,
            pixelOffset: new Cesium.Cartesian2(0, -(radiusPx + 12)),
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
            showBackground: true,
            backgroundColor: Cesium.Color.fromCssColorString('#0b1524').withAlpha(0.72),
          },
        });
      }
      requestRender();
    };

    // ---------------- buildings ----------------
    let buildingTimer = 0;
    const rebuildBuildings = () => {
      const st = useApp.getState();
      buildingsDS.entities.removeAll();
      if (!st.world?.settings.showBuildings) {
        requestRender();
        return;
      }
      const cam = viewer.camera.positionCartographic;
      const camLat = Cesium.Math.toDegrees(cam.latitude);
      const camLng = Cesium.Math.toDegrees(cam.longitude);
      const radiusKm = clamp((cam.height / 1000) * 0.7, 0.5, 5.5);
      const recs: { d: number; b: ReturnType<typeof allBuildingRecords>[number] }[] = [];
      for (const b of allBuildingRecords()) {
        const d = haversineKm(camLat, camLng, b.lat, b.lng);
        if (d <= radiusKm) recs.push({ d, b });
      }
      recs.sort((a, b) => a.d - b.d);
      const maxCount = 900;
      for (const { b } of recs.slice(0, maxCount)) {
        const base = b.groundElevM > -200 ? b.groundElevM : sampleElevation(st.elevation, b.lat, b.lng).value;
        const color = Cesium.Color.fromCssColorString(colorForValue(BUILDING_STOPS, b.heightM) ?? '#475569').withAlpha(0.88);
        try {
          buildingsDS.entities.add({
            id: 'bld:' + b.id,
            name: b.id,
            polygon: {
              hierarchy: new Cesium.PolygonHierarchy(Cesium.Cartesian3.fromDegreesArray(b.ring.flatMap((p) => [p[0], p[1]]))),
              height: base + b.heightM,
              extrudedHeight: base,
              material: color,
              outline: false,
            },
          });
        } catch {
          /* skip invalid footprint */
        }
      }
      requestRender();
    };
    const scheduleBuildings = () => {
      window.clearTimeout(buildingTimer);
      buildingTimer = window.setTimeout(rebuildBuildings, 350);
    };

    // ---------------- coverage overlay ----------------
    let lastCoverageKey = '';
    const rebuildCoverage = () => {
      const st = useApp.getState();
      if (!cover) return;
      const grid = st.coverageResult.data;
      const layer = st.coverageLayer;
      if (!grid || !layer || !st.world?.settings.showCoverage) {
        cover.removeAll();
        lastCoverageKey = '';
        requestRender();
        return;
      }
      const key = `${grid.computedAt}|${layer}`;
      if (key === lastCoverageKey) return;
      lastCoverageKey = key;
      const spec = LAYER_BY_ID[layer];
      if (!spec) return;
      cover.removeAll();
      const { cols, rows, bounds } = grid;
      const elev = st.elevation;
      // Grid samples are at pixel centres (row 0 = north), same as the 2D image overlay.
      const lngSpan = bounds.east - bounds.west;
      const latSpan = bounds.north - bounds.south;
      const dLng = lngSpan / cols;
      const dLat = latSpan / rows;
      const pixelSize = Math.max(5, Math.min(12, Math.round(620 / Math.max(cols, 60))));
      for (let r = 0; r < rows; r++) {
        const lat = bounds.north - (r + 0.5) * dLat;
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          const v = layerValueAt(grid, spec.id, idx);
          if (v === null) continue;
          const colorHex = colorForValue(spec, v);
          if (!colorHex) continue;
          const lng = bounds.west + (c + 0.5) * dLng;
          const ground = elev ? sampleElevation(elev, lat, lng).value : 0;
          const p = cover.add({
            position: Cesium.Cartesian3.fromDegrees(lng, lat, ground + 25),
            color: Cesium.Color.fromCssColorString(colorHex).withAlpha(0.82),
            pixelSize,
            scaleByDistance: new Cesium.NearFarScalar(1500, 1.5, 350000, 0.5),
          });
          if (p) {
            p.disableDepthTestDistance = 25000;
          }
        }
      }
      requestRender();
    };

    // ---------------- OSM building fetch fallback (Overpass) ----------------
    let overpassBusy = false;
    let lastOverpassTry = 0;
    const maybeFetchBuildings = async () => {
      const st = useApp.getState();
      if (!st.world || !st.world.settings.showBuildings) return;
      const cam = viewer.camera.positionCartographic;
      const lat = Cesium.Math.toDegrees(cam.latitude);
      const lng = Cesium.Math.toDegrees(cam.longitude);
      if (cam.height > 4800) return;
      if (overpassBusy || Date.now() - lastOverpassTry < 8000) return;
      const near = allBuildingRecords().filter((b) => Math.abs(b.lat - lat) < 0.01 && Math.abs(b.lng - lng) < 0.014).length;
      if (near >= 40) return;
      overpassBusy = true;
      lastOverpassTry = Date.now();
      const grid = st.elevation;
      const sampler = grid ? (la: number, lo: number) => sampleElevation(grid, la, lo) : null;
      const res = await fetchBuildingsFromOverpass(lat, lng, 850, sampler);
      overpassBusy = false;
      if (res.ok && res.added > 0) {
        st.toast(res.message, 'info');
        scheduleBuildings();
      } else if (!res.ok && res.message.includes('failed')) {
        // documented fallback: footprints stay available from the 2D OSM vector tile layer
        st.toast(`${res.message} (fallback: view this area in 2D at zoom 15+ to load footprints from OSM vector tiles)`, 'error');
      }
    };

    // ---------------- camera / interactions ----------------
    const updateViewFromCamera = () => {
      const st = useApp.getState();
      if (!st.world) return;
      const cam = viewer.camera.positionCartographic;
      const height = cam.height;
      // Use the terrain point at the centre of the screen as the view target (camera
      // position is offset from it when pitched). This keeps the stored 2D centre and
      // zoom meaningful and consistent when switching 2D <-> 3D.
      let lat = Cesium.Math.toDegrees(cam.latitude);
      let lng = Cesium.Math.toDegrees(cam.longitude);
      try {
        const canvas = scene.canvas;
        const target = viewer.camera.pickEllipsoid(
          new Cesium.Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2),
          scene.globe.ellipsoid,
        );
        if (Cesium.defined(target)) {
          const carto = Cesium.Cartographic.fromCartesian(target);
          lat = Cesium.Math.toDegrees(carto.latitude);
          lng = Cesium.Math.toDegrees(carto.longitude);
        }
      } catch {
        /* keep camera position as fallback */
      }
      const zoom = clamp(Math.log2((40075000 * Math.cos((lat * Math.PI) / 180)) / Math.max(height, 150) * 0.8), 3, 18);
      setWorldView(st.world, [lng, lat], Math.round(zoom * 100) / 100);
      const gb = gridBoundsForView([lng, lat], zoom);
      st.setViewBounds({ west: gb[0], south: gb[1], east: gb[2], north: gb[3] });
    };
    const onMoveEnd = () => {
      updateViewFromCamera();
      scheduleBuildings();
      void maybeFetchBuildings();
      requestRender();
    };
    const removeMoveEnd = viewer.camera.moveEnd.addEventListener(onMoveEnd);

    const handler = new Cesium.ScreenSpaceEventHandler(scene.canvas);
    handler.setInputAction((movement: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
      const st = useApp.getState();
      if (!st.world) return;
      const pos = movement.position;
      let siteId: string | null = null;
      let bldId: string | null = null;
      let specOpId: string | null = null;
      try {
        const picked = scene.pick(pos);
        if (Cesium.defined(picked) && picked.id instanceof Cesium.Entity) {
          const eid = String(picked.id.id ?? '');
          if (eid.startsWith('site:') || eid.startsWith('sitetop:')) siteId = eid.replace(/^sitetop?:/, '');
          else if (eid.startsWith('bld:')) bldId = eid.slice(4);
          else if (eid.startsWith('spectrum:')) specOpId = eid.slice('spectrum:'.length);
        }
      } catch {
        /* picking failed */
      }
      if (specOpId) {
        const bubble = spectrumBubbles(st.world).find((b) => b.operatorId === specOpId);
        st.setInspectOperator(specOpId);
        if (bubble) st.selectPoint(bubble.hqLat, bubble.hqLng);
        return;
      }
      let lat: number | null = null, lng: number | null = null;
      try {
        const p = scene.pickPosition(pos);
        if (Cesium.defined(p)) {
          const carto = Cesium.Cartographic.fromCartesian(p);
          lat = Cesium.Math.toDegrees(carto.latitude);
          lng = Cesium.Math.toDegrees(carto.longitude);
        }
      } catch {
        /* pickPosition unsupported */
      }
      if (lat === null || lng === null) {
        const ell = viewer.camera.pickEllipsoid(pos, scene.globe.ellipsoid);
        if (ell) {
          const carto = Cesium.Cartographic.fromCartesian(ell);
          lat = Cesium.Math.toDegrees(carto.latitude);
          lng = Cesium.Math.toDegrees(carto.longitude);
        }
      }
      if (lat === null || lng === null) return;
      if (st.placingSiteType) {
        st.placeSiteOnMap(lat, lng);
        return;
      }
      if (siteId) {
        st.selectSite(siteId);
        return;
      }
      if (bldId) {
        st.selectBuilding(bldId);
        return;
      }
      const b = findBuildingAt(lng, lat);
      if (b) {
        st.selectBuilding(b.id);
        return;
      }
      st.selectPoint(lat, lng);
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

    const unsubBuildings = subscribeBuildings(() => {
      const st = useApp.getState();
      if (!st.world) return;
      scheduleBuildings();
      if (st.coverageLayer) rebuildCoverage();
    });

    const unsubStore = useApp.subscribe((state, prev) => {
      if (state.world !== prev.world) return;
      if (
        state.revision !== prev.revision ||
        state.selectedSiteId !== prev.selectedSiteId ||
        state.selectedPoint !== prev.selectedPoint ||
        state.buildingsVersion !== prev.buildingsVersion
      ) {
        rebuildTowers();
      }
      if (state.buildingsVersion !== prev.buildingsVersion) scheduleBuildings();
      if (state.coverageResult !== prev.coverageResult || state.coverageLayer !== prev.coverageLayer) rebuildCoverage();
      if (state.showSpectrumMap !== prev.showSpectrumMap || (state.showSpectrumMap && state.revision !== prev.revision)) rebuildSpectrum();
      if (state.world?.settings.showTowers !== prev.world?.settings.showTowers || state.world?.settings.showBuildings !== prev.world?.settings.showBuildings) {
        lastTowerSig = '';
        rebuildTowers();
        scheduleBuildings();
      }
      if (state.world?.settings.showCoverage !== prev.world?.settings.showCoverage) rebuildCoverage();
      if (state.placingSiteType !== prev.placingSiteType) {
        scene.canvas.style.cursor = state.placingSiteType ? 'crosshair' : '';
      }
    });

    rebuildTowers();
    rebuildCoverage();
    rebuildSpectrum();
    scheduleBuildings();
    setLoading(false);
    requestRender();

    return () => {
      window.clearTimeout(buildingTimer);
      unsubStore();
      unsubBuildings();
      removeMoveEnd();
      handler.destroy();
      viewerRef.current = null;
      try {
        viewer.destroy();
      } catch {
        /* ignore */
      }
    };
  }, []);

  useEffect(() => {
    if (!visible) return;
    const id = requestAnimationFrame(() => {
      try {
        viewerRef.current?.resize();
        viewerRef.current?.scene.requestRender();
      } catch {
        /* ignore */
      }
    });
    return () => cancelAnimationFrame(id);
  }, [visible]);

  // Graphics quality preset: scale the 3D render resolution.
  useEffect(() => {
    const v = viewerRef.current;
    if (!v) return;
    v.resolutionScale = quality === 'performance' ? 0.65 : quality === 'high' ? 1 : 0.85;
    try {
      v.scene.requestRender();
    } catch {
      /* ignore */
    }
  }, [quality]);

  return (
    <div className="absolute inset-0" style={{ display: visible ? 'block' : 'none', background: '#0b1220' }}>
      <div ref={containerRef} className="absolute inset-0" />
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0b1220]/80 text-sm text-slate-300">
          Loading 3D terrain engine…
        </div>
      )}
      {error && (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-red-300">
          <div>
            <div className="mb-2 text-base font-semibold text-red-200">3D view could not start</div>
            <div className="max-w-md text-slate-300">WebGL or Cesium failed: {error}</div>
            <div className="mt-2 text-slate-400">You can continue in 2D mode.</div>
          </div>
        </div>
      )}
    </div>
  );
}
