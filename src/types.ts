export type MarketSource = 'phoenix' | 'jupiter';
export type MarketKind = 'perp' | 'prediction';

export type SourceHealthState = 'live' | 'connecting' | 'stale' | 'unavailable';

export interface SourceStatus {
  source: MarketSource;
  label: string;
  transport: string;
  state: SourceHealthState;
  lastUpdatedAt: number | null;
  itemCount: number;
  /** Total markets expected from the source, when known before loading completes. */
  expectedCount?: number | null;
  droppedCount: number;
  errorMessage: string | null;
}

export type DirectionLabel =
  | 'Bullish'
  | 'Bearish'
  | 'Crowded Long'
  | 'Crowded Short'
  | 'Short Squeeze Setup'
  | 'Neutral'
  | 'Yes Favored'
  | 'No Favored'
  | 'Contested';

export type RiskLevel = 'Low' | 'Medium' | 'High';
export type StrengthTier = 'Strong' | 'Moderate' | 'Watch';

export interface ScoreComponent {
  id: string;
  label: string;
  rawDisplay: string;
  points: number;
  maxPoints: number;
  formulaHint: string;
}

export interface DeterministicScore {
  direction: DirectionLabel;
  directionPolarity: 'positive' | 'negative' | 'warning' | 'neutral';
  strength: number; // 0..100
  strengthTier: StrengthTier;
  riskScore: number; // 0..100
  risk: RiskLevel;
  reasons: string[];
  strengthComponents: ScoreComponent[];
  riskComponents: ScoreComponent[];
}

export interface PerpMetrics {
  symbol: string;
  name: string;
  assetClass: string;
  logoUri: string | null;
  markPx: number;
  oraclePx: number;
  midPx: number;
  prevDayPx: number;
  change24hPct: number;
  basisBps: number;
  funding1hPct: number; // raw WS funding field, already in % per hour (e.g. 0.00125 => 0.00125%/h)
  fundingAprPct: number;
  fundingExcess1hPct: number;
  openInterestBase: number;
  openInterestUsd: number;
  openInterestCapBase: number | null;
  oiCapUtilizationPct: number | null;
  volume24hUsd: number;
  maxLeverage: number;
  isAfterHours: boolean;
  sessionPriceDeltaPct: number;
  sessionFundingDeltaBps: number;
  slot: number | null;
}

export interface PredictionSubMarket {
  marketId: string;
  title: string;
  status: string;
  provider: string;
  buyYesUsd: number;
  sellYesUsd: number;
  buyNoUsd: number;
  sellNoUsd: number;
  yesProbPct: number;
  spreadPp: number;
  volumeUsd: number;
  closeTimeSec: number | null;
  rulesPrimary: string;
}

export interface PredictionMetrics {
  eventId: string;
  slug: string;
  title: string;
  category: string;
  subcategory: string;
  imageUrl: string | null;
  provider: string;
  volume24hUsd: number;
  totalVolumeUsd: number;
  freshFlowPct: number;
  closeTimeIso: string | null;
  headlineMarket: PredictionSubMarket;
  subMarkets: PredictionSubMarket[];
  sessionProbDeltaPp: number;
}

export interface OpportunityItem {
  id: string; // e.g. 'phoenix:BTC' or 'jupiter:POLY-89502'
  source: MarketSource;
  marketType: MarketKind;
  assetTag: string; // normalized asset symbol e.g. 'BTC', 'SOL', 'ETH', 'NVDA', 'MACRO'
  title: string;
  subtitle: string;
  deepLink: string;
  capturedAt: number;
  isStale: boolean;
  score: DeterministicScore;
  perp?: PerpMetrics;
  prediction?: PredictionMetrics;
}

export interface SentimentPair {
  asset: string;
  perpItem: OpportunityItem;
  predictionItem: OpportunityItem;
  alignment: 'Aligned Bullish' | 'Aligned Bearish' | 'Divergent' | 'Mixed / Neutral';
  summary: string;
}

export interface MarketSnapshotRecord {
  id: string;
  source: MarketSource;
  marketId: string;
  marketType: MarketKind;
  capturedAt: number;
  primaryValue: number; // markPx for perps, yesProbPct for prediction
  secondaryValue: number; // funding1hPct for perps, spreadPp for prediction
}

export interface PhoenixOrderbookSnapshot {
  symbol: string;
  slot: number;
  mid: number | null;
  bids: Array<[number, number]>;
  asks: Array<[number, number]>;
  spreadBps: number | null;
  fetchedAt: number;
}

export interface JupiterOrderbookSnapshot {
  marketId: string;
  yesBids: Array<{ priceCents: number; sizeUsd: number }>;
  noBids: Array<{ priceCents: number; sizeUsd: number }>;
  totalDepthUsd: number;
  fetchedAt: number;
}
