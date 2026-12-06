import { ArrowUpRight } from 'lucide-react';
import { OpportunityItem, SentimentPair } from '../types';
import { formatPrice, formatSignedPct } from '../lib/format';

interface CrossVenueStripProps {
  pairs: SentimentPair[];
  isLoading: boolean;
  onSelectItem: (item: OpportunityItem) => void;
  onOpenPairsTab: () => void;
}

function alignmentClass(alignment: SentimentPair['alignment']): string {
  if (alignment === 'Aligned Bullish') return 'badge badge-pos';
  if (alignment === 'Aligned Bearish') return 'badge badge-neg';
  if (alignment === 'Divergent') return 'badge badge-warn';
  return 'badge badge-neutral';
}

export function CrossVenueStrip({ pairs, isLoading, onSelectItem, onOpenPairsTab }: CrossVenueStripProps) {
  if (pairs.length === 0) {
    if (!isLoading) return null;
    return (
      <section aria-label="Cross-venue sentiment comparison">
        <div className="strip-header">
          <div className="section-title">
            <span>Cross-Venue Sentiment Snapshot</span>
            <span className="section-note">Loading Phoenix and Jupiter markets…</span>
          </div>
        </div>
      </section>
    );
  }

  const topPairs = pairs.slice(0, 4);

  return (
    <section aria-label="Cross-venue sentiment comparison">
      <div className="strip-header">
        <div className="section-title">
          <span>Cross-Venue Sentiment Snapshot</span>
          <span className="section-note">
            {isLoading
              ? 'Loading Phoenix and Jupiter markets — pairs shown so far are partial…'
              : 'Phoenix perpetual positioning vs. Jupiter prediction probabilities (non-equivalent payoffs)'}
          </span>
        </div>
        {pairs.length > 4 && (
          <button
            type="button"
            className="btn-icon"
            style={{ padding: '4px 9px', fontSize: 11 }}
            onClick={onOpenPairsTab}
          >
            View all {pairs.length} pairs
            <ArrowUpRight size={12} />
          </button>
        )}
      </div>

      <div className="pairs-strip">
        {topPairs.map((pair) => {
          const perp = pair.perpItem.perp!;
          const pred = pair.predictionItem.prediction!;
          const hm = pred.headlineMarket;

          return (
            <button
              key={pair.asset}
              type="button"
              className="pair-mini-card"
              onClick={() => onSelectItem(pair.perpItem)}
            >
              <div className="pair-mini-top">
                <span className="pair-asset mono">{pair.asset}</span>
                <span className={alignmentClass(pair.alignment)}>{pair.alignment}</span>
              </div>

              <div className="pair-legs">
                <div className="pair-leg">
                  <div className="pair-leg-label">Phoenix Perp</div>
                  <div className="pair-leg-val-row mono">
                    <span className="pair-leg-price">{formatPrice(perp.markPx)}</span>
                    <span className={`pair-leg-pct ${perp.change24hPct >= 0 ? 'pos' : 'neg'}`}>
                      {formatSignedPct(perp.change24hPct, 1)}
                    </span>
                  </div>
                  <div className="pair-leg-sub mono">
                    1h fund {formatSignedPct(perp.funding1hPct, 4)}
                  </div>
                </div>

                <div className="pair-leg">
                  <div className="pair-leg-label">Jupiter Odds</div>
                  <div className="pair-leg-val-row mono">
                    <span className="pair-leg-price">{hm.yesProbPct.toFixed(1)}%</span>
                    <span className="pair-leg-tag">Yes</span>
                  </div>
                  <div className="pair-leg-sub" title={`${pred.title} — ${hm.title}`}>
                    {pred.title} — {hm.title}
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
