// Customer segments used by the customer & population simulation.
//
// These are SIMULATED market segments, not statements about real people. The weights
// describe how much each segment cares about a factor when choosing an operator
// (they sum to 1 per segment). Usage and fair-fee values are configurable estimates
// for gameplay, in the spirit of public mobile-market statistics.

import type { CustomerSegmentDef, SegmentId } from '../sim/types';

export const CUSTOMER_SEGMENTS: CustomerSegmentDef[] = [
  {
    id: 'budget', name: 'Budget customers', weight: 0.20,
    weights: { coverage: 0.25, speed: 0.05, price: 0.40, data: 0.15, brand: 0.05, reliability: 0.10, fiveG: 0.00 },
    usageGb: 4.5, fairFee: 10, churnSensitivity: 1.2, ruralBias: 0.9, urbanBias: 1.0,
    description: 'Highly price-sensitive. Tolerates lower speeds. Wants basic coverage and a low monthly fee.',
  },
  {
    id: 'premium', name: 'Premium customers', weight: 0.12,
    weights: { coverage: 0.20, speed: 0.20, price: 0.05, data: 0.10, brand: 0.15, reliability: 0.15, fiveG: 0.15 },
    usageGb: 22, fairFee: 30, churnSensitivity: 0.7, ruralBias: 0.5, urbanBias: 1.5,
    description: 'Pays for quality. Values strong coverage, high speed, 5G and reliability.',
  },
  {
    id: 'heavy', name: 'Heavy data users', weight: 0.15,
    weights: { coverage: 0.15, speed: 0.25, price: 0.15, data: 0.30, brand: 0.05, reliability: 0.05, fiveG: 0.05 },
    usageGb: 38, fairFee: 22, churnSensitivity: 1.0, ruralBias: 0.6, urbanBias: 1.3,
    description: 'Streams and downloads a lot. Cares about data allowance, throughput and congestion.',
  },
  {
    id: 'light', name: 'Light users', weight: 0.18,
    weights: { coverage: 0.30, speed: 0.05, price: 0.35, data: 0.05, brand: 0.10, reliability: 0.15, fiveG: 0.00 },
    usageGb: 1.5, fairFee: 8, churnSensitivity: 0.8, ruralBias: 1.2, urbanBias: 0.8,
    description: 'Mostly calls and messaging. Low data use. Wants a cheap and simple plan.',
  },
  {
    id: 'rural', name: 'Rural customers', weight: 0.13,
    weights: { coverage: 0.45, speed: 0.05, price: 0.20, data: 0.05, brand: 0.05, reliability: 0.20, fiveG: 0.00 },
    usageGb: 6, fairFee: 12, churnSensitivity: 1.1, ruralBias: 2.4, urbanBias: 0.4,
    description: 'Prioritises geographic coverage and reliability where they live.',
  },
  {
    id: 'business', name: 'Business customers', weight: 0.08,
    weights: { coverage: 0.20, speed: 0.20, price: 0.10, data: 0.05, brand: 0.15, reliability: 0.25, fiveG: 0.05 },
    usageGb: 18, fairFee: 28, churnSensitivity: 0.55, ruralBias: 0.5, urbanBias: 1.8,
    description: 'Values reliability, service quality and contract guarantees. Higher revenue.',
  },
  {
    id: 'student', name: 'Young & student customers', weight: 0.14,
    weights: { coverage: 0.10, speed: 0.15, price: 0.35, data: 0.30, brand: 0.05, reliability: 0.05, fiveG: 0.00 },
    usageGb: 26, fairFee: 9, churnSensitivity: 1.5, ruralBias: 0.6, urbanBias: 1.4,
    description: 'Price-sensitive, heavy social media and video use. Reacts strongly to promotions.',
  },
];

export const SEGMENTS_BY_ID: Record<SegmentId, CustomerSegmentDef> = Object.fromEntries(
  CUSTOMER_SEGMENTS.map((s) => [s.id, s]),
) as Record<SegmentId, CustomerSegmentDef>;
