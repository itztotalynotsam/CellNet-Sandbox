// 2D map view (MapLibre GL). Base geography: OpenStreetMap-based vector tiles from OpenFreeMap
// (free, no API key). Building footprints are ingested from the rendered OSM building layer
// into the persistent building store; coverage, sites, links and the inspected point are
// rendered from shared simulation state.

import { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
// MapLibre v6 loads its tile worker relative to its own module URL, which does not
// resolve under Vite's dependency pre-bundling. Let Vite bundle the worker as an ES
// module and register its URL explicitly (works in dev and production builds).
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
maplibregl.setWorkerUrl(maplibreWorkerUrl);
import type { FeatureCollection, Feature } from 'geojson';
import { useApp } from '../store/appStore';
import { subscribeBuildings, buildingsGeoJSON, ingestFeatures, findBuildingAt } from './buildingStore';
import { sampleElevation } from '../sim/elevation';
import { layerValueAt } from '../sim/radio';
import { colorForValue, LAYER_BY_ID } from '../sim/coverage';
import { setWorldView } from '../sim/world';
import { spectrumBubbles } from '../sim/spectrumMap';
import type { WorldState } from '../sim/types';

const OFM_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const TERRARIUM_TILES = ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'];
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

function sitesFC(world: WorldState, selectedSiteId: string | null): FeatureCollection {
  const opColor = new Map(world.operators.map((o) => [o.id, o.color]));
  const cellCount = new Map<string, number>();
  for (const c of world.cells) cellCount.set(c.siteId, (cellCount.get(c.siteId) ?? 0) + 1);
  const features: Feature[] = world.sites.map((s) => ({
    type: 'Feature',
    properties: {
      id: s.id, label: s.name, color: opColor.get(s.ownerId) ?? '#22d3ee',
      selected: s.id === selectedSiteId, status: s.status, cells: cellCount.get(s.id) ?? 0,
      owner: world.operators.find((o) => o.id === s.ownerId)?.shortName ?? '?',
      kind: 'site',
    },
    geometry: { type: 'Point', coordinates: [s.lng, s.lat] },
  }));
  // sold/served points of interest: highlight the selected cell's site too
  return { type: 'FeatureCollection', features };
}

function linksFC(world: WorldState): FeatureCollection {
  const siteById = new Map(world.sites.map((s) => [s.id, s]));
  const opById = new Map(world.operators.map((o) => [o.id, o]));
  const features: Feature[] = [];
  for (const l of world.backhaul) {
    const a = siteById.get(l.fromSiteId);
    if (!a) continue;
    let bLng: number, bLat: number;
    if (l.toSiteId) {
      const b = siteById.get(l.toSiteId);
      if (!b) continue;
      bLng = b.lng;
      bLat = b.lat;
    } else {
      const pop = opById.get(l.toPopOf ?? l.ownerId);
      if (!pop) continue;
      bLng = pop.hq.lng;
      bLat = pop.hq.lat;
    }
    features.push({
      type: 'Feature',
      properties: { id: l.id, color: opById.get(l.ownerId)?.color ?? '#38bdf8', type: l.type, active: l.active ? 1 : 0 },
      geometry: { type: 'LineString', coordinates: [[a.lng, a.lat], [bLng, bLat]] },
    });
  }
  return { type: 'FeatureCollection', features };
}

/** Spectrum ownership bubbles: one per operator holding active licenses (size = total MHz). */
function spectrumFC(world: WorldState): FeatureCollection {
  const bubbles = spectrumBubbles(world);
  const features: Feature[] = bubbles.map((b) => ({
    type: 'Feature',
    properties: {
      operatorId: b.operatorId, label: b.label, mhz: b.mhz, color: b.color,
      hqLat: b.hqLat, hqLng: b.hqLng, exp: b.experimentalMHz,
    },
    geometry: { type: 'Point', coordinates: [b.lng, b.lat] },
  }));
  return { type: 'FeatureCollection', features };
}

/** Turn a coverage grid into a small RGBA image: one pixel per grid sample (row 0 = north). */
function coverageImage(grid: NonNullable<ReturnType<typeof useApp.getState>['coverageResult']['data']>, layer: string): ImageData | null {
  const spec = LAYER_BY_ID[layer];
  if (!spec) return null;
  const { cols, rows } = grid;
  const img = new ImageData(cols, rows);
  const data = img.data;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const v = layerValueAt(grid, spec.id, idx);
      if (v === null) continue;
      const color = colorForValue(spec, v);
      if (!color) continue;
      const hex = color.replace('#', '');
      const p = idx * 4;
      data[p] = parseInt(hex.slice(0, 2), 16);
      data[p + 1] = parseInt(hex.slice(2, 4), 16);
      data[p + 2] = parseInt(hex.slice(4, 6), 16);
      data[p + 3] = 255;
    }
  }
  return img;
}

export default function Map2D({ visible }: { visible: boolean }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const loadedRef = useRef(false);
  const buildingLayerIds = useRef<string[]>([]);
  const lastIngestKey = useRef('');
  const coverageKeyRef = useRef('');
  const rafRef = useRef(0);
  const ingestRetryRef = useRef(0);

  // create map once per mount (Workspace is keyed by world id)
  useEffect(() => {
    const world = useApp.getState().world;
    const container = containerRef.current;
    if (!world || !container) return;
    const map = new maplibregl.Map({
      container,
      style: OFM_STYLE,
      center: [world.mapCenter[0], world.mapCenter[1]],
      zoom: world.mapZoom,
      minZoom: 2,
      maxZoom: 19,
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
    });
    mapRef.current = map;
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__map2d = map;
    map.on('error', (ev) => {
      // Surface map style/tile errors in the console for diagnostics (non-blocking).
      console.warn('[MapLibre]', ev?.error?.message ?? String(ev));
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: false, showCompass: false }), 'bottom-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 120 }), 'bottom-left');

    const setCoverageVisible = (visible: boolean) => {
      try {
        map.setLayoutProperty('cn-coverage-layer', 'visibility', visible ? 'visible' : 'none');
      } catch {
        /* layer not ready yet */
      }
    };

    const updateCoverageSource = () => {
      const st = useApp.getState();
      const src = map.getSource('cn-coverage') as maplibregl.ImageSource | undefined;
      if (!src) return;
      const grid = st.coverageResult.data;
      const layer = st.coverageLayer;
      if (!grid || !layer || !st.world?.settings.showCoverage) {
        setCoverageVisible(false);
        coverageKeyRef.current = '';
        return;
      }
      const key = `${grid.computedAt}|${layer}|${grid.cols}x${grid.rows}`;
      if (key === coverageKeyRef.current) return;
      coverageKeyRef.current = key;
      const image = coverageImage(grid, layer);
      if (!image) {
        setCoverageVisible(false);
        return;
      }
      const { west, south, east, north } = grid.bounds;
      try {
        map.setPaintProperty('cn-coverage-layer', 'raster-resampling', layer === 'all-tech' ? 'nearest' : 'linear');
      } catch {
        /* layer not ready yet */
      }
      setCoverageVisible(true);
      try {
        src.updateImage({
          image,
          coordinates: [[west, north], [east, north], [east, south], [west, south]],
        });
      } catch (e) {
        console.warn('[MapLibre] coverage image update failed', e);
      }
    };

    const updateBuildingSource = () => {
      const src = map.getSource('cn-buildings') as maplibregl.GeoJSONSource | undefined;
      if (!src) return;
      const st = useApp.getState();
      src.setData(st.world?.settings.showBuildings ? buildingsGeoJSON(6000) : EMPTY);
    };

    const updateOverlaySources = () => {
      const st = useApp.getState();
      const w = st.world;
      if (!w) return;
      const sites = map.getSource('cn-sites') as maplibregl.GeoJSONSource | undefined;
      if (sites) sites.setData(sitesFC(w, st.selectedSiteId));
      const links = map.getSource('cn-links') as maplibregl.GeoJSONSource | undefined;
      if (links) links.setData(w.settings.showTowers ? linksFC(w) : EMPTY);
      const spec = map.getSource('cn-spectrum') as maplibregl.GeoJSONSource | undefined;
      if (spec) spec.setData(st.showSpectrumMap ? spectrumFC(w) : EMPTY);
      const pt = map.getSource('cn-point') as maplibregl.GeoJSONSource | undefined;
      if (pt) {
        pt.setData(st.selectedPoint ? {
          type: 'FeatureCollection',
          features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [st.selectedPoint.lng, st.selectedPoint.lat] } }],
        } : EMPTY);
      }
    };

    const ingest = () => {
      const zoom = map.getZoom();
      if (zoom < 14.4) return;
      // queryRenderedFeatures only returns features from tiles that are currently rendered,
      // so ingest the buildings in the visible viewport. Panning/zooming adds more buildings
      // progressively to the persistent store; existing records are never lost.
      const vb = map.getBounds();
      const key = `${vb.getWest().toFixed(4)},${vb.getSouth().toFixed(4)},${vb.getEast().toFixed(4)},${vb.getNorth().toFixed(4)}`;
      if (key === lastIngestKey.current) return;
      const layerIds = buildingLayerIds.current.length ? buildingLayerIds.current : ['building', 'building-3d'];
      try {
        // Whole-viewport query: every rendered building footprint in the current view.
        const feats = map.queryRenderedFeatures({ layers: layerIds });
        if (!feats.length) {
          // Tiles may still be loading: retry a few times, then wait for the next pan/idle.
          if (ingestRetryRef.current < 8) {
            ingestRetryRef.current++;
            window.setTimeout(() => {
              if (loadedRef.current) ingest();
            }, 900);
          }
          return;
        }
        ingestRetryRef.current = 0;
        lastIngestKey.current = key;
        const grid = useApp.getState().elevation;
        const sampler = grid ? (lat: number, lng: number) => sampleElevation(grid, lat, lng) : null;
        const res = ingestFeatures(
          feats.map((f) => ({ id: f.id as string | number | undefined, geometry: f.geometry as unknown as { type: string; coordinates: unknown }, properties: f.properties as Record<string, unknown> | null })),
          sampler,
        );
        if (res.added + res.updated > 0) updateBuildingSource();
      } catch {
        /* ingestion is best-effort */
      }
    };

    map.on('load', () => {
      loadedRef.current = true;
      try {
        map.addSource('cn-terrain', {
          type: 'raster-dem', tiles: TERRARIUM_TILES, tileSize: 256, encoding: 'terrarium', maxzoom: 15,
          attribution: 'Terrain: AWS Terrain Tiles (Mapzen terrarium)',
        });
        map.addLayer({
          id: 'cn-hillshade', type: 'hillshade', source: 'cn-terrain',
          layout: { visibility: useApp.getState().showElevationMap ? 'visible' : 'none' },
          paint: { 'hillshade-exaggeration': 0.55, 'hillshade-shadow-color': '#0f172a', 'hillshade-highlight-color': '#e2e8f0', 'hillshade-accent-color': '#334155' },
        } as maplibregl.LayerSpecification);
      } catch (e) {
        console.warn('hillshade layer failed', e);
      }

      map.addSource('cn-coverage', {
        type: 'image',
        coordinates: [[-180, 85], [180, 85], [180, -85], [-180, -85]],
      });
      map.addSource('cn-buildings', { type: 'geojson', data: EMPTY });
      map.addSource('cn-spectrum', { type: 'geojson', data: EMPTY });
      map.addSource('cn-sites', { type: 'geojson', data: EMPTY });
      map.addSource('cn-links', { type: 'geojson', data: EMPTY });
      map.addSource('cn-point', { type: 'geojson', data: EMPTY });

      const styleLayers = map.getStyle().layers ?? [];
      const firstSymbol = styleLayers.find((l) => l.type === 'symbol')?.id;
      buildingLayerIds.current = styleLayers
        .filter((l) => (l as unknown as { 'source-layer'?: string })['source-layer'] === 'building')
        .map((l) => l.id);

      map.addLayer({
        id: 'cn-coverage-layer', type: 'raster', source: 'cn-coverage',
        layout: { visibility: 'none' },
        paint: { 'raster-opacity': 0.72, 'raster-resampling': 'linear', 'raster-fade-duration': 0 },
      } as maplibregl.LayerSpecification, firstSymbol);

      map.addLayer({
        id: 'cn-links-layer', type: 'line', source: 'cn-links',
        paint: { 'line-color': ['get', 'color'], 'line-width': 1.6, 'line-dasharray': [2, 2], 'line-opacity': 0.8 },
      } as maplibregl.LayerSpecification, firstSymbol);

      map.addLayer({
        id: 'cn-buildings-layer', type: 'fill-extrusion', source: 'cn-buildings', minzoom: 13,
        paint: {
          'fill-extrusion-height': ['+', ['get', 'groundElevM'], ['get', 'heightM']],
          'fill-extrusion-base': ['get', 'groundElevM'],
          'fill-extrusion-color': ['interpolate', ['linear'], ['get', 'heightM'], 0, '#334155', 12, '#475569', 25, '#64748b', 60, '#94a3b8', 150, '#cbd5e1'],
          'fill-extrusion-opacity': 0.82,
        },
      } as maplibregl.LayerSpecification, firstSymbol);

      // Spectrum ownership bubbles (shown when "spectrum map" is enabled in the Auctions panel).
      map.addLayer({
        id: 'cn-spectrum-layer', type: 'circle', source: 'cn-spectrum',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['get', 'mhz'], 0, 9, 20, 13, 60, 20, 120, 27, 250, 36, 500, 48],
          'circle-color': ['get', 'color'],
          'circle-opacity': 0.22,
          'circle-stroke-color': ['get', 'color'],
          'circle-stroke-width': 2.2,
          'circle-stroke-opacity': 0.95,
        },
      } as maplibregl.LayerSpecification);
      map.addLayer({
        id: 'cn-spectrum-label', type: 'symbol', source: 'cn-spectrum', minzoom: 3,
        layout: {
          'text-field': ['get', 'label'], 'text-size': 11, 'text-offset': [0, 1.6], 'text-anchor': 'top',
          'text-allow-overlap': false, 'text-optional': true,
        },
        paint: { 'text-color': '#f1f5f9', 'text-halo-color': '#020617', 'text-halo-width': 1.6 },
      } as maplibregl.LayerSpecification);

      map.addLayer({
        id: 'cn-sites-layer', type: 'circle', source: 'cn-sites',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 3, 10, 6, 15, 9],
          'circle-color': ['get', 'color'],
          'circle-stroke-color': '#f8fafc',
          'circle-stroke-width': ['case', ['==', ['get', 'status'], 'outage'], 0, 1.4],
          'circle-opacity': ['case', ['==', ['get', 'status'], 'outage'], 0.45, 1],
        },
      } as maplibregl.LayerSpecification);
      map.addLayer({
        id: 'cn-sites-selected', type: 'circle', source: 'cn-sites',
        filter: ['==', ['get', 'selected'], true],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 9, 10, 13, 15, 16],
          'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#f8fafc', 'circle-stroke-width': 2.5,
        },
      } as maplibregl.LayerSpecification);
      map.addLayer({
        id: 'cn-sites-label', type: 'symbol', source: 'cn-sites', minzoom: 8,
        layout: {
          'text-field': ['get', 'label'], 'text-size': 11, 'text-offset': [0, 1.1], 'text-anchor': 'top',
          'text-optional': true,
        },
        paint: { 'text-color': '#e2e8f0', 'text-halo-color': '#020617', 'text-halo-width': 1.4 },
      } as maplibregl.LayerSpecification);
      map.addLayer({
        id: 'cn-point-layer', type: 'circle', source: 'cn-point',
        paint: { 'circle-radius': 7, 'circle-color': '#f472b6', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 },
      } as maplibregl.LayerSpecification);

      updateOverlaySources();
      updateBuildingSource();
      updateCoverageSource();
      ingest();
      // publish the initial view immediately: MapLibre does not always fire moveend after load
      const st0 = useApp.getState();
      const b0 = map.getBounds();
      st0.setViewBounds({ west: b0.getWest(), south: b0.getSouth(), east: b0.getEast(), north: b0.getNorth() });
    });

    map.on('idle', () => {
      if (!loadedRef.current) return;
      ingest();
    });

    map.on('moveend', () => {
      const c = map.getCenter();
      const st = useApp.getState();
      if (st.world) setWorldView(st.world, [c.lng, c.lat], map.getZoom());
      const b = map.getBounds();
      st.setViewBounds({ west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() });
      // backup ingestion trigger: idle also fires, but moveend guarantees a retry after pans
      window.setTimeout(() => {
        if (loadedRef.current) ingest();
      }, 700);
    });

    map.on('click', (e) => {
      const st = useApp.getState();
      if (!st.world) return;
      if (st.placingSiteType) {
        st.placeSiteOnMap(e.lngLat.lat, e.lngLat.lng);
        return;
      }
      if (st.showSpectrumMap) {
        const specHit = map.queryRenderedFeatures(e.point, { layers: ['cn-spectrum-layer'] });
        if (specHit.length > 0) {
          const p = specHit[0].properties as { operatorId?: string; hqLat?: number; hqLng?: number };
          if (p.operatorId) {
            st.setInspectOperator(p.operatorId);
            if (typeof p.hqLat === 'number' && typeof p.hqLng === 'number') st.selectPoint(p.hqLat, p.hqLng);
            return;
          }
        }
      }
      const hit = map.queryRenderedFeatures(e.point, { layers: ['cn-sites-layer'] });
      if (hit.length > 0) {
        const id = hit[0].properties?.id as string | undefined;
        if (id) {
          st.selectSite(id);
          return;
        }
      }
      const b = findBuildingAt(e.lngLat.lng, e.lngLat.lat);
      if (b) {
        st.selectBuilding(b.id);
        return;
      }
      st.selectPoint(e.lngLat.lat, e.lngLat.lng);
    });

    map.on('mousemove', (e) => {
      const st = useApp.getState();
      if (st.placingSiteType) {
        map.getCanvas().style.cursor = 'crosshair';
        return;
      }
      const hit = map.queryRenderedFeatures(e.point, { layers: ['cn-sites-layer'] });
      const specHit = st.showSpectrumMap ? map.queryRenderedFeatures(e.point, { layers: ['cn-spectrum-layer'] }) : [];
      map.getCanvas().style.cursor = hit.length > 0 || specHit.length > 0 ? 'pointer' : '';
    });

    const unsubBuildings = subscribeBuildings(() => {
      if (!loadedRef.current) return;
      cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        updateBuildingSource();
        updateOverlaySources();
        const st = useApp.getState();
        if (st.coverageLayer) updateCoverageSource();
      });
    });

    // react to store changes without re-rendering the map component
    const unsubStore = useApp.subscribe((state, prev) => {
      if (!loadedRef.current) return;
      if (state.world !== prev.world) {
        // world switched: Workspace remounts, but guard anyway
        return;
      }
      if (
        state.revision !== prev.revision || state.selectedSiteId !== prev.selectedSiteId ||
        state.selectedPoint !== prev.selectedPoint || state.selectedCellId !== prev.selectedCellId ||
        state.coverageResult !== prev.coverageResult || state.coverageLayer !== prev.coverageLayer ||
        state.buildingsVersion !== prev.buildingsVersion || state.showSpectrumMap !== prev.showSpectrumMap
      ) {
        updateOverlaySources();
        updateCoverageSource();
      }
      if (state.showElevationMap !== prev.showElevationMap) {
        try {
          if (map.getLayer('cn-hillshade')) map.setLayoutProperty('cn-hillshade', 'visibility', state.showElevationMap ? 'visible' : 'none');
        } catch {
          /* hillshade layer unavailable */
        }
      }
      if (state.buildingsVersion !== prev.buildingsVersion) updateBuildingSource();
      if (state.placingSiteType !== prev.placingSiteType) {
        map.getCanvas().style.cursor = state.placingSiteType ? 'crosshair' : '';
      }
      if (state.world?.settings.showCoverage !== prev.world?.settings.showCoverage || state.world?.settings.showBuildings !== prev.world?.settings.showBuildings) {
        updateCoverageSource();
        updateBuildingSource();
      }
    });

    return () => {
      unsubBuildings();
      unsubStore();
      cancelAnimationFrame(rafRef.current);
      map.remove();
      mapRef.current = null;
      loadedRef.current = false;
      lastIngestKey.current = '';
      coverageKeyRef.current = '';
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !visible) return;
    const id = requestAnimationFrame(() => map.resize());
    return () => cancelAnimationFrame(id);
  }, [visible]);

  // MapLibre adds `.maplibregl-map { position: relative }` to this element; keep the
  // MapLibre element unstyled apart from size and let an absolutely positioned wrapper
  // fill the workspace, so the map keeps its height and receives pointer events.
  return (
    <div className="absolute inset-0" style={{ display: visible ? 'block' : 'none' }}>
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}
