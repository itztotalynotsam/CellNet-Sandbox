// Country reference data: geography (city population centres), reference operators and
// indicative spectrum auction pools.
//
// The city coordinates are real WGS84 coordinates. Populations are approximate city
// populations used to weight demand and population coverage.
//
// The spectrum pool and incumbent license data are INDICATIVE simulation reference data
// gathered from publicly known auction outcomes and regulator publications. They are
// simplified, may be incomplete, and are NOT legal spectrum records. A real deployment
// study must use the current official assignment database of the national regulator
// (listed per country below). Each pool entry records its source and "as of" date.

import type { CountryDef, City, ReferenceOperatorDef, PoolDef } from '../sim/types';

const c = (name: string, lat: number, lng: number, population: number): City => ({ name, lat, lng, population });

// =============================================================================
// CITY DATA
// =============================================================================

const AL_CITIES: City[] = [
  c('Tirana', 41.3275, 19.8189, 500000),
  c('Durrës', 41.3231, 19.4414, 122000),
  c('Vlorë', 40.4661, 19.4914, 104000),
  c('Elbasan', 41.1125, 20.0822, 100000),
];

const AD_CITIES: City[] = [
  c('Andorra la Vella', 42.5063, 1.5218, 22000),
  c('Escaldes-Engordany', 42.5086, 1.5342, 14000),
];

const AT_CITIES: City[] = [
  c('Wien', 48.2082, 16.3738, 1930000),
  c('Graz', 47.0707, 15.4395, 295000),
  c('Linz', 48.3069, 14.2858, 210000),
  c('Salzburg', 47.8095, 13.055, 155000),
  c('Innsbruck', 47.2692, 11.4041, 132000),
  c('Klagenfurt', 46.6247, 14.305, 102000),
  c('Villach', 46.6103, 13.8558, 63000),
  c('Wels', 48.1575, 14.0247, 62000),
  c('St. Pölten', 48.2048, 15.6259, 56000),
  c('Dornbirn', 47.4125, 9.7414, 50000),
];

const BA_CITIES: City[] = [
  c('Sarajevo', 43.8563, 18.4131, 275000),
  c('Banja Luka', 44.7756, 17.1899, 185000),
  c('Tuzla', 44.5389, 18.6781, 110000),
  c('Zenica', 44.2042, 17.9083, 115000),
];

const BE_CITIES: City[] = [
  c('Brussels', 50.8503, 4.3517, 1200000),
  c('Antwerp', 51.2194, 4.4025, 530000),
  c('Ghent', 51.0543, 3.7174, 265000),
  c('Charleroi', 50.4108, 4.4446, 200000),
  c('Liège', 50.6326, 5.5797, 195000),
  c('Bruges', 51.2093, 3.2247, 118000),
];

const BG_CITIES: City[] = [
  c('Sofia', 42.6977, 23.3219, 1240000),
  c('Plovdiv', 42.1354, 24.7453, 345000),
  c('Varna', 43.2141, 27.9147, 335000),
  c('Burgas', 42.5048, 27.4626, 200000),
  c('Ruse', 43.8502, 25.9523, 150000),
  c('Stara Zagora', 42.4269, 25.6296, 136000),
];

const BY_CITIES: City[] = [
  c('Minsk', 53.9045, 27.5615, 1990000),
  c('Gomel', 52.4345, 30.9754, 530000),
  c('Mogilev', 53.9022, 30.3423, 360000),
  c('Vitebsk', 55.1904, 30.2049, 360000),
  c('Grodno', 53.6699, 23.8327, 370000),
  c('Brest', 52.0976, 23.7341, 340000),
];

const CH_CITIES: City[] = [
  c('Zürich', 47.3769, 8.5417, 420000),
  c('Geneva', 46.2044, 6.1432, 200000),
  c('Basel', 47.5596, 7.5886, 170000),
  c('Lausanne', 46.5197, 6.6323, 140000),
  c('Bern', 46.9481, 7.4474, 133000),
  c('Winterthur', 47.4924, 8.7272, 110000),
];

const CY_CITIES: City[] = [
  c('Nicosia', 35.1856, 33.3823, 200000),
  c('Limassol', 34.6786, 33.0413, 180000),
  c('Larnaca', 34.9134, 33.6259, 50000),
  c('Paphos', 34.7716, 32.4287, 35000),
];

const CZ_CITIES: City[] = [
  c('Praha', 50.0755, 14.4378, 1380000),
  c('Brno', 49.1951, 16.6068, 382000),
  c('Ostrava', 49.8209, 18.2625, 283000),
  c('Plzeň', 49.7384, 13.3736, 175000),
  c('Liberec', 50.7663, 15.0543, 104000),
  c('Olomouc', 49.5938, 17.2509, 100000),
  c('České Budějovice', 48.9745, 14.4743, 94000),
  c('Hradec Králové', 50.2092, 15.8328, 93000),
  c('Ústí nad Labem', 50.6607, 14.0323, 92000),
  c('Pardubice', 50.0343, 15.7812, 91000),
  c('Zlín', 49.2297, 17.6665, 74000),
  c('Karlovy Vary', 50.2306, 12.8717, 48000),
];

const DE_CITIES: City[] = [
  c('Berlin', 52.52, 13.405, 3755000),
  c('Hamburg', 53.5511, 9.9937, 1850000),
  c('München', 48.1351, 11.582, 1485000),
  c('Köln', 50.9375, 6.9603, 1085000),
  c('Frankfurt am Main', 50.1109, 8.6821, 760000),
  c('Stuttgart', 48.7758, 9.1829, 630000),
  c('Düsseldorf', 51.2277, 6.7735, 620000),
  c('Leipzig', 51.3397, 12.3731, 600000),
  c('Dortmund', 51.5136, 7.4653, 590000),
  c('Dresden', 51.0504, 13.7373, 560000),
  c('Hannover', 52.3759, 9.732, 540000),
  c('Nürnberg', 49.4521, 11.0767, 520000),
  c('Duisburg', 51.4344, 6.7623, 495000),
  c('Bochum', 51.4818, 7.2162, 365000),
  c('Wuppertal', 51.2562, 7.1508, 355000),
  c('Bielefeld', 52.0207, 8.5283, 335000),
];

const DK_CITIES: City[] = [
  c('Copenhagen', 55.6761, 12.5683, 800000),
  c('Aarhus', 56.1629, 10.2039, 280000),
  c('Odense', 55.3962, 10.3883, 180000),
  c('Aalborg', 57.0488, 9.9217, 115000),
];

const EE_CITIES: City[] = [
  c('Tallinn', 59.4370, 24.7536, 440000),
  c('Tartu', 58.3776, 26.7290, 95000),
  c('Narva', 59.3760, 28.1900, 55000),
  c('Pärnu', 58.3859, 24.4989, 39000),
];

const ES_CITIES: City[] = [
  c('Madrid', 40.4168, -3.7038, 3300000),
  c('Barcelona', 41.3851, 2.1734, 1620000),
  c('Valencia', 39.4699, -0.3763, 790000),
  c('Seville', 37.3891, -5.9845, 690000),
  c('Zaragoza', 41.6488, -0.8891, 675000),
  c('Málaga', 36.7213, -4.4213, 570000),
  c('Murcia', 37.9922, -1.1307, 460000),
  c('Palma', 39.5696, 2.6502, 420000),
  c('Las Palmas', 28.1235, -15.4363, 380000),
  c('Bilbao', 43.2630, -2.9350, 345000),
];

const FI_CITIES: City[] = [
  c('Helsinki', 60.1699, 24.9384, 655000),
  c('Espoo', 60.2055, 24.6559, 295000),
  c('Tampere', 61.4981, 23.7610, 240000),
  c('Vantaa', 60.2934, 25.0378, 240000),
  c('Oulu', 65.0121, 25.4651, 210000),
  c('Turku', 60.4518, 22.2666, 195000),
];

const FR_CITIES: City[] = [
  c('Paris', 48.8566, 2.3522, 2100000),
  c('Marseille', 43.2965, 5.3698, 870000),
  c('Lyon', 45.7640, 4.8357, 520000),
  c('Toulouse', 43.6047, 1.4442, 490000),
  c('Nice', 43.7102, 7.2620, 340000),
  c('Nantes', 47.2184, -1.5536, 320000),
  c('Strasbourg', 48.5734, 7.7521, 290000),
  c('Montpellier', 43.6108, 3.8767, 295000),
  c('Bordeaux', 44.8378, -0.5792, 260000),
  c('Lille', 50.6292, 3.0573, 235000),
];

const GB_CITIES: City[] = [
  c('London', 51.5074, -0.1278, 8980000),
  c('Birmingham', 52.4862, -1.8904, 1140000),
  c('Leeds', 53.8008, -1.5491, 540000),
  c('Glasgow', 55.8642, -4.2518, 635000),
  c('Liverpool', 53.4084, -2.9916, 500000),
  c('Manchester', 53.4808, -2.2426, 550000),
  c('Sheffield', 53.3811, -1.4701, 580000),
  c('Bristol', 51.4545, -2.5879, 470000),
  c('Edinburgh', 55.9533, -3.1883, 510000),
  c('Cardiff', 51.4816, -3.1791, 360000),
  c('Belfast', 54.5973, -5.9301, 340000),
  c('Newcastle upon Tyne', 54.9783, -1.6178, 300000),
  c('Nottingham', 52.9548, -1.1581, 330000),
  c('Southampton', 50.9097, -1.4044, 250000),
];

const GE_CITIES: City[] = [
  c('Tbilisi', 41.7151, 44.8271, 1100000),
  c('Batumi', 41.6167, 41.6381, 160000),
  c('Kutaisi', 42.2686, 42.6944, 150000),
  c('Rustavi', 41.5506, 45.0000, 130000),
];

const GR_CITIES: City[] = [
  c('Athens', 37.9838, 23.7275, 664000),
  c('Thessaloniki', 40.6401, 22.9444, 325000),
  c('Patras', 38.2466, 21.7346, 170000),
  c('Heraklion', 35.3399, 25.1444, 145000),
  c('Larissa', 39.6390, 22.4191, 145000),
];

const HR_CITIES: City[] = [
  c('Zagreb', 45.8150, 15.9819, 770000),
  c('Split', 43.5081, 16.4402, 178000),
  c('Rijeka', 45.3271, 14.4422, 128000),
  c('Osijek', 45.5550, 18.6955, 108000),
];

const HU_CITIES: City[] = [
  c('Budapest', 47.4979, 19.0402, 1700000),
  c('Debrecen', 47.5316, 21.6273, 200000),
  c('Szeged', 46.253, 20.1414, 160000),
  c('Miskolc', 48.1035, 20.7784, 155000),
  c('Pécs', 46.0727, 18.2323, 145000),
  c('Győr', 47.6875, 17.6504, 130000),
  c('Nyíregyháza', 47.9554, 21.7167, 117000),
  c('Kecskemét', 46.8964, 19.6897, 110000),
  c('Székesfehérvár', 47.186, 18.4221, 97000),
  c('Szombathely', 47.2307, 16.6218, 78000),
];

const IE_CITIES: City[] = [
  c('Dublin', 53.3498, -6.2603, 590000),
  c('Cork', 51.8985, -8.4756, 210000),
  c('Limerick', 52.6638, -8.6267, 94000),
  c('Galway', 53.2707, -9.0568, 83000),
  c('Waterford', 52.2593, -7.1101, 54000),
];

const IS_CITIES: City[] = [
  c('Reykjavik', 64.1466, -21.9426, 130000),
  c('Kópavogur', 64.1137, -21.9039, 38000),
  c('Hafnarfjörður', 64.0667, -21.9500, 30000),
];

const IT_CITIES: City[] = [
  c('Rome', 41.9028, 12.4964, 2870000),
  c('Milan', 45.4642, 9.1900, 1380000),
  c('Naples', 40.8518, 14.2681, 960000),
  c('Turin', 45.0703, 7.6869, 870000),
  c('Palermo', 38.1157, 13.3615, 660000),
  c('Genoa', 44.4056, 8.9463, 580000),
  c('Bologna', 44.4949, 11.3426, 390000),
  c('Florence', 43.7696, 11.2558, 380000),
  c('Bari', 41.1171, 16.8719, 320000),
  c('Catania', 37.5079, 15.0830, 310000),
];

const LI_CITIES: City[] = [
  c('Vaduz', 47.1415, 9.5215, 5600),
  c('Schaan', 47.1667, 9.5167, 6000),
];

const LT_CITIES: City[] = [
  c('Vilnius', 54.6872, 25.2797, 580000),
  c('Kaunas', 54.8985, 23.9036, 300000),
  c('Klaipėda', 55.7033, 21.1443, 150000),
  c('Šiauliai', 55.9336, 23.3142, 100000),
];

const LU_CITIES: City[] = [
  c('Luxembourg', 49.6116, 6.1319, 125000),
  c('Esch-sur-Alzette', 49.5007, 5.9843, 36000),
];

const LV_CITIES: City[] = [
  c('Riga', 56.9496, 24.1052, 630000),
  c('Daugavpils', 55.8747, 26.5357, 80000),
  c('Liepāja', 56.5101, 21.0131, 68000),
];

const MC_CITIES: City[] = [
  c('Monaco', 43.7384, 7.4246, 39000),
];

const MD_CITIES: City[] = [
  c('Chișinău', 47.0105, 28.8638, 530000),
  c('Tiraspol', 46.8436, 29.6319, 130000),
  c('Bălți', 47.7571, 27.9232, 105000),
];

const ME_CITIES: City[] = [
  c('Podgorica', 42.4304, 19.2594, 185000),
  c('Nikšić', 42.7742, 18.9544, 57000),
];

const MK_CITIES: City[] = [
  c('Skopje', 41.9981, 21.4254, 540000),
  c('Bitola', 41.0300, 21.3358, 75000),
  c('Kumanovo', 42.1322, 21.7169, 70000),
];

const MT_CITIES: City[] = [
  c('Valletta', 35.8989, 14.5146, 6000),
  c('Birkirkara', 35.8944, 14.4611, 22000),
];

const NL_CITIES: City[] = [
  c('Amsterdam', 52.3676, 4.9041, 870000),
  c('Rotterdam', 51.9244, 4.4777, 650000),
  c('The Hague', 52.0705, 4.3007, 545000),
  c('Utrecht', 52.0907, 5.1214, 360000),
  c('Eindhoven', 51.4416, 5.4697, 235000),
  c('Tilburg', 51.5555, 5.0913, 220000),
  c('Groningen', 53.2194, 6.5665, 230000),
  c('Almere', 52.3508, 5.2647, 215000),
];

const NO_CITIES: City[] = [
  c('Oslo', 59.9139, 10.7522, 695000),
  c('Bergen', 60.3913, 5.3221, 280000),
  c('Trondheim', 63.4305, 10.3951, 195000),
  c('Stavanger', 58.9700, 5.7331, 140000),
  c('Drammen', 59.7439, 10.2045, 100000),
];

const PL_CITIES: City[] = [
  c('Warszawa', 52.2297, 21.0122, 1860000),
  c('Kraków', 50.0647, 19.945, 800000),
  c('Łódź', 51.7592, 19.456, 660000),
  c('Wrocław', 51.1079, 17.0385, 640000),
  c('Poznań', 52.4064, 16.9252, 540000),
  c('Gdańsk', 54.352, 18.6466, 470000),
  c('Szczecin', 53.4285, 14.5528, 400000),
  c('Bydgoszcz', 53.1235, 18.0084, 350000),
  c('Lublin', 51.2465, 22.5684, 340000),
  c('Katowice', 50.2649, 19.0238, 290000),
  c('Białystok', 53.1325, 23.1688, 290000),
  c('Rzeszów', 50.0413, 21.999, 195000),
];

const PT_CITIES: City[] = [
  c('Lisbon', 38.7223, -9.1393, 505000),
  c('Porto', 41.1579, -8.6291, 230000),
  c('Amadora', 38.7569, -9.2314, 175000),
  c('Braga', 41.5500, -8.4200, 195000),
  c('Coimbra', 40.2111, -8.4292, 145000),
];

const RO_CITIES: City[] = [
  c('Bucharest', 44.4268, 26.1025, 1830000),
  c('Cluj-Napoca', 46.7712, 23.6236, 325000),
  c('Timișoara', 45.7489, 21.2087, 320000),
  c('Iași', 47.1585, 27.6014, 290000),
  c('Constanța', 44.1667, 28.6333, 280000),
  c('Craiova', 44.3302, 23.7949, 270000),
];

const RS_CITIES: City[] = [
  c('Belgrade', 44.7866, 20.4489, 1350000),
  c('Novi Sad', 45.2671, 19.8335, 260000),
  c('Niš', 43.3209, 21.8954, 260000),
  c('Kragujevac', 44.0165, 20.9134, 180000),
];

const SE_CITIES: City[] = [
  c('Stockholm', 59.3293, 18.0686, 975000),
  c('Gothenburg', 57.7089, 11.9746, 580000),
  c('Malmö', 55.6050, 13.0038, 350000),
  c('Uppsala', 59.8586, 17.6389, 165000),
  c('Västerås', 59.6162, 16.5412, 155000),
  c('Örebro', 59.2753, 15.2134, 155000),
  c('Linköping', 58.4109, 15.6216, 160000),
];

const SI_CITIES: City[] = [
  c('Ljubljana', 46.0569, 14.5058, 290000),
  c('Maribor', 46.5547, 15.6459, 95000),
  c('Celje', 46.2397, 15.2677, 38000),
];

const SK_CITIES: City[] = [
  c('Bratislava', 48.1486, 17.1077, 476000),
  c('Košice', 48.7164, 21.2611, 228000),
  c('Prešov', 48.9975, 21.2422, 84000),
  c('Žilina', 49.2231, 18.7394, 80000),
  c('Nitra', 48.3118, 18.0878, 78000),
  c('Banská Bystrica', 48.7395, 19.1532, 76000),
  c('Trnava', 48.3774, 17.5872, 63000),
  c('Trenčín', 48.8945, 18.0444, 54000),
  c('Martin', 49.0665, 18.9219, 52000),
  c('Poprad', 49.0516, 20.2976, 50000),
  c('Piešťany', 48.5918, 17.8268, 27000),
  c('Michalovce', 48.7543, 21.9195, 36000),
];

const SM_CITIES: City[] = [
  c('San Marino', 43.9424, 12.4578, 4000),
];

const TR_CITIES: City[] = [
  c('Istanbul', 41.0082, 28.9784, 15500000),
  c('Ankara', 39.9334, 32.8597, 5400000),
  c('Izmir', 38.4192, 27.1287, 4300000),
  c('Bursa', 40.1885, 29.0610, 2000000),
  c('Adana', 37.0000, 35.3213, 1750000),
  c('Gaziantep', 37.0662, 37.3833, 2000000),
  c('Konya', 37.8667, 32.4833, 1300000),
  c('Antalya', 36.8969, 30.7133, 1200000),
];

const UA_CITIES: City[] = [
  c('Kyiv', 50.4501, 30.5234, 2950000),
  c('Kharkiv', 49.9935, 36.2304, 1420000),
  c('Odesa', 46.4825, 30.7233, 1010000),
  c('Dnipro', 48.4647, 35.0462, 980000),
  c('Donetsk', 48.0159, 37.8029, 910000),
  c('Zaporizhzhia', 47.8388, 35.1396, 730000),
  c('Lviv', 49.8397, 24.0297, 720000),
];

const US_CITIES: City[] = [
  c('New York', 40.7128, -74.006, 8300000),
  c('Los Angeles', 34.0522, -118.2437, 3900000),
  c('Chicago', 41.8781, -87.6298, 2700000),
  c('Houston', 29.7604, -95.3698, 2300000),
  c('Phoenix', 33.4484, -112.074, 1600000),
  c('Philadelphia', 39.9526, -75.1652, 1600000),
  c('San Antonio', 29.4241, -98.4936, 1450000),
  c('San Diego', 32.7157, -117.1611, 1400000),
  c('Dallas', 32.7767, -96.797, 1300000),
  c('San Jose', 37.3382, -121.8863, 1000000),
  c('Austin', 30.2672, -97.7431, 960000),
  c('Miami', 25.7617, -80.1918, 450000),
];

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

function op(
  name: string, shortName: string, color: string, mnc: string,
  licenses: [string, number][], technologies: ReferenceOperatorDef['technologies'],
  share: number, fee: number, dataGb: number, core: ReferenceOperatorDef['core'] = { gsm: true, umts: true, epc: true, fiveGC: false, ims: false },
): ReferenceOperatorDef {
  return {
    name, shortName, color, mnc,
    licenses: licenses.map(([bandId, bandwidthMHz]) => ({ bandId, bandwidthMHz })),
    technologies, core, initialSubscribersShare: share,
    tariff: { name: `${shortName} standard`, monthlyFee: fee, dataGb },
  };
}

function pool(items: [string, import('../sim/types').Tech, number, number, string][]): PoolDef[] {
  return items.map(([bandId, tech, availableMHz, pricePerMHz, note], i) => ({
    id: `${bandId}-${i}`, countryCode: '', bandId, tech, availableMHz, pricePerMHz, note,
    source: 'Indicative reference data from public auction/regulator information (simplified)',
    asOf: '2025',
  }));
}

const DATA_SOURCE = 'Indicative reference data (simplified, not a legal assignment record). Verify with the national regulator before real-world use.';

// =============================================================================
// COUNTRY DEFINITIONS
// =============================================================================

const COUNTRY_DEFS: CountryDef[] = [
  {
    code: 'AL', name: 'Albania', flag: '🇦🇱', center: [20.0, 41.0], zoom: 7.5,
    bounds: [[39.6, 19.2], [42.7, 21.1]], population: 2850000, currency: 'ALL', mcc: '276',
    regulator: 'AKEP (Electronic and Postal Communications Authority)',
    cities: AL_CITIES,
    operators: [
      op('One Albania', 'One', '#e60000', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.45, 15, 20, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Vodafone Albania', 'Vodafone', '#e60000', '02', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.35, 14, 20, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('ALBtelecom', 'ALBtelecom', '#0057b8', '03', [['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 40]], ['lte', 'nr'], 0.20, 12, 15, { gsm: false, umts: false, epc: true, fiveGC: false, ims: false }),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 500000, '800 MHz paired coverage band'],
      ['LTE-B3', 'lte', 20, 400000, '1800 MHz paired'],
      ['LTE-B7', 'lte', 20, 300000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 200000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 150000, '2100 MHz FDD'],
      ['LTE-B1', 'lte', 15, 100000, '2100 MHz paired'],
      ['LTE-B8', 'lte', 10, 80000, '900 MHz paired'],
      ['GSM-900', 'gsm', 5, 50000, '900 MHz (experimental GSM)'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'AD', name: 'Andorra', flag: '🇦🇩', center: [1.5, 42.5], zoom: 10.0,
    bounds: [[42.4, 1.4], [42.7, 1.8]], population: 80000, currency: 'EUR', mcc: '213',
    regulator: 'ANDORRA TELECOM (Telecommunications Authority)',
    cities: AD_CITIES,
    operators: [
      op('Andorra Telecom', 'Andorra Telecom', '#0057b8', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 1.0, 18, 20, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 10, 50000, '800 MHz paired coverage band'],
      ['LTE-B3', 'lte', 20, 40000, '1800 MHz paired'],
      ['NR-n78', 'nr', 50, 30000, '3.5 GHz TDD'],
      ['LTE-B7', 'lte', 15, 25000, '2600 MHz paired'],
      ['LTE-B1', 'lte', 15, 20000, '2100 MHz paired'],
      ['GSM-900', 'gsm', 5, 15000, '900 MHz paired'],
      ['NR-n1', 'nr', 10, 20000, '2100 MHz FDD'],
      ['LTE-B28', 'lte', 10, 15000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'AT', name: 'Austria', flag: '🇦🇹', center: [14.1, 47.6], zoom: 7.0,
    bounds: [[46.3, 9.5], [49.1, 17.2]], population: 9200000, currency: 'EUR', mcc: '232',
    regulator: 'RTR (Rundfunk und Telekom Regulierungs-GmbH)',
    cities: AT_CITIES,
    operators: [
      op('A1 Telekom Austria', 'A1', '#e30613', '01', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B8', 10], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.36, 22, 35, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Magenta Telekom', 'Magenta', '#d4007a', '03', [['GSM-900', 8], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 21, 30),
      op('Drei (Hutchison)', 'Drei', '#7ab800', '05', [['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['LTE-B28', 10], ['NR-n78', 40]], ['lte', 'nr'], 0.26, 19, 30, { gsm: false, umts: false, epc: true, fiveGC: false, ims: false }),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 2000000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 1500000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 1000000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 800000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 600000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 600000, '2100 MHz FDD'],
      ['LTE-B28', 'lte', 20, 800000, '700 MHz paired'],
      ['LTE-B8', 'lte', 10, 700000, '900 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'BA', name: 'Bosnia and Herzegovina', flag: '🇧🇦', center: [18.0, 44.0], zoom: 7.5,
    bounds: [[42.5, 15.7], [45.3, 19.7]], population: 3300000, currency: 'BAM', mcc: '218',
    regulator: 'RAK (Communications Regulatory Agency)',
    cities: BA_CITIES,
    operators: [
      op('BH Telecom', 'BH Telecom', '#0066cc', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.45, 14, 20, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('HT Eronet', 'Eronet', '#e60000', '02', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.35, 14, 20, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('m:tel', 'm:tel', '#ff6600', '03', [['GSM-900', 8], ['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.20, 12, 15),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 300000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 250000, '1800 MHz paired'],
      ['LTE-B7', 'lte', 20, 200000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 150000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 120000, '2100 MHz FDD'],
      ['LTE-B1', 'lte', 15, 100000, '2100 MHz paired'],
      ['LTE-B8', 'lte', 10, 80000, '900 MHz paired'],
      ['GSM-900', 'gsm', 5, 50000, '900 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'BE', name: 'Belgium', flag: '🇧🇪', center: [4.5, 50.5], zoom: 7.0,
    bounds: [[49.5, 2.5], [51.5, 6.5]], population: 11600000, currency: 'EUR', mcc: '206',
    regulator: 'BIPT (Belgian Institute for Postal Services and Telecommunications)',
    cities: BE_CITIES,
    operators: [
      op('Proximus', 'Proximus', '#0066cc', '01', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B8', 10], ['LTE-B20', 10], ['NR-n78', 80]], ['gsm', 'umts', 'lte', 'nr'], 0.42, 25, 35, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Orange Belgium', 'Orange', '#ff7900', '02', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 22, 30),
      op('BASE (Telenet)', 'BASE', '#009933', '03', [['GSM-900', 8], ['LTE-B1', 15], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.28, 20, 25),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 3000000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 2500000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 1800000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 1500000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 2000000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 1200000, '2100 MHz FDD'],
      ['LTE-B40', 'lte', 20, 500000, '2300 MHz TDD'],
      ['LTE-B8', 'lte', 10, 800000, '900 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'BG', name: 'Bulgaria', flag: '🇧🇬', center: [25.0, 42.7], zoom: 6.8,
    bounds: [[41.2, 22.3], [44.2, 28.7]], population: 6800000, currency: 'BGN', mcc: '284',
    regulator: 'CRC (Communications Regulation Commission)',
    cities: BG_CITIES,
    operators: [
      op('A1 Bulgaria', 'A1', '#e30613', '01', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.40, 16, 25, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Vivacom (BTC)', 'Vivacom', '#0066cc', '02', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 15, 20),
      op('Yettel Bulgaria', 'Yettel', '#00b2a9', '03', [['GSM-900', 8], ['LTE-B1', 15], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 14, 20),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 800000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 600000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 400000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 300000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 400000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 300000, '2100 MHz FDD'],
      ['LTE-B8', 'lte', 10, 200000, '900 MHz paired'],
      ['LTE-B28', 'lte', 20, 300000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'BY', name: 'Belarus', flag: '🇧🇾', center: [28.0, 53.5], zoom: 5.5,
    bounds: [[51.2, 23.1], [56.2, 32.8]], population: 9300000, currency: 'BYN', mcc: '257',
    regulator: 'MTC (Ministry of Communications and Informatization)',
    cities: BY_CITIES,
    operators: [
      op('MTS Belarus', 'MTS', '#e60000', '02', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.45, 12, 20, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('A1 Belarus', 'A1', '#e30613', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.35, 12, 20),
      op('life:)', 'life', '#00b2a9', '03', [['GSM-900', 8], ['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.20, 10, 15),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 500000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 400000, '1800 MHz paired'],
      ['LTE-B7', 'lte', 20, 300000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 300000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 250000, '2100 MHz FDD'],
      ['LTE-B1', 'lte', 15, 200000, '2100 MHz paired'],
      ['LTE-B8', 'lte', 10, 150000, '900 MHz paired'],
      ['LTE-B28', 'lte', 20, 200000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'CH', name: 'Switzerland', flag: '🇨🇭', center: [8.2, 46.8], zoom: 7.0,
    bounds: [[45.8, 5.9], [47.8, 10.5]], population: 8800000, currency: 'CHF', mcc: '228',
    regulator: 'OFCOM (Federal Office of Communications)',
    cities: CH_CITIES,
    operators: [
      op('Swisscom', 'Swisscom', '#0066cc', '01', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B8', 10], ['LTE-B20', 10], ['NR-n78', 80]], ['gsm', 'umts', 'lte', 'nr'], 0.55, 35, 40, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Sunrise', 'Sunrise', '#ff6600', '02', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.25, 30, 35),
      op('Salt Mobile', 'Salt', '#00b2a9', '03', [['GSM-900', 8], ['LTE-B1', 15], ['LTE-B3', 20], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.20, 25, 30),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 5000000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 4000000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 3000000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 2500000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 3000000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 1500000, '2100 MHz FDD'],
      ['LTE-B28', 'lte', 20, 2000000, '700 MHz paired'],
      ['LTE-B40', 'lte', 20, 800000, '2300 MHz TDD'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'CY', name: 'Cyprus', flag: '🇨🇾', center: [33.0, 35.0], zoom: 8.5,
    bounds: [[34.5, 32.2], [35.7, 34.6]], population: 1250000, currency: 'EUR', mcc: '280',
    regulator: 'OCECPR (Office of the Commissioner of Electronic Communications and Postal Regulation)',
    cities: CY_CITIES,
    operators: [
      op('Cyta', 'Cyta', '#0066cc', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.55, 20, 25, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Epic (MTN)', 'Epic', '#ff6600', '02', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 18, 20),
      op('PrimeTel', 'PrimeTel', '#00b2a9', '03', [['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 40]], ['lte', 'nr'], 0.15, 15, 15, { gsm: false, umts: false, epc: true, fiveGC: false, ims: false }),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 400000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 300000, '1800 MHz paired'],
      ['LTE-B7', 'lte', 20, 200000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 200000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 150000, '2100 MHz FDD'],
      ['LTE-B1', 'lte', 15, 100000, '2100 MHz paired'],
      ['LTE-B8', 'lte', 10, 80000, '900 MHz paired'],
      ['LTE-B28', 'lte', 20, 100000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'CZ', name: 'Czech Republic', flag: '🇨🇿', center: [15.4, 49.8], zoom: 7.2,
    bounds: [[48.5, 12.0], [51.1, 18.9]], population: 10900000, currency: 'CZK', mcc: '230',
    regulator: 'ČTÚ (Czech Telecommunication Office)',
    cities: CZ_CITIES,
    operators: [
      op('O2 Czech Republic', 'O2', '#1e64ff', '02', [['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B8', 10], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.38, 21, 35, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('T-Mobile Czech Republic', 'T-Mobile', '#e20074', '01', [['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B8', 10], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.37, 22, 40, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Vodafone Czech Republic', 'Vodafone', '#e60000', '03', [['GSM-900', 8], ['LTE-B1', 15], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.25, 20, 30),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 2200000, '800 MHz paired coverage band'],
      ['LTE-B3', 'lte', 20, 1600000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 1000000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 900000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 800000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 700000, '2100 MHz FDD'],
      ['LTE-B8', 'lte', 10, 1000000, '900 MHz paired'],
      ['LTE-B40', 'lte', 20, 400000, '2300 MHz TDD'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'DE', name: 'Germany', flag: '🇩🇪', center: [10.4, 51.1], zoom: 6.1,
    bounds: [[47.2, 5.8], [55.1, 15.1]], population: 84500000, currency: 'EUR', mcc: '262',
    regulator: 'Bundesnetzagentur (Federal Network Agency)',
    cities: DE_CITIES,
    operators: [
      op('Deutsche Telekom', 'Telekom', '#e20074', '01', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B8', 10], ['LTE-B20', 10], ['LTE-B28', 20], ['NR-n78', 60], ['NR-n1', 20]], ['gsm', 'umts', 'lte', 'nr'], 0.42, 25, 40, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Vodafone Deutschland', 'Vodafone', '#e60000', '02', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['LTE-B28', 20], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.28, 24, 35, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('O2 Telefónica', 'O2', '#1e64ff', '03', [['GSM-900', 8], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 15], ['LTE-B20', 10], ['LTE-B28', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 23, 30),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 3000000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 2500000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 1800000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 1500000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 1200000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 1000000, '2100 MHz FDD'],
      ['LTE-B28', 'lte', 20, 1500000, '700 MHz paired'],
      ['NR-n77', 'nr', 100, 1000000, '3.4–4.2 GHz TDD (C-band)'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'DK', name: 'Denmark', flag: '🇩🇰', center: [10.0, 56.0], zoom: 7.0,
    bounds: [[54.5, 8.0], [57.8, 12.7]], population: 5900000, currency: 'DKK', mcc: '238',
    regulator: 'Energistyrelsen (Danish Energy Agency)',
    cities: DK_CITIES,
    operators: [
      op('TDC Net', 'TDC', '#e60000', '01', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 80]], ['gsm', 'umts', 'lte', 'nr'], 0.40, 20, 30, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Telenor Denmark', 'Telenor', '#0066cc', '02', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 19, 25),
      op('3 Denmark', '3', '#6b2c91', '03', [['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['lte', 'nr'], 0.20, 17, 25, { gsm: false, umts: false, epc: true, fiveGC: true, ims: true }),
      op('Telia Denmark', 'Telia', '#00b2a9', '04', [['GSM-900', 8], ['LTE-B1', 15], ['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.10, 18, 20),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 1500000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 1200000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 800000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 700000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 800000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 600000, '2100 MHz FDD'],
      ['LTE-B8', 'lte', 10, 500000, '900 MHz paired'],
      ['LTE-B28', 'lte', 20, 500000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'EE', name: 'Estonia', flag: '🇪🇪', center: [25.5, 58.6], zoom: 7.5,
    bounds: [[57.5, 21.8], [59.7, 28.2]], population: 1330000, currency: 'EUR', mcc: '248',
    regulator: 'TR (Technical Regulatory Authority)',
    cities: EE_CITIES,
    operators: [
      op('Telia Eesti', 'Telia', '#00b2a9', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.42, 15, 25, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Elisa Eesti', 'Elisa', '#0066cc', '02', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.35, 14, 20),
      op('Tele2 Eesti', 'Tele2', '#e60000', '03', [['GSM-900', 8], ['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.23, 13, 15),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 400000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 300000, '1800 MHz paired'],
      ['LTE-B7', 'lte', 20, 200000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 250000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 150000, '2100 MHz FDD'],
      ['LTE-B1', 'lte', 15, 100000, '2100 MHz paired'],
      ['LTE-B8', 'lte', 10, 80000, '900 MHz paired'],
      ['LTE-B28', 'lte', 20, 100000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'ES', name: 'Spain', flag: '🇪🇸', center: [-3.7, 40.0], zoom: 5.5,
    bounds: [[36.0, -9.5], [43.8, 3.3]], population: 47400000, currency: 'EUR', mcc: '214',
    regulator: 'CNMC (Comisión Nacional de los Mercados y la Competencia)',
    cities: ES_CITIES,
    operators: [
      op('Telefónica (Movistar)', 'Movistar', '#0066cc', '01', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B8', 10], ['LTE-B20', 10], ['NR-n78', 80]], ['gsm', 'umts', 'lte', 'nr'], 0.42, 25, 35, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Orange España', 'Orange', '#ff7900', '02', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.28, 22, 30),
      op('Vodafone España', 'Vodafone', '#e60000', '03', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.18, 21, 30),
      op('Xiaomi (Yoigo/MásMóvil)', 'Yoigo', '#6b2c91', '04', [['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['lte', 'nr'], 0.12, 18, 25, { gsm: false, umts: false, epc: true, fiveGC: true, ims: true }),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 5000000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 4000000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 3000000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 2500000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 3000000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 1500000, '2100 MHz FDD'],
      ['LTE-B28', 'lte', 20, 2000000, '700 MHz paired'],
      ['LTE-B40', 'lte', 20, 800000, '2300 MHz TDD'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'FI', name: 'Finland', flag: '🇫🇮', center: [25.0, 64.0], zoom: 5.5,
    bounds: [[59.5, 19.0], [70.1, 31.6]], population: 5550000, currency: 'EUR', mcc: '244',
    regulator: 'Traficom (Finnish Transport and Communications Agency)',
    cities: FI_CITIES,
    operators: [
      op('Elisa Oyj', 'Elisa', '#0066cc', '01', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B8', 10], ['LTE-B20', 10], ['LTE-B28', 15], ['NR-n78', 80]], ['gsm', 'umts', 'lte', 'nr'], 0.45, 20, 30, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Telia Finland', 'Telia', '#00b2a9', '02', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['LTE-B28', 15], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 19, 25),
      op('DNA Oyj', 'DNA', '#e60000', '03', [['GSM-900', 8], ['LTE-B1', 15], ['LTE-B3', 20], ['LTE-B7', 15], ['LTE-B20', 10], ['LTE-B28', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.25, 18, 20),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 1500000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 1200000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 800000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 700000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 800000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 600000, '2100 MHz FDD'],
      ['LTE-B28', 'lte', 20, 700000, '700 MHz paired'],
      ['LTE-B8', 'lte', 10, 500000, '900 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'FR', name: 'France', flag: '🇫🇷', center: [2.5, 46.5], zoom: 5.5,
    bounds: [[41.3, -5.1], [51.1, 9.6]], population: 68000000, currency: 'EUR', mcc: '208',
    regulator: 'ARCEP (Autorité de régulation des communications électroniques et des postes)',
    cities: FR_CITIES,
    operators: [
      op('Orange France', 'Orange', '#ff7900', '01', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B8', 10], ['LTE-B20', 10], ['LTE-B28', 20], ['NR-n78', 80]], ['gsm', 'umts', 'lte', 'nr'], 0.38, 25, 35, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('SFR', 'SFR', '#e60000', '02', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['LTE-B28', 15], ['NR-n78', 70]], ['gsm', 'umts', 'lte', 'nr'], 0.26, 22, 30),
      op('Bouygues Telecom', 'Bouygues', '#0066cc', '03', [['GSM-900', 8], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['LTE-B28', 15], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.20, 20, 25),
      op('Free Mobile', 'Free', '#6b2c91', '04', [['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['LTE-B28', 10], ['NR-n78', 70]], ['lte', 'nr'], 0.16, 15, 25, { gsm: false, umts: false, epc: true, fiveGC: true, ims: true }),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 8000000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 6000000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 4000000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 3000000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 4000000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 2000000, '2100 MHz FDD'],
      ['LTE-B28', 'lte', 20, 3000000, '700 MHz paired'],
      ['NR-n77', 'nr', 100, 2000000, '3.4–4.2 GHz TDD'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'GB', name: 'United Kingdom', flag: '🇬🇧', center: [-2.5, 54.0], zoom: 5.6,
    bounds: [[49.9, -8.2], [60.9, 1.9]], population: 67700000, currency: 'GBP', mcc: '234',
    regulator: 'Ofcom',
    cities: GB_CITIES,
    operators: [
      op('EE (BT)', 'EE', '#00a88f', '30', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 80]], ['gsm', 'umts', 'lte', 'nr'], 0.33, 22, 35, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('O2 (Virgin Media O2)', 'O2', '#1e64ff', '02', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.26, 21, 30, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Vodafone UK', 'Vodafone', '#e60000', '03', [['GSM-900', 8], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.24, 21, 30, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Three UK', 'Three', '#6b2c91', '04', [['LTE-B3', 20], ['LTE-B20', 10], ['LTE-B32', 20], ['NR-n78', 100]], ['lte', 'nr'], 0.17, 18, 40, { gsm: false, umts: false, epc: true, fiveGC: true, ims: true }),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 2500000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 2000000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 1500000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 1200000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 1000000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 900000, '2100 MHz FDD'],
      ['LTE-B40', 'lte', 20, 500000, '2300 MHz TDD'],
      ['LTE-B28', 'lte', 20, 800000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'GE', name: 'Georgia', flag: '🇬🇪', center: [43.5, 42.0], zoom: 6.5,
    bounds: [[41.0, 40.0], [43.6, 46.7]], population: 3700000, currency: 'GEL', mcc: '282',
    regulator: 'GNCC (Georgian National Communications Commission)',
    cities: GE_CITIES,
    operators: [
      op('MagtiCom', 'Magti', '#e60000', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.50, 15, 20, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Silknet (Geocell)', 'Silknet', '#0066cc', '02', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 14, 20),
      op('Beeline', 'Beeline', '#ffcc00', '03', [['GSM-900', 8], ['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.20, 13, 15),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 200000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 150000, '1800 MHz paired'],
      ['LTE-B7', 'lte', 20, 120000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 100000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 80000, '2100 MHz FDD'],
      ['LTE-B1', 'lte', 15, 60000, '2100 MHz paired'],
      ['LTE-B8', 'lte', 10, 50000, '900 MHz paired'],
      ['GSM-900', 'gsm', 5, 30000, '900 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'GR', name: 'Greece', flag: '🇬🇷', center: [23.7, 39.0], zoom: 6.5,
    bounds: [[34.8, 19.3], [41.7, 28.3]], population: 10400000, currency: 'EUR', mcc: '202',
    regulator: 'EETT (Hellenic Telecommunications and Post Commission)',
    cities: GR_CITIES,
    operators: [
      op('Cosmote (OTE)', 'Cosmote', '#0066cc', '01', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B8', 10], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.45, 20, 25, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Vodafone Greece', 'Vodafone', '#e60000', '02', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 19, 20),
      op('Wind Hellas', 'Wind', '#ffcc00', '03', [['GSM-900', 8], ['LTE-B1', 15], ['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.25, 18, 18),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 1500000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 1200000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 800000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 700000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 800000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 600000, '2100 MHz FDD'],
      ['LTE-B8', 'lte', 10, 400000, '900 MHz paired'],
      ['LTE-B28', 'lte', 20, 500000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'HR', name: 'Croatia', flag: '🇭🇷', center: [16.0, 45.2], zoom: 7.0,
    bounds: [[42.4, 13.5], [46.5, 19.5]], population: 3850000, currency: 'EUR', mcc: '219',
    regulator: 'HAKOM (Croatian Regulatory Authority for Network Industries)',
    cities: HR_CITIES,
    operators: [
      op('Hrvatski Telekom (T-HT)', 'HT', '#e20074', '01', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B8', 10], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.48, 18, 25, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('A1 Hrvatska', 'A1', '#e30613', '02', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 17, 20),
      op('Telemach', 'Telemach', '#00b2a9', '03', [['GSM-900', 8], ['LTE-B1', 15], ['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.22, 15, 15),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 600000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 500000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 300000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 300000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 300000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 200000, '2100 MHz FDD'],
      ['LTE-B8', 'lte', 10, 200000, '900 MHz paired'],
      ['LTE-B28', 'lte', 20, 200000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'HU', name: 'Hungary', flag: '🇭🇺', center: [19.4, 47.2], zoom: 7.0,
    bounds: [[45.7, 16.1], [48.6, 22.9]], population: 9600000, currency: 'HUF', mcc: '216',
    regulator: 'NMHH (National Media and Infocommunications Authority)',
    cities: HU_CITIES,
    operators: [
      op('Magyar Telekom', 'Telekom', '#e20074', '30', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.42, 17, 30, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Vodafone Hungary', 'Vodafone', '#e60000', '70', [['GSM-900', 8], ['LTE-B1', 15], ['LTE-B3', 20], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.22, 17, 25),
      op('Yettel Hungary', 'Yettel', '#00b2a9', '01', [['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 16, 30),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 2000000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 1500000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 1000000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 800000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 600000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 600000, '2100 MHz FDD'],
      ['LTE-B8', 'lte', 10, 800000, '900 MHz paired'],
      ['LTE-B28', 'lte', 20, 700000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'IE', name: 'Ireland', flag: '🇮🇪', center: [-8.0, 53.4], zoom: 6.5,
    bounds: [[51.4, -10.5], [55.4, -6.0]], population: 5100000, currency: 'EUR', mcc: '272',
    regulator: 'ComReg (Commission for Communications Regulation)',
    cities: IE_CITIES,
    operators: [
      op('Eir', 'Eir', '#0066cc', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.42, 25, 30, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Three Ireland', 'Three', '#6b2c91', '02', [['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['lte', 'nr'], 0.30, 22, 30, { gsm: false, umts: false, epc: true, fiveGC: true, ims: true }),
      op('Vodafone Ireland', 'Vodafone', '#e60000', '03', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.28, 20, 25),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 1000000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 800000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 600000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 500000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 600000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 400000, '2100 MHz FDD'],
      ['LTE-B8', 'lte', 10, 400000, '900 MHz paired'],
      ['LTE-B28', 'lte', 20, 400000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'IS', name: 'Iceland', flag: '🇮🇸', center: [-19.0, 64.9], zoom: 6.0,
    bounds: [[63.3, -24.5], [66.5, -13.5]], population: 375000, currency: 'ISK', mcc: '274',
    regulator: 'PFS (Post and Telecom Administration)',
    cities: IS_CITIES,
    operators: [
      op('Síminn', 'Síminn', '#0066cc', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.55, 20, 20, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Vodafone Iceland', 'Vodafone', '#e60000', '02', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 18, 18),
      op('Nova', 'Nova', '#ff6600', '03', [['GSM-900', 8], ['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 30]], ['gsm', 'umts', 'lte', 'nr'], 0.15, 15, 15),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 50000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 40000, '1800 MHz paired'],
      ['LTE-B7', 'lte', 20, 30000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 30000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 20000, '2100 MHz FDD'],
      ['LTE-B1', 'lte', 15, 15000, '2100 MHz paired'],
      ['LTE-B8', 'lte', 10, 10000, '900 MHz paired'],
      ['GSM-900', 'gsm', 5, 8000, '900 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'IT', name: 'Italy', flag: '🇮🇹', center: [12.5, 42.5], zoom: 5.5,
    bounds: [[36.6, 6.6], [47.1, 18.5]], population: 58900000, currency: 'EUR', mcc: '222',
    regulator: 'AGCOM (Autorità per le Garanzie nelle Comunicazioni)',
    cities: IT_CITIES,
    operators: [
      op('TIM', 'TIM', '#0066cc', '01', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B8', 10], ['LTE-B20', 10], ['LTE-B28', 20], ['NR-n78', 80]], ['gsm', 'umts', 'lte', 'nr'], 0.35, 22, 30, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Vodafone Italia', 'Vodafone', '#e60000', '02', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['LTE-B28', 20], ['NR-n78', 70]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 21, 28),
      op('Wind Tre', 'Wind Tre', '#ffcc00', '03', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['LTE-B28', 15], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.22, 19, 25),
      op('Iliad Italia', 'Iliad', '#e60000', '04', [['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['LTE-B28', 10], ['NR-n78', 70]], ['lte', 'nr'], 0.13, 12, 25, { gsm: false, umts: false, epc: true, fiveGC: true, ims: true }),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 6000000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 5000000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 3000000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 3000000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 4000000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 2000000, '2100 MHz FDD'],
      ['LTE-B28', 'lte', 20, 3000000, '700 MHz paired'],
      ['LTE-B40', 'lte', 20, 1000000, '2300 MHz TDD'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'LI', name: 'Liechtenstein', flag: '🇱🇮', center: [9.5, 47.1], zoom: 10.5,
    bounds: [[47.0, 9.4], [47.3, 9.6]], population: 39000, currency: 'CHF', mcc: '295',
    regulator: 'OFCOM (uses Swiss regulation)',
    cities: LI_CITIES,
    operators: [
      op('Telecom Liechtenstein', 'Telecom LI', '#0066cc', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.70, 25, 30, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Salt Liechtenstein', 'Salt', '#00b2a9', '02', [['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 40]], ['lte', 'nr'], 0.30, 20, 25, { gsm: false, umts: false, epc: true, fiveGC: false, ims: false }),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 10, 50000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 40000, '1800 MHz paired'],
      ['NR-n78', 'nr', 50, 30000, '3.5 GHz TDD'],
      ['LTE-B7', 'lte', 15, 25000, '2600 MHz paired'],
      ['LTE-B1', 'lte', 15, 20000, '2100 MHz paired'],
      ['GSM-900', 'gsm', 5, 15000, '900 MHz paired'],
      ['NR-n1', 'nr', 10, 15000, '2100 MHz FDD'],
      ['LTE-B28', 'lte', 10, 15000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'LT', name: 'Lithuania', flag: '🇱🇹', center: [24.0, 55.2], zoom: 7.0,
    bounds: [[53.9, 20.9], [56.5, 26.9]], population: 2800000, currency: 'EUR', mcc: '246',
    regulator: 'RRT (Communications Regulatory Authority)',
    cities: LT_CITIES,
    operators: [
      op('Telia Lietuva', 'Telia', '#00b2a9', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.42, 15, 20, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Tele2 Lietuva', 'Tele2', '#e60000', '02', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 14, 18),
      op('Bitė Lietuva', 'Bitė', '#0066cc', '03', [['GSM-900', 8], ['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.28, 13, 15),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 500000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 400000, '1800 MHz paired'],
      ['LTE-B7', 'lte', 20, 300000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 300000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 200000, '2100 MHz FDD'],
      ['LTE-B1', 'lte', 15, 150000, '2100 MHz paired'],
      ['LTE-B8', 'lte', 10, 150000, '900 MHz paired'],
      ['LTE-B28', 'lte', 20, 200000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'LU', name: 'Luxembourg', flag: '🇱🇺', center: [6.1, 49.8], zoom: 8.5,
    bounds: [[49.4, 5.7], [50.2, 6.5]], population: 650000, currency: 'EUR', mcc: '270',
    regulator: 'ILR (Institut Luxembourgeois de Régulation)',
    cities: LU_CITIES,
    operators: [
      op('POST Luxembourg', 'POST', '#ffcc00', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.50, 20, 25, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Tango', 'Tango', '#0066cc', '02', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 18, 20),
      op('Orange Luxembourg', 'Orange', '#ff7900', '03', [['GSM-900', 8], ['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.20, 16, 18),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 200000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 150000, '1800 MHz paired'],
      ['LTE-B7', 'lte', 20, 120000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 150000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 100000, '2100 MHz FDD'],
      ['LTE-B1', 'lte', 15, 80000, '2100 MHz paired'],
      ['LTE-B8', 'lte', 10, 50000, '900 MHz paired'],
      ['LTE-B28', 'lte', 20, 80000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'LV', name: 'Latvia', flag: '🇱🇻', center: [24.6, 56.9], zoom: 7.0,
    bounds: [[55.6, 20.9], [58.1, 28.2]], population: 1880000, currency: 'EUR', mcc: '247',
    regulator: 'SPRK (Public Utilities Commission)',
    cities: LV_CITIES,
    operators: [
      op('LMT', 'LMT', '#e60000', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.45, 15, 20, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Tele2 Latvija', 'Tele2', '#0066cc', '02', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 14, 18),
      op('Bite Latvija', 'Bite', '#00b2a9', '03', [['GSM-900', 8], ['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.25, 13, 15),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 300000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 250000, '1800 MHz paired'],
      ['LTE-B7', 'lte', 20, 200000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 200000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 150000, '2100 MHz FDD'],
      ['LTE-B1', 'lte', 15, 100000, '2100 MHz paired'],
      ['LTE-B8', 'lte', 10, 100000, '900 MHz paired'],
      ['LTE-B28', 'lte', 20, 150000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'MC', name: 'Monaco', flag: '🇲🇨', center: [7.4, 43.7], zoom: 11.0,
    bounds: [[43.7, 7.4], [43.8, 7.5]], population: 39000, currency: 'EUR', mcc: '212',
    regulator: 'ARCEP (French regulation applies)',
    cities: MC_CITIES,
    operators: [
      op('Monaco Telecom', 'Monaco Telecom', '#0066cc', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 1.0, 25, 30, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 10, 30000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 25000, '1800 MHz paired'],
      ['NR-n78', 'nr', 50, 20000, '3.5 GHz TDD'],
      ['LTE-B7', 'lte', 20, 20000, '2600 MHz paired'],
      ['LTE-B1', 'lte', 15, 15000, '2100 MHz paired'],
      ['GSM-900', 'gsm', 5, 10000, '900 MHz paired'],
      ['NR-n1', 'nr', 10, 10000, '2100 MHz FDD'],
      ['LTE-B28', 'lte', 10, 10000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'MD', name: 'Moldova', flag: '🇲🇩', center: [28.5, 47.0], zoom: 7.0,
    bounds: [[45.5, 26.6], [48.5, 30.1]], population: 2600000, currency: 'MDL', mcc: '259',
    regulator: 'ANRCETI (National Regulatory Agency for Electronic Communications and Information Technology)',
    cities: MD_CITIES,
    operators: [
      op('Orange Moldova', 'Orange', '#ff7900', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.45, 12, 15, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Moldcell', 'Moldcell', '#e60000', '02', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 11, 12),
      op('Unite', 'Unite', '#0066cc', '03', [['GSM-900', 8], ['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 30]], ['gsm', 'umts', 'lte', 'nr'], 0.25, 10, 10),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 200000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 150000, '1800 MHz paired'],
      ['LTE-B7', 'lte', 20, 120000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 100000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 80000, '2100 MHz FDD'],
      ['LTE-B1', 'lte', 15, 50000, '2100 MHz paired'],
      ['LTE-B8', 'lte', 10, 40000, '900 MHz paired'],
      ['GSM-900', 'gsm', 5, 30000, '900 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'ME', name: 'Montenegro', flag: '🇲🇪', center: [19.3, 42.7], zoom: 8.0,
    bounds: [[41.8, 18.4], [43.6, 20.4]], population: 620000, currency: 'EUR', mcc: '297',
    regulator: 'EKIP (Agency for Electronic Communications and Postal Services)',
    cities: ME_CITIES,
    operators: [
      op('Crnogorski Telekom', 'T-Com', '#e20074', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.55, 15, 20, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('m:tel Montenegro', 'm:tel', '#ff6600', '02', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 14, 15),
      op('One Montenegro', 'One', '#e60000', '03', [['GSM-900', 8], ['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 30]], ['gsm', 'umts', 'lte', 'nr'], 0.15, 12, 12),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 50000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 40000, '1800 MHz paired'],
      ['LTE-B7', 'lte', 20, 30000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 30000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 20000, '2100 MHz FDD'],
      ['LTE-B1', 'lte', 15, 15000, '2100 MHz paired'],
      ['LTE-B8', 'lte', 10, 10000, '900 MHz paired'],
      ['GSM-900', 'gsm', 5, 8000, '900 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'MK', name: 'North Macedonia', flag: '🇲🇰', center: [21.7, 41.6], zoom: 7.5,
    bounds: [[40.8, 20.4], [42.4, 23.0]], population: 1830000, currency: 'MKD', mcc: '294',
    regulator: 'AEC (Agency for Electronic Communications)',
    cities: MK_CITIES,
    operators: [
      op('Makedonski Telekom', 'MT', '#e20074', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.50, 14, 18, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('A1 Macedonia', 'A1', '#e30613', '02', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 13, 15),
      op('Green Mobile', 'Green', '#7ab800', '03', [['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 30]], ['lte', 'nr'], 0.20, 11, 12, { gsm: false, umts: false, epc: true, fiveGC: false, ims: false }),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 150000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 120000, '1800 MHz paired'],
      ['LTE-B7', 'lte', 20, 100000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 80000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 60000, '2100 MHz FDD'],
      ['LTE-B1', 'lte', 15, 40000, '2100 MHz paired'],
      ['LTE-B8', 'lte', 10, 30000, '900 MHz paired'],
      ['GSM-900', 'gsm', 5, 20000, '900 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'MT', name: 'Malta', flag: '🇲🇹', center: [14.4, 35.9], zoom: 9.5,
    bounds: [[35.8, 14.2], [36.1, 14.6]], population: 530000, currency: 'EUR', mcc: '278',
    regulator: 'MCA (Malta Communications Authority)',
    cities: MT_CITIES,
    operators: [
      op('GO', 'GO', '#0066cc', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.50, 20, 25, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Vodafone Malta', 'Vodafone', '#e60000', '02', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.35, 18, 20),
      op('Melita', 'Melita', '#ff6600', '03', [['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 40]], ['lte', 'nr'], 0.15, 15, 18, { gsm: false, umts: false, epc: true, fiveGC: false, ims: false }),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 100000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 80000, '1800 MHz paired'],
      ['LTE-B7', 'lte', 20, 60000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 50000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 40000, '2100 MHz FDD'],
      ['LTE-B1', 'lte', 15, 30000, '2100 MHz paired'],
      ['LTE-B8', 'lte', 10, 20000, '900 MHz paired'],
      ['GSM-900', 'gsm', 5, 15000, '900 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'NL', name: 'Netherlands', flag: '🇳🇱', center: [5.3, 52.2], zoom: 7.2,
    bounds: [[50.7, 3.2], [53.6, 7.2]], population: 17600000, currency: 'EUR', mcc: '204',
    regulator: 'ACM (Authority for Consumers and Markets)',
    cities: NL_CITIES,
    operators: [
      op('KPN', 'KPN', '#0066cc', '01', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B8', 10], ['LTE-B20', 10], ['NR-n78', 80]], ['gsm', 'umts', 'lte', 'nr'], 0.42, 25, 30, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('VodafoneZiggo', 'VodafoneZiggo', '#e60000', '02', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 70]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 22, 28),
      op('T-Mobile NL', 'T-Mobile', '#e20074', '03', [['GSM-900', 8], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.28, 20, 25),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 3000000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 2500000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 1800000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 1500000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 1500000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 800000, '2100 MHz FDD'],
      ['LTE-B28', 'lte', 20, 1000000, '700 MHz paired'],
      ['LTE-B40', 'lte', 20, 500000, '2300 MHz TDD'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'NO', name: 'Norway', flag: '🇳🇴', center: [10.0, 62.0], zoom: 5.0,
    bounds: [[57.9, 4.5], [71.2, 31.1]], population: 5400000, currency: 'NOK', mcc: '242',
    regulator: 'Nkom (Norwegian Communications Authority)',
    cities: NO_CITIES,
    operators: [
      op('Telenor Norge', 'Telenor', '#0066cc', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['LTE-B28', 15], ['NR-n78', 80]], ['gsm', 'umts', 'lte', 'nr'], 0.48, 25, 30, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Telia Norge', 'Telia', '#00b2a9', '02', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['LTE-B28', 15], ['NR-n78', 70]], ['gsm', 'umts', 'lte', 'nr'], 0.32, 22, 28),
      op('Ice Norge', 'Ice', '#e60000', '03', [['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['LTE-B28', 10], ['NR-n78', 60]], ['lte', 'nr'], 0.20, 15, 20, { gsm: false, umts: false, epc: true, fiveGC: true, ims: true }),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 1500000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 1200000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 800000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 700000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 800000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 500000, '2100 MHz FDD'],
      ['LTE-B28', 'lte', 20, 700000, '700 MHz paired'],
      ['LTE-B8', 'lte', 10, 400000, '900 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'PL', name: 'Poland', flag: '🇵🇱', center: [19.4, 52.0], zoom: 6.0,
    bounds: [[49.0, 14.1], [54.9, 24.2]], population: 37700000, currency: 'PLN', mcc: '260',
    regulator: 'UKE (Office of Electronic Communications)',
    cities: PL_CITIES,
    operators: [
      op('Orange Polska', 'Orange', '#ff7900', '03', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.26, 18, 30, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Play (P4)', 'Play', '#8e44ad', '06', [['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['LTE-B38', 20], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.28, 17, 35),
      op('T-Mobile Polska', 'T-Mobile', '#e20074', '02', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.27, 19, 30, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Plus (Polkomtel)', 'Plus', '#e67e22', '01', [['GSM-900', 8], ['LTE-B1', 15], ['LTE-B3', 20], ['LTE-B7', 15], ['LTE-B20', 10], ['LTE-B38', 20], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.19, 18, 25),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 2200000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 1700000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 1200000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 900000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 700000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 700000, '2100 MHz FDD'],
      ['LTE-B8', 'lte', 10, 900000, '900 MHz paired'],
      ['LTE-B38', 'lte', 20, 500000, '2600 MHz TDD'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'PT', name: 'Portugal', flag: '🇵🇹', center: [-8.0, 39.5], zoom: 6.5,
    bounds: [[36.9, -9.5], [42.1, -6.2]], population: 10300000, currency: 'EUR', mcc: '268',
    regulator: 'ANACOM (Autoridade Nacional de Comunicações)',
    cities: PT_CITIES,
    operators: [
      op('MEO (Altice)', 'MEO', '#0066cc', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.40, 20, 25, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Vodafone Portugal', 'Vodafone', '#e60000', '02', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 19, 22),
      op('NOS', 'NOS', '#e20074', '03', [['GSM-900', 8], ['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 18, 20),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 1500000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 1200000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 800000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 700000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 800000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 600000, '2100 MHz FDD'],
      ['LTE-B8', 'lte', 10, 400000, '900 MHz paired'],
      ['LTE-B28', 'lte', 20, 500000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'RO', name: 'Romania', flag: '🇷🇴', center: [25.0, 46.0], zoom: 6.0,
    bounds: [[43.6, 20.2], [48.3, 29.7]], population: 19000000, currency: 'RON', mcc: '226',
    regulator: 'ANCOM (Autoritatea Națională pentru Comunicații)',
    cities: RO_CITIES,
    operators: [
      op('Orange Romania', 'Orange', '#ff7900', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.38, 15, 20, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Vodafone Romania', 'Vodafone', '#e60000', '02', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 14, 18),
      op('Digi (RCS & RDS)', 'Digi', '#0066cc', '03', [['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['lte', 'nr'], 0.22, 12, 20, { gsm: false, umts: false, epc: true, fiveGC: true, ims: true }),
      op('Telekom Romania', 'Telekom', '#e20074', '04', [['GSM-900', 8], ['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.10, 13, 15),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 1500000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 1200000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 800000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 700000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 800000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 600000, '2100 MHz FDD'],
      ['LTE-B8', 'lte', 10, 400000, '900 MHz paired'],
      ['LTE-B28', 'lte', 20, 600000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'RS', name: 'Serbia', flag: '🇷🇸', center: [21.0, 44.0], zoom: 7.0,
    bounds: [[42.2, 18.8], [46.2, 23.0]], population: 6700000, currency: 'RSD', mcc: '220',
    regulator: 'RATEL (Regulatory Agency for Electronic Communications and Postal Services)',
    cities: RS_CITIES,
    operators: [
      op('Telekom Srbija', 'Telekom', '#e20074', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.50, 15, 20, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Yettel Serbia', 'Yettel', '#00b2a9', '02', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 14, 18),
      op('A1 Serbia', 'A1', '#e30613', '03', [['GSM-900', 8], ['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.20, 13, 15),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 400000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 300000, '1800 MHz paired'],
      ['LTE-B7', 'lte', 20, 250000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 200000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 150000, '2100 MHz FDD'],
      ['LTE-B1', 'lte', 15, 100000, '2100 MHz paired'],
      ['LTE-B8', 'lte', 10, 80000, '900 MHz paired'],
      ['LTE-B28', 'lte', 20, 150000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'SE', name: 'Sweden', flag: '🇸🇪', center: [16.0, 62.0], zoom: 5.0,
    bounds: [[55.3, 11.0], [69.1, 24.2]], population: 10500000, currency: 'SEK', mcc: '240',
    regulator: 'PTS (Swedish Post and Telecom Authority)',
    cities: SE_CITIES,
    operators: [
      op('Telia Sverige', 'Telia', '#00b2a9', '01', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B8', 10], ['LTE-B20', 10], ['NR-n78', 80]], ['gsm', 'umts', 'lte', 'nr'], 0.45, 25, 30, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Tele2 Sverige', 'Tele2', '#e60000', '02', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 70]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 22, 25),
      op('Telenor Sverige', 'Telenor', '#0066cc', '03', [['GSM-900', 8], ['LTE-B1', 15], ['LTE-B3', 20], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.25, 20, 22),
      op('3 Sverige', 'Tre', '#6b2c91', '04', [['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 70]], ['lte', 'nr'], 0.10, 18, 25, { gsm: false, umts: false, epc: true, fiveGC: true, ims: true }),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 2000000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 1500000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 1000000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 800000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 1000000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 600000, '2100 MHz FDD'],
      ['LTE-B28', 'lte', 20, 700000, '700 MHz paired'],
      ['LTE-B40', 'lte', 20, 400000, '2300 MHz TDD'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'SI', name: 'Slovenia', flag: '🇸🇮', center: [14.5, 46.1], zoom: 7.5,
    bounds: [[45.4, 13.3], [46.9, 16.6]], population: 2100000, currency: 'EUR', mcc: '293',
    regulator: 'AKOS (Agency for Communication Networks and Services)',
    cities: SI_CITIES,
    operators: [
      op('Telekom Slovenije', 'Telekom', '#e20074', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.45, 18, 25, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('A1 Slovenija', 'A1', '#e30613', '02', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 17, 20),
      op('Telemach Slovenija', 'Telemach', '#00b2a9', '03', [['GSM-900', 8], ['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.25, 15, 15),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 300000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 250000, '1800 MHz paired'],
      ['LTE-B7', 'lte', 20, 200000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 200000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 150000, '2100 MHz FDD'],
      ['LTE-B1', 'lte', 15, 100000, '2100 MHz paired'],
      ['LTE-B8', 'lte', 10, 80000, '900 MHz paired'],
      ['LTE-B28', 'lte', 20, 100000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'SK', name: 'Slovakia', flag: '🇸🇰', center: [19.5, 48.7], zoom: 7.4,
    bounds: [[47.7, 16.9], [49.6, 22.6]], population: 5400000, currency: 'EUR', mcc: '231',
    regulator: 'RÚ SR (Regulatory Authority for Electronic Communications and Postal Services)',
    cities: SK_CITIES,
    operators: [
      op('Orange Slovensko', 'Orange', '#ff7900', '01', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.33, 22, 40, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Slovak Telekom', 'Telekom', '#e20074', '02', [['GSM-900', 10], ['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.32, 21, 35, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('O2 Slovakia', 'O2', '#1e64ff', '06', [['GSM-900', 8], ['LTE-B1', 15], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.23, 20, 30),
      op('4ka (SWAN Mobile)', '4ka', '#f5c400', '04', [['LTE-B1', 20], ['LTE-B3', 20], ['LTE-B7', 10], ['NR-n78', 30]], ['lte', 'nr'], 0.08, 15, 25, { gsm: false, umts: false, epc: true, fiveGC: false, ims: false }),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 1800000, '700/800 MHz coverage band (paired 2×N MHz)'],
      ['LTE-B3', 'lte', 20, 1200000, '1800 MHz paired; 4G/2G workhorse band'],
      ['LTE-B8', 'lte', 10, 900000, '900 MHz paired; also usable for GSM'],
      ['LTE-B7', 'lte', 20, 700000, '2600 MHz capacity band'],
      ['NR-n78', 'nr', 100, 500000, '3.5 GHz TDD (paired with 3.4–3.8 GHz)'],
      ['NR-n1', 'nr', 20, 600000, '2100 MHz FDD refarmed to 5G'],
      ['GSM-900', 'gsm', 5, 500000, '2 MHz blocks inside 900 MHz (experimental GSM)'],
      ['LTE-B38', 'lte', 20, 400000, '2600 MHz TDD'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'SM', name: 'San Marino', flag: '🇸🇲', center: [12.4, 43.9], zoom: 11.0,
    bounds: [[43.9, 12.4], [44.0, 12.5]], population: 33000, currency: 'EUR', mcc: '292',
    regulator: 'Italian regulation applies (MISE)',
    cities: SM_CITIES,
    operators: [
      op('Telecom Italia San Marino', 'TIM SM', '#0066cc', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 1.0, 20, 25, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 10, 15000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 12000, '1800 MHz paired'],
      ['NR-n78', 'nr', 50, 10000, '3.5 GHz TDD'],
      ['LTE-B7', 'lte', 20, 10000, '2600 MHz paired'],
      ['LTE-B1', 'lte', 15, 8000, '2100 MHz paired'],
      ['GSM-900', 'gsm', 5, 5000, '900 MHz paired'],
      ['NR-n1', 'nr', 10, 8000, '2100 MHz FDD'],
      ['LTE-B28', 'lte', 10, 8000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'TR', name: 'Turkey', flag: '🇹🇷', center: [35.0, 39.0], zoom: 4.5,
    bounds: [[36.0, 26.0], [42.1, 44.8]], population: 85000000, currency: 'TRY', mcc: '286',
    regulator: 'BTK (Information and Communication Technologies Authority)',
    cities: TR_CITIES,
    operators: [
      op('Turkcell', 'Turkcell', '#e60000', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 100]], ['gsm', 'umts', 'lte', 'nr'], 0.45, 18, 30, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Vodafone Turkey', 'Vodafone', '#e60000', '02', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 80]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 17, 25),
      op('Türk Telekom', 'Türk Telekom', '#0066cc', '03', [['GSM-900', 8], ['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.25, 16, 20),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 5000000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 4000000, '1800 MHz paired'],
      ['LTE-B1', 'lte', 20, 3000000, '2100 MHz paired'],
      ['LTE-B7', 'lte', 20, 3000000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 3000000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 2000000, '2100 MHz FDD'],
      ['LTE-B8', 'lte', 10, 1500000, '900 MHz paired'],
      ['LTE-B28', 'lte', 20, 2000000, '700 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'UA', name: 'Ukraine', flag: '🇺🇦', center: [31.0, 49.0], zoom: 5.0,
    bounds: [[44.4, 22.1], [52.4, 40.2]], population: 41000000, currency: 'UAH', mcc: '255',
    regulator: 'NCEC (National Commission for the State Regulation of Communications and Informatization)',
    cities: UA_CITIES,
    operators: [
      op('Kyivstar', 'Kyivstar', '#0066cc', '01', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 60]], ['gsm', 'umts', 'lte', 'nr'], 0.45, 12, 20, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Vodafone Ukraine', 'Vodafone', '#e60000', '02', [['GSM-900', 10], ['LTE-B3', 20], ['LTE-B7', 20], ['LTE-B20', 10], ['NR-n78', 50]], ['gsm', 'umts', 'lte', 'nr'], 0.30, 11, 18),
      op('Lifecell', 'Lifecell', '#00b2a9', '03', [['GSM-900', 8], ['LTE-B3', 15], ['LTE-B7', 15], ['LTE-B20', 10], ['NR-n78', 40]], ['gsm', 'umts', 'lte', 'nr'], 0.25, 10, 15),
    ],
    pool: pool([
      ['LTE-B20', 'lte', 20, 1000000, '800 MHz paired'],
      ['LTE-B3', 'lte', 20, 800000, '1800 MHz paired'],
      ['LTE-B7', 'lte', 20, 600000, '2600 MHz paired'],
      ['NR-n78', 'nr', 100, 500000, '3.5 GHz TDD'],
      ['NR-n1', 'nr', 20, 400000, '2100 MHz FDD'],
      ['LTE-B1', 'lte', 15, 300000, '2100 MHz paired'],
      ['LTE-B8', 'lte', 10, 200000, '900 MHz paired'],
      ['GSM-900', 'gsm', 5, 100000, '900 MHz paired'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
  {
    code: 'US', name: 'United States', flag: '🇺🇸', center: [-98.5, 39.5], zoom: 4.2,
    bounds: [[24.5, -125.0], [49.4, -66.9]], population: 335000000, currency: 'USD', mcc: '310',
    regulator: 'FCC (Federal Communications Commission)',
    cities: US_CITIES,
    operators: [
      op('AT&T', 'AT&T', '#009fdb', '070', [['GSM-850', 10], ['LTE-B2', 20], ['LTE-B4', 20], ['LTE-B5', 10], ['LTE-B12', 10], ['LTE-B66', 20], ['NR-n5', 10], ['NR-n77', 80], ['NR-n260', 400]], ['gsm', 'umts', 'lte', 'nr'], 0.46, 55, 50, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
      op('Verizon', 'Verizon', '#cd040b', '004', [['LTE-B2', 20], ['LTE-B4', 20], ['LTE-B5', 10], ['LTE-B13', 10], ['LTE-B66', 20], ['NR-n5', 10], ['NR-n77', 140], ['NR-n260', 400], ['NR-n261', 400]], ['lte', 'nr'], 0.28, 60, 50, { gsm: false, umts: false, epc: true, fiveGC: true, ims: true }),
      op('T-Mobile US', 'T-Mobile', '#e20074', '026', [['GSM-1900', 10], ['LTE-B2', 20], ['LTE-B4', 20], ['LTE-B12', 10], ['LTE-B66', 20], ['LTE-B71', 20], ['NR-n41', 100], ['NR-n71', 20], ['NR-n260', 400]], ['gsm', 'umts', 'lte', 'nr'], 0.26, 50, 50, { gsm: true, umts: true, epc: true, fiveGC: true, ims: true }),
    ],
    pool: pool([
      ['LTE-B71', 'lte', 20, 2500000, '600 MHz paired (low-band coverage)'],
      ['LTE-B12', 'lte', 10, 1600000, '700 MHz paired'],
      ['LTE-B5', 'lte', 10, 1800000, '850 MHz paired (cellular)'],
      ['LTE-B66', 'lte', 20, 1600000, 'AWS-3 paired'],
      ['LTE-B2', 'lte', 20, 1400000, '1900 MHz PCS paired'],
      ['LTE-B4', 'lte', 20, 1400000, 'AWS-1 paired'],
      ['NR-n41', 'nr', 100, 1200000, '2.5 GHz TDD'],
      ['NR-n77', 'nr', 100, 1500000, '3.7 GHz C-band TDD'],
      ['NR-n48', 'nr', 40, 400000, 'CBRS 3.55–3.7 GHz (shared access)'],
      ['NR-n261', 'nr', 400, 300000, '28 GHz mmWave TDD'],
    ]),
    spectrumNote: DATA_SOURCE,
  },
];

export const COUNTRIES: CountryDef[] = COUNTRY_DEFS.map((co) => ({
  ...co,
  pool: co.pool.map((p) => ({ ...p, countryCode: co.code })),
}));

export const COUNTRIES_BY_CODE: Record<string, CountryDef> = Object.fromEntries(COUNTRIES.map((x) => [x.code, x]));

export function getCountry(code: string): CountryDef {
  return COUNTRIES_BY_CODE[code] ?? COUNTRIES[0];
}