import { useMemo } from 'react';
import { CalendarClock, Star } from 'lucide-react';
import { formatLocalAndUtcTime, formatSignedPct, formatUsdCompact } from '../lib/format';
import { buildPredictionCalendar, SessionHistory, summarizeWatchlist } from '../lib/traderTools';
import { OpportunityItem } from '../types';

/**
 * Prediction expiry calendar (soonest Jupiter close times, from the verified
 * metadata.closeTime / sub-market closeTime fields) plus a watchlist summary.
 */
export function MarketExtras({
  items,
  watchlist,
  onSelectItem,
  nowMs,
  isLoading,
  sessionHistory,
}: {
  items: OpportunityItem[];
  watchlist: Set<string>;
  onSelectItem: (item: OpportunityItem) => void;
  nowMs: number;
  /** True while sources are still loading; counts below are partial. */
  isLoading: boolean;
  sessionHistory: SessionHistory;
}) {
  const calendar = useMemo(() => buildPredictionCalendar(items, nowMs, 6), [items, nowMs]);
  const summary = useMemo(
    () => summarizeWatchlist(items, watchlist, sessionHistory),
    [items, watchlist, sessionHistory],
  );

  return (
    <section className="trader-tools market-extras" aria-label="Prediction calendar and watchlist summary">
      <div className="tool-card">
        <div className="tool-head">
          <h3><CalendarClock size={15} /> Prediction expiry calendar</h3>
          <span className="tool-muted">
            {isLoading ? 'Loading Jupiter markets — list may be partial…' : 'Soonest Jupiter close times'}
          </span>
        </div>
        {calendar.length > 0 ? (
          <div className="alert-list">
            {calendar.map((entry) => (
              <button
                key={entry.item.id}
                className="heatmap-row"
                onClick={() => onSelectItem(entry.item)}
                title={`${entry.item.title} · closes ${formatLocalAndUtcTime(entry.closeAtMs)}`}
              >
                <span>{entry.item.title}<br /><span className="tool-muted">closes {formatLocalAndUtcTime(entry.closeAtMs)}</span></span>
                <strong>
                  {entry.countdownLabel} ·{' '}
                  {entry.item.prediction!.headlineMarket.yesProbPct.toFixed(0)}% Yes ·{' '}
                  {formatUsdCompact(entry.item.prediction!.volume24hUsd)} 24h
                </strong>
              </button>
            ))}
          </div>
        ) : (
          <p className="tool-muted">
            {isLoading
              ? 'Loading Jupiter markets…'
              : 'No upcoming Jupiter close times in the current feed. Close times come from the events API; nothing is estimated.'}
          </p>
        )}
      </div>

      <div className="tool-card">
        <div className="tool-head">
          <h3><Star size={15} /> Watchlist summary</h3>
          <span className="tool-muted">
            {summary.savedCount} saved
            {summary.missingCount > 0
              ? isLoading
                ? ` · ${summary.missingCount} not loaded yet`
                : ` · ${summary.missingCount} not in current feed`
              : ''}
          </span>
        </div>
        {summary.presentCount > 0 ? (
          <div className="calc-out">
            <span>
              Avg strength{' '}
              <strong>{summary.avgStrength !== null ? summary.avgStrength.toFixed(0) : '—'}</strong>
            </span>
            <span>
              Avg page-open move{' '}
              <strong>
                {summary.avgSessionDelta !== null
                  ? formatSignedPct(summary.avgSessionDelta, 2)
                  : '—'}
              </strong>
            </span>
            {summary.strongest && (
              <button className="heatmap-row" onClick={() => onSelectItem(summary.strongest!)}>
                <span>Strongest: {summary.strongest.title}</span>
                <strong>{summary.strongest.score.strength} · {summary.strongest.score.direction}</strong>
              </button>
            )}
          </div>
        ) : (
          <p className="tool-muted">
            {summary.savedCount === 0
              ? 'No saved markets yet. Star a market to track its strength and session move here.'
              : isLoading
                ? 'Saved markets are still loading…'
                : 'Saved markets are not in the current live feed.'}
          </p>
        )}
        <p className="tool-muted">
          Session move is since this page opened (perp price % / prediction odds pp), not long
          history.
        </p>
      </div>
    </section>
  );
}
