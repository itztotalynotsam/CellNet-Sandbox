// Persistent building record shared by the map renderers, the inspector UI and the
// simulation's building obstruction index.

export type HeightSource = 'osm-height' | 'osm-levels' | 'render-height' | 'type-estimate' | 'procedural' | 'manual';

export interface BuildingRecord {
  id: string;
  lng: number;
  lat: number;
  /** Outer footprint ring as [lng, lat] pairs (closed). */
  ring: [number, number][];
  bbox: [number, number, number, number]; // minLng, minLat, maxLng, maxLat
  groundElevM: number;
  groundElevSource: 'terrarium' | 'unknown';
  heightM: number;
  heightSource: HeightSource;
  levels?: number;
  type: string;
  roof?: string;
  updatedAt: number;
}

export const HEIGHT_SOURCE_LABEL: Record<HeightSource, string> = {
  'osm-height': 'OSM height tag',
  'osm-levels': 'OSM building:levels × floor height',
  'render-height': 'Map tile render_height (OSM-derived)',
  'type-estimate': 'Building type estimate',
  procedural: 'Procedural estimate',
  manual: 'Manual override',
};

export const HEIGHT_SOURCE_RANK: Record<HeightSource, number> = {
  procedural: 0,
  'type-estimate': 1,
  'render-height': 2,
  'osm-levels': 3,
  'osm-height': 4,
  manual: 5,
};
