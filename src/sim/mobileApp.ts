// Mobile App feature catalog and advertising constants
import type { MobileAppFeature, MobileAppFeatureId, AdCampaign, SegmentId, WorldState, Operator } from './types';
export type { MobileAppFeatureId };

// ============================================================================
// Mobile App Feature Catalog
// ============================================================================

export const MOBILE_APP_FEATURES: Record<MobileAppFeatureId, MobileAppFeature> = {
  account_management: {
    id: 'account_management',
    name: 'Account Management',
    description: 'View bills, usage, change plans, update profile',
    developmentCost: 50_000,
    monthlyCost: 2_000,
    retentionBoost: 0.05,
    acquisitionBoost: 0.02,
    satisfactionBoost: 3,
    unlockedByDefault: true,
  },
  bill_payment: {
    id: 'bill_payment',
    name: 'Bill Payment',
    description: 'Pay bills instantly via card, bank transfer, or digital wallet',
    developmentCost: 80_000,
    monthlyCost: 5_000,
    retentionBoost: 0.08,
    acquisitionBoost: 0.03,
    satisfactionBoost: 5,
    unlockedByDefault: true,
  },
  usage_tracker: {
    id: 'usage_tracker',
    name: 'Usage Tracker',
    description: 'Real-time data, voice, SMS usage with alerts',
    developmentCost: 60_000,
    monthlyCost: 3_000,
    retentionBoost: 0.1,
    acquisitionBoost: 0.05,
    satisfactionBoost: 7,
    unlockedByDefault: true,
  },
  store_locator: {
    id: 'store_locator',
    name: 'Store Locator',
    description: 'Find nearest retail stores, opening hours, book appointments',
    developmentCost: 30_000,
    monthlyCost: 1_500,
    retentionBoost: 0.03,
    acquisitionBoost: 0.02,
    satisfactionBoost: 2,
    unlockedByDefault: false,
  },
  support_chat: {
    id: 'support_chat',
    name: 'Support Chat',
    description: 'In-app live chat with customer service agents',
    developmentCost: 100_000,
    monthlyCost: 15_000,
    retentionBoost: 0.12,
    acquisitionBoost: 0.05,
    satisfactionBoost: 10,
    unlockedByDefault: false,
  },
  roaming_packages: {
    id: 'roaming_packages',
    name: 'Roaming Packages',
    description: 'Buy daily/weekly/monthly roaming data bundles',
    developmentCost: 70_000,
    monthlyCost: 4_000,
    retentionBoost: 0.08,
    acquisitionBoost: 0.04,
    satisfactionBoost: 5,
    unlockedByDefault: false,
  },
  family_sharing: {
    id: 'family_sharing',
    name: 'Family Sharing',
    description: 'Share data pool across up to 5 family lines',
    developmentCost: 120_000,
    monthlyCost: 8_000,
    retentionBoost: 0.15,
    acquisitionBoost: 0.1,
    satisfactionBoost: 8,
    unlockedByDefault: false,
  },
  loyalty_rewards: {
    id: 'loyalty_rewards',
    name: 'Loyalty Rewards',
    description: 'Points per € spent, redeem for devices, data, or bill credits',
    developmentCost: 150_000,
    monthlyCost: 10_000,
    retentionBoost: 0.18,
    acquisitionBoost: 0.08,
    satisfactionBoost: 10,
    unlockedByDefault: false,
  },
  esim_activation: {
    id: 'esim_activation',
    name: 'eSIM Activation',
    description: 'Instant eSIM provisioning without physical SIM',
    developmentCost: 80_000,
    monthlyCost: 3_000,
    retentionBoost: 0.05,
    acquisitionBoost: 0.12,
    satisfactionBoost: 8,
    unlockedByDefault: false,
  },
  network_quality_map: {
    id: 'network_quality_map',
    name: 'Network Quality Map',
    description: 'Interactive coverage map with speed test integration',
    developmentCost: 90_000,
    monthlyCost: 5_000,
    retentionBoost: 0.06,
    acquisitionBoost: 0.07,
    satisfactionBoost: 5,
    unlockedByDefault: false,
  },
  data_rollover: {
    id: 'data_rollover',
    name: 'Data Rollover',
    description: 'Unused data rolls over to next month (up to 2x plan)',
    developmentCost: 40_000,
    monthlyCost: 2_000,
    retentionBoost: 0.1,
    acquisitionBoost: 0.06,
    satisfactionBoost: 6,
    unlockedByDefault: false,
  },
  wifi_calling: {
    id: 'wifi_calling',
    name: 'WiFi Calling',
    description: 'Make calls over WiFi with seamless handover',
    developmentCost: 100_000,
    monthlyCost: 5_000,
    retentionBoost: 0.08,
    acquisitionBoost: 0.05,
    satisfactionBoost: 7,
    unlockedByDefault: false,
  },
  spam_blocker: {
    id: 'spam_blocker',
    name: 'Spam Blocker',
    description: 'AI-powered call and SMS spam filtering',
    developmentCost: 60_000,
    monthlyCost: 4_000,
    retentionBoost: 0.07,
    acquisitionBoost: 0.04,
    satisfactionBoost: 6,
    unlockedByDefault: false,
  },
  international_calling: {
    id: 'international_calling',
    name: 'International Calling',
    description: 'Low-rate international minutes bundles',
    developmentCost: 50_000,
    monthlyCost: 3_000,
    retentionBoost: 0.05,
    acquisitionBoost: 0.08,
    satisfactionBoost: 4,
    unlockedByDefault: false,
  },
  device_insurance: {
    id: 'device_insurance',
    name: 'Device Insurance',
    description: 'Phone insurance with in-app claims and replacement',
    developmentCost: 120_000,
    monthlyCost: 8_000,
    retentionBoost: 0.1,
    acquisitionBoost: 0.06,
    satisfactionBoost: 5,
    unlockedByDefault: false,
  },
  streaming_bundles: {
    id: 'streaming_bundles',
    name: 'Streaming Bundles',
    description: 'Netflix, Spotify, Disney+ included with premium plans',
    developmentCost: 200_000,
    monthlyCost: 25_000, // content licensing
    retentionBoost: 0.2,
    acquisitionBoost: 0.15,
    satisfactionBoost: 12,
    unlockedByDefault: false,
  },
  gaming_mode: {
    id: 'gaming_mode',
    name: 'Gaming Mode',
    description: 'Low-latency network priority toggle for mobile gaming',
    developmentCost: 80_000,
    monthlyCost: 4_000,
    retentionBoost: 0.06,
    acquisitionBoost: 0.08,
    satisfactionBoost: 8,
    unlockedByDefault: false,
  },
  parental_controls: {
    id: 'parental_controls',
    name: 'Parental Controls',
    description: 'Content filtering, screen time, location for child lines',
    developmentCost: 90_000,
    monthlyCost: 5_000,
    retentionBoost: 0.08,
    acquisitionBoost: 0.05,
    satisfactionBoost: 5,
    unlockedByDefault: false,
  },
  business_dashboard: {
    id: 'business_dashboard',
    name: 'Business Dashboard',
    description: 'SME multi-line management, pooled data, analytics',
    developmentCost: 180_000,
    monthlyCost: 12_000,
    retentionBoost: 0.12,
    acquisitionBoost: 0.1,
    satisfactionBoost: 7,
    unlockedByDefault: false,
  },
};

// Default features available at launch
export const DEFAULT_APP_FEATURES: MobileAppFeatureId[] = [
  'account_management', 'bill_payment', 'usage_tracker'
];

// Feature unlock cost multiplier per additional feature
export const FEATURE_UNLOCK_MULTIPLIER = 1.3;

// ============================================================================
// Advertising Channel Definitions
// ============================================================================

export const AD_CHANNELS = {
  tv: {
    name: 'Television',
    costPerImpression: 0.008,    // CPM €8
    conversionRate: 0.0015,      // 0.15% of impressions -> sub
    brandAwarenessPerImpression: 0.00002,
    minBudget: 50_000,
    maxReach: 0.8,               // 80% of population
    description: 'Broad reach, high brand awareness, expensive',
  },
  radio: {
    name: 'Radio',
    costPerImpression: 0.003,    // CPM €3
    conversionRate: 0.001,
    brandAwarenessPerImpression: 0.00001,
    minBudget: 10_000,
    maxReach: 0.5,
    description: 'Good local reach, cheaper than TV',
  },
  online: {
    name: 'Online Display',
    costPerImpression: 0.002,    // CPM €2
    conversionRate: 0.0025,
    brandAwarenessPerImpression: 0.000008,
    minBudget: 5_000,
    maxReach: 0.6,
    description: 'Targeted, measurable, good conversion',
  },
  social: {
    name: 'Social Media',
    costPerImpression: 0.0015,   // CPM €1.5
    conversionRate: 0.003,
    brandAwarenessPerImpression: 0.000012,
    minBudget: 3_000,
    maxReach: 0.7,
    description: 'Highly targeted, viral potential, younger demographics',
  },
  outdoor: {
    name: 'Outdoor (Billboards/Transit)',
    costPerImpression: 0.004,    // CPM €4
    conversionRate: 0.0008,
    brandAwarenessPerImpression: 0.000015,
    minBudget: 20_000,
    maxReach: 0.4,
    description: 'High visibility in urban areas, brand building',
  },
  sponsorship: {
    name: 'Sports/Event Sponsorship',
    costPerImpression: 0.01,     // CPM €10
    conversionRate: 0.0005,
    brandAwarenessPerImpression: 0.00003,
    minBudget: 100_000,
    maxReach: 0.3,
    description: 'Premium brand association, loyalty boost',
  },
} as const;

export type AdChannelId = keyof typeof AD_CHANNELS;

// ============================================================================
// Helper functions
// ============================================================================

export function getFeature(id: MobileAppFeatureId): MobileAppFeature {
  return MOBILE_APP_FEATURES[id];
}

export function calculateAppDevelopmentCost(features: MobileAppFeatureId[]): number {
  return features.reduce((sum, id) => sum + MOBILE_APP_FEATURES[id].developmentCost, 0);
}

export function calculateAppMonthlyCost(features: MobileAppFeatureId[]): number {
  return features.reduce((sum, id) => sum + MOBILE_APP_FEATURES[id].monthlyCost, 0);
}

export function calculateAppRetentionBoost(features: MobileAppFeatureId[]): number {
  return 1 - features.reduce((prod, id) => prod * (1 - MOBILE_APP_FEATURES[id].retentionBoost), 1);
}

export function calculateAppAcquisitionBoost(features: MobileAppFeatureId[]): number {
  return 1 - features.reduce((prod, id) => prod * (1 - MOBILE_APP_FEATURES[id].acquisitionBoost), 1);
}

export function calculateAppSatisfactionBoost(features: MobileAppFeatureId[]): number {
  return features.reduce((sum, id) => sum + MOBILE_APP_FEATURES[id].satisfactionBoost, 0);
}