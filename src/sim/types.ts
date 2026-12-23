// Core domain types for CellNet Sandbox.
// The simulation engine is pure TypeScript and does not import React, MapLibre or Cesium.

export type Tech = 'gsm' | 'umts' | 'lte' | 'nr';
export type Duplex = 'FDD' | 'TDD' | 'SDL' | 'SUL';
export type Fr = 'FR1' | 'FR2';

/** A standardized 3GPP cellular band (not a national license). */
export interface Band {
  id: string;                 // stable id, e.g. 'LTE-B3', 'NR-n78', 'GSM-900'
  tech: Tech;
  bandNumber: number;         // standardized band number (n78 -> 78)
  name: string;               // display name
  duplex: Duplex;
  ulLowMHz?: number;          // uplink range when applicable
  ulHighMHz?: number;
  dlLowMHz?: number;          // downlink range when applicable (TDD: shared range)
  dlHighMHz?: number;
  channelBandwidthsMHz: number[];
  fr?: Fr;                    // 5G NR frequency range
  ref: string;                // 3GPP specification reference
  note?: string;
}

export type CompanyType = 'mno' | 'infra' | 'mvno';

/** Game mode selected at world creation. */
export type WorldMode = 'sandbox' | 'turnaround' | 'career';

/** Failing MNO turnaround scenario baseline & completion state. */
export interface TurnaroundState {
  startedAt: number;
  initialDebt: number;
  initialCash: number;
  initialSubscribers: number;
  initialSatisfaction: number;
  initialCoveragePct: number;
  debtRatePct: number;         // annual interest rate on the player's legacy debt
  reward: number;              // restructuring bonus paid on completion
  completed: boolean;
  completedAt?: number;
}

export interface CareerCompletion {
  stage: number;
  date: number;
  reward: number;
}

/** Career campaign progression (see sim/progression.ts for stage definitions). */
export interface CareerState {
  track: CompanyType;
  stage: number;               // 0-based current stage; stages.length = career complete
  completed: CareerCompletion[];
  totalReward: number;
}

export interface CoreConfig {
  gsm: boolean;     // 2G circuit + packet core
  umts: boolean;    // 3G core
  epc: boolean;     // 4G EPC (MME/SGW/PGW)
  fiveGC: boolean;  // 5G Core (AMF/SMF/UPF)
  ims: boolean;     // IMS for VoLTE / VoNR
}

export interface Tariff {
  id: string;
  operatorId: string;
  name: string;
  type: 'prepaid' | 'postpaid';
  monthlyFee: number;      // EUR
  dataGb: number;          // monthly allowance (0 = none)
  voiceMinutes: number;    // monthly allowance (0 = none)
  sms: number;
  roaming: boolean;
  active: boolean;
  unlimited?: boolean;     // unlimited data option
  speedCapMbps?: number;   // optional speed limit (0/undefined = none)
  fiveG?: boolean;         // includes 5G access (undefined = yes)
  contractMonths?: number; // 0/undefined = no contract
  promoDiscountPct?: number; // promotional discount on monthly fee (0..90)
  // Unlimited variants
  unlimitedData?: boolean;   // truly unlimited data (no fair use)
  unlimitedVoice?: boolean;  // unlimited minutes
  unlimitedSms?: boolean;    // unlimited SMS
  // Fixed broadband specific
  serviceType?: 'mobile' | 'fwa' | 'ftth';  // default 'mobile'
  downloadMbps?: number;   // advertised download speed
  uploadMbps?: number;     // advertised upload speed
  // Enhanced fixed broadband configuration
  dataCapGb?: number;          // data cap in GB (0 = unlimited)
  fairUseThresholdGb?: number; // soft cap before throttling (0 = none)
  setupFee?: number;           // one-time installation/setup fee (EUR)
  routerIncluded?: boolean;    // includes WiFi router
  routerDeposit?: number;      // refundable router deposit (EUR)
  staticIp?: boolean;          // static IP address included
  prioritySupport?: boolean;   // priority customer support
  symmetricSpeed?: boolean;    // symmetric upload/download (FTTH)
  latencyTier?: 'standard' | 'low' | 'gaming'; // latency priority tier
}

export interface MonthlyReport {
  month: number;            // months since world creation
  date: number;
  revenue: number;
  opex: number;
  profit: number;
  revenueBreakdown: { subscriptions: number; dataOverage: number; wholesale: number; leases: number; backhaulLeases: number; roamingIncome: number; fixedBroadband?: number; contracts?: number };
  opexBreakdown: { sites: number; power: number; backhaul: number; spectrumFees: number; employees: number; variableOps: number; wholesaleCost: number; roamingCost: number; leases: number; interest: number };
  subscribers: number;
  churnPct: number;
}

export type AIStrategy = 'coverage' | 'capacity' | 'budget' | 'premium' | 'challenger';

export interface AIDecision {
  day: number;
  date: number;
  action: string;
  detail: string;
}

export interface AIProfile {
  strategy: AIStrategy;
  aggression: number;        // 0..1 appetite for risk / speed of expansion
  priceSensitivity: number;  // 0..1 how strongly tariffs are pushed down
  capexBudgetPct: number;    // share of cash usable for one investment decision
  techFocus: Tech[];         // technologies the operator prioritises
  decisionIntervalDays: number;
  enabled: boolean;
  debt: number;              // outstanding debt (EUR)
  creditLimit: number;       // maximum debt (EUR)
  interestRatePct: number;   // annual interest on debt
  status: 'healthy' | 'stressed' | 'insolvent';
  insolventMonths: number;
  bankrupt: boolean;
  lastDecisionDay?: number;
  decisions: AIDecision[];
  note?: string;
}

export interface Operator {
  id: string;
  name: string;
  shortName: string;
  color: string;
  type: CompanyType;
  isPlayer: boolean;
  reference: boolean;        // reference/incumbent entity (configurable simulation entity)
  countryCode: string;
  cash: number;
  mcc: string;
  mnc: string;
  core: CoreConfig;
  mvnoModel?: 'light' | 'full';
  hostOperatorId?: string;   // MVNO wholesale host
  satisfaction: number;      // 0..100
  subscribers: number;       // mobile subscribers
  fixedSubscribers: number;  // fixed broadband subscribers (FWA + FTTH)
  tariffs: Tariff[];
  hq: { lat: number; lng: number; name: string }; // core PoP location
  employees: number;
  subHistory: { month: number; subs: number; revenue: number; opex: number }[];
  lastReport?: MonthlyReport;
  totalRevenue: number;
  totalOpex: number;
  /** AI strategy & financial state. Present on simulated competitors (and reference incumbents). */
  ai?: AIProfile;
  debt?: number;
  reputation?: number;       // brand reputation 0..100
  bankrupt?: boolean;
  /** Last-month customer statistics (filled by the customer market engine). */
  newSubs?: number;
  churnedSubs?: number;
  churnPct?: number;
  tariffSubs?: Record<string, number>;
  segmentSubs?: Record<string, number>;
  /** Fixed broadband deployments per city */
  fixedDeployments?: Record<string, FixedDeployment>;
  /** Monthly competitor/operator history snapshots (players and AI operators). */
  history?: OperatorSnapshot[];
  /** Mobile app built by this operator */
  mobileApp?: MobileApp;
  /** Active advertising campaigns */
  adCampaigns?: AdCampaign[];
  /** Mobile app & advertising runtime effects */
  appRetentionBoost?: number;
  appAcquisitionBoost?: number;
  appSatisfactionBoost?: number;
  adImpressions?: number;
  adConversions?: number;
  adBrandAwareness?: number;
  adCost?: number;
  adAcquisitionBoost?: number;
  adBrandBoost?: number;
  /** Last month's retail fixed broadband revenue (FWA + FTTH) and roaming benefits for UI. */
  fixedRevenue?: number;
  /** Fixed broadband subscribers served via wholesale resale and their retail revenue (tenant side). */
  fixedWholesaleSubs?: number;
  fixedWholesaleRevenue?: number;
  roamingBoost?: number;
}

/** One monthly snapshot per operator for competitor comparison charts & tables. */
export interface OperatorSnapshot {
  month: number;
  date: number;
  subscribers: number;
  fixedSubscribers: number;
  revenue: number;
  opex: number;
  profit: number;
  cash: number;
  debt: number;
  sites: number;
  cells: number;
  coveragePct: number;
  satisfaction: number;
  reputation: number;
  marketShare: number;     // fraction 0..1 of mobile subscribers
  arpu: number;
  churnPct: number;
  fixedRevenue: number;
  roamingIncome: number;
  roamingCost: number;
  wholesaleRevenue: number;
}

// ---------------------------------------------------------------------------
// Roaming: EU "Roam Like at Home" partner zone and out-of-zone partner deals
// ---------------------------------------------------------------------------

export interface RoamingZoneMembership {
  joinedAt: number;
  feePaid?: number;
}

export interface RoamingPartnerDeal {
  id: string;
  operatorId: string;           // home operator whose subscribers roam out
  partnerId: string;            // external roaming partner (data/roaming catalog id)
  partnerName: string;
  partnerShortName: string;
  partnerCountryCode: string;
  partnerCountryName: string;
  partnerColor?: string;
  wholesalePerGb: number;       // EUR/GB paid by operator to partner for outbound roaming
  inboundPerGb: number;         // EUR/GB paid by partner to operator for inbound roamers
  startDate: number;
  durationMonths: number;
  active: boolean;
  status: 'active' | 'terminated' | 'expired';
  note?: string;
  /** 'bilateral' (default) = outbound + inbound. 'inbound' = inbound-only: partner pays us, no outbound traffic. */
  mode?: 'bilateral' | 'inbound';
}

export interface RoamingSettlement {
  month: number;
  outboundZoneGb: number;
  inboundZoneGb: number;
  zoneCost: number;
  zoneIncome: number;
  partnerOutboundGb: number;
  partnerInboundGb: number;
  partnerCost: number;
  partnerIncome: number;
}

export interface RoamingState {
  /** operatorId -> membership in the European Roam Like at Home partner zone */
  zoneMembers: Record<string, RoamingZoneMembership>;
  /** Out-of-zone/bilateral roaming partner agreements */
  partnerDeals: RoamingPartnerDeal[];
  /** Latest monthly roaming settlement per operator (for UI transparency) */
  lastSettlement?: Record<string, RoamingSettlement>;
}

// ---------------------------------------------------------------------------
// Automated cell tower construction (player automation)
// ---------------------------------------------------------------------------

export type AutoBuildStrategy = 'coverage' | 'capacity' | 'balanced' | 'rural';
export type AutoBuildSiteType = 'auto' | 'greenfield' | 'monopole' | 'lattice' | 'smallcell';

export interface AutoBuildConfig {
  enabled: boolean;
  /** Max investment spend per simulated month (EUR; ignored for free creative-mode player spending). */
  monthlyBudget: number;
  strategy: AutoBuildStrategy;
  siteType: AutoBuildSiteType;
  /** Maximum new sites built per simulated month. */
  maxSitesPerMonth: number;
  /** Preferred radio technologies in order (falls back to other licensed technologies). */
  techPreference: CellTech[];
  /** Runtime statistics persisted with the world. */
  lastRunMonth?: number;
  lastSpent?: number;
  lastSites?: number;
  lastCells?: number;
  totalSpent?: number;
  totalSites?: number;
  totalCells?: number;
  lastMessage?: string;
  /** Runtime budget tracking (persisted with the world). */
  spentThisMonth?: number;
  spentMonthIndex?: number;
  sitesThisMonth?: number;
  cellsThisMonth?: number;
}

/** Validated payload accepted by add/update tariff actions. */
export interface TariffInput {
  name: string;
  type: 'prepaid' | 'postpaid';
  serviceType?: 'mobile' | 'fwa' | 'ftth';
  monthlyFee: number;
  dataGb?: number;
  voiceMinutes?: number;
  sms?: number;
  roaming?: boolean;
  active?: boolean;
  unlimited?: boolean;
  speedCapMbps?: number;
  fiveG?: boolean;
  contractMonths?: number;
  promoDiscountPct?: number;
  unlimitedData?: boolean;
  unlimitedVoice?: boolean;
  unlimitedSms?: boolean;
  downloadMbps?: number;
  uploadMbps?: number;
  dataCapGb?: number;
  fairUseThresholdGb?: number;
  setupFee?: number;
  routerIncluded?: boolean;
  routerDeposit?: number;
  staticIp?: boolean;
  prioritySupport?: boolean;
  symmetricSpeed?: boolean;
  latencyTier?: 'standard' | 'low' | 'gaming';
}

export type SiteType = 'greenfield' | 'monopole' | 'lattice' | 'rooftop' | 'smallcell' | 'indoor' | 'das';
export type SiteStatus = 'active' | 'no_backhaul' | 'outage';

export interface Site {
  id: string;
  name: string;
  ownerId: string;         // owns the physical asset
  type: SiteType;
  lat: number;
  lng: number;
  groundElevM: number;
  groundElevSource: 'terrarium' | 'synthetic' | 'unknown';
  /** Tower/mast height. For rooftop sites: height above the roof surface. */
  towerHeightM: number;
  buildingId?: string;
  buildingHeightM?: number;
  powerCapacityW: number;
  /** Power capacity upgrade level (0 = base, 1 = +50%, 2 = +100%, 3 = +200%, 4 = +400%). */
  powerUpgradeLevel?: number;
  builtAt: number;
  installCost: number;
  monthlyCost: number;
  status: SiteStatus;
  nameIndex: number;
  outageUntil?: number;
  outageReason?: string;
}

export type CellTech = Tech;

export interface Cell {
  id: string;
  siteId: string;
  operatorId: string;      // operator running the radio equipment
  name: string;
  tech: CellTech;
  nrMode?: 'nsa' | 'sa';
  bandId: string;
  licenseId: string;
  bandwidthMHz: number;
  dlCenterMHz: number;
  ulCenterMHz: number;
  sectors: number;
  azimuthDeg: number;      // azimuth of sector 0; further sectors are evenly spaced
  antennaGainDbi: number;
  beamwidthDeg: number;
  tiltDeg: number;
  txPowerDbm: number;      // conducted power per sector
  mimoLayers: number;      // max downlink spatial layers per sector
  massiveMimo: boolean;    // NR beamforming / massive MIMO
  active: boolean;
}

export type LicenseStatus = 'active' | 'experimental' | 'expired';

export interface SpectrumLicense {
  id: string;
  countryCode: string;
  operatorId: string | null;
  bandId: string;
  tech: Tech;
  bandwidthMHz: number;
  dlLowMHz: number;
  dlHighMHz: number;
  ulLowMHz?: number;
  ulHighMHz?: number;
  region?: string;          // geographic restriction (empty = nationwide)
  acquiredAt: number;
  expiresAt: number | null;
  acquisitionCost: number;
  experimental: boolean;
  source: string;
}

export interface SpectrumPoolEntry {
  id: string;
  countryCode: string;
  bandId: string;
  tech: Tech;
  availableMHz: number;
  pricePerMHz: number;      // EUR per MHz for the whole country (already population weighted)
  note: string;
  source: string;
  asOf: string;
}

export type BackhaulType = 'fibre' | 'microwave' | 'satellite';

export interface BackhaulLink {
  id: string;
  type: BackhaulType;
  ownerId: string;
  fromSiteId: string;
  /** Target core PoP operator id, or another site id for relay links. */
  toPopOf?: string;
  toSiteId?: string;
  capacityMbps: number;
  latencyMs: number;
  distanceKm: number;
  installCost: number;
  monthlyCost: number;
  active: boolean;
  obstructed?: boolean;
  leasedTo?: string;
  outageUntil?: number;
  /** Power capacity upgrade level (0 = base, 1 = +50%, 2 = +100%, 3 = +200%) */
  powerUpgradeLevel?: number;
}

/** Fixed broadband deployment in a city */
export interface FixedDeployment {
  cityId: string;              // city name (key)
  cityName: string;
  lat: number;
  lng: number;
  fwaActive: boolean;          // Fixed Wireless Access (uses existing radio coverage)
  fwaDeployedAt?: number;
  ftthActive: boolean;         // Fiber to the Home (requires deployment investment)
  ftthDeployedAt?: number;
  ftthCost: number;            // total deployment cost incurred
  ftthHomesPassed: number;     // number of homes with fiber access
  subscribers: number;         // total fixed broadband subscribers in this city
  revenue: number;             // monthly revenue from this city
  /** Subscribers broken down by access technology (optional, filled by the fixed broadband engine). */
  fwaSubscribers?: number;
  ftthSubscribers?: number;
  /** Monthly gross additions and churn (for transparency). */
  adds?: number;
  churned?: number;
  /** Last month fixed revenue split (retail) */
  fwaRevenue?: number;
  ftthRevenue?: number;
}

/** Wholesale fixed access agreement (FTTH duct/fiber access or FWA resale) */
export interface FixedWholesaleAgreement {
  id: string;
  hostId: string;              // operator owning the fixed infrastructure
  tenantId: string;            // operator buying access
  cityId: string;              // city where access is provided
  type: 'ftth_duct' | 'ftth_fiber' | 'fwa_resale'; // duct access, fiber unbundling, FWA resale
  monthlyFeePerSub: number;    // EUR per subscriber per month
  setupFee: number;            // one-time setup fee
  maxSubscribers?: number;     // capacity limit
  startDate: number;
  durationMonths: number;
  active: boolean;
  status: 'active' | 'pending' | 'rejected' | 'expired' | 'terminated';
  note?: string;
  /** Simulated wholesale subscribers and monthly payment (updated each month). */
  subscribers?: number;
  monthlyPayment?: number;
}

/** Mobile App built by the operator */
export interface MobileApp {
  id: string;
  operatorId: string;
  name: string;
  version: string;
  features: MobileAppFeature[];
  developmentCost: number;
  monthlyMaintenance: number;
  downloads: number;
  activeUsers: number;
  rating: number;        // 1..5
  launchedAt: number;
}

/** Available mobile app features */
export type MobileAppFeatureId = 
  | 'account_management'      // View bills, usage, plan changes
  | 'bill_payment'            // Pay bills in-app
  | 'usage_tracker'           // Real-time data/voice/SMS usage
  | 'store_locator'           // Find nearby stores
  | 'support_chat'            // In-app customer support
  | 'roaming_packages'        // Buy roaming add-ons
  | 'family_sharing'          // Share data across family lines
  | 'loyalty_rewards'         // Points/cashback program
  | 'esim_activation'         // Instant eSIM provisioning
  | 'network_quality_map'     // Coverage map in app
  | 'data_rollover'           // Unused data rolls to next month
  | 'wifi_calling'            // Toggle WiFi calling
  | 'spam_blocker'            // Call/SMS spam protection
  | 'international_calling'   // Cheap international rates
  | 'device_insurance'        // Phone insurance management
  | 'streaming_bundles'       // Netflix/Spotify bundles
  | 'gaming_mode'             // Low latency gaming toggle
  | 'parental_controls'       // Child line management
  | 'business_dashboard';     // SME account management

export interface MobileAppFeature {
  id: MobileAppFeatureId;
  name: string;
  description: string;
  developmentCost: number;   // one-time
  monthlyCost: number;       // ongoing
  retentionBoost: number;    // 0..1 multiplier on churn reduction
  acquisitionBoost: number;  // 0..1 multiplier on new subs
  satisfactionBoost: number; // points added to satisfaction
  unlockedByDefault: boolean;
}

/** Advertising campaign */
export interface AdCampaign {
  id: string;
  operatorId: string;
  name: string;
  channel: 'tv' | 'radio' | 'online' | 'social' | 'outdoor' | 'sponsorship';
  targetSegment: SegmentId | 'all';
  monthlyBudget: number;
  startMonth: number;
  endMonth?: number;
  active: boolean;
  impressions: number;
  clicks: number;
  conversions: number;       // new subscribers attributed
  brandAwareness: number;    // 0..100
}

/** Auction band entry with "new/experimental" flag */
export interface AuctionBandEntry {
  bandId: string;
  tech: Tech;
  bandwidthMHz: number;
  pricePerMHz: number;
  note: string;
  isNewBand: boolean;        // true for newly released/experimental bands
  hypeFactor: number;        // 1..3 multiplier on AI bidding aggression
}

export type AgreementType = 'passive' | 'moran' | 'mocn' | 'roaming' | 'mvno_wholesale' | 'fixed_wholesale';

export interface Agreement {
  id: string;
  type: AgreementType;
  hostId: string;
  tenantId: string;
  siteIds: string[];           // passive sharing: shared sites (empty = all host sites)
  technologies: CellTech[];
  wholesalePerGb: number;      // EUR per GB for MOCN / roaming / MVNO
  fixedMonthly: number;        // EUR per month (agreement level)
  perSubMonthly: number;       // EUR per subscriber per month (MVNO)
  dataAllowanceGb: number;     // MVNO allowance per subscriber
  startDate: number;
  durationMonths: number;
  active: boolean;
  status: 'active' | 'pending' | 'rejected' | 'expired';
  note?: string;
}

export interface SimEvent {
  id: string;
  time: number;
  severity: 'info' | 'warning' | 'alarm';
  category: string;
  operatorId?: string;
  message: string;
  siteId?: string;
  cellId?: string;
}

export interface WorldSettings {
  creativeMode: boolean;
  experimentalMode: boolean;   // allow experimental / impossible configurations
  floorHeightM: number;        // building:levels -> height estimate
  terrainExaggeration: number;
  showBuildings: boolean;
  showCoverage: boolean;
  showTowers: boolean;
  autoBackhaul: boolean;
  aiEnabled: boolean;          // AI competitors make daily decisions
  auctionsEnabled: boolean;    // regulator schedules spectrum auctions
  /** Include non-standard/frontier spectrum lots (low band, L-band, 5/6 GHz, mmWave, microwave, radar, sub-THz) in auctions. */
  frontierSpectrum: boolean;
  bankruptcyEnabled: boolean;  // insolvent AI operators can be restructured / go bankrupt
  /** Automated cell tower construction for the player's company. */
  autoBuild: AutoBuildConfig;
  /** Rendering quality preset: performance (fast), normal (balanced), high (best visuals). */
  graphicsQuality: GraphicsQuality;
  /** Show the advisor helper on the right side with suggested next steps. */
  advisorEnabled: boolean;
}

export type GraphicsQuality = 'performance' | 'normal' | 'high';

export type TechMarketingKey = 'umts' | 'lte' | 'nrNsa' | 'nrSa';

/** Marketing names the player uses for network technologies (purely branding). */
export interface MarketingNames {
  umts: string;
  lte: string;
  nrNsa: string;
  nrSa: string;
}

export type ContractSector = 'rail' | 'aviation' | 'venue' | 'enterprise' | 'transport' | 'public';

/** A business-to-business contract offer (rail Wi-Fi, airport, venue, enterprise private network...). */
export interface B2BContractOffer {
  id: string;
  clientName: string;
  sector: ContractSector;
  cityName: string;
  lat: number;
  lng: number;
  monthlyFee: number;         // EUR per month paid by the client
  setupCost: number;          // EUR paid once by the operator to start the contract
  durationMonths: number;
  serviceCostPct: number;     // share of the monthly fee that is operating cost (0..1)
  requirement: string;        // human-readable network requirement
  expiresAt: number;          // simulation time when the offer is withdrawn
  signed: boolean;
}

/** A signed B2B service contract with recurring revenue. */
export interface B2BContract {
  id: string;
  operatorId: string;
  offerId: string;
  clientName: string;
  sector: ContractSector;
  cityName: string;
  monthlyFee: number;
  setupCost: number;
  serviceCostPct: number;
  startDate: number;
  monthsTotal: number;
  monthsLeft: number;
  status: 'active' | 'completed' | 'cancelled';
  cancelledAt?: number;
}

export interface PartnerState {
  offers: B2BContractOffer[];
  contracts: B2BContract[];
  lastRefreshMonth?: number;
}

export type ReactionSentiment = 'love' | 'like' | 'annoyed' | 'angry';

/** A customer reaction generated from last month's network and market results. */
export interface CustomerReaction {
  id: string;
  time: number;
  month: number;
  operatorId: string;
  sentiment: ReactionSentiment;
  topic: string;
  message: string;
}

// ---------------------------------------------------------------------------
// Spectrum auctions
// ---------------------------------------------------------------------------

export type AuctionFormat = 'clock' | 'simultaneous';
export type AuctionStatus = 'upcoming' | 'running' | 'ended';

export interface AuctionBid {
  round: number;
  operatorId: string;
  amount: number;
  time: number;
}

export interface AuctionLot {
  id: string;
  bandId: string;
  tech: Tech;
  bandwidthMHz: number;
  region: string;              // geographic license area (empty = nationwide)
  reservePrice: number;
  currentBid: number;
  leaderId: string | null;
  minIncrementPct: number;
  durationYears: number;
  status: 'open' | 'sold' | 'unsold' | 'withdrawn';
  bids: AuctionBid[];
  /** True for non-standard/frontier sandbox lots from bands not normally sold in this country. */
  frontier?: boolean;
  /** Why this band is unusual (shown in the auction UI). */
  frontierNote?: string;
}

export interface Auction {
  id: string;
  countryCode: string;
  title: string;
  format: AuctionFormat;
  status: AuctionStatus;
  round: number;
  maxRounds: number;
  roundHours: number;          // simulated hours per bidding round
  announcedAt: number;
  startAt: number;
  roundEndsAt: number;
  endedAt?: number;
  lots: AuctionLot[];
  participants: string[];
  note?: string;
}

// ---------------------------------------------------------------------------
// Customers & population
// ---------------------------------------------------------------------------

export type SegmentId = 'budget' | 'premium' | 'heavy' | 'light' | 'rural' | 'business' | 'student';

export interface PopulationArea {
  id: string;
  name: string;
  cityName: string;
  lat: number;
  lng: number;
  population: number;
  kind: 'urban' | 'suburban' | 'rural';
  commuteTo?: string;          // area id of the workplace / city centre (mobility)
}

export interface SegmentWeights {
  coverage: number;
  speed: number;
  price: number;
  data: number;
  brand: number;
  reliability: number;
  fiveG: number;
}

export interface CustomerSegmentDef {
  id: SegmentId;
  name: string;
  weight: number;              // base share of population
  weights: SegmentWeights;
  usageGb: number;             // average monthly mobile data use
  fairFee: number;             // what the segment considers a fair monthly fee (EUR)
  churnSensitivity: number;    // 0.5..2 multiplier on switching speed
  ruralBias: number;           // extra weight in rural areas (1 = neutral)
  urbanBias: number;           // extra weight in urban areas
  description: string;
}

export interface CustomerCohort {
  areaId: string;
  segment: SegmentId;
  operatorId: string;
  tariffId: string;
  subscribers: number;
  satisfaction: number;        // 0..100, gradually updated
}

export interface AreaQuality {
  found: boolean;
  dlMbps: number;
  ulMbps: number;
  latencyMs: number;
  rsrp: number;
  sinr: number;
  load: number;
  has5G: boolean;
  tech: string;
}

export interface CustomerMonthStats {
  month: number;
  totalSubscribers: number;
  addressable: number;
  arpu: Record<string, number>;
  avgUsageGb: Record<string, number>;
  newSubs: Record<string, number>;
  churnedSubs: Record<string, number>;
  churnPct: Record<string, number>;
  complaints: Record<string, number>;
  coverageDissatisfaction: Record<string, number>;
  satisfaction: Record<string, number>;
  marketShare: Record<string, number>;
  dataTrafficGb: Record<string, number>;
  segmentSubs: Record<string, Record<string, number>>; // segment -> operator -> subscribers
  outageHours: number;
}

export interface CustomerHistoryPoint {
  month: number;
  share: Record<string, number>;
  arpu: Record<string, number>;
  churnPct: Record<string, number>;
  avgUsageGb: Record<string, number>;
  satisfaction: Record<string, number>;
}

export interface CustomerModel {
  areas: PopulationArea[];
  cohorts: CustomerCohort[];
  /** operatorId -> areaId -> serving cells with load share (for traffic demand) */
  serving: Record<string, Record<string, { cellId: string; share: number }[]>>;
  /** operatorId -> areaId -> network quality snapshot from the last monthly evaluation */
  quality: Record<string, Record<string, AreaQuality>>;
  /** areaId -> outage hours accumulated in the current month */
  outageHours: Record<string, number>;
  lastMonth?: CustomerMonthStats;
  history: CustomerHistoryPoint[];
}

export interface HistoryPoint {
  month: number;
  date: number;
  subs: number;
  revenue: number;
  opex: number;
  sites: number;
  cells: number;
  coveragePct: number;
  avgDlMbps: number;
  avgUlMbps: number;
  avgRsrp: number;
  avgSinr: number;
  cellUtil: number;
  backhaulUtil: number;
  techMix: Record<CellTech, number>;
}

/** Technology research tree (simulation). Projects take simulated months and give lasting company bonuses. */
export type ResearchField = 'radio' | 'core' | 'operations';

export interface ResearchEffects {
  /** Downlink throughput bonus in percent for this operator. */
  capacityPct?: number;
  /** Extra downlink throughput bonus in percent for 3G (UMTS/HSPA) cells only. */
  umtsCapacityPct?: number;
  /** Receiver sensitivity gain in dB: extends usable signal range. */
  sensitivityDb?: number;
  /** Network latency reduction in percent. */
  latencyPct?: number;
  /** Power operating cost reduction in percent. */
  powerOpexPct?: number;
  /** Staff operating cost reduction in percent. */
  staffOpexPct?: number;
  /** Variable operations cost reduction in percent. */
  variableOpexPct?: number;
}

export interface ResearchProjectDef {
  id: string;
  name: string;
  field: ResearchField;
  tier: number;
  description: string;
  cost: number;              // EUR paid once when research starts
  months: number;            // simulated months to complete
  requires: string[];        // prerequisite project ids
  effects: ResearchEffects;
}

export interface OperatorResearchState {
  completed: string[];       // finished project ids
  activeId: string | null;   // project currently in research
  activeMonths: number;      // simulated months already invested in the active project
  totalSpent: number;
  completedAt?: Record<string, number>; // project id -> month index of completion
}

export interface ResearchState {
  operators: Record<string, OperatorResearchState>;
}

export interface WorldState {
  version: number;
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  countryCode: string;
  mapCenter: [number, number];
  mapZoom: number;
  companyId: string;
  date: number;                 // simulation time (epoch ms)
  speed: number;                // simulation multiplier; 0 = paused
  monthIndex: number;
  operators: Operator[];
  sites: Site[];
  cells: Cell[];
  licenses: SpectrumLicense[];
  pool: SpectrumPoolEntry[];
  backhaul: BackhaulLink[];
  agreements: Agreement[];
  fixedWholesaleAgreements: FixedWholesaleAgreement[];
  events: SimEvent[];
  settings: WorldSettings;
  history: HistoryPoint[];
  /** Runtime network state derived by the engine (persisted for continuity). */
  cellLoad: Record<string, number>;
  cellUsers: Record<string, number>;
  coveragePct: Record<string, number>; // operator id -> population coverage %
  nextId: number;
  nameCounters: Record<string, number>;
  /** cellId -> simulation time of the last congestion alarm */
  alarms?: Record<string, number>;
  /** Spectrum auctions (upcoming, running, ended history). */
  auctions: Auction[];
  /** Customer cohorts, population areas and monthly customer statistics. */
  customers: CustomerModel;
  /** Last simulated day index processed by the daily AI/auction tick. */
  aiDay?: number;
  /** Game mode: free sandbox, failing-MNO turnaround challenge, or career campaign. */
  mode?: WorldMode;
  /** Turnaround baseline (present when mode === 'turnaround'). */
  turnaround?: TurnaroundState;
  /** Career progression (present when mode === 'career'). */
  career?: CareerState;
  /** Mobile apps built by operators */
  mobileApps?: Record<string, MobileApp>;
  /** All advertising campaigns */
  adCampaigns?: AdCampaign[];
  /** Auction band entries (including new/experimental bands) */
  auctionBands?: AuctionBandEntry[];
  /** European Roam Like at Home zone membership + external roaming partner deals. */
  roaming?: RoamingState;
  /** Technology research progress for every operator. */
  research?: ResearchState;
  /** Player's marketing names for network technologies. */
  marketing?: MarketingNames;
  /** B2B contract offers and signed contracts. */
  partners?: PartnerState;
  /** Recent customer reactions (simulated social feedback). */
  reactions?: CustomerReaction[];
}

export interface DeviceProfile {
  id: string;
  name: string;
  tier: 'low-end' | 'mid-range' | 'flagship';
  techs: CellTech[];
  bands: string[];            // band ids supported (e.g. 'LTE-B3', 'NR-n78')
  nrModes: ('nsa' | 'sa')[];
  maxBandwidthLteMHz: number;
  maxBandwidthNrMHz: number;
  mimoLayers: number;
  maxModulationBits: 2 | 4 | 6 | 8;
  ca: boolean;
  maxCarriers: number;
  maxAggregatedBW_MHz: number;
  vonr: boolean;
  note: string;
}

export interface City {
  name: string;
  lat: number;
  lng: number;
  population: number;
}

export interface ReferenceOperatorDef {
  name: string;
  shortName: string;
  color: string;
  mnc: string;
  licenses: { bandId: string; bandwidthMHz: number }[];
  technologies: CellTech[];
  core: CoreConfig;
  initialSubscribersShare: number; // share of national market
  tariff: { name: string; monthlyFee: number; dataGb: number };
}

export interface PoolDef {
  bandId: string;
  tech: Tech;
  availableMHz: number;
  pricePerMHz: number; // EUR per MHz, whole country
  note: string;
  source: string;
  asOf: string;
}

export interface CountryDef {
  code: string;
  name: string;
  flag: string;
  center: [number, number];
  zoom: number;
  bounds: [[number, number], [number, number]]; // [[south, west], [north, east]]
  population: number;
  currency: string;
  mcc: string;
  regulator: string;
  cities: City[];
  operators: ReferenceOperatorDef[];
  pool: PoolDef[];
  spectrumNote: string;
}
