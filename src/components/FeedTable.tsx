import { ExternalLink, Search, Star } from 'lucide-react';
import { OpportunityItem, RiskLevel } from '../types';
import {
  formatPrice,
  formatRelativeAge,
  formatSignedPct,
  formatUsdCompact,
} from '../lib/format';

export type VenueFilter = 'all' | 'perp' | 'prediction' | 'paired';
export type StrengthFilter = 'all' | 'strong' | 'moderate';
export type RiskFilter = 'all' | RiskLevel;
export type SortField = 'strength' | 'volume' | 'risk' | 'recent';

interface FeedTableProps {
  items: OpportunityItem[];
  pairedAssets: Set<string>;
  selectedId: string | null;
  onSelect: (item: OpportunityItem) => void;
  watchlist: Set<string>;
  onToggleWatchlist: (id: string) => void;
  venueFilter: VenueFilter;
  onChangeVenueFilter: (v: VenueFilter) => void;
  strengthFilter: StrengthFilter;
  onChangeStrengthFilter: (s: StrengthFilter) => void;
  riskFilter: RiskFilter;
  onChangeRiskFilter: (r: RiskFilter) => void;
  watchlistOnly: boolean;
  onToggleWatchlistOnly: () => void;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  sortField: SortField;
  onChangeSortField: (s: SortField) => void;
  /** True while either source is still in its initial load. */
  isLoading: boolean;
  onResetFilters: () => void;
  nowMs: number;
}

export function directionBadgeClass(polarity: OpportunityItem['score']['directionPolarity']): string {
  if (polarity === 'positive') return 'badge badge-pos';
  if (polarity === 'negative') return 'badge badge-neg';
  if (polarity === 'warning') return 'badge badge-warn';
  return 'badge badge-neutral';
}

export function riskBadgeClass(risk: RiskLevel): string {
  if (risk === 'Low') return 'badge risk-low';
  if (risk === 'Medium') return 'badge risk-medium';
  return 'badge risk-high';
}

export function strengthColor(score: number): string {
  if (score >= 65) return '#10b981';
  if (score >= 40) return '#38bdf8';
  return '#64748b';
}

function AvatarBadge({ item }: { item: OpportunityItem }) {
  const imgUrl = item.perp?.logoUri ?? item.prediction?.imageUrl ?? null;
  if (imgUrl) {
    return (
      <div className="market-avatar">
        <img src={imgUrl} alt="" loading="lazy" />
      </div>
    );
  }
  return <div className="market-avatar mono">{item.assetTag.slice(0, 3)}</div>;
}

function KeyMetricsCell({ item }: { item: OpportunityItem }) {
  if (item.perp) {
    const p = item.perp;
    return (
      <div className="key-metrics-cell">
        <div className="mono" style={{ fontSize: 12, fontWeight: 600 }}>
          {formatPrice(p.markPx)}{' '}
          <span className={p.change24hPct >= 0 ? 'pos' : 'neg'}>
            {formatSignedPct(p.change24hPct, 2)}
          </span>
        </div>
        <div className="key-metrics-sub mono">
          Fund {formatSignedPct(p.funding1hPct, 4)}/h · OI {formatUsdCompact(p.openInterestUsd)}
        </div>
      </div>
    );
  }

  const pred = item.prediction!;
  const hm = pred.headlineMarket;
  return (
    <div className="key-metrics-cell">
      <div className="mono" style={{ fontSize: 12, fontWeight: 600 }}>
        {hm.yesProbPct.toFixed(1)}% Yes{' '}
        <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
          ({hm.spreadPp.toFixed(1)}¢ sprd)
        </span>
      </div>
      <div
        className="key-metrics-sub key-metrics-sub-pred"
        title={`${hm.title} · ${formatUsdCompact(pred.volume24hUsd)} 24h`}
      >
        <span className="key-metrics-sub-title">{hm.title}</span>
        <span className="mono key-metrics-sub-vol">
          · {formatUsdCompact(pred.volume24hUsd)} 24h
        </span>
      </div>
    </div>
  );
}

export function FeedTable({
  items,
  pairedAssets,
  selectedId,
  onSelect,
  watchlist,
  onToggleWatchlist,
  venueFilter,
  onChangeVenueFilter,
  strengthFilter,
  onChangeStrengthFilter,
  riskFilter,
  onChangeRiskFilter,
  watchlistOnly,
  onToggleWatchlistOnly,
  searchQuery,
  onChangeSearchQuery,
  sortField,
  onChangeSortField,
  isLoading,
  onResetFilters,
  nowMs,
}: FeedTableProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="filter-bar">
        <div className="filter-group">
          <div className="segmented" role="group" aria-label="Filter by market venue">
            {(
              [
                ['all', 'All Markets'],
                ['perp', 'Perps · Phoenix'],
                ['prediction', 'Prediction · Jupiter'],
                ['paired', 'Paired Assets'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`seg-btn ${venueFilter === val ? 'active' : ''}`}
                onClick={() => onChangeVenueFilter(val)}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            className="select-input"
            aria-label="Filter by signal strength"
            value={strengthFilter}
            onChange={(e) => onChangeStrengthFilter(e.target.value as StrengthFilter)}
          >
            <option value="all">Strength: Any</option>
            <option value="strong">Strong (≥ 65)</option>
            <option value="moderate">Moderate+ (≥ 40)</option>
          </select>

          <select
            className="select-input"
            aria-label="Filter by risk level"
            value={riskFilter}
            onChange={(e) => onChangeRiskFilter(e.target.value as RiskFilter)}
          >
            <option value="all">Risk: Any</option>
            <option value="Low">Low Risk</option>
            <option value="Medium">Medium Risk</option>
            <option value="High">High Risk</option>
          </select>

          <button
            type="button"
            className={`btn-icon ${watchlistOnly ? 'starred' : ''}`}
            style={{
              borderColor: watchlistOnly ? 'rgba(245, 158, 11, 0.45)' : undefined,
              color: watchlistOnly ? '#fbbf24' : undefined,
            }}
            onClick={onToggleWatchlistOnly}
          >
            <Star size={13} fill={watchlistOnly ? '#fbbf24' : 'none'} />
            Saved ({watchlist.size})
          </button>
        </div>

        <div className="filter-group">
          <div className="search-wrap">
            <Search size={13} />
            <input
              type="search"
              id="market-search" className="search-input"
              placeholder="Filter BTC, SOL, Fed..."
              value={searchQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
              aria-label="Search markets"
            />
          </div>

          <select
            className="select-input"
            aria-label="Sort opportunities"
            value={sortField}
            onChange={(e) => onChangeSortField(e.target.value as SortField)}
          >
            <option value="strength">Sort: Signal Strength</option>
            <option value="volume">Sort: 24h Volume</option>
            <option value="risk">Sort: Lowest Risk</option>
            <option value="recent">Sort: Freshness</option>
          </select>
        </div>
      </div>

      <div className="feed-panel">
        {items.length === 0 ? (
          <div
            className="feed-empty-state"
            style={{ padding: '36px 20px', textAlign: 'center', color: 'var(--text-muted)' }}
            role="status"
          >
            {isLoading ? (
              <span>Loading live markets from Phoenix and Jupiter…</span>
            ) : (
              <>
                <div>
                  {watchlistOnly && watchlist.size === 0
                    ? 'No saved markets yet. Star a market to add it to your watchlist.'
                    : watchlistOnly
                      ? 'None of your saved markets match the other filters.'
                      : 'No live opportunities match the current filters.'}
                </div>
                <button
                  type="button"
                  className="btn-icon feed-empty-reset"
                  onClick={onResetFilters}
                >
                  Reset filters
                </button>
              </>
            )}
          </div>
        ) : (
          <>
            <div className="feed-table-wrap">
              <table className="feed-table">
                <thead>
                  <tr>
                    <th>Market</th>
                    <th>Venue</th>
                    <th>Live Pricing / Flow</th>
                    <th>Direction</th>
                    <th>Strength</th>
                    <th>Risk</th>
                    <th>Deterministic Reason</th>
                    <th>Freshness</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const isSelected = item.id === selectedId;
                    const isSaved = watchlist.has(item.id);
                    const hasPair = pairedAssets.has(item.assetTag);
                    const fill = strengthColor(item.score.strength);

                    return (
                      <tr
                        key={item.id}
                        className={`feed-row ${isSelected ? 'selected' : ''}`}
                        onClick={() => onSelect(item)}
                      >
                        <td>
                          <div className="market-cell">
                            <AvatarBadge item={item} />
                            <div style={{ minWidth: 0 }}>
                              <div className="market-name" title={item.title}>
                                {item.title}
                              </div>
                              <div className="market-sub" title={`${item.subtitle}${hasPair ? ' · Paired' : ''}`}>
                                {item.subtitle}
                                {hasPair ? ' · Paired' : ''}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td>
                          <span
                            className={`badge ${item.source === 'phoenix' ? 'badge-phoenix' : 'badge-jupiter'}`}
                          >
                            {item.source === 'phoenix' ? 'Phoenix Perp' : 'Jupiter Pred'}
                          </span>
                        </td>

                        <td>
                          <KeyMetricsCell item={item} />
                        </td>

                        <td>
                          <span className={directionBadgeClass(item.score.directionPolarity)}>
                            {item.score.direction}
                          </span>
                        </td>

                        <td>
                          <div className="strength-cell">
                            <span className="strength-num mono" style={{ color: fill }}>
                              {item.score.strength}
                            </span>
                            <div className="strength-track">
                              <div
                                className="strength-fill"
                                style={{ width: `${item.score.strength}%`, background: fill }}
                              />
                            </div>
                          </div>
                        </td>

                        <td>
                          <span className={riskBadgeClass(item.score.risk)}>
                            {item.score.risk}
                          </span>
                        </td>

                        <td className="reason-cell" title={item.score.reasons.join(' · ')}>{item.score.reasons[0]}</td>

                        <td>
                          <div
                            className="mono freshness-cell"
                            style={{
                              color: item.isStale ? '#fbbf24' : 'var(--text-secondary)',
                            }}
                          >
                            {item.isStale ? 'STALE · ' : ''}
                            {formatRelativeAge(item.capturedAt, nowMs)}
                          </div>
                        </td>

                        <td onClick={(e) => e.stopPropagation()}>
                          <div className="row-actions">
                            <button
                              type="button"
                              className={`icon-btn ${isSaved ? 'starred' : ''}`}
                              onClick={() => onToggleWatchlist(item.id)}
                              aria-label={isSaved ? 'Remove from watchlist' : 'Save to watchlist'}
                              title={isSaved ? 'Saved in local watchlist' : 'Save to watchlist'}
                            >
                              <Star size={13} fill={isSaved ? '#fbbf24' : 'none'} />
                            </button>
                            <a
                              href={item.deepLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="icon-btn"
                              aria-label={`Open ${item.title} on ${item.source}`}
                              title={`Open on ${item.source === 'phoenix' ? 'Phoenix' : 'Jupiter'}`}
                            >
                              <ExternalLink size={13} />
                            </a>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Responsive Mobile List */}
            <div className="mobile-feed-list">
              {items.map((item) => {
                const isSelected = item.id === selectedId;
                const isSaved = watchlist.has(item.id);
                const fill = strengthColor(item.score.strength);

                return (
                  <div
                    key={item.id}
                    className={`mobile-feed-card ${isSelected ? 'selected' : ''}`}
                    onClick={() => onSelect(item)}
                  >
                    <div className="mobile-card-row">
                      <div className="market-cell">
                        <AvatarBadge item={item} />
                        <div style={{ minWidth: 0 }}>
                          <div className="market-name">{item.title}</div>
                          <div className="market-sub">
                            {item.source === 'phoenix' ? 'Phoenix Perp' : 'Jupiter Pred'} ·{' '}
                            {item.isStale ? 'STALE · ' : ''}
                            {formatRelativeAge(item.capturedAt, nowMs)}
                          </div>
                        </div>
                      </div>

                      <div className="row-actions" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className={`icon-btn ${isSaved ? 'starred' : ''}`}
                          onClick={() => onToggleWatchlist(item.id)}
                          aria-label="Toggle watchlist"
                        >
                          <Star size={13} fill={isSaved ? '#fbbf24' : 'none'} />
                        </button>
                        <a
                          href={item.deepLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="icon-btn"
                          aria-label="Open external market"
                        >
                          <ExternalLink size={13} />
                        </a>
                      </div>
                    </div>

                    <div className="mobile-card-row">
                      <span className={directionBadgeClass(item.score.directionPolarity)}>
                        {item.score.direction}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="mono" style={{ fontSize: 12, fontWeight: 700, color: fill }}>
                          Score {item.score.strength}
                        </span>
                        <span className={riskBadgeClass(item.score.risk)}>{item.score.risk}</span>
                      </div>
                    </div>

                    {item.perp ? (
                      <div className="mobile-metrics-grid mono">
                        <div>
                          <div className="metric-label">Mark</div>
                          <div style={{ fontSize: 12, fontWeight: 600 }}>
                            {formatPrice(item.perp.markPx)}
                          </div>
                        </div>
                        <div>
                          <div className="metric-label">1h Funding</div>
                          <div style={{ fontSize: 12, fontWeight: 600 }}>
                            {formatSignedPct(item.perp.funding1hPct, 4)}
                          </div>
                        </div>
                        <div>
                          <div className="metric-label">Open Int.</div>
                          <div style={{ fontSize: 12, fontWeight: 600 }}>
                            {formatUsdCompact(item.perp.openInterestUsd)}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="mobile-metrics-grid mono">
                        <div>
                          <div className="metric-label">Yes Odds</div>
                          <div style={{ fontSize: 12, fontWeight: 600 }}>
                            {item.prediction!.headlineMarket.yesProbPct.toFixed(1)}%
                          </div>
                        </div>
                        <div>
                          <div className="metric-label">Spread</div>
                          <div style={{ fontSize: 12, fontWeight: 600 }}>
                            {item.prediction!.headlineMarket.spreadPp.toFixed(1)}¢
                          </div>
                        </div>
                        <div>
                          <div className="metric-label">24h Vol</div>
                          <div style={{ fontSize: 12, fontWeight: 600 }}>
                            {formatUsdCompact(item.prediction!.volume24hUsd)}
                          </div>
                        </div>
                      </div>
                    )}

                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {item.score.reasons[0]}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
