import { ActiveView } from '../components/TopBar';
import { DensityMode } from '../components/FeedTable';
import { RiskFilter, SortField, StrengthFilter, VenueFilter } from './filterPresets';
import { MIN_LIQUIDITY_OPTIONS, MIN_VOLUME_OPTIONS } from './traderTools';

export interface AppUrlState {
  view: ActiveView;
  venue: VenueFilter;
  market: string | null;
  query: string;
  strength: StrengthFilter;
  risk: RiskFilter;
  sort: SortField;
  savedOnly: boolean;
  density: DensityMode;
  minLiquidityUsd: number;
  minVolumeUsd: number;
  fundingExtremeOnly: boolean;
  expirySoonOnly: boolean;
}

export const DEFAULT_URL_STATE: AppUrlState = {
  view: 'feed',
  venue: 'all',
  market: null,
  query: '',
  strength: 'all',
  risk: 'all',
  sort: 'strength',
  savedOnly: false,
  density: 'comfortable',
  minLiquidityUsd: 0,
  minVolumeUsd: 0,
  fundingExtremeOnly: false,
  expirySoonOnly: false,
};

const VALID_VENUES = new Set<VenueFilter>(['all', 'perp', 'prediction', 'paired']);
const VALID_STRENGTHS = new Set<StrengthFilter>(['all', 'strong', 'moderate']);
const VALID_RISKS = new Set<RiskFilter>(['all', 'Low', 'Medium', 'High']);
const VALID_SORTS = new Set<SortField>(['strength', 'volume', 'risk', 'recent', 'funding', 'expiry']);
const STATE_PARAMS = ['view', 'venue', 'market', 'q', 'strength', 'risk', 'sort', 'saved', 'density', 'minLiq', 'minVol', 'funding', 'expiry'];

function parseViewParam(raw: string | null): ActiveView {
  if (raw === 'sentiment' || raw === 'pairs') return 'pairs';
  if (raw === 'methodology') return 'methodology';
  return 'feed';
}

function parseVenueParam(raw: string | null): VenueFilter {
  return raw && VALID_VENUES.has(raw as VenueFilter) ? (raw as VenueFilter) : 'all';
}

function parseStrengthParam(raw: string | null): StrengthFilter {
  return raw && VALID_STRENGTHS.has(raw as StrengthFilter) ? (raw as StrengthFilter) : 'all';
}

function parseRiskParam(raw: string | null): RiskFilter {
  return raw && VALID_RISKS.has(raw as RiskFilter) ? (raw as RiskFilter) : 'all';
}

function parseSortParam(raw: string | null): SortField {
  return raw && VALID_SORTS.has(raw as SortField) ? (raw as SortField) : 'strength';
}

function parseThresholdParam(raw: string | null, allowed: readonly number[]): number {
  const value = raw === null ? NaN : Number(raw);
  return allowed.includes(value) ? value : 0;
}

function serializeViewParam(view: ActiveView): string | null {
  if (view === 'pairs') return 'sentiment';
  if (view === 'methodology') return 'methodology';
  return null;
}

/**
 * Parses the full deep-linkable UI state (view, venue, selected market,
 * search query, strength/risk filters, sort, saved-only) from URL query
 * params, with hash parameter fallback for static hosting compatibility.
 */
export function parseUrlState(search: string, hash = ''): AppUrlState {
  const searchParams = new URLSearchParams(search);
  const hasSearchState = STATE_PARAMS.some((key) => searchParams.has(key));

  let params = searchParams;
  if (!hasSearchState && hash.startsWith('#')) {
    const rawHash = hash.slice(1).replace(/^\?/, '');
    if (rawHash.includes('=')) {
      params = new URLSearchParams(rawHash);
    }
  }

  const rawMarket = params.get('market')?.trim() ?? '';
  const saved = params.get('saved');

  return {
    view: parseViewParam(params.get('view')),
    venue: parseVenueParam(params.get('venue')),
    market: rawMarket.length > 0 ? rawMarket : null,
    query: params.get('q') ?? '',
    strength: parseStrengthParam(params.get('strength')),
    risk: parseRiskParam(params.get('risk')),
    sort: parseSortParam(params.get('sort')),
    savedOnly: saved === '1' || saved === 'true',
    density: params.get('density') === 'compact' ? 'compact' : 'comfortable',
    minLiquidityUsd: parseThresholdParam(params.get('minLiq'), MIN_LIQUIDITY_OPTIONS),
    minVolumeUsd: parseThresholdParam(params.get('minVol'), MIN_VOLUME_OPTIONS),
    fundingExtremeOnly: params.get('funding') === 'extreme',
    expirySoonOnly: params.get('expiry') === 'soon',
  };
}

/**
 * Builds a relative URL (pathname + search + hash) preserving subpath hosting
 * such as GitHub Pages while updating the full deep-linkable UI state.
 * Default values are omitted so plain links stay clean.
 */
export function buildUrlFromState(currentHref: string, state: AppUrlState): string {
  const url = new URL(currentHref);
  const params = new URLSearchParams(url.search);

  const setOrDelete = (key: string, value: string | null) => {
    if (value) params.set(key, value);
    else params.delete(key);
  };

  setOrDelete('view', serializeViewParam(state.view));
  setOrDelete('venue', state.venue !== 'all' ? state.venue : null);
  setOrDelete('market', state.market);
  setOrDelete('q', state.query.trim() ? state.query : null);
  setOrDelete('strength', state.strength !== 'all' ? state.strength : null);
  setOrDelete('risk', state.risk !== 'all' ? state.risk : null);
  setOrDelete('sort', state.sort !== 'strength' ? state.sort : null);
  setOrDelete('saved', state.savedOnly ? '1' : null);
  setOrDelete('density', state.density === 'compact' ? 'compact' : null);
  setOrDelete('minLiq', state.minLiquidityUsd > 0 ? String(state.minLiquidityUsd) : null);
  setOrDelete('minVol', state.minVolumeUsd > 0 ? String(state.minVolumeUsd) : null);
  setOrDelete('funding', state.fundingExtremeOnly ? 'extreme' : null);
  setOrDelete('expiry', state.expirySoonOnly ? 'soon' : null);

  const qs = params.toString();
  url.search = qs ? `?${qs}` : '';
  return `${url.pathname}${url.search}${url.hash}`;
}
