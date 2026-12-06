import { ExternalLink, ShieldAlert } from 'lucide-react';
import { OpportunityItem, SentimentPair } from '../types';
import { formatPrice, formatSignedPct, formatUsdCompact } from '../lib/format';
import { directionBadgeClass } from './FeedTable';

interface SentimentPairsViewProps {
  pairs: SentimentPair[];
  isLoading: boolean;
  onInspect: (item: OpportunityItem) => void;
}

export function SentimentPairsView({ pairs, isLoading, onInspect }: SentimentPairsViewProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="breakdown-card" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <ShieldAlert size={16} color="#fbbf24" style={{ flexShrink: 0 }} />
        <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
          <strong>Cross-Venue Sentiment Comparison:</strong> Side-by-side view of Phoenix
          perpetual positioning (24h trend, funding rate, mark/oracle basis) versus Jupiter
          prediction market implied probabilities on matching assets. Divergences highlight
          differing crowd expectations, <em>not</em> risk-free arbitrage—contract horizons,
          payoffs, and liquidity profiles differ across venues.
        </div>
      </div>

      {isLoading && pairs.length > 0 && (
        <div className="method-card" style={{ color: 'var(--text-muted)', textAlign: 'center' }} role="status">
          Loading Phoenix and Jupiter markets — pairs shown so far are partial…
        </div>
      )}
      {pairs.length === 0 ? (
        <div className="method-card" style={{ color: 'var(--text-muted)', textAlign: 'center' }}>
          {isLoading
            ? 'Loading Phoenix and Jupiter markets to build sentiment pairs…'
            : 'No overlapping Phoenix Perps and Jupiter Prediction assets are currently available.'}
        </div>
      ) : (
        <div className="pairs-grid">
          {pairs.map((pair) => {
            const perp = pair.perpItem.perp!;
            const pred = pair.predictionItem.prediction!;
            const hm = pred.headlineMarket;

            const alignClass =
              pair.alignment === 'Aligned Bullish'
                ? 'badge badge-pos'
                : pair.alignment === 'Aligned Bearish'
                  ? 'badge badge-neg'
                  : pair.alignment === 'Divergent'
                    ? 'badge badge-warn'
                    : 'badge badge-neutral';

            return (
              <article key={pair.asset} className="pair-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="mono" style={{ fontSize: 16, fontWeight: 700 }}>
                      {pair.asset}
                    </span>
                    <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {perp.name}
                    </span>
                  </div>
                  <span className={alignClass}>{pair.alignment}</span>
                </div>

                <div className="orderbook-grid">
                  {/* Phoenix Leg */}
                  <div className="metric-box" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="badge badge-phoenix">Phoenix Perp</span>
                      <span className={directionBadgeClass(pair.perpItem.score.directionPolarity)}>
                        {pair.perpItem.score.direction}
                      </span>
                    </div>
                    <div className="mono" style={{ fontSize: 14, fontWeight: 700 }}>
                      {formatPrice(perp.markPx)}{' '}
                      <span className={perp.change24hPct >= 0 ? 'pos' : 'neg'} style={{ fontSize: 12 }}>
                        {formatSignedPct(perp.change24hPct, 2)}
                      </span>
                    </div>
                    <div className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                      Funding: {formatSignedPct(perp.funding1hPct, 4)}/h ({formatSignedPct(perp.fundingAprPct, 1)})
                    </div>
                    <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      OI {formatUsdCompact(perp.openInterestUsd)} · Vol {formatUsdCompact(perp.volume24hUsd)}
                    </div>
                    <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                      <button
                        type="button"
                        className="btn-icon"
                        style={{ flex: 1, justifyContent: 'center', fontSize: 11 }}
                        onClick={() => onInspect(pair.perpItem)}
                      >
                        Audit Perp ({pair.perpItem.score.strength})
                      </button>
                      <a
                        href={pair.perpItem.deepLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="icon-btn"
                        aria-label={`Open ${perp.symbol} on Phoenix`}
                      >
                        <ExternalLink size={12} />
                      </a>
                    </div>
                  </div>

                  {/* Jupiter Leg */}
                  <div className="metric-box" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="badge badge-jupiter">Jupiter Pred</span>
                      <span className={directionBadgeClass(pair.predictionItem.score.directionPolarity)}>
                        {pair.predictionItem.score.direction}
                      </span>
                    </div>
                    <div className="mono" style={{ fontSize: 14, fontWeight: 700 }}>
                      {hm.yesProbPct.toFixed(1)}% Yes{' '}
                      <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 400 }}>
                        ({hm.spreadPp.toFixed(1)}¢ sprd)
                      </span>
                    </div>
                    <div
                      className="pair-question"
                      style={{
                        fontSize: 11,
                        color: 'var(--text-secondary)',
                      }}
                      title={`${pred.title} — ${hm.title}`}
                    >
                      {pred.title}: {hm.title}
                    </div>
                    <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      24h {formatUsdCompact(pred.volume24hUsd)} · Tot {formatUsdCompact(pred.totalVolumeUsd)}
                    </div>
                    <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                      <button
                        type="button"
                        className="btn-icon"
                        style={{ flex: 1, justifyContent: 'center', fontSize: 11 }}
                        onClick={() => onInspect(pair.predictionItem)}
                      >
                        Audit Odds ({pair.predictionItem.score.strength})
                      </button>
                      <a
                        href={pair.predictionItem.deepLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="icon-btn"
                        aria-label={`Open ${pred.eventId} on Jupiter`}
                      >
                        <ExternalLink size={12} />
                      </a>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
