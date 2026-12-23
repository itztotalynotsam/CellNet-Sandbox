// Coverage layer metadata and color scales shared by the legend and the map renderers.

import type { CoverageLayer } from './radio';

export interface LayerStop {
  v: number;
  color: string;
}

export interface CoverageLayerSpec {
  id: CoverageLayer;
  label: string;
  unit: string;
  description: string;
  stops: LayerStop[];
  /** highest value is best (green) or worst (red) */
  higherIsBetter: boolean;
}

const RSRP_STOPS: LayerStop[] = [
  { v: -120, color: '#dc2626' },
  { v: -112, color: '#f97316' },
  { v: -104, color: '#facc15' },
  { v: -96, color: '#84cc16' },
  { v: -88, color: '#22d3ee' },
  { v: -78, color: '#3b82f6' },
];

const SINR_STOPS: LayerStop[] = [
  { v: -5, color: '#dc2626' },
  { v: 0, color: '#f97316' },
  { v: 5, color: '#facc15' },
  { v: 10, color: '#84cc16' },
  { v: 16, color: '#22d3ee' },
  { v: 24, color: '#3b82f6' },
];

export const COVERAGE_LAYERS: CoverageLayerSpec[] = [
  { id: 'all-tech', label: 'All technologies', unit: '', description: 'All technologies in distinct colors: 2G=red, 3G=orange, 4G=yellow, 5G NSA=cyan, 5G SA=blue', stops: [], higherIsBetter: false },
  { id: '2g', label: '2G coverage (RSSI)', unit: 'dBm', description: 'Best 2G GSM/GPRS/EDGE signal (RSSI).', stops: RSRP_STOPS, higherIsBetter: true },
  { id: '3g', label: '3G coverage (RSCP)', unit: 'dBm', description: 'Best 3G UMTS/HSPA signal (RSCP).', stops: RSRP_STOPS, higherIsBetter: true },
  { id: '4g', label: '4G coverage (RSRP)', unit: 'dBm', description: 'Best 4G LTE signal (RSRP).', stops: RSRP_STOPS, higherIsBetter: true },
  { id: '5g-nsa', label: '5G NSA coverage (RSRP)', unit: 'dBm', description: '5G NR non-standalone cells (LTE anchor + NR).', stops: RSRP_STOPS, higherIsBetter: true },
  { id: '5g-sa', label: '5G SA coverage (RSRP)', unit: 'dBm', description: '5G NR standalone cells (needs 5G Core).', stops: RSRP_STOPS, higherIsBetter: true },
  { id: 'rsrp', label: 'Serving RSRP / RSCP', unit: 'dBm', description: 'Serving cell signal. 2G shows RSSI, 3G shows RSCP, 4G/5G show RSRP.', stops: RSRP_STOPS, higherIsBetter: true },
  {
    id: 'rsrq', label: 'RSRQ', unit: 'dB',
    description: 'Reference signal received quality (LTE/NR).',
    stops: [{ v: -19, color: '#dc2626' }, { v: -16, color: '#f97316' }, { v: -13, color: '#facc15' }, { v: -10, color: '#84cc16' }, { v: -8, color: '#22d3ee' }, { v: -5, color: '#3b82f6' }],
    higherIsBetter: true,
  },
  { id: 'sinr', label: 'SINR', unit: 'dB', description: 'Signal to interference + noise ratio from all co-channel cells.', stops: SINR_STOPS, higherIsBetter: true },
  {
    id: 'interference', label: 'Interference', unit: 'dBm',
    description: 'Total co-channel interference power at the receiver (lower is better).',
    stops: [{ v: -115, color: '#3b82f6' }, { v: -100, color: '#22d3ee' }, { v: -90, color: '#84cc16' }, { v: -80, color: '#facc15' }, { v: -70, color: '#f97316' }, { v: -60, color: '#dc2626' }],
    higherIsBetter: false,
  },
  {
    id: 'dl', label: 'Download speed', unit: 'Mbps',
    description: 'Estimated user download throughput (radio + congestion + backhaul limits).',
    stops: [{ v: 0, color: '#dc2626' }, { v: 1, color: '#f97316' }, { v: 5, color: '#facc15' }, { v: 20, color: '#84cc16' }, { v: 100, color: '#22d3ee' }, { v: 500, color: '#3b82f6' }],
    higherIsBetter: true,
  },
  {
    id: 'ul', label: 'Upload speed', unit: 'Mbps',
    description: 'Estimated user upload throughput.',
    stops: [{ v: 0, color: '#dc2626' }, { v: 0.5, color: '#f97316' }, { v: 2, color: '#facc15' }, { v: 10, color: '#84cc16' }, { v: 50, color: '#22d3ee' }, { v: 200, color: '#3b82f6' }],
    higherIsBetter: true,
  },
  {
    id: 'congestion', label: 'Cell congestion (load)', unit: 'load',
    description: 'Traffic demand / cell capacity on the serving cell (1.0 = at capacity).',
    stops: [{ v: 0, color: '#22c55e' }, { v: 0.4, color: '#84cc16' }, { v: 0.7, color: '#facc15' }, { v: 0.9, color: '#f97316' }, { v: 1, color: '#dc2626' }],
    higherIsBetter: false,
  },
];

export const LAYER_BY_ID: Record<string, CoverageLayerSpec> = Object.fromEntries(COVERAGE_LAYERS.map((l) => [l.id, l]));

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** Interpolated color for a value, or null when the value is not finite. */
export function colorForValue(spec: CoverageLayerSpec, v: number | null | undefined): string | null {
  if (v === null || v === undefined || !isFinite(v)) return null;
  
  // Special handling for 'all-tech' layer - uses discrete colors per technology
  if (spec.id === 'all-tech') {
    const techColors: Record<number, string> = {
      1: '#dc2626', // 2G - red
      2: '#f97316', // 3G - orange
      3: '#facc15', // 4G - yellow
      4: '#22d3ee', // 5G NSA - cyan
      5: '#3b82f6', // 5G SA - blue
    };
    return techColors[Math.round(v)] ?? null;
  }
  
  const stops = spec.stops;
  if (v <= stops[0].v) return stops[0].color;
  if (v >= stops[stops.length - 1].v) return stops[stops.length - 1].color;
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (v >= a.v && v <= b.v) {
      const t = (v - a.v) / (b.v - a.v || 1);
      const ca = hexToRgb(a.color);
      const cb = hexToRgb(b.color);
      const r = Math.round(ca[0] + (cb[0] - ca[0]) * t);
      const g = Math.round(ca[1] + (cb[1] - ca[1]) * t);
      const bl = Math.round(ca[2] + (cb[2] - ca[2]) * t);
      return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl.toString(16).padStart(2, '0')}`;
    }
  }
  return stops[stops.length - 1].color;
}

export function formatLayerValue(layer: CoverageLayer, v: number): string {
  switch (layer) {
    case '2g': case '3g': case '4g': case '5g-nsa': case '5g-sa': case 'rsrp': return `${v.toFixed(1)} dBm`;
    case 'rsrq': case 'sinr': return `${v.toFixed(1)} dB`;
    case 'interference': return `${v.toFixed(0)} dBm`;
    case 'dl': case 'ul': return v >= 1000 ? `${(v / 1000).toFixed(2)} Gbps` : `${v.toFixed(1)} Mbps`;
    case 'congestion': return `${(v * 100).toFixed(0)}%`;
    case 'all-tech': return `Tech: ${v === 1 ? '2G' : v === 2 ? '3G' : v === 3 ? '4G' : v === 4 ? '5G NSA' : v === 5 ? '5G SA' : 'none'}`;
  }
}
