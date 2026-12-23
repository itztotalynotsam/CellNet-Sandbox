// Marketing names for network technologies (cosmetic branding chosen by the player).

import type { CellTech, MarketingNames, TechMarketingKey, WorldState } from './types';

export const TECH_NAME_OPTIONS: Record<TechMarketingKey, string[]> = {
  umts: ['3G', '3G+', 'HSPA+', '3.9G', 'Mobile Internet'],
  lte: ['4G', '4G LTE', 'LTE', '4.5G', '4G+', 'LTE Advanced'],
  nrNsa: ['5G', '5G+', '5G NSA', '5G Ultra', '5G Nationwide'],
  nrSa: ['5G', '5G+', '5G SA', '5G Ultra', '5G Standalone', '5G Extreme'],
};

export const TECH_MARKETING_META: { key: TechMarketingKey; label: string; description: string }[] = [
  { key: 'umts', label: '3G (UMTS/HSPA)', description: 'Shown wherever your 3G network is named.' },
  { key: 'lte', label: '4G (LTE)', description: 'The marketing name for your LTE network, e.g. "4G LTE" or "4.5G".' },
  { key: 'nrNsa', label: '5G NSA', description: 'Name for 5G non-standalone (NR on an LTE anchor).' },
  { key: 'nrSa', label: '5G SA', description: 'Name for 5G standalone, e.g. "5G+" or "5G Ultra".' },
];

export function defaultMarketingNames(): MarketingNames {
  return { umts: '3G', lte: '4G', nrNsa: '5G', nrSa: '5G' };
}

/** Validate and default the player's marketing names (also used for old saves). */
export function ensureMarketing(world: WorldState): MarketingNames {
  const d = defaultMarketingNames();
  const raw = (world.marketing && typeof world.marketing === 'object' ? world.marketing : {}) as Partial<MarketingNames>;
  const pick = (key: TechMarketingKey, fallback: string): string => {
    const v = typeof raw[key] === 'string' ? raw[key]!.trim() : '';
    return v.length > 0 && v.length <= 24 ? v : fallback;
  };
  world.marketing = {
    umts: pick('umts', d.umts),
    lte: pick('lte', d.lte),
    nrNsa: pick('nrNsa', d.nrNsa),
    nrSa: pick('nrSa', d.nrSa),
  };
  return world.marketing;
}

/** Marketing label for one cell technology. */
export function techMarketingName(world: WorldState, tech: CellTech, nrMode?: 'nsa' | 'sa'): string {
  const names = world.marketing ?? defaultMarketingNames();
  if (tech === 'gsm') return '2G';
  if (tech === 'umts') return names.umts || '3G';
  if (tech === 'lte') return names.lte || '4G';
  return (nrMode === 'sa' ? names.nrSa : names.nrNsa) || '5G';
}

/** Label for a coverage-grid tech key such as 'nr-nsa' or 'nr-sa'. */
export function techKeyMarketingName(world: WorldState, key: 'gsm' | 'umts' | 'lte' | 'nr-nsa' | 'nr-sa'): string {
  if (key === 'nr-nsa') return techMarketingName(world, 'nr', 'nsa');
  if (key === 'nr-sa') return techMarketingName(world, 'nr', 'sa');
  return techMarketingName(world, key);
}
