import { OpportunityItem, RiskLevel } from '../types';
import { predictionCloseAtMs } from './traderTools';

export type VenueFilter = 'all' | 'perp' | 'prediction' | 'paired';
export type StrengthFilter = 'all' | 'strong' | 'moderate';
export type RiskFilter = 'all' | RiskLevel;
export type SortField = 'strength' | 'volume' | 'risk' | 'recent' | 'funding' | 'expiry';

export type FilterPresetId =
  | 'all'
  | 'strong'
  | 'low-risk'
  | 'liquid'
  | 'funding-extreme'
  | 'expiry-soon'
  | 'watchlist';

export interface FeedFilterState {
  venue: VenueFilter;
  strength: StrengthFilter;
  risk: RiskFilter;
  savedOnly: boolean;
  query: string;
  minLiquidityUsd: number;
  minVolumeUsd: number;
  fundingExtremeOnly: boolean;
  expirySoonOnly: boolean;
  sort: SortField;
}

export const DEFAULT_FEED_FILTER_STATE: FeedFilterState = {
  venue: 'all',
  strength: 'all',
  risk: 'all',
  savedOnly: false,
  query: '',
  minLiquidityUsd: 0,
  minVolumeUsd: 0,
  fundingExtremeOnly: false,
  expirySoonOnly: false,
  sort: 'strength',
};

export const QUICK_ASSETS = ['SOL', 'BTC', 'ETH', 'JUP', 'BONK'] as const;

export const LIQUID_PRESET_MIN_LIQUIDITY_USD = 100_000;
export const LIQUID_PRESET_MIN_VOLUME_USD = 100_000;

/** Phoenix neutral funding baseline, also used by scoring and the heatmap. */
export const FUNDING_BASELINE_APR_PCT = 10.95;
/** Funding is "extreme" at least this many APR points from baseline. */
export const FUNDING_EXTREME_DEVIATION_APR_PCT = 30;
/** Prediction markets closing within this window count as expiring soon. */
export const EXPIRY_SOON_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export interface FilterPreset {
  id: FilterPresetId;
  label: string;
  description: string;
}

export const FILTER_PRESETS: FilterPreset[] = [
  { id: 'all', label: 'Semua', description: 'Tampilkan semua pasar dan hapus filter' },
  { id: 'strong', label: 'Peluang kuat', description: 'Strength minimal 65' },
  { id: 'low-risk', label: 'Risiko rendah', description: 'Risk Low, diurutkan dari risiko terendah' },
  {
    id: 'liquid',
    label: 'Likuid',
    description: 'Liquidity proxy dan volume 24 jam minimal $100k',
  },
  {
    id: 'funding-extreme',
    label: 'Funding ekstrem',
    description: 'Perp Phoenix dengan funding APR minimal 30 poin dari baseline 10,95%',
  },
  {
    id: 'expiry-soon',
    label: 'Expiry dekat',
    description: 'Prediction Jupiter yang berakhir dalam 7 hari, terdekat dulu',
  },
  { id: 'watchlist', label: 'Watchlist', description: 'Hanya pasar yang disimpan' },
];

export function fundingDeviationAprPct(item: OpportunityItem): number | null {
  if (!item.perp || !Number.isFinite(item.perp.fundingAprPct)) return null;
  return item.perp.fundingAprPct - FUNDING_BASELINE_APR_PCT;
}

export function isExtremeFunding(item: OpportunityItem): boolean {
  const deviation = fundingDeviationAprPct(item);
  return deviation !== null && Math.abs(deviation) >= FUNDING_EXTREME_DEVIATION_APR_PCT;
}

/**
 * Uses only the verified Jupiter close-time fields exposed through
 * predictionCloseAtMs. Past, unknown, and >7-day expiries do not match.
 */
export function isExpirySoon(item: OpportunityItem, nowMs: number): boolean {
  const closeAtMs = predictionCloseAtMs(item);
  return closeAtMs !== null && closeAtMs > nowMs && closeAtMs - nowMs <= EXPIRY_SOON_WINDOW_MS;
}

function withoutPresetDimensions(state: FeedFilterState): FeedFilterState {
  return {
    ...state,
    strength: 'all',
    risk: 'all',
    savedOnly: false,
    minLiquidityUsd: 0,
    minVolumeUsd: 0,
    fundingExtremeOnly: false,
    expirySoonOnly: false,
    sort: 'strength',
  };
}

export function activeFilterPresets(state: FeedFilterState): FilterPresetId[] {
  const active: FilterPresetId[] = [];
  const isAll =
    state.venue === 'all' &&
    state.strength === 'all' &&
    state.risk === 'all' &&
    !state.savedOnly &&
    state.query.trim() === '' &&
    state.minLiquidityUsd === 0 &&
    state.minVolumeUsd === 0 &&
    !state.fundingExtremeOnly &&
    !state.expirySoonOnly;
  if (isAll) active.push('all');
  if (state.strength === 'strong') active.push('strong');
  if (state.risk === 'Low') active.push('low-risk');
  if (
    state.minLiquidityUsd >= LIQUID_PRESET_MIN_LIQUIDITY_USD &&
    state.minVolumeUsd >= LIQUID_PRESET_MIN_VOLUME_USD
  ) {
    active.push('liquid');
  }
  if (state.fundingExtremeOnly) active.push('funding-extreme');
  if (state.expirySoonOnly) active.push('expiry-soon');
  if (state.savedOnly) active.push('watchlist');
  return active;
}

export function hasActiveFeedFilters(state: FeedFilterState): boolean {
  return (
    state.venue !== 'all' ||
    state.strength !== 'all' ||
    state.risk !== 'all' ||
    state.savedOnly ||
    state.query.trim() !== '' ||
    state.minLiquidityUsd > 0 ||
    state.minVolumeUsd > 0 ||
    state.fundingExtremeOnly ||
    state.expirySoonOnly ||
    state.sort !== 'strength'
  );
}

/**
 * Applies a one-click preset to the real filter state. Asset search is
 * preserved so presets compose with the SOL/BTC/ETH/JUP/BONK chips; venue is
 * preserved except where the preset is venue-specific. Clicking an already
 * active preset (other than Semua) toggles that preset back off.
 */
export function applyFilterPreset(
  current: FeedFilterState,
  presetId: FilterPresetId,
): FeedFilterState {
  if (presetId === 'all') return { ...DEFAULT_FEED_FILTER_STATE };

  if (activeFilterPresets(current).includes(presetId)) {
    const next = { ...current, sort: 'strength' as SortField };
    if (presetId === 'strong') next.strength = 'all';
    if (presetId === 'low-risk') next.risk = 'all';
    if (presetId === 'liquid') {
      next.minLiquidityUsd = 0;
      next.minVolumeUsd = 0;
    }
    if (presetId === 'funding-extreme') next.fundingExtremeOnly = false;
    if (presetId === 'expiry-soon') next.expirySoonOnly = false;
    if (presetId === 'watchlist') next.savedOnly = false;
    return next;
  }

  const next = withoutPresetDimensions(current);
  if (presetId === 'strong') {
    next.strength = 'strong';
  } else if (presetId === 'low-risk') {
    next.risk = 'Low';
    next.sort = 'risk';
  } else if (presetId === 'liquid') {
    next.minLiquidityUsd = LIQUID_PRESET_MIN_LIQUIDITY_USD;
    next.minVolumeUsd = LIQUID_PRESET_MIN_VOLUME_USD;
    next.sort = 'volume';
  } else if (presetId === 'funding-extreme') {
    next.venue = 'perp';
    next.fundingExtremeOnly = true;
    next.sort = 'funding';
  } else if (presetId === 'expiry-soon') {
    next.venue = 'prediction';
    next.expirySoonOnly = true;
    next.sort = 'expiry';
  } else if (presetId === 'watchlist') {
    next.savedOnly = true;
  }
  return next;
}

export function isQuickAssetActive(query: string, asset: string): boolean {
  return query.trim().toUpperCase() === asset.toUpperCase();
}

export function toggleQuickAssetQuery(query: string, asset: string): string {
  return isQuickAssetActive(query, asset) ? '' : asset.toUpperCase();
}
