import { ActiveView } from '../components/TopBar';
import { VenueFilter } from '../components/FeedTable';

export interface AppUrlState {
  view: ActiveView;
  venue: VenueFilter;
  market: string | null;
}

const VALID_VENUES = new Set<VenueFilter>(['all', 'perp', 'prediction', 'paired']);

function parseViewParam(raw: string | null): ActiveView {
  if (raw === 'sentiment' || raw === 'pairs') return 'pairs';
  if (raw === 'methodology') return 'methodology';
  return 'feed';
}

function parseVenueParam(raw: string | null): VenueFilter {
  if (raw && VALID_VENUES.has(raw as VenueFilter)) {
    return raw as VenueFilter;
  }
  return 'all';
}

function serializeViewParam(view: ActiveView): string | null {
  if (view === 'pairs') return 'sentiment';
  if (view === 'methodology') return 'methodology';
  return null;
}

/**
 * Parses view, venue filter, and selected market ID from URL query params
 * (with hash parameter fallback for static hosting compatibility).
 */
export function parseUrlState(search: string, hash = ''): AppUrlState {
  const searchParams = new URLSearchParams(search);
  const hasSearchState =
    searchParams.has('view') || searchParams.has('venue') || searchParams.has('market');

  let params = searchParams;
  if (!hasSearchState && hash.startsWith('#')) {
    const rawHash = hash.slice(1).replace(/^\?/, '');
    if (rawHash.includes('=')) {
      params = new URLSearchParams(rawHash);
    }
  }

  const rawMarket = params.get('market')?.trim() ?? '';

  return {
    view: parseViewParam(params.get('view')),
    venue: parseVenueParam(params.get('venue')),
    market: rawMarket.length > 0 ? rawMarket : null,
  };
}

/**
 * Builds a relative URL (pathname + search + hash) preserving subpath hosting
 * such as GitHub Pages while updating deep-linkable view/venue/market query params.
 */
export function buildUrlFromState(currentHref: string, state: AppUrlState): string {
  const url = new URL(currentHref);
  const params = new URLSearchParams(url.search);

  const viewParam = serializeViewParam(state.view);
  if (viewParam) {
    params.set('view', viewParam);
  } else {
    params.delete('view');
  }

  if (state.venue !== 'all') {
    params.set('venue', state.venue);
  } else {
    params.delete('venue');
  }

  if (state.market) {
    params.set('market', state.market);
  } else {
    params.delete('market');
  }

  const qs = params.toString();
  url.search = qs ? `?${qs}` : '';
  return `${url.pathname}${url.search}${url.hash}`;
}
