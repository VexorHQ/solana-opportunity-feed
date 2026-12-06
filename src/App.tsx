import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CrossVenueStrip } from './components/CrossVenueStrip';
import {
  DensityMode,
  FeedTable,
  RiskFilter,
  SortField,
  StrengthFilter,
  VenueFilter,
} from './components/FeedTable';
import { MarketDetailPanel } from './components/MarketDetailPanel';
import { MarketExtras } from './components/MarketExtras';
import { MethodologyView } from './components/MethodologyView';
import { SentimentPairsView } from './components/SentimentPairsView';
import { SourceBanner } from './components/SourceBanner';
import { TraderTools } from './components/TraderTools';
import { ExtraMarkets } from './components/ExtraMarkets';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SourceOverview } from './components/SourceOverview';
import { useMarketAlerts } from './hooks/useMarketAlerts';
import { useScoreJournal } from './hooks/useScoreJournal';
import { OnboardingBanner } from './components/OnboardingBanner';
import { ScoreJournal } from './components/ScoreJournal';
import { useExtraMarkets } from './hooks/useExtraMarkets';
import { useSpotContext } from './hooks/useSpotContext';
import { ActiveView, TopBar } from './components/TopBar';
import { useOpportunityFeed } from './hooks/useOpportunityFeed';
import { matchesSearchQuery } from './lib/search';
import {
  appendSessionPoint,
  passesLiquidityVolume,
  predictionCloseAtMs,
  SessionHistory,
  sessionPointFor,
} from './lib/traderTools';
import {
  applyFilterPreset,
  FilterPresetId,
  fundingDeviationAprPct,
  isExpirySoon,
  isExtremeFunding,
  toggleQuickAssetQuery,
} from './lib/filterPresets';
import { AppUrlState, buildUrlFromState, DEFAULT_URL_STATE, parseUrlState } from './lib/urlState';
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
    allSourcesReady,
    refreshAll,
    isRefreshing,
    nowMs,
  } = useOpportunityFeed();
  const spotContext = useSpotContext();
  const extraMarkets = useExtraMarkets();
  const marketAlerts = useMarketAlerts(items);
  const scoreJournal = useScoreJournal(items, allSourcesReady);
  // Watchlist summary strength/session stats cover scored main markets only;
  // additional-source saves live in the unified panel below.
  const mainWatchlist = useMemo(
    () => new Set([...watchlist].filter((id) => id.startsWith('phoenix:') || id.startsWith('jupiter:'))),
    [watchlist],
  );

  const initialUrlState = useMemo<AppUrlState>(
    () =>
      typeof window !== 'undefined'
        ? parseUrlState(window.location.search, window.location.hash)
        : DEFAULT_URL_STATE,
    [],
  );

  const [activeView, setActiveView] = useState<ActiveView>(initialUrlState.view);
  const [selectedId, setSelectedId] = useState<string | null>(initialUrlState.market);
  // Explicit selections (deep link, heatmap/alert/pairs/inspector clicks) are
  // pinned: opening them must never silently clear the user's filters, and
  // filter sync must not bounce the inspector away from the clicked market.
  const [pinnedSelectedId, setPinnedSelectedId] = useState<string | null>(initialUrlState.market);
  const [lastSelectedItem, setLastSelectedItem] = useState<OpportunityItem | null>(null);
  const [hasAutoSelected, setHasAutoSelected] = useState<boolean>(Boolean(initialUrlState.market));
  const pendingUrlMarketRef = useRef<string | null>(initialUrlState.market);

  const [venueFilter, setVenueFilter] = useState<VenueFilter>(initialUrlState.venue);
  const [strengthFilter, setStrengthFilter] = useState<StrengthFilter>(initialUrlState.strength);
  const [riskFilter, setRiskFilter] = useState<RiskFilter>(initialUrlState.risk);
  const [watchlistOnly, setWatchlistOnly] = useState(initialUrlState.savedOnly);
  const [searchQuery, setSearchQuery] = useState(initialUrlState.query);
  const [sortField, setSortField] = useState<SortField>(initialUrlState.sort);
  const [density, setDensity] = useState<DensityMode>(initialUrlState.density);
  const [minLiquidityUsd, setMinLiquidityUsd] = useState(initialUrlState.minLiquidityUsd);
  const [minVolumeUsd, setMinVolumeUsd] = useState(initialUrlState.minVolumeUsd);
  const [fundingExtremeOnly, setFundingExtremeOnly] = useState(initialUrlState.fundingExtremeOnly);
  const [expirySoonOnly, setExpirySoonOnly] = useState(initialUrlState.expirySoonOnly);
  const [sessionHistory, setSessionHistory] = useState<SessionHistory>({});

  // Record page-open session samples (throttled/capped in appendSessionPoint).
  // This is session trend only, never presented as long history.
  useEffect(() => {
    if (items.length === 0) return;
    const now = Date.now();
    setSessionHistory((prev) => {
      let changed = false;
      const next: SessionHistory = { ...prev };
      for (const item of items) {
        const point = sessionPointFor(item, now);
        if (!point) continue;
        const updated = appendSessionPoint(prev[item.id], point);
        if (updated !== prev[item.id]) {
          next[item.id] = updated;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [items]);

  // Full current UI state, for building deep links that preserve every filter.
  const urlState = useCallback(
    (overrides: Partial<AppUrlState> = {}): AppUrlState => ({
      view: activeView,
      venue: venueFilter,
      market: selectedId,
      query: searchQuery,
      strength: strengthFilter,
      risk: riskFilter,
      sort: sortField,
      savedOnly: watchlistOnly,
      density,
      minLiquidityUsd,
      minVolumeUsd,
      fundingExtremeOnly,
      expirySoonOnly,
      ...overrides,
    }),
    [activeView, venueFilter, selectedId, searchQuery, strengthFilter, riskFilter, sortField, watchlistOnly, density, minLiquidityUsd, minVolumeUsd, fundingExtremeOnly, expirySoonOnly],
  );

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
      setPinnedSelectedId(next.market);
      setHasAutoSelected(true);
      setActiveView(next.view);
      setVenueFilter(next.venue);
      setSelectedId(next.market);
      setSearchQuery(next.query);
      setStrengthFilter(next.strength);
      setRiskFilter(next.risk);
      setSortField(next.sort);
      setWatchlistOnly(next.savedOnly);
      setDensity(next.density);
      setMinLiquidityUsd(next.minLiquidityUsd);
      setMinVolumeUsd(next.minVolumeUsd);
      setFundingExtremeOnly(next.fundingExtremeOnly);
      setExpirySoonOnly(next.expirySoonOnly);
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

      if (!passesLiquidityVolume(item, minLiquidityUsd, minVolumeUsd)) return false;
      if (fundingExtremeOnly && !isExtremeFunding(item)) return false;
      if (expirySoonOnly && !isExpirySoon(item, nowMs)) return false;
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
      if (sortField === 'funding') {
        const deviationA = Math.abs(fundingDeviationAprPct(a) ?? -1);
        const deviationB = Math.abs(fundingDeviationAprPct(b) ?? -1);
        if (deviationB !== deviationA) return deviationB - deviationA;
        return b.score.strength - a.score.strength;
      }
      if (sortField === 'expiry') {
        const closeA = predictionCloseAtMs(a);
        const closeB = predictionCloseAtMs(b);
        if (closeA === null && closeB === null) return b.score.strength - a.score.strength;
        if (closeA === null) return 1;
        if (closeB === null) return -1;
        if (closeA !== closeB) return closeA - closeB;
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
    minLiquidityUsd,
    minVolumeUsd,
    fundingExtremeOnly,
    expirySoonOnly,
    nowMs,
  ]);

  // Auto-select top signal on wide desktop screens once initial live data arrives
  useEffect(() => {
    if (
      allSourcesReady &&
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
      syncUrl(urlState({ market: firstId }), 'replace');
    }
  }, [activeView, allSourcesReady, filteredItems, hasAutoSelected, selectedId, syncUrl, urlState]);

  // Keep inspector synchronized with active filters/search so it never shows
  // stale out-of-filter data. Validation is deferred until both sources have
  // settled: during partial loading a deep-linked market may simply not have
  // arrived yet, and clearing it then destroyed ?market=... links on reload.
  useEffect(() => {
    if (selectedId === null || !allSourcesReady) return;

    if (pinnedSelectedId === selectedId) {
      // Pinned explicit selection: keep it (and every filter) even when it
      // sits outside the current filter/view. Only release the pin when the
      // market no longer exists in the settled feed at all.
      if (items.some((it) => it.id === selectedId)) return;
      setPinnedSelectedId(null);
    }

    if (activeView === 'feed') {
      const stillVisible = filteredItems.some((it) => it.id === selectedId);
      if (stillVisible) {
        if (pendingUrlMarketRef.current === selectedId) {
          pendingUrlMarketRef.current = null;
        }
        return;
      }

      pendingUrlMarketRef.current = null;
      const fallbackId = filteredItems.length > 0 ? filteredItems[0].id : null;
      setSelectedId(fallbackId);
      syncUrl(urlState({ market: fallbackId }), 'replace');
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

      pendingUrlMarketRef.current = null;
      setSelectedId(null);
      syncUrl(urlState({ market: null }), 'replace');
    }
  }, [activeView, allSourcesReady, filteredItems, items, pairs, pinnedSelectedId, selectedId, syncUrl, urlState]);

  const selectedItem = useMemo(() => {
    if (!selectedId || activeView === 'methodology') return null;
    const found = items.find((it) => it.id === selectedId);
    if (found) return found;
    // During a refresh/reconnect the selected market may not have ticked
    // back yet. Keep showing its last snapshot instead of closing the
    // inspector or jumping to a different market.
    if (!allSourcesReady && lastSelectedItem?.id === selectedId) return lastSelectedItem;
    return null;
  }, [activeView, allSourcesReady, items, lastSelectedItem, selectedId]);

  useEffect(() => {
    if (selectedItem) setLastSelectedItem(selectedItem);
  }, [selectedItem]);

  const pairedCounterpart = useMemo(() => {
    if (!selectedItem) return null;
    const match = pairs.find((p) => p.asset === selectedItem.assetTag);
    if (!match) return null;
    return selectedItem.marketType === 'perp' ? match.predictionItem : match.perpItem;
  }, [selectedItem, pairs]);

  const handleChangeView = (nextView: ActiveView) => {
    // Switching views never clears the selected market or any filter;
    // Methodology simply does not render the inspector, and returning to
    // Feed/Pairs restores it.
    setActiveView(nextView);
    syncUrl(urlState({ view: nextView }), 'push');
  };

  const handleChangeVenueFilter = (nextVenue: VenueFilter) => {
    setPinnedSelectedId(null);
    setVenueFilter(nextVenue);
    const nextFundingExtremeOnly = nextVenue === 'prediction' ? false : fundingExtremeOnly;
    const nextExpirySoonOnly = nextVenue === 'perp' ? false : expirySoonOnly;
    setFundingExtremeOnly(nextFundingExtremeOnly);
    setExpirySoonOnly(nextExpirySoonOnly);
    syncUrl(
      urlState({
        venue: nextVenue,
        fundingExtremeOnly: nextFundingExtremeOnly,
        expirySoonOnly: nextExpirySoonOnly,
      }),
      'push',
    );
  };

  const handleApplyPreset = (presetId: FilterPresetId) => {
    const next = applyFilterPreset(
      {
        venue: venueFilter,
        strength: strengthFilter,
        risk: riskFilter,
        savedOnly: watchlistOnly,
        query: searchQuery,
        minLiquidityUsd,
        minVolumeUsd,
        fundingExtremeOnly,
        expirySoonOnly,
        sort: sortField,
      },
      presetId,
    );
    setPinnedSelectedId(null);
    setVenueFilter(next.venue);
    setStrengthFilter(next.strength);
    setRiskFilter(next.risk);
    setWatchlistOnly(next.savedOnly);
    setSearchQuery(next.query);
    setMinLiquidityUsd(next.minLiquidityUsd);
    setMinVolumeUsd(next.minVolumeUsd);
    setFundingExtremeOnly(next.fundingExtremeOnly);
    setExpirySoonOnly(next.expirySoonOnly);
    setSortField(next.sort);
    syncUrl(urlState(next), 'push');
  };

  const handleSelectAsset = (asset: string) => {
    const nextQuery = toggleQuickAssetQuery(searchQuery, asset);
    setPinnedSelectedId(null);
    setSearchQuery(nextQuery);
    syncUrl(urlState({ query: nextQuery }), 'push');
  };

  const handleChangeStrengthFilter = (nextStrength: StrengthFilter) => {
    setPinnedSelectedId(null);
    setStrengthFilter(nextStrength);
    syncUrl(urlState({ strength: nextStrength }), 'push');
  };

  const handleChangeRiskFilter = (nextRisk: RiskFilter) => {
    setPinnedSelectedId(null);
    setRiskFilter(nextRisk);
    syncUrl(urlState({ risk: nextRisk }), 'push');
  };

  const handleToggleWatchlistOnly = () => {
    setPinnedSelectedId(null);
    const next = !watchlistOnly;
    setWatchlistOnly(next);
    syncUrl(urlState({ savedOnly: next }), 'push');
  };

  const handleChangeSearchQuery = (nextQuery: string) => {
    // Typing must not close the inspector or drop ?market=...; the sync
    // effect revalidates the selection once data is ready and the market
    // genuinely falls outside the search. Replace (not push) per keystroke.
    setPinnedSelectedId(null);
    setSearchQuery(nextQuery);
    syncUrl(urlState({ query: nextQuery }), 'replace');
  };

  const handleChangeSortField = (nextSort: SortField) => {
    setSortField(nextSort);
    syncUrl(urlState({ sort: nextSort }), 'push');
  };

  const handleToggleDensity = () => {
    const next: DensityMode = density === 'compact' ? 'comfortable' : 'compact';
    setDensity(next);
    syncUrl(urlState({ density: next }), 'replace');
  };

  const handleChangeMinLiquidity = (next: number) => {
    setPinnedSelectedId(null);
    setMinLiquidityUsd(next);
    syncUrl(urlState({ minLiquidityUsd: next }), 'push');
  };

  const handleChangeMinVolume = (next: number) => {
    setPinnedSelectedId(null);
    setMinVolumeUsd(next);
    syncUrl(urlState({ minVolumeUsd: next }), 'push');
  };

  const handleCopyLink = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined') return false;
    try {
      await navigator.clipboard.writeText(window.location.href);
      return true;
    } catch {
      return false;
    }
  }, []);

  const handleResetFilters = () => {
    setPinnedSelectedId(null);
    setVenueFilter('all');
    setStrengthFilter('all');
    setRiskFilter('all');
    setWatchlistOnly(false);
    setSearchQuery('');
    setSortField('strength');
    setMinLiquidityUsd(0);
    setMinVolumeUsd(0);
    setFundingExtremeOnly(false);
    setExpirySoonOnly(false);
    syncUrl(
      urlState({
        venue: 'all',
        query: '',
        strength: 'all',
        risk: 'all',
        sort: 'strength',
        savedOnly: false,
        minLiquidityUsd: 0,
        minVolumeUsd: 0,
        fundingExtremeOnly: false,
        expirySoonOnly: false,
      }),
      'push',
    );
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSelectItem = (item: OpportunityItem) => {
    // Explicit selection from feed/heatmap/alerts/pairs/calendar/watchlist/
    // inspector counterpart: pin it and preserve every filter and URL
    // parameter. The inspector shows the clicked market even when it sits
    // outside the current filter; filters change only when the user
    // changes them.
    pendingUrlMarketRef.current = null;
    setHasAutoSelected(true);
    setPinnedSelectedId(item.id);
    const nextView = activeView === 'methodology' ? 'feed' : activeView;
    if (nextView !== activeView) setActiveView(nextView);
    setSelectedId(item.id);
    syncUrl(urlState({ view: nextView, market: item.id }), 'push');
  };

  const handleCloseInspector = () => {
    pendingUrlMarketRef.current = null;
    setPinnedSelectedId(null);
    setHasAutoSelected(true);
    setSelectedId(null);
    syncUrl(urlState({ market: null }), 'push');
  };

  // Keyboard shortcuts: "/" focuses search, 1/2/3 switch views.
  // Ignored while typing in a field or with modifier keys held.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if (e.key === '/' && !typing) {
        e.preventDefault();
        document.getElementById('market-search')?.focus();
      } else if (!typing && (e.key === '1' || e.key === '2' || e.key === '3')) {
        handleChangeView(e.key === '1' ? 'feed' : e.key === '2' ? 'pairs' : 'methodology');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <TopBar
        activeView={activeView}
        onChangeView={handleChangeView}
        phoenixStatus={phoenixStatus}
        jupiterStatus={jupiterStatus}
        pairCount={pairs.length}
        pairsReady={allSourcesReady}
        onRefresh={refreshAll}
        isRefreshing={isRefreshing}
        nowMs={nowMs}
      />

      <main className="main-container" id="main-content" tabIndex={-1}>
        <SourceBanner phoenixStatus={phoenixStatus} jupiterStatus={jupiterStatus} />
        <SourceOverview
          phoenixStatus={phoenixStatus}
          jupiterStatus={jupiterStatus}
          spot={spotContext}
          extra={extraMarkets}
          nowMs={nowMs}
        />
        <OnboardingBanner />

        {activeView === 'feed' && (
          <>
            <ErrorBoundary label="Cross-venue snapshot">
            <CrossVenueStrip
              pairs={pairs}
              isLoading={!allSourcesReady}
              onSelectItem={handleSelectItem}
              onOpenPairsTab={() => handleChangeView('pairs')}
            />
            </ErrorBoundary>

            <ErrorBoundary label="Expiry calendar and watchlist">
            <MarketExtras
              items={items}
              watchlist={mainWatchlist}
              onSelectItem={handleSelectItem}
              nowMs={nowMs}
              isLoading={!allSourcesReady}
              sessionHistory={sessionHistory}
            />
            </ErrorBoundary>

            <ErrorBoundary label="Trader tools">
            <TraderTools
              items={items}
              filteredItems={filteredItems}
              spot={spotContext}
              onSelectItem={handleSelectItem}
              nowMs={nowMs}
              selectedItem={selectedItem}
              marketAlerts={marketAlerts}
            />
            </ErrorBoundary>

            <ErrorBoundary label="More Solana markets">
              <ExtraMarkets
                items={items}
                extra={extraMarkets}
                spot={spotContext}
                nowMs={nowMs}
                searchQuery={searchQuery}
                watchlist={watchlist}
                onToggleWatchlist={toggleWatchlist}
                minLiquidityUsd={minLiquidityUsd}
                minVolumeUsd={minVolumeUsd}
              />
            </ErrorBoundary>

            <ErrorBoundary label="Score journal">
              <ScoreJournal summary={scoreJournal.summary} nowMs={nowMs} onClear={scoreJournal.clearJournal} />
            </ErrorBoundary>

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
                onChangeSortField={handleChangeSortField}
                density={density}
                onToggleDensity={handleToggleDensity}
                minLiquidityUsd={minLiquidityUsd}
                onChangeMinLiquidity={handleChangeMinLiquidity}
                minVolumeUsd={minVolumeUsd}
                onChangeMinVolume={handleChangeMinVolume}
                fundingExtremeOnly={fundingExtremeOnly}
                expirySoonOnly={expirySoonOnly}
                onApplyPreset={handleApplyPreset}
                onSelectAsset={handleSelectAsset}
                onCopyLink={handleCopyLink}
                sessionHistory={sessionHistory}
                isLoading={!allSourcesReady}
                onResetFilters={handleResetFilters}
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
                      sessionHistory={sessionHistory}
                      nowMs={nowMs}
                      onAddMarketAlert={marketAlerts.addAlert}
                    />
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {activeView === 'pairs' && (
          <div className={`workspace-grid ${selectedItem ? 'with-inspector' : ''}`}>
            <ErrorBoundary label="Sentiment pairs"><SentimentPairsView pairs={pairs} isLoading={!allSourcesReady} onInspect={handleSelectItem} /></ErrorBoundary>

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
                    sessionHistory={sessionHistory}
                    nowMs={nowMs}
                    onAddMarketAlert={marketAlerts.addAlert}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {activeView === 'methodology' && (<ErrorBoundary label="Methodology"><MethodologyView /></ErrorBoundary>)}
      </main>

      <footer className="disclaimer-footer">
        <span>
          Read-only Solana analytics · Phoenix, Jupiter, DexScreener, Velocity, Raydium, Meteora · No wallet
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
