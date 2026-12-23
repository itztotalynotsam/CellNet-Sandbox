// Global standardized cellular band database.
// Source of truth: 3GPP TS 45.005 (GSM), TS 25.101 (UTRA FDD), TS 36.101 (E-UTRA),
// TS 38.101-1 (NR FR1), TS 38.101-2 (NR FR2). Ranges are the standardized operating
// band edges in MHz. Channel bandwidth lists are a representative subset of the
// bandwidths each band supports in the specification tables (the full per-band
// bandwidth tables are large; the simulation only uses common values).
//
// IMPORTANT: a band definition is NOT a national spectrum license. Country licenses
// and auction pools live in src/data/countries.ts and src/sim/spectrum.ts.

import type { Band, Duplex, Fr, Tech } from '../sim/types';
export type { Band, Duplex, Fr, Tech };

const LTE_FULL = [1.4, 3, 5, 10, 15, 20];
const LTE_LOW = [1.4, 3, 5, 10];
const NR_FR1 = [5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100];
const NR_FR1_LOW = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50];
const NR_FR1_TDD = [10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100];
const NR_FR2 = [50, 100, 200, 400];

const bands: Band[] = [];

function add(b: Band) {
  bands.push(b);
}

// ---------------------------------------------------------------------------
// GSM / GPRS / EDGE - 3GPP TS 45.005, section 2
// ---------------------------------------------------------------------------
const GSM_REF = '3GPP TS 45.005 §2';
add({ id: 'GSM-850', tech: 'gsm', bandNumber: 850, name: 'GSM 850', duplex: 'FDD', ulLowMHz: 824, ulHighMHz: 849, dlLowMHz: 869, dlHighMHz: 894, channelBandwidthsMHz: [0.2], ref: GSM_REF, note: 'Americas' });
add({ id: 'GSM-900', tech: 'gsm', bandNumber: 900, name: 'E-GSM 900', duplex: 'FDD', ulLowMHz: 880, ulHighMHz: 915, dlLowMHz: 925, dlHighMHz: 960, channelBandwidthsMHz: [0.2], ref: GSM_REF, note: 'Extended GSM 900 (includes P-GSM 890–915 / 935–960)' });
add({ id: 'GSM-1800', tech: 'gsm', bandNumber: 1800, name: 'DCS 1800', duplex: 'FDD', ulLowMHz: 1710, ulHighMHz: 1785, dlLowMHz: 1805, dlHighMHz: 1880, channelBandwidthsMHz: [0.2], ref: GSM_REF });
add({ id: 'GSM-1900', tech: 'gsm', bandNumber: 1900, name: 'PCS 1900', duplex: 'FDD', ulLowMHz: 1850, ulHighMHz: 1910, dlLowMHz: 1930, dlHighMHz: 1990, channelBandwidthsMHz: [0.2], ref: GSM_REF, note: 'Americas' });
add({ id: 'GSM-450', tech: 'gsm', bandNumber: 450, name: 'GSM 450', duplex: 'FDD', ulLowMHz: 450.4, ulHighMHz: 457.6, dlLowMHz: 460.4, dlHighMHz: 467.6, channelBandwidthsMHz: [0.2], ref: GSM_REF });
add({ id: 'GSM-480', tech: 'gsm', bandNumber: 480, name: 'GSM 480', duplex: 'FDD', ulLowMHz: 478.8, ulHighMHz: 486, dlLowMHz: 488.8, dlHighMHz: 496, channelBandwidthsMHz: [0.2], ref: GSM_REF });

// ---------------------------------------------------------------------------
// UMTS / WCDMA / HSPA / HSPA+ - 3GPP TS 25.101, table 5.2
// ---------------------------------------------------------------------------
const UMTS_REF = '3GPP TS 25.101 table 5.2';
const umts: [number, number, number, number, number][] = [
  // band, ulLow, ulHigh, dlLow, dlHigh
  [1, 1920, 1980, 2110, 2170],
  [2, 1850, 1910, 1930, 1990],
  [3, 1710, 1785, 1805, 1880],
  [4, 1710, 1755, 2110, 2155],
  [5, 824, 849, 869, 894],
  [6, 830, 840, 875, 885],
  [7, 2500, 2570, 2620, 2690],
  [8, 880, 915, 925, 960],
  [9, 1749.9, 1784.9, 1844.9, 1879.9],
  [10, 1710, 1770, 2110, 2170],
  [11, 1427.9, 1447.9, 1475.9, 1495.9],
  [12, 699, 716, 729, 746],
  [13, 777, 787, 746, 756],
  [14, 788, 798, 760, 770],
  [19, 830, 845, 875, 890],
  [20, 832, 862, 791, 821],
  [21, 1447.9, 1462.9, 1495.9, 1510.9],
  [22, 3410, 3490, 3510, 3590],
  [25, 1850, 1915, 1930, 1995],
  [26, 814, 849, 859, 894],
];
for (const [n, ulL, ulH, dlL, dlH] of umts) {
  add({ id: `UMTS-B${n}`, tech: 'umts', bandNumber: n, name: `UMTS Band ${n} (${Math.round((dlL + dlH) / 2)} MHz)`, duplex: 'FDD', ulLowMHz: ulL, ulHighMHz: ulH, dlLowMHz: dlL, dlHighMHz: dlH, channelBandwidthsMHz: [5], ref: UMTS_REF });
}
add({ id: 'UMTS-B32', tech: 'umts', bandNumber: 32, name: 'UMTS Band 32 (1500 MHz SDL)', duplex: 'SDL', dlLowMHz: 1452, dlHighMHz: 1496, channelBandwidthsMHz: [5], ref: UMTS_REF, note: 'Downlink-only supplemental band' });

// ---------------------------------------------------------------------------
// LTE / LTE-A / LTE-A Pro - 3GPP TS 36.101, table 5.7.1-1
// ---------------------------------------------------------------------------
const LTE_REF = '3GPP TS 36.101 table 5.7.1-1';
const lteFdd: [number, number, number, number, number, number[]?][] = [
  [1, 1920, 1980, 2110, 2170],
  [2, 1850, 1910, 1930, 1990],
  [3, 1710, 1785, 1805, 1880],
  [4, 1710, 1755, 2110, 2155],
  [5, 824, 849, 869, 894, LTE_LOW],
  [6, 830, 840, 875, 885, LTE_LOW],
  [7, 2500, 2570, 2620, 2690],
  [8, 880, 915, 925, 960, LTE_LOW],
  [9, 1749.9, 1784.9, 1844.9, 1879.9],
  [10, 1710, 1770, 2110, 2170],
  [11, 1427.9, 1447.9, 1475.9, 1495.9],
  [12, 699, 716, 729, 746, LTE_LOW],
  [13, 777, 787, 746, 756, LTE_LOW],
  [14, 788, 798, 760, 770, LTE_LOW],
  [15, 1900, 1920, 2600, 2620],
  [16, 2010, 2025, 2585, 2600],
  [17, 704, 716, 734, 746, LTE_LOW],
  [18, 815, 830, 860, 875, LTE_LOW],
  [19, 830, 845, 875, 890, LTE_LOW],
  [20, 832, 862, 791, 821, LTE_LOW],
  [21, 1447.9, 1462.9, 1495.9, 1510.9],
  [22, 3410, 3490, 3510, 3590],
  [23, 2000, 2020, 2180, 2200],
  [24, 1626.5, 1660.5, 1525, 1559],
  [25, 1850, 1915, 1930, 1995],
  [26, 814, 849, 859, 894, LTE_LOW],
  [27, 807, 824, 852, 869, LTE_LOW],
  [28, 703, 748, 758, 803, [3, 5, 10, 15, 20]],
  [30, 2305, 2315, 2350, 2360],
  [31, 452.5, 457.5, 462.5, 467.5, [1.4, 3, 5]],
  [65, 1920, 2010, 2110, 2200],
  [66, 1710, 1780, 2110, 2200],
  [70, 1695, 1710, 1995, 2020],
  [71, 663, 698, 617, 652, LTE_LOW],
  [72, 451, 456, 461, 466, [1.4, 3, 5]],
  [73, 450, 455, 460, 465, [1.4, 3, 5]],
  [74, 1427, 1470, 1475, 1518],
  [85, 698, 716, 728, 746, LTE_LOW],
  [87, 410, 415, 420, 425, [1.4, 3, 5]],
  [88, 412, 417, 422, 427, [1.4, 3, 5]],
];
for (const [n, ulL, ulH, dlL, dlH, bw] of lteFdd) {
  add({ id: `LTE-B${n}`, tech: 'lte', bandNumber: n, name: `LTE Band ${n} (${Math.round((dlL + dlH) / 2)} MHz FDD)`, duplex: 'FDD', ulLowMHz: ulL, ulHighMHz: ulH, dlLowMHz: dlL, dlHighMHz: dlH, channelBandwidthsMHz: bw ?? LTE_FULL, ref: LTE_REF });
}
const lteSdl: [number, number, number][] = [
  [29, 717, 728],
  [32, 1452, 1496],
  [67, 1400, 1432],
  [75, 1432, 1517],
  [76, 1427, 1432],
];
for (const [n, dlL, dlH] of lteSdl) {
  add({ id: `LTE-B${n}`, tech: 'lte', bandNumber: n, name: `LTE Band ${n} (${dlL}–${dlH} MHz SDL)`, duplex: 'SDL', dlLowMHz: dlL, dlHighMHz: dlH, channelBandwidthsMHz: [5, 10, 15, 20], ref: LTE_REF, note: 'Supplemental downlink only; needs a paired primary carrier' });
}
const lteTdd: [number, number, number, number[]?][] = [
  [33, 1900, 1920],
  [34, 2010, 2025],
  [35, 1850, 1910],
  [36, 1930, 1990],
  [37, 1910, 1930],
  [38, 2570, 2620],
  [39, 1880, 1920],
  [40, 2300, 2400],
  [41, 2496, 2690],
  [42, 3400, 3600],
  [43, 3600, 3800],
  [44, 703, 803],
  [45, 1447, 1467],
  [46, 5150, 5925, [10, 20]],
  [47, 5855, 5925, [10, 20]],
  [48, 3550, 3700],
];
for (const [n, low, high, bw] of lteTdd) {
  add({ id: `LTE-B${n}`, tech: 'lte', bandNumber: n, name: `LTE Band ${n} (${low}–${high} MHz TDD)`, duplex: 'TDD', dlLowMHz: low, dlHighMHz: high, channelBandwidthsMHz: bw ?? [5, 10, 15, 20], ref: LTE_REF });
}

// ---------------------------------------------------------------------------
// 5G NR - 3GPP TS 38.101-1 (FR1) and TS 38.101-2 (FR2), table 5.2-1 / 5.2-2
// ---------------------------------------------------------------------------
const NR1_REF = '3GPP TS 38.101-1 table 5.2-1';
const NR2_REF = '3GPP TS 38.101-2 table 5.2-2';
interface NrDef { n: number; duplex: Duplex; ul?: [number, number]; dl?: [number, number]; bw?: number[]; fr?: Fr; note?: string; ref?: string }
const nrDefs: NrDef[] = [
  { n: 1, duplex: 'FDD', ul: [1920, 1980], dl: [2110, 2170] },
  { n: 2, duplex: 'FDD', ul: [1850, 1910], dl: [1930, 1990] },
  { n: 3, duplex: 'FDD', ul: [1710, 1785], dl: [1805, 1880] },
  { n: 5, duplex: 'FDD', ul: [824, 849], dl: [869, 894], bw: NR_FR1_LOW },
  { n: 7, duplex: 'FDD', ul: [2500, 2570], dl: [2620, 2690] },
  { n: 8, duplex: 'FDD', ul: [880, 915], dl: [925, 960], bw: NR_FR1_LOW },
  { n: 12, duplex: 'FDD', ul: [699, 716], dl: [729, 746], bw: NR_FR1_LOW },
  { n: 13, duplex: 'FDD', ul: [777, 787], dl: [746, 756], bw: NR_FR1_LOW },
  { n: 14, duplex: 'FDD', ul: [788, 798], dl: [760, 770], bw: NR_FR1_LOW },
  { n: 18, duplex: 'FDD', ul: [815, 830], dl: [860, 875], bw: NR_FR1_LOW },
  { n: 20, duplex: 'FDD', ul: [832, 862], dl: [791, 821], bw: NR_FR1_LOW },
  { n: 24, duplex: 'FDD', ul: [1626.5, 1660.5], dl: [1525, 1559] },
  { n: 25, duplex: 'FDD', ul: [1850, 1915], dl: [1930, 1995] },
  { n: 26, duplex: 'FDD', ul: [814, 849], dl: [859, 894], bw: NR_FR1_LOW },
  { n: 28, duplex: 'FDD', ul: [703, 748], dl: [758, 803], bw: NR_FR1_LOW },
  { n: 29, duplex: 'SDL', dl: [717, 728], bw: NR_FR1_LOW, note: 'Supplemental downlink only' },
  { n: 30, duplex: 'FDD', ul: [2305, 2315], dl: [2350, 2360] },
  { n: 34, duplex: 'TDD', dl: [2010, 2025], bw: NR_FR1_TDD },
  { n: 38, duplex: 'TDD', dl: [2570, 2620], bw: NR_FR1_TDD },
  { n: 39, duplex: 'TDD', dl: [1880, 1920], bw: NR_FR1_TDD },
  { n: 40, duplex: 'TDD', dl: [2300, 2400], bw: NR_FR1_TDD },
  { n: 41, duplex: 'TDD', dl: [2496, 2690], bw: NR_FR1_TDD },
  { n: 46, duplex: 'TDD', dl: [5150, 5925], bw: [10, 20, 40, 60, 80, 100] },
  { n: 48, duplex: 'TDD', dl: [3550, 3700], bw: NR_FR1_TDD },
  { n: 50, duplex: 'TDD', dl: [1432, 1517], bw: NR_FR1_TDD },
  { n: 51, duplex: 'TDD', dl: [1427, 1432], bw: [5, 10, 15, 20] },
  { n: 53, duplex: 'TDD', dl: [2483.5, 2495], bw: [5, 10, 15, 20, 30, 40] },
  { n: 65, duplex: 'FDD', ul: [1920, 2010], dl: [2110, 2200] },
  { n: 66, duplex: 'FDD', ul: [1710, 1780], dl: [2110, 2200] },
  { n: 67, duplex: 'SDL', dl: [1400, 1432], bw: NR_FR1, note: 'Supplemental downlink only' },
  { n: 70, duplex: 'FDD', ul: [1695, 1710], dl: [1995, 2020] },
  { n: 71, duplex: 'FDD', ul: [663, 698], dl: [617, 652], bw: NR_FR1_LOW },
  { n: 74, duplex: 'FDD', ul: [1427, 1470], dl: [1475, 1518] },
  { n: 75, duplex: 'SDL', dl: [1432, 1517], bw: NR_FR1, note: 'Supplemental downlink only' },
  { n: 76, duplex: 'SDL', dl: [1427, 1432], bw: NR_FR1, note: 'Supplemental downlink only' },
  { n: 77, duplex: 'TDD', dl: [3300, 4200], bw: NR_FR1_TDD },
  { n: 78, duplex: 'TDD', dl: [3300, 3800], bw: NR_FR1_TDD },
  { n: 79, duplex: 'TDD', dl: [4400, 5000], bw: NR_FR1_TDD },
  { n: 80, duplex: 'SUL', ul: [1710, 1785], bw: NR_FR1, note: 'Supplemental uplink only' },
  { n: 81, duplex: 'SUL', ul: [880, 915], bw: NR_FR1_LOW, note: 'Supplemental uplink only' },
  { n: 82, duplex: 'SUL', ul: [832, 862], bw: NR_FR1_LOW, note: 'Supplemental uplink only' },
  { n: 83, duplex: 'SUL', ul: [703, 748], bw: NR_FR1_LOW, note: 'Supplemental uplink only' },
  { n: 84, duplex: 'SUL', ul: [1920, 1980], bw: NR_FR1, note: 'Supplemental uplink only' },
  { n: 86, duplex: 'SUL', ul: [1710, 1780], bw: NR_FR1, note: 'Supplemental uplink only' },
  { n: 89, duplex: 'SUL', ul: [824, 849], bw: NR_FR1_LOW, note: 'Supplemental uplink only' },
  { n: 90, duplex: 'TDD', dl: [2496, 2690], bw: NR_FR1_TDD },
  { n: 91, duplex: 'FDD', ul: [832, 862], dl: [1427, 1432], bw: NR_FR1_LOW },
  { n: 92, duplex: 'FDD', ul: [832, 862], dl: [1432, 1517], bw: NR_FR1_LOW },
  { n: 93, duplex: 'FDD', ul: [880, 915], dl: [1427, 1432], bw: NR_FR1_LOW },
  { n: 94, duplex: 'FDD', ul: [880, 915], dl: [1432, 1517], bw: NR_FR1_LOW },
  { n: 95, duplex: 'SUL', ul: [2010, 2025], bw: NR_FR1_TDD, note: 'Supplemental uplink only' },
  { n: 96, duplex: 'TDD', dl: [5925, 7125], bw: [20, 40, 60, 80, 100] },
  { n: 97, duplex: 'SUL', ul: [2300, 2400], bw: NR_FR1_TDD, note: 'Supplemental uplink only' },
  { n: 98, duplex: 'SUL', ul: [1880, 1920], bw: NR_FR1_TDD, note: 'Supplemental uplink only' },
  { n: 100, duplex: 'FDD', ul: [874.4, 880], dl: [919.4, 925], bw: NR_FR1_LOW },
  { n: 101, duplex: 'TDD', dl: [1900, 1920], bw: NR_FR1_TDD },
  { n: 102, duplex: 'TDD', dl: [5925, 6425], bw: [20, 40, 60, 80, 100] },
  { n: 104, duplex: 'TDD', dl: [6425, 7125], bw: [20, 40, 60, 80, 100] },
  { n: 257, duplex: 'TDD', dl: [26500, 29500], bw: NR_FR2, fr: 'FR2', ref: NR2_REF },
  { n: 258, duplex: 'TDD', dl: [24250, 27500], bw: NR_FR2, fr: 'FR2', ref: NR2_REF },
  { n: 259, duplex: 'TDD', dl: [39500, 43500], bw: NR_FR2, fr: 'FR2', ref: NR2_REF },
  { n: 260, duplex: 'TDD', dl: [37000, 40000], bw: NR_FR2, fr: 'FR2', ref: NR2_REF },
  { n: 261, duplex: 'TDD', dl: [27500, 28350], bw: NR_FR2, fr: 'FR2', ref: NR2_REF },
  { n: 262, duplex: 'TDD', dl: [47200, 48200], bw: NR_FR2, fr: 'FR2', ref: NR2_REF },
  { n: 263, duplex: 'TDD', dl: [57000, 71000], bw: [100, 400], fr: 'FR2', ref: NR2_REF },
];
for (const d of nrDefs) {
  const mhz = d.dl ? Math.round((d.dl[0] + d.dl[1]) / 2) : d.ul ? Math.round((d.ul[0] + d.ul[1]) / 2) : 0;
  add({
    id: `NR-n${d.n}`,
    tech: 'nr',
    bandNumber: d.n,
    name: `5G NR n${d.n} (${mhz} MHz ${d.duplex})`,
    duplex: d.duplex,
    ulLowMHz: d.ul?.[0],
    ulHighMHz: d.ul?.[1],
    dlLowMHz: d.dl?.[0],
    dlHighMHz: d.dl?.[1],
    channelBandwidthsMHz: d.bw ?? (d.fr === 'FR2' ? NR_FR2 : NR_FR1),
    fr: d.fr ?? 'FR1',
    ref: d.ref ?? NR1_REF,
    note: d.note,
  });
}

// ---------------------------------------------------------------------------
// Simulation-only exotic bands (NOT 3GPP). Used only by non-standard frontier
// auctions. These frequencies belong to other services (VHF, microwave links,
// radar, sub-THz research) and are deliberately unrealistic for mobile use.
// ---------------------------------------------------------------------------
const SIM_REF = 'Simulation band (not 3GPP) — sandbox only';
const simBands: Band[] = [
  { id: 'SIM-V150', tech: 'lte', bandNumber: 500, name: 'Simulated 150 MHz VHF band (138–174 MHz)', duplex: 'TDD', dlLowMHz: 138, dlHighMHz: 174, channelBandwidthsMHz: [1.4, 3, 5], fr: 'FR1', ref: SIM_REF, note: 'VHF public-safety/broadcast range, not a cellular band: extreme range, tiny capacity.' },
  { id: 'SIM-X10G', tech: 'nr', bandNumber: 501, name: 'Simulated 10 GHz X-band (8.5–10.5 GHz)', duplex: 'TDD', dlLowMHz: 8500, dlHighMHz: 10500, channelBandwidthsMHz: [50, 100, 200, 400], ref: SIM_REF, note: 'X-band radar and satellite range: very short range, high capacity.' },
  { id: 'SIM-K23G', tech: 'nr', bandNumber: 502, name: 'Simulated 23 GHz K-band (22–24 GHz)', duplex: 'TDD', dlLowMHz: 22000, dlHighMHz: 24000, channelBandwidthsMHz: [50, 100, 200, 400], ref: SIM_REF, note: 'K-band microwave link range: short range, needs near line of sight.' },
  { id: 'SIM-KA32G', tech: 'nr', bandNumber: 503, name: 'Simulated 32 GHz Ka-band (31.8–33.4 GHz)', duplex: 'TDD', dlLowMHz: 31800, dlHighMHz: 33400, channelBandwidthsMHz: [50, 100, 200, 400], ref: SIM_REF, note: 'Ka-band satellite/microwave range: short range, blocked by rain and buildings.' },
  { id: 'SIM-W77G', tech: 'nr', bandNumber: 504, name: 'Simulated 77 GHz radar band (76–81 GHz)', duplex: 'TDD', dlLowMHz: 76000, dlHighMHz: 81000, channelBandwidthsMHz: [100, 400], ref: SIM_REF, note: 'Automotive radar band, not allocated to mobile networks: metre-scale range.' },
  { id: 'SIM-D140G', tech: 'nr', bandNumber: 505, name: 'Simulated 140 GHz D-band (110–170 GHz)', duplex: 'TDD', dlLowMHz: 110000, dlHighMHz: 170000, channelBandwidthsMHz: [100, 400], ref: SIM_REF, note: 'D-band sub-THz research band: extreme free-space loss, very short links.' },
  { id: 'SIM-T300G', tech: 'nr', bandNumber: 506, name: 'Simulated 300 GHz sub-THz (252–325 GHz)', duplex: 'TDD', dlLowMHz: 252000, dlHighMHz: 325000, channelBandwidthsMHz: [100, 400], ref: SIM_REF, note: 'Sub-THz research range: absorbed by air and water; only a few hundred metres in theory.' },
];
for (const b of simBands) bands.push(b);

export const BAND_DB: Band[] = bands;
export const SIMULATED_BAND_COUNT = simBands.length;
export const BANDS_BY_ID: Record<string, Band> = Object.fromEntries(bands.map((b) => [b.id, b]));

export function getBand(id: string): Band | undefined {
  return BANDS_BY_ID[id];
}

export function bandsForTech(tech: Tech): Band[] {
  return bands.filter((b) => b.tech === tech);
}

/** Downlink centre frequency for a channel of given bandwidth placed at the low edge of the band. */
export function defaultCenterFreq(band: Band, bandwidthMHz: number): { dl: number; ul: number } {
  const guard = 0.2;
  if (band.tech === 'gsm') {
    const dl = (band.dlLowMHz ?? 0) + 0.2 + bandwidthMHz / 2;
    const ul = (band.ulLowMHz ?? 0) + 0.2 + bandwidthMHz / 2;
    return { dl, ul };
  }
  if (band.duplex === 'FDD') {
    const bw = Math.min(bandwidthMHz, (band.dlHighMHz ?? bandwidthMHz) - (band.dlLowMHz ?? 0));
    const dl = (band.dlLowMHz ?? 0) + guard + bw / 2;
    const ul = (band.ulLowMHz ?? 0) + guard + bw / 2;
    return { dl, ul };
  }
  if (band.duplex === 'SDL') {
    const dl = (band.dlLowMHz ?? 0) + guard + bandwidthMHz / 2;
    return { dl, ul: dl };
  }
  if (band.duplex === 'SUL') {
    const ul = (band.ulLowMHz ?? 0) + guard + bandwidthMHz / 2;
    return { dl: ul, ul };
  }
  // TDD: shared range
  const c = (band.dlLowMHz ?? 0) + guard + bandwidthMHz / 2;
  return { dl: c, ul: c };
}

/** True when the band can carry a standalone primary carrier (not SDL/SUL only). */
export function isPrimaryCapable(band: Band): boolean {
  return band.duplex !== 'SDL' && band.duplex !== 'SUL';
}

export const TECH_LABEL: Record<Tech, string> = {
  gsm: '2G GSM/GPRS/EDGE',
  umts: '3G UMTS/HSPA+',
  lte: '4G LTE/LTE-A Pro',
  nr: '5G NR',
};
