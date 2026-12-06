import { useEffect, useMemo, useState } from 'react';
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

  const [activeView, setActiveView] = useState<ActiveView>('feed');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hasAutoSelected, setHasAutoSelected] = useState(false);

  const [venueFilter, setVenueFilter] = useState<VenueFilter>('all');
  const [strengthFilter, setStrengthFilter] = useState<StrengthFilter>('all');
  const [riskFilter, setRiskFilter] = useState<RiskFilter>('all');
  const [watchlistOnly, setWatchlistOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<SortField>('strength');

  const pairedAssets = useMemo(() => new Set(pairs.map((p) => p.asset)), [pairs]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = items.filter((item) => {
      if (venueFilter === 'perp' && item.marketType !== 'perp') return false;
      if (venueFilter === 'prediction' && item.marketType !== 'prediction') return false;
      if (venueFilter === 'paired' && !pairedAssets.has(item.assetTag)) return false;

      if (strengthFilter === 'strong' && item.score.strength < 65) return false;
      if (strengthFilter === 'moderate' && item.score.strength < 40) return false;

      if (riskFilter !== 'all' && item.score.risk !== riskFilter) return false;
      if (watchlistOnly && !watchlist.has(item.id)) return false;

      if (q) {
        const haystack = [
          item.title,
          item.subtitle,
          item.assetTag,
          item.prediction?.headlineMarket.title ?? '',
          item.score.direction,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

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

  // Auto-select top signal on wide desktop screens once initial live data arrives
  useEffect(() => {
    if (
      !hasAutoSelected &&
      filteredItems.length > 0 &&
      typeof window !== 'undefined' &&
      window.innerWidth >= 1381
    ) {
      setSelectedId(filteredItems[0].id);
      setHasAutoSelected(true);
    }
  }, [filteredItems, hasAutoSelected]);

  const selectedItem = useMemo(
    () => items.find((it) => it.id === selectedId) ?? null,
    [items, selectedId],
  );

  const pairedCounterpart = useMemo(() => {
    if (!selectedItem) return null;
    const match = pairs.find((p) => p.asset === selectedItem.assetTag);
    if (!match) return null;
    return selectedItem.marketType === 'perp' ? match.predictionItem : match.perpItem;
  }, [selectedItem, pairs]);

  const handleSelectItem = (item: OpportunityItem) => {
    setSelectedId(item.id);
    if (activeView === 'methodology') setActiveView('feed');
  };

  return (
    <div className="app-shell">
      <TopBar
        activeView={activeView}
        onChangeView={setActiveView}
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
              onOpenPairsTab={() => setActiveView('pairs')}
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
                onChangeVenueFilter={setVenueFilter}
                strengthFilter={strengthFilter}
                onChangeStrengthFilter={setStrengthFilter}
                riskFilter={riskFilter}
                onChangeRiskFilter={setRiskFilter}
                watchlistOnly={watchlistOnly}
                onToggleWatchlistOnly={() => setWatchlistOnly((w) => !w)}
                searchQuery={searchQuery}
                onChangeSearchQuery={setSearchQuery}
                sortField={sortField}
                onChangeSortField={setSortField}
                nowMs={nowMs}
              />

              {selectedItem && (
                <div className="inspector-overlay" onClick={() => setSelectedId(null)}>
                  <div className="inspector-drawer-shell" onClick={(e) => e.stopPropagation()}>
                    <MarketDetailPanel
                      item={selectedItem}
                      pairedCounterpart={pairedCounterpart}
                      onSelectItem={handleSelectItem}
                      onClose={() => setSelectedId(null)}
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
              <div className="inspector-overlay" onClick={() => setSelectedId(null)}>
                <div className="inspector-drawer-shell" onClick={(e) => e.stopPropagation()}>
                  <MarketDetailPanel
                    item={selectedItem}
                    pairedCounterpart={pairedCounterpart}
                    onSelectItem={handleSelectItem}
                    onClose={() => setSelectedId(null)}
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
