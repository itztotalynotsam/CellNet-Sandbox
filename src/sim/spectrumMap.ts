// Spectrum ownership map layer data: one bubble per operator that holds active
// licenses. Bubble radius encodes total held bandwidth (MHz). Bubbles are anchored
// at the operator's headquarters; operators sharing the same HQ (e.g. reference
// incumbents all based in the capital, or a player HQ at the capital) are fanned
// out in a deterministic ring so they do not hide each other. Display only —
// licenses themselves remain in world.licenses.

import type { WorldState } from './types';

export interface SpectrumBubble {
  operatorId: string;
  shortName: string;
  color: string;
  /** Anchor on the map (HQ or fanned-out ring position around a shared HQ). */
  lat: number;
  lng: number;
  /** True HQ coordinates (used when the bubble is clicked to inspect the operator). */
  hqLat: number;
  hqLng: number;
  mhz: number;
  experimentalMHz: number;
  label: string;
  bands: { bandId: string; mhz: number }[];
}

export function spectrumBubbles(world: WorldState): SpectrumBubble[] {
  const holdings = new Map<string, { mhz: number; experimental: number; bands: Map<string, number> }>();
  for (const l of world.licenses) {
    if (!l.operatorId) continue;
    if (l.expiresAt !== null && l.expiresAt <= world.date) continue; // expired licenses do not count
    if (!(l.bandwidthMHz > 0)) continue;
    let h = holdings.get(l.operatorId);
    if (!h) {
      h = { mhz: 0, experimental: 0, bands: new Map() };
      holdings.set(l.operatorId, h);
    }
    h.mhz += l.bandwidthMHz;
    if (l.experimental) h.experimental += l.bandwidthMHz;
    h.bands.set(l.bandId, (h.bands.get(l.bandId) ?? 0) + l.bandwidthMHz);
  }

  const ops = world.operators.filter((o) => {
    const h = holdings.get(o.id);
    return !!h && h.mhz > 0 && isFinite(o.hq.lat) && isFinite(o.hq.lng);
  });

  // Group operators with (nearly) the same HQ so their bubbles can be fanned out.
  const groups = new Map<string, typeof ops>();
  for (const o of ops) {
    const key = `${o.hq.lat.toFixed(2)},${o.hq.lng.toFixed(2)}`;
    const g = groups.get(key);
    if (g) g.push(o);
    else groups.set(key, [o]);
  }

  const out: SpectrumBubble[] = [];
  for (const group of groups.values()) {
    const cLat = group.reduce((s, o) => s + o.hq.lat, 0) / group.length;
    const cLng = group.reduce((s, o) => s + o.hq.lng, 0) / group.length;
    const radiusDeg = group.length <= 1 ? 0 : 0.018 + 0.003 * Math.min(group.length, 8);
    const lngScale = 1 / Math.max(0.25, Math.cos((cLat * Math.PI) / 180));
    group.forEach((o, i) => {
      const h = holdings.get(o.id)!;
      const angle = -Math.PI / 2 + (2 * Math.PI * i) / group.length;
      const lat = group.length <= 1 ? o.hq.lat : cLat + radiusDeg * Math.sin(angle);
      const lng = group.length <= 1 ? o.hq.lng : cLng + radiusDeg * Math.cos(angle) * lngScale;
      const bands = Array.from(h.bands.entries())
        .map(([bandId, mhz]) => ({ bandId, mhz }))
        .sort((a, b) => b.mhz - a.mhz);
      out.push({
        operatorId: o.id,
        shortName: o.shortName,
        color: o.color,
        lat,
        lng,
        hqLat: o.hq.lat,
        hqLng: o.hq.lng,
        mhz: Math.round(h.mhz * 10) / 10,
        experimentalMHz: Math.round(h.experimental * 10) / 10,
        label: `${o.shortName} · ${Math.round(h.mhz)} MHz`,
        bands,
      });
    });
  }
  // Largest holders last so their bubbles/labels draw on top.
  out.sort((a, b) => a.mhz - b.mhz || a.shortName.localeCompare(b.shortName));
  return out;
}
