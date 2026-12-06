import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CrossVenueStrip } from './components/CrossVenueStrip';
import {
  FeedTable,
  RiskFilter,
  SortField,
  StrengthFilter,
  VenueFilter,
} from './components/FeedTable';
import { MarketDetailPanel } from './components/MarketDetailPanel';
import { MethodologyView } from './components/MethodologyView';
import { SentimentPairsView } from './components/SentimentPairsView';
import { SourceBanner } from './components/SourceBanner';
import { ActiveView, TopBar } from './components/TopBar';
import { useOpportunityFeed } from './hooks/useOpportunityFeed';
import { matchesSearchQuery } from './lib/search';
import { AppUrlState, buildUrlFromState, parseUrlState } from './lib/urlState';
import { OpportunityItem } from './types';

function itemVolume24h(item: OpportunityItem): number {
  return item.perp?.volume24hUsd ?? item.prediction?.volume24hUsd ?? 0;
}

export function App() {
  const {
    items,
    pairs,
    phoenixStatus,
    jupiterStatus,
    watchlist,
    toggleWatchlist,
    refreshAll,
    isRefreshing,
    nowMs,
  } = useOpportunityFeed();

  const initialUrlState = useMemo<AppUrlState>(
    () =>
      typeof window !== 'undefined'
        ? parseUrlState(window.location.search, window.location.hash)
        : { view: 'feed', venue: 'all', market: null },
    [],
  );

  const [activeView, setActiveView] = useState<ActiveView>(initialUrlState.view);
  const [selectedId, setSelectedId] = useState<string | null>(initialUrlState.market);
  const [hasAutoSelected, setHasAutoSelected] = useState<boolean>(Boolean(initialUrlState.market));
  const pendingUrlMarketRef = useRef<string | null>(initialUrlState.market);

  const [venueFilter, setVenueFilter] = useState<VenueFilter>(initialUrlState.venue);
  const [strengthFilter, setStrengthFilter] = useState<StrengthFilter>('all');
  const [riskFilter, setRiskFilter] = useState<RiskFilter>('all');
  const [watchlistOnly, setWatchlistOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<SortField>('strength');

  const syncUrl = useCallback((next: AppUrlState, mode: 'push' | 'replace' = 'push') => {
    if (typeof window === 'undefined') return;
    const nextRelativeUrl = buildUrlFromState(window.location.href, next);
    const currentRelativeUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextRelativeUrl === currentRelativeUrl) return;
    if (mode === 'push') {
      window.history.pushState(null, '', nextRelativeUrl);
    } else {
      window.history.replaceState(null, '', nextRelativeUrl);
    }
  }, []);

  // Sync state when user navigates with browser Back / Forward buttons
  useEffect(() => {
    const onPopState = () => {
      const next = parseUrlState(window.location.search, window.location.hash);
      pendingUrlMarketRef.current = next.market;
      setHasAutoSelected(true);
      setActiveView(next.view);
      setVenueFilter(next.venue);
      setSelectedId(next.market);
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const pairedAssets = useMemo(() => new Set(pairs.map((p) => p.asset)), [pairs]);

  const filteredItems = useMemo(() => {
    const filtered = items.filter((item) => {
      if (venueFilter === 'perp' && item.marketType !== 'perp') return false;
      if (venueFilter === 'prediction' && item.marketType !== 'prediction') return false;
      if (venueFilter === 'paired' && !pairedAssets.has(item.assetTag)) return false;

      if (strengthFilter === 'strong' && item.score.strength < 65) return false;
      if (strengthFilter === 'moderate' && item.score.strength < 40) return false;

      if (riskFilter !== 'all' && item.score.risk !== riskFilter) return false;
      if (watchlistOnly && !watchlist.has(item.id)) return false;

      if (!matchesSearchQuery(item, searchQuery)) return false;

      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortField === 'strength') {
        if (b.score.strength !== a.score.strength) return b.score.strength - a.score.strength;
        return itemVolume24h(b) - itemVolume24h(a);
      }
      if (sortField === 'volume') {
        return itemVolume24h(b) - itemVolume24h(a);
      }
      if (sortField === 'risk') {
        if (a.score.riskScore !== b.score.riskScore) return a.score.riskScore - b.score.riskScore;
        return b.score.strength - a.score.strength;
      }
      return b.capturedAt - a.capturedAt;
    });
  }, [
    items,
    pairedAssets,
    venueFilter,
    strengthFilter,
    riskFilter,
    watchlistOnly,
    searchQuery,
    sortField,
    watchlist,
  ]);

  const isSelectedSourceConnecting = useMemo(() => {
    if (!selectedId) return false;
    if (selectedId.startsWith('phoenix:')) return phoenixStatus.state === 'connecting';
    if (selectedId.startsWith('jupiter:')) return jupiterStatus.state === 'connecting';
    return phoenixStatus.state === 'connecting' || jupiterStatus.state === 'connecting';
  }, [selectedId, phoenixStatus.state, jupiterStatus.state]);

  // Auto-select top signal on wide desktop screens once initial live data arrives
  useEffect(() => {
    if (
      !hasAutoSelected &&
      activeView === 'feed' &&
      selectedId === null &&
      filteredItems.length > 0 &&
      typeof window !== 'undefined' &&
      window.innerWidth >= 1381
    ) {
      const firstId = filteredItems[0].id;
      setSelectedId(firstId);
      setHasAutoSelected(true);
      syncUrl({ view: activeView, venue: venueFilter, market: firstId }, 'replace');
    }
  }, [activeView, filteredItems, hasAutoSelected, selectedId, syncUrl, venueFilter]);

  // Keep inspector synchronized with active filters/search so it never shows stale out-of-filter data
  useEffect(() => {
    if (selectedId === null) return;

    if (activeView === 'feed') {
      const stillVisible = filteredItems.some((it) => it.id === selectedId);
      if (stillVisible) {
        if (pendingUrlMarketRef.current === selectedId) {
          pendingUrlMarketRef.current = null;
        }
        return;
      }

      if (pendingUrlMarketRef.current === selectedId && isSelectedSourceConnecting) {
        return;
      }

      pendingUrlMarketRef.current = null;
      const fallbackId = filteredItems.length > 0 ? filteredItems[0].id : null;
      setSelectedId(fallbackId);
      syncUrl({ view: activeView, venue: venueFilter, market: fallbackId }, 'replace');
      return;
    }

    if (activeView === 'pairs') {
      const existsInPairs = pairs.some(
        (p) => p.perpItem.id === selectedId || p.predictionItem.id === selectedId,
      );
      if (existsInPairs) {
        if (pendingUrlMarketRef.current === selectedId) {
          pendingUrlMarketRef.current = null;
        }
        return;
      }

      const sourcesStillConnecting =
        phoenixStatus.state === 'connecting' || jupiterStatus.state === 'connecting';
      if (pendingUrlMarketRef.current === selectedId && sourcesStillConnecting) {
        return;
      }

      pendingUrlMarketRef.current = null;
      setSelectedId(null);
      syncUrl({ view: activeView, venue: venueFilter, market: null }, 'replace');
    }
  }, [
    activeView,
    filteredItems,
    isSelectedSourceConnecting,
    jupiterStatus.state,
    pairs,
    phoenixStatus.state,
    selectedId,
    syncUrl,
    venueFilter,
  ]);

  const selectedItem = useMemo(() => {
    if (!selectedId) return null;
    if (activeView === 'feed') {
      return filteredItems.find((it) => it.id === selectedId) ?? null;
    }
    if (activeView === 'pairs') {
      const inPairs = pairs.some(
        (p) => p.perpItem.id === selectedId || p.predictionItem.id === selectedId,
      );
      return inPairs ? (items.find((it) => it.id === selectedId) ?? null) : null;
    }
    return null;
  }, [activeView, filteredItems, items, pairs, selectedId]);

  const pairedCounterpart = useMemo(() => {
    if (!selectedItem) return null;
    const match = pairs.find((p) => p.asset === selectedItem.assetTag);
    if (!match) return null;
    return selectedItem.marketType === 'perp' ? match.predictionItem : match.perpItem;
  }, [selectedItem, pairs]);

  const handleChangeView = (nextView: ActiveView) => {
    pendingUrlMarketRef.current = null;
    const nextMarket = nextView === 'methodology' ? null : selectedId;
    if (nextView === 'methodology' && selectedId !== null) {
      setSelectedId(null);
    }
    setActiveView(nextView);
    syncUrl({ view: nextView, venue: venueFilter, market: nextMarket }, 'push');
  };

  const handleChangeVenueFilter = (nextVenue: VenueFilter) => {
    pendingUrlMarketRef.current = null;
    setVenueFilter(nextVenue);
    syncUrl({ view: activeView, venue: nextVenue, market: selectedId }, 'push');
  };

  const handleChangeStrengthFilter = (nextStrength: StrengthFilter) => {
    pendingUrlMarketRef.current = null;
    setStrengthFilter(nextStrength);
  };

  const handleChangeRiskFilter = (nextRisk: RiskFilter) => {
    pendingUrlMarketRef.current = null;
    setRiskFilter(nextRisk);
  };

  const handleToggleWatchlistOnly = () => {
    pendingUrlMarketRef.current = null;
    setWatchlistOnly((w) => !w);
  };

  const handleChangeSearchQuery = (nextQuery: string) => {
    pendingUrlMarketRef.current = null;
    setSearchQuery(nextQuery);
  };

  const handleSelectItem = (item: OpportunityItem) => {
    pendingUrlMarketRef.current = null;
    setHasAutoSelected(true);
    const nextView = activeView === 'methodology' ? 'feed' : activeView;
    if (nextView !== activeView) setActiveView(nextView);

    let nextVenue = venueFilter;
    if (nextView === 'feed') {
      if (
        (venueFilter === 'perp' && item.marketType !== 'perp') ||
        (venueFilter === 'prediction' && item.marketType !== 'prediction') ||
        (venueFilter === 'paired' && !pairedAssets.has(item.assetTag))
      ) {
        nextVenue = 'all';
        setVenueFilter('all');
      }
      if (
        (strengthFilter === 'strong' && item.score.strength < 65) ||
        (strengthFilter === 'moderate' && item.score.strength < 40)
      ) {
        setStrengthFilter('all');
      }
      if (riskFilter !== 'all' && item.score.risk !== riskFilter) {
        setRiskFilter('all');
      }
      if (watchlistOnly && !watchlist.has(item.id)) {
        setWatchlistOnly(false);
      }
      if (searchQuery.trim() && !matchesSearchQuery(item, searchQuery)) {
        setSearchQuery('');
      }
    }

    setSelectedId(item.id);
    syncUrl({ view: nextView, venue: nextVenue, market: item.id }, 'push');
  };

  const handleCloseInspector = () => {
    pendingUrlMarketRef.current = null;
    setHasAutoSelected(true);
    setSelectedId(null);
    syncUrl({ view: activeView, venue: venueFilter, market: null }, 'push');
  };

  return (
    <div className="app-shell">
      <TopBar
        activeView={activeView}
        onChangeView={handleChangeView}
        phoenixStatus={phoenixStatus}
        jupiterStatus={jupiterStatus}
        pairCount={pairs.length}
        onRefresh={refreshAll}
        isRefreshing={isRefreshing}
        nowMs={nowMs}
      />

      <main className="main-container">
        <SourceBanner phoenixStatus={phoenixStatus} jupiterStatus={jupiterStatus} />

        {activeView === 'feed' && (
          <>
            <CrossVenueStrip
              pairs={pairs}
              onSelectItem={handleSelectItem}
              onOpenPairsTab={() => handleChangeView('pairs')}
            />

            <div className={`workspace-grid ${selectedItem ? 'with-inspector' : ''}`}>
              <FeedTable
                items={filteredItems}
                pairedAssets={pairedAssets}
                selectedId={selectedId}
                onSelect={handleSelectItem}
                watchlist={watchlist}
                onToggleWatchlist={toggleWatchlist}
                venueFilter={venueFilter}
                onChangeVenueFilter={handleChangeVenueFilter}
                strengthFilter={strengthFilter}
                onChangeStrengthFilter={handleChangeStrengthFilter}
                riskFilter={riskFilter}
                onChangeRiskFilter={handleChangeRiskFilter}
                watchlistOnly={watchlistOnly}
                onToggleWatchlistOnly={handleToggleWatchlistOnly}
                searchQuery={searchQuery}
                onChangeSearchQuery={handleChangeSearchQuery}
                sortField={sortField}
                onChangeSortField={setSortField}
                nowMs={nowMs}
              />

              {selectedItem && (
                <div className="inspector-overlay" onClick={handleCloseInspector}>
                  <div className="inspector-drawer-shell" onClick={(e) => e.stopPropagation()}>
                    <MarketDetailPanel
                      item={selectedItem}
                      pairedCounterpart={pairedCounterpart}
                      onSelectItem={handleSelectItem}
                      onClose={handleCloseInspector}
                      isSaved={watchlist.has(selectedItem.id)}
                      onToggleWatchlist={toggleWatchlist}
                      nowMs={nowMs}
                    />
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {activeView === 'pairs' && (
          <div className={`workspace-grid ${selectedItem ? 'with-inspector' : ''}`}>
            <SentimentPairsView pairs={pairs} onInspect={handleSelectItem} />

            {selectedItem && (
              <div className="inspector-overlay" onClick={handleCloseInspector}>
                <div className="inspector-drawer-shell" onClick={(e) => e.stopPropagation()}>
                  <MarketDetailPanel
                    item={selectedItem}
                    pairedCounterpart={pairedCounterpart}
                    onSelectItem={handleSelectItem}
                    onClose={handleCloseInspector}
                    isSaved={watchlist.has(selectedItem.id)}
                    onToggleWatchlist={toggleWatchlist}
                    nowMs={nowMs}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {activeView === 'methodology' && <MethodologyView />}
      </main>

      <footer className="disclaimer-footer">
        <span>
          Read-only Solana analytics · Phoenix Perps &amp; Jupiter Prediction · No wallet
          connection, signatures, or trade execution.
        </span>
        <span>
          Deterministic formula scores are informational only — not financial advice or risk-free
          hedging.
        </span>
      </footer>
    </div>
  );
}

export default App;
