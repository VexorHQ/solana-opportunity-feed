import { useEffect, useRef, useState } from 'react';
import { BellPlus, ExternalLink, ShieldAlert, Star, X } from 'lucide-react';
import {
  JupiterOrderbookSnapshot,
  OpportunityItem,
  PhoenixOrderbookSnapshot,
  ScoreComponent,
} from '../types';
import {
  formatLocalAndUtcTime,
  formatPrice,
  formatRelativeAge,
  formatSignedPct,
  formatUsdCompact,
  formatUtcTime,
} from '../lib/format';
import { fetchJupiterOrderbook } from '../lib/jupiterApi';
import { fetchPhoenixOrderbook } from '../lib/phoenixApi';
import { buildSelectedRiskSummary, predictionCloseAtMs, sessionDeltaForItem, SessionHistory, sparklinePoints } from '../lib/traderTools';
import {
  cumulativeJupiterDepth,
  cumulativePhoenixDepth,
  estimateJupiterDepthWalk,
  estimatePhoenixSlippage,
  MarketAlertMetric,
} from '../lib/marketDetails';
import { directionBadgeClass, riskBadgeClass, strengthColor } from './FeedTable';

interface MarketDetailPanelProps {
  item: OpportunityItem;
  pairedCounterpart: OpportunityItem | null;
  onSelectItem: (item: OpportunityItem) => void;
  onClose: () => void;
  isSaved: boolean;
  onToggleWatchlist: (id: string) => void;
  sessionHistory: SessionHistory;
  nowMs: number;
  onAddMarketAlert: (item: OpportunityItem, metric: MarketAlertMetric, threshold: number) => void;
}

function ComponentList({
  title,
  total,
  components,
  barColor,
}: {
  title: string;
  total: number;
  components: ScoreComponent[];
  barColor: string;
}) {
  return (
    <div className="breakdown-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontWeight: 600, fontSize: 12 }}>{title}</span>
        <span className="mono" style={{ fontWeight: 700, fontSize: 13, color: barColor }}>
          {total} / 100
        </span>
      </div>

      {components.map((c) => {
        const pct = Math.min(100, (c.points / c.maxPoints) * 100);
        return (
          <div key={c.id} className="breakdown-row">
            <div className="breakdown-top">
              <span style={{ color: 'var(--text-secondary)' }}>{c.label}</span>
              <span className="mono" style={{ color: 'var(--text-primary)' }}>
                {c.points.toFixed(1)}/{c.maxPoints}
              </span>
            </div>
            <div className="strength-track" style={{ height: 4 }}>
              <div className="strength-fill" style={{ width: `${pct}%`, background: barColor }} />
            </div>
            <div className="breakdown-hint mono">
              {c.rawDisplay} · {c.formulaHint}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function MarketDetailPanel({
  item,
  pairedCounterpart,
  onSelectItem,
  onClose,
  isSaved,
  onToggleWatchlist,
  sessionHistory,
  nowMs,
  onAddMarketAlert,
}: MarketDetailPanelProps) {
  const [phoenixOb, setPhoenixOb] = useState<PhoenixOrderbookSnapshot | null>(null);
  const [jupiterOb, setJupiterOb] = useState<JupiterOrderbookSnapshot | null>(null);
  const [obError, setObError] = useState<string | null>(null);
  const [obLoading, setObLoading] = useState(false);
  const [obNotional, setObNotional] = useState('1000');
  const [alertMetric, setAlertMetric] = useState<MarketAlertMetric>('strength');
  const [alertThreshold, setAlertThreshold] = useState('80');
  const [alertSaved, setAlertSaved] = useState(false);
  const panelRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (panelRef.current) {
      panelRef.current.scrollTop = 0;
    }
  }, [item.id]);

  useEffect(() => {
    setAlertMetric('strength');
    setAlertThreshold('80');
    setAlertSaved(false);
  }, [item.id]);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    setPhoenixOb(null);
    setJupiterOb(null);
    setObError(null);
    setObLoading(true);

    const loadOb = async () => {
      try {
        if (item.perp) {
          const ob = await fetchPhoenixOrderbook(item.perp.symbol);
          if (!cancelled) { setPhoenixOb(ob); setObError(null); }
        } else if (item.prediction) {
          const ob = await fetchJupiterOrderbook(item.prediction.headlineMarket.marketId);
          if (!cancelled) { setJupiterOb(ob); setObError(null); }
        }
      } catch (err) {
        if (!cancelled) {
          setObError(err instanceof Error ? err.message : 'Orderbook snapshot unavailable');
        }
      } finally {
        if (!cancelled) {
          setObLoading(false);
          timer = window.setTimeout(loadOb, 10_000);
        }
      }
    };

    void loadOb();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [item.id, item.perp?.symbol, item.prediction?.headlineMarket.marketId]);

  const sColor = strengthColor(item.score.strength);
  const rColor =
    item.score.risk === 'High' ? '#f87171' : item.score.risk === 'Medium' ? '#fbbf24' : '#34d399';

  return (
    <aside ref={panelRef} className="inspector-panel" aria-label="Market detail inspector">
      <div className="inspector-header">
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, flexWrap: 'wrap' }}>
            <span className={`badge ${item.source === 'phoenix' ? 'badge-phoenix' : 'badge-jupiter'}`}>
              {item.source === 'phoenix' ? 'Phoenix Perp' : 'Jupiter Prediction'}
            </span>
            <span className={directionBadgeClass(item.score.directionPolarity)}>
              {item.score.direction}
            </span>
            <span className={riskBadgeClass(item.score.risk)}>{item.score.risk} Risk</span>
          </div>
          <div className="inspector-title">{item.title}</div>
          <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
            {item.isStale ? 'STALE SNAPSHOT · ' : 'LIVE · '}
            {formatRelativeAge(item.capturedAt, nowMs)} ({formatUtcTime(item.capturedAt)})
            {item.perp?.slot ? ` · Slot ${item.perp.slot}` : ''}
          </div>
        </div>

        <div className="row-actions">
          <button
            type="button"
            className={`icon-btn ${isSaved ? 'starred' : ''}`}
            onClick={() => onToggleWatchlist(item.id)}
            aria-label="Toggle watchlist"
          >
            <Star size={14} fill={isSaved ? '#fbbf24' : 'none'} />
          </button>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close inspector">
            <X size={14} />
          </button>
        </div>
      </div>

      <a href={item.deepLink} target="_blank" rel="noopener noreferrer" className="cta-deeplink">
        Open {item.source === 'phoenix' ? 'on Phoenix Perps' : 'on Jupiter Prediction'}
        <ExternalLink size={14} />
      </a>

      {/* Selected-market risk summary */}
      {(() => {
        const risk = buildSelectedRiskSummary(item);
        const series = sessionHistory[item.id] ?? [];
        const primaryPoints = sparklinePoints(series.map((pt) => pt.primary), 260, 44);
        const secondaryPoints = sparklinePoints(series.map((pt) => pt.secondary), 260, 44);
        return (
          <div className="breakdown-card">
            <div style={{ fontWeight: 600, fontSize: 12 }}>Risk summary</div>
            <div className="risk-summary-grid mono">
              {risk.rows.map((row) => (
                <span key={row.label}>
                  {row.label} <strong>{row.value}</strong>
                </span>
              ))}
              <span>
                Risk score <strong>{item.score.riskScore} ({item.score.risk})</strong>
              </span>
            </div>
            <ul style={{ margin: 0, paddingLeft: 16, color: 'var(--text-secondary)', fontSize: 12 }}>
              {risk.warnings.map((w, idx) => (
                <li key={idx} style={{ marginBottom: 3 }}>{w}</li>
              ))}
            </ul>
            <div style={{ fontWeight: 600, fontSize: 12, marginTop: 6 }}>
              Session trend{' '}
              <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                (since page open, {series.length} samples — not long history)
              </span>
            </div>
            {series.length >= 2 ? (
              <div className="session-trend-grid">
                <div>
                  <div className="metric-label">{item.perp ? 'Mark price' : 'Yes probability %'}</div>
                  <svg width="260" height="44" viewBox="0 0 260 44" className="session-trend-svg" aria-hidden="true">
                    <polyline points={primaryPoints} fill="none" stroke="#38bdf8" strokeWidth="1.8" />
                  </svg>
                </div>
                <div>
                  <div className="metric-label">{item.perp ? 'Funding APR %' : 'Spread ¢'}</div>
                  <svg width="260" height="44" viewBox="0 0 260 44" className="session-trend-svg" aria-hidden="true">
                    <polyline points={secondaryPoints} fill="none" stroke="#f59e0b" strokeWidth="1.8" />
                  </svg>
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Collecting session samples while this page stays open…
              </div>
            )}
          </div>
        );
      })()}

      {/* Deterministic Reasons */}
      <div className="breakdown-card">
        <div style={{ fontWeight: 600, fontSize: 12 }}>Why this signal triggered</div>
        <ul style={{ margin: 0, paddingLeft: 16, color: 'var(--text-secondary)', fontSize: 12 }}>
          {item.score.reasons.map((r, idx) => (
            <li key={idx} style={{ marginBottom: 3 }}>
              {r}
            </li>
          ))}
        </ul>
      </div>

      {/* Venue-Specific Metrics */}
      {item.perp && (
        <div className="metrics-grid">
          <div className="metric-box">
            <div className="metric-label">Mark / Oracle Price</div>
            <div className="metric-value mono">
              {formatPrice(item.perp.markPx)} / {formatPrice(item.perp.oraclePx)}
            </div>
          </div>
          <div className="metric-box">
            <div className="metric-label">Mark vs Oracle Basis</div>
            <div className="metric-value mono">
              {item.perp.basisBps >= 0 ? '+' : ''}
              {item.perp.basisBps.toFixed(2)} bps
            </div>
          </div>
          <div className="metric-box">
            <div className="metric-label">1h Funding / Ann. APR</div>
            <div
              className={`metric-value mono ${item.perp.funding1hPct >= 0 ? 'pos' : 'neg'}`}
            >
              {formatSignedPct(item.perp.funding1hPct, 4)} ({formatSignedPct(item.perp.fundingAprPct, 1)})
            </div>
          </div>
          <div className="metric-box">
            <div className="metric-label">24h Change / Page-open Δ</div>
            <div
              className={`metric-value mono ${item.perp.change24hPct >= 0 ? 'pos' : 'neg'}`}
            >
              {formatSignedPct(item.perp.change24hPct, 2)} (
              {(() => {
                const delta = sessionDeltaForItem(item, sessionHistory);
                return delta === null ? 'collecting…' : formatSignedPct(delta, 2);
              })()}
              )
            </div>
          </div>
          <div className="metric-box">
            <div className="metric-label">Open Interest</div>
            <div className="metric-value mono">
              {formatUsdCompact(item.perp.openInterestUsd)}
              {item.perp.oiCapUtilizationPct !== null
                ? ` (${item.perp.oiCapUtilizationPct.toFixed(1)}% cap)`
                : ''}
            </div>
          </div>
          <div className="metric-box">
            <div className="metric-label">24h Volume / Max Lev</div>
            <div className="metric-value mono">
              {formatUsdCompact(item.perp.volume24hUsd)} · {item.perp.maxLeverage}x
            </div>
          </div>
        </div>
      )}

      {item.prediction && (
        <>
          <div className="metrics-grid">
            <div className="metric-box">
              <div className="metric-label">Implied Yes / No</div>
              <div className="metric-value mono">
                {item.prediction.headlineMarket.yesProbPct.toFixed(1)}% /{' '}
                {(100 - item.prediction.headlineMarket.yesProbPct).toFixed(1)}%
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Bid / Ask Spread</div>
              <div className="metric-value mono">
                {item.prediction.headlineMarket.spreadPp.toFixed(1)}¢ (
                {(item.prediction.headlineMarket.sellYesUsd * 100).toFixed(1)}¢ /{' '}
                {(item.prediction.headlineMarket.buyYesUsd * 100).toFixed(1)}¢)
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-label">24h Volume / Total</div>
              <div className="metric-value mono">
                {formatUsdCompact(item.prediction.volume24hUsd)} /{' '}
                {formatUsdCompact(item.prediction.totalVolumeUsd)}
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Closes (local · UTC)</div>
              <div className="metric-value mono">
                {formatLocalAndUtcTime(predictionCloseAtMs(item))}
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Page-open Odds Δ</div>
              <div className="metric-value mono">
                {(() => {
                  const delta = sessionDeltaForItem(item, sessionHistory);
                  return delta === null
                    ? 'collecting…'
                    : `${delta >= 0 ? '+' : ''}${delta.toFixed(2)} pp`;
                })()}
              </div>
            </div>
          </div>

          {item.prediction.subMarkets.length > 1 && (
            <div className="breakdown-card">
              <div style={{ fontWeight: 600, fontSize: 12 }}>
                Active Outcome Brackets ({item.prediction.subMarkets.length})
              </div>
              <div className="submarket-list">
                {item.prediction.subMarkets.map((sub) => (
                  <div key={sub.marketId} className="submarket-item">
                    <span style={{ color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {sub.title}
                    </span>
                    <span className="mono" style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                      {sub.yesProbPct.toFixed(1)}% · {formatUsdCompact(sub.volumeUsd)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Live Orderbook: refreshes every 10s while inspector is open */}
      <div className="breakdown-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 600, fontSize: 12 }}>Live Orderbook (refresh 10s)</span>
          <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {phoenixOb?.spreadBps != null ? `Spread ${phoenixOb.spreadBps.toFixed(2)} bps · ` : ''}
            {jupiterOb ? `Depth ${formatUsdCompact(jupiterOb.totalDepthUsd)} · ` : ''}
            {(phoenixOb ?? jupiterOb)
              ? `fetched ${formatRelativeAge((phoenixOb ?? jupiterOb)!.fetchedAt, nowMs)}`
              : obLoading ? 'fetching…' : 'no snapshot yet'}
          </span>
        </div>

        <label className="tool-field" style={{ maxWidth: 220 }}>
          <span>Slippage estimate notional (USD)</span>
          <input type="number" inputMode="decimal" min="0" step="any" value={obNotional}
            onChange={(e) => setObNotional(e.target.value)} />
        </label>

        {obLoading && !phoenixOb && !jupiterOb && (
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Fetching live orderbook...</div>
        )}
        {obError && (
          <div style={{ fontSize: 12, color: '#fbbf24' }}>
            {obError}{(phoenixOb ?? jupiterOb) ? ' — showing last snapshot above its age.' : ''}
          </div>
        )}

        {phoenixOb && (() => {
          const notional = Number(obNotional);
          const buy = estimatePhoenixSlippage(phoenixOb.asks, 'buy', notional);
          const sell = estimatePhoenixSlippage(phoenixOb.bids, 'sell', notional);
          const fmtWalk = (w: typeof buy) => w && w.averagePrice !== null
            ? `avg ${formatPrice(w.averagePrice)} · slip ${w.slippageBps?.toFixed(1)} bps · filled ${w.fillPct.toFixed(0)}% (${w.levelsUsed} levels)`
            : 'not enough displayed depth';
          return (
            <>
              <div className="orderbook-grid mono">
                <div className="ob-col">
                  <div style={{ color: '#34d399', marginBottom: 4, fontWeight: 600 }}>Bids · size · cum USD</div>
                  {cumulativePhoenixDepth(phoenixOb.bids).slice(0, 8).map((row, i) => (
                    <div key={i} className="ob-row">
                      <span className="pos">{formatPrice(row.price)}</span>
                      <span style={{ color: 'var(--text-secondary)' }}>{row.sizeBase.toFixed(3)} · {formatUsdCompact(row.cumulativeUsd)}</span>
                    </div>
                  ))}
                </div>
                <div className="ob-col">
                  <div style={{ color: '#f87171', marginBottom: 4, fontWeight: 600 }}>Asks · size · cum USD</div>
                  {cumulativePhoenixDepth(phoenixOb.asks).slice(0, 8).map((row, i) => (
                    <div key={i} className="ob-row">
                      <span className="neg">{formatPrice(row.price)}</span>
                      <span style={{ color: 'var(--text-secondary)' }}>{row.sizeBase.toFixed(3)} · {formatUsdCompact(row.cumulativeUsd)}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Walk estimate for {formatUsdCompact(notional)}: buy {fmtWalk(buy)}; sell {fmtWalk(sell)}.
                Snapshot only — ignores fees, latency, hidden liquidity.
              </div>
            </>
          );
        })()}

        {jupiterOb && (() => {
          const notional = Number(obNotional);
          const yesWalk = estimateJupiterDepthWalk(jupiterOb.yesBids, notional);
          const noWalk = estimateJupiterDepthWalk(jupiterOb.noBids, notional);
          const fmtWalk = (w: typeof yesWalk) => w && w.averagePrice !== null
            ? `avg bid ${w.averagePrice.toFixed(1)}¢ · ${w.slippageBps?.toFixed(1)} bps vs best · filled ${w.fillPct.toFixed(0)}%`
            : 'not enough displayed depth';
          return (
            <>
              <div className="orderbook-grid mono">
                <div className="ob-col">
                  <div style={{ color: '#34d399', marginBottom: 4, fontWeight: 600 }}>Yes Bids · USD · cum</div>
                  {cumulativeJupiterDepth(jupiterOb.yesBids).slice(0, 8).map((row, i) => (
                    <div key={i} className="ob-row">
                      <span className="pos">{row.priceCents}¢</span>
                      <span style={{ color: 'var(--text-secondary)' }}>{formatUsdCompact(row.sizeUsd)} · {formatUsdCompact(row.cumulativeUsd)}</span>
                    </div>
                  ))}
                </div>
                <div className="ob-col">
                  <div style={{ color: '#f87171', marginBottom: 4, fontWeight: 600 }}>No Bids · USD · cum</div>
                  {cumulativeJupiterDepth(jupiterOb.noBids).slice(0, 8).map((row, i) => (
                    <div key={i} className="ob-row">
                      <span className="neg">{row.priceCents}¢</span>
                      <span style={{ color: 'var(--text-secondary)' }}>{formatUsdCompact(row.sizeUsd)} · {formatUsdCompact(row.cumulativeUsd)}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Displayed bid-depth walk for {formatUsdCompact(notional)}: Yes {fmtWalk(yesWalk)}; No {fmtWalk(noWalk)}.
                Bids only — not an executable fill quote.
              </div>
            </>
          );
        })()}
      </div>

      {/* Per-market alert creation */}
      <div className="breakdown-card">
        <div style={{ fontWeight: 600, fontSize: 12 }}>Alert for this market</div>
        <div className="tool-fields">
          <label className="tool-field">
            <span>Metric</span>
            <select className="select-input" value={alertMetric}
              onChange={(e) => {
                const metric = e.target.value as MarketAlertMetric;
                setAlertMetric(metric);
                setAlertThreshold(metric === 'strength' ? '80' : metric === 'fundingAbsApr' ? '60' : '90');
                setAlertSaved(false);
              }}>
              <option value="strength">Strength ≥</option>
              {item.perp && <option value="fundingAbsApr">|Funding| APR % ≥</option>}
              {item.prediction && <option value="yesExtreme">Yes extreme ≤100−x or ≥x</option>}
            </select>
          </label>
          <label className="tool-field">
            <span>Threshold</span>
            <input type="number" inputMode="decimal" step="any" value={alertThreshold}
              onChange={(e) => { setAlertThreshold(e.target.value); setAlertSaved(false); }} />
          </label>
        </div>
        <button type="button" className="btn-icon" disabled={!(Number(alertThreshold) > 0)}
          onClick={() => { onAddMarketAlert(item, alertMetric, Number(alertThreshold)); setAlertSaved(true); }}>
          <BellPlus size={13} /> {alertSaved ? 'Alert saved' : 'Create market alert'}
        </button>
        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          Stored in this browser only. Browser notifications need opt-in in Trader Tools.
        </div>
      </div>

      {/* Paired Counterpart Quick Jump */}
      {pairedCounterpart && (
        <div className="breakdown-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 600, fontSize: 12 }}>
              Cross-Venue Counterpart ({pairedCounterpart.assetTag})
            </span>
            <button
              type="button"
              className="btn-icon"
              style={{ padding: '3px 8px', fontSize: 11 }}
              onClick={() => onSelectItem(pairedCounterpart)}
            >
              Inspect {pairedCounterpart.source === 'phoenix' ? 'Perp' : 'Prediction'}
            </button>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            {pairedCounterpart.title} — {pairedCounterpart.score.reasons[0]}
          </div>
        </div>
      )}

      {/* Auditable Score Breakdown */}
      <ComponentList
        title="Signal Strength Audit"
        total={item.score.strength}
        components={item.score.strengthComponents}
        barColor={sColor}
      />

      <ComponentList
        title="Risk Score Audit"
        total={item.score.riskScore}
        components={item.score.riskComponents}
        barColor={rColor}
      />

      {item.prediction?.headlineMarket.rulesPrimary && (
        <details className="breakdown-card" style={{ cursor: 'pointer' }}>
          <summary style={{ fontWeight: 600, fontSize: 12 }}>Resolution Rules (full text)</summary>
          <p style={{ fontSize: 11, color: 'var(--text-secondary)', margin: '6px 0 0', whiteSpace: 'pre-line' }}>
            {item.prediction.headlineMarket.rulesPrimary}
          </p>
        </details>
      )}

      <div
        style={{
          display: 'flex',
          gap: 8,
          alignItems: 'flex-start',
          fontSize: 11,
          color: 'var(--text-muted)',
          borderTop: '1px solid var(--border-subtle)',
          paddingTop: 10,
        }}
      >
        <ShieldAlert size={14} style={{ flexShrink: 0, marginTop: 1 }} />
        <span>
          Deterministic market analytics only. Not financial advice; thin liquidity and cross-venue
          contract differences carry real execution risk.
        </span>
      </div>
    </aside>
  );
}
