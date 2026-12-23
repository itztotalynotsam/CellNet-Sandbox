// Frontier / non-standard spectrum bands for sandbox auctions.
//
// Real regulators sometimes offer unusual bands that are not part of the normal
// national mobile band plan (for example 410/450 MHz, 600 MHz, L-band satellite,
// unlicensed 5/6 GHz, upper 6 GHz, mmWave 26/28/37/40/47 GHz, 60 GHz). Reserves here
// are indicative simulation values derived from public auction information (Ofcom,
// FCC, OFCA Hong Kong, PTS Sweden, TRAI India); they are NOT legal allocation records.
// A second group of lots uses deliberately unrealistic frequencies (VHF, 10/23/32 GHz
// microwave links, 77 GHz radar, 140 GHz and 300 GHz sub-THz). Prices scale from the
// country's own spectrum pool so every market stays comparable.

export type FrontierCategory = 'low' | 'lband' | 'mid' | 'mmwave' | 'subthz';

export interface FrontierBandDef {
  id: string;
  bandId: string;          // band id in data/bands.ts
  tech: 'lte' | 'nr';
  category: FrontierCategory;
  bandwidthMHz: number;    // lot size
  /** Reserve price multiplier relative to the country's reference price per MHz. */
  priceMult: number;
  note: string;
}

export const FRONTIER_BANDS: FrontierBandDef[] = [
  {
    id: 'fr-450', bandId: 'LTE-B31', tech: 'lte', category: 'low', bandwidthMHz: 5, priceMult: 0.9,
    note: '450 MHz rural/utility band: very long range, tiny bandwidth, limited device support.',
  },
  {
    id: 'fr-600', bandId: 'NR-n71', tech: 'nr', category: 'low', bandwidthMHz: 10, priceMult: 1.1,
    note: '600 MHz low-band (n71): Americas band plan; unusual outside North America. Good coverage, small ecosystem.',
  },
  {
    id: 'fr-lband', bandId: 'LTE-B74', tech: 'lte', category: 'lband', bandwidthMHz: 20, priceMult: 0.35,
    note: '1.4 GHz L-band paired (LTE Band 74): unusual outside a few markets; usable as a normal primary carrier.',
  },
  {
    id: 'fr-45', bandId: 'NR-n79', tech: 'nr', category: 'mid', bandwidthMHz: 40, priceMult: 0.6,
    note: '4.4–5.0 GHz mid-band (n79): used in a few Asian markets; unconventional elsewhere.',
  },
  {
    id: 'fr-6ghz', bandId: 'NR-n104', tech: 'nr', category: 'mid', bandwidthMHz: 100, priceMult: 0.7,
    note: 'Upper 6 GHz (6.425–7.125 GHz): emerging wide-channel mid-band; shared interest with Wi-Fi and satellites.',
  },
  {
    id: 'fr-26', bandId: 'NR-n258', tech: 'nr', category: 'mmwave', bandwidthMHz: 100, priceMult: 0.12,
    note: '26 GHz mmWave: very high capacity, very short range, dense sites needed.',
  },
  {
    id: 'fr-28', bandId: 'NR-n261', tech: 'nr', category: 'mmwave', bandwidthMHz: 100, priceMult: 0.1,
    note: '28 GHz mmWave: hotspot and FWA capacity; poor indoor penetration.',
  },
  {
    id: 'fr-39', bandId: 'NR-n260', tech: 'nr', category: 'mmwave', bandwidthMHz: 100, priceMult: 0.06,
    note: '37–40 GHz mmWave: dense urban capacity; commercially less established.',
  },
  {
    id: 'fr-47', bandId: 'NR-n262', tech: 'nr', category: 'mmwave', bandwidthMHz: 100, priceMult: 0.04,
    note: '47 GHz mmWave: experimental high-capacity band; very short links.',
  },
  {
    id: 'fr-60', bandId: 'NR-n263', tech: 'nr', category: 'subthz', bandwidthMHz: 400, priceMult: 0.01,
    note: '60 GHz (57–71 GHz): unlicensed in most countries; extreme bandwidth, near line-of-sight only.',
  },
  {
    id: 'fr-410', bandId: 'LTE-B87', tech: 'lte', category: 'low', bandwidthMHz: 5, priceMult: 0.7,
    note: '410 MHz band (LTE Band 87): utility/public-safety range, very long range, tiny channel.',
  },
  {
    id: 'fr-v150', bandId: 'SIM-V150', tech: 'lte', category: 'low', bandwidthMHz: 5, priceMult: 0.08,
    note: 'Simulated 150 MHz VHF band: not a cellular band. Huge range, tiny capacity, very few devices.',
  },
  {
    id: 'fr-sat15', bandId: 'LTE-B24', tech: 'lte', category: 'lband', bandwidthMHz: 20, priceMult: 0.3,
    note: '1.5 GHz L-band satellite/ancillary terrestrial band (LTE Band 24): usually satellite, not mobile.',
  },
  {
    id: 'fr-n24', bandId: 'NR-n24', tech: 'nr', category: 'lband', bandwidthMHz: 20, priceMult: 0.25,
    note: 'NR Band n24 (1.5 GHz L-band satellite band): unusual for public mobile networks.',
  },
  {
    id: 'fr-5unlic', bandId: 'LTE-B46', tech: 'lte', category: 'mid', bandwidthMHz: 20, priceMult: 0.2,
    note: '5 GHz unlicensed band (LTE Band 46 / LAA): shared with Wi-Fi; unusual as a licensed mobile band.',
  },
  {
    id: 'fr-6unlic', bandId: 'NR-n96', tech: 'nr', category: 'mid', bandwidthMHz: 100, priceMult: 0.4,
    note: '6 GHz unlicensed NR-U (n96, 5925–7125 MHz): shared with Wi-Fi 6E/7 in most countries.',
  },
  {
    id: 'fr-26b', bandId: 'NR-n257', tech: 'nr', category: 'mmwave', bandwidthMHz: 100, priceMult: 0.11,
    note: '26.5–29.5 GHz mmWave (n257): another 26 GHz block; very short range.',
  },
  {
    id: 'fr-40', bandId: 'NR-n259', tech: 'nr', category: 'mmwave', bandwidthMHz: 100, priceMult: 0.05,
    note: '40 GHz Q-band mmWave (n259, 39.5–43.5 GHz): experimental, very short range.',
  },
  {
    id: 'fr-x10g', bandId: 'SIM-X10G', tech: 'nr', category: 'mmwave', bandwidthMHz: 100, priceMult: 0.03,
    note: 'Simulated 10 GHz X-band: radar and satellite frequency, not mobile spectrum. Short range, high capacity.',
  },
  {
    id: 'fr-k23g', bandId: 'SIM-K23G', tech: 'nr', category: 'mmwave', bandwidthMHz: 100, priceMult: 0.02,
    note: 'Simulated 23 GHz K-band: microwave link frequency, not mobile spectrum. Near line-of-sight only.',
  },
  {
    id: 'fr-ka32g', bandId: 'SIM-KA32G', tech: 'nr', category: 'mmwave', bandwidthMHz: 100, priceMult: 0.015,
    note: 'Simulated 32 GHz Ka-band: satellite/microwave link range, not mobile spectrum. Very short range.',
  },
  {
    id: 'fr-w77g', bandId: 'SIM-W77G', tech: 'nr', category: 'subthz', bandwidthMHz: 100, priceMult: 0.008,
    note: 'Simulated 77 GHz automotive radar band: not allocated to mobile networks at all. Metre-scale range.',
  },
  {
    id: 'fr-d140g', bandId: 'SIM-D140G', tech: 'nr', category: 'subthz', bandwidthMHz: 400, priceMult: 0.003,
    note: 'Simulated 140 GHz D-band: sub-THz research range. Extreme loss, only very short links work.',
  },
  {
    id: 'fr-t300g', bandId: 'SIM-T300G', tech: 'nr', category: 'subthz', bandwidthMHz: 400, priceMult: 0.001,
    note: 'Simulated 300 GHz sub-THz: absorbed by air and water in reality. Highest capacity, shortest range of all.',
  },
];

export const FRONTIER_CATEGORY_LABEL: Record<FrontierCategory, string> = {
  low: 'Low-band frontier',
  lband: 'L-band frontier',
  mid: 'Mid-band frontier',
  mmwave: 'mmWave / microwave',
  subthz: '60 GHz+ / sub-THz',
};

export function getFrontierBand(id: string): FrontierBandDef | undefined {
  return FRONTIER_BANDS.find((f) => f.id === id);
}
