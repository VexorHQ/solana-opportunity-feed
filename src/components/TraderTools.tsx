import { useEffect, useMemo, useState } from 'react';
import { Bell, Calculator, Download, ExternalLink, Flame } from 'lucide-react';
import { SpotContextState } from '../hooks/useSpotContext';
import { formatPrice, formatRelativeAge, formatSignedPct, formatUsdCompact } from '../lib/format';
import {
  AlertThresholds,
  buildFeedCsv,
  buildPhoenixHeatmap,
  calculatePositionRisk,
  DEFAULT_ALERT_THRESHOLDS,
  evaluateAlerts,
} from '../lib/traderTools';
import { OpportunityItem } from '../types';

const ALERT_KEY = 'sof-alert-thresholds-v1';

function loadThresholds(): AlertThresholds {
  try {
    const raw = localStorage.getItem(ALERT_KEY);
    if (raw) return { ...DEFAULT_ALERT_THRESHOLDS, ...(JSON.parse(raw) as Partial<AlertThresholds>) };
  } catch {
    /* defaults */
  }
  return DEFAULT_ALERT_THRESHOLDS;
}

export function TraderTools({
  items,
  filteredItems,
  spot,
  onSelectItem,
  nowMs,
}: {
  items: OpportunityItem[];
  filteredItems: OpportunityItem[];
  spot: SpotContextState;
  onSelectItem: (item: OpportunityItem) => void;
  nowMs: number;
}) {
  const heatmap = useMemo(() => buildPhoenixHeatmap(items), [items]);
  const [thresholds, setThresholds] = useState<AlertThresholds>(loadThresholds);
  const alerts = useMemo(() => evaluateAlerts(items, thresholds), [items, thresholds]);
  const [showAllAlerts, setShowAllAlerts] = useState(false);
  const visibleAlerts = showAllAlerts ? alerts : alerts.slice(0, 8);

  useEffect(() => {
    try {
      localStorage.setItem(ALERT_KEY, JSON.stringify(thresholds));
    } catch {
      /* best-effort */
    }
  }, [thresholds]);

  const [capital, setCapital] = useState('100');
  const [leverage, setLeverage] = useState('5');
  const [entry, setEntry] = useState('');
  const [direction, setDirection] = useState<'long' | 'short'>('long');
  const [riskPct, setRiskPct] = useState('2');
  const calc = calculatePositionRisk({
    capitalUsd: Number(capital),
    leverage: Number(leverage),
    entryPrice: Number(entry),
    direction,
    riskPctOfCapital: Number(riskPct),
  });

  const exportCsv = () => {
    const blob = new Blob([buildFeedCsv(filteredItems)], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `solana-opportunity-feed-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const num = (label: string, value: string, set: (v: string) => void, step = 'any') => (
    <label className="tool-field">
      <span>{label}</span>
      <input type="number" inputMode="decimal" step={step} value={value} onChange={(e) => set(e.target.value)} />
    </label>
  );

  return (
    <section className="trader-tools" aria-label="Solana trader tools">
      <div className="tool-card spot-card">
        <div className="tool-head">
          <h3>Solana spot context</h3>
          <span className={`source-pill ${spot.state}`}>
            DexScreener · {spot.state}
            {spot.lastUpdatedAt ? ` · ${formatRelativeAge(spot.lastUpdatedAt, nowMs)}` : ''}
          </span>
        </div>
        {spot.spots.length > 0 ? (
          <div className="spot-grid">
            {spot.spots.map((s) => (
              <a key={s.symbol} className="spot-cell" href={s.url} target="_blank" rel="noreferrer">
                <span className="spot-pair">{s.pairLabel} <ExternalLink size={11} /></span>
                <strong>{formatPrice(s.priceUsd)}</strong>
                <span className={(s.priceChange24hPct ?? 0) >= 0 ? 'pos' : 'neg'}>
                  {s.priceChange24hPct != null ? formatSignedPct(s.priceChange24hPct) : '—'} 24h
                </span>
                <span className="tool-muted">Liq {formatUsdCompact(s.liquidityUsd)} · Vol {formatUsdCompact(s.volume24hUsd)}</span>
              </a>
            ))}
          </div>
        ) : (
          <p className="tool-muted">
            {spot.state === 'connecting'
              ? 'Loading DexScreener spot pairs…'
              : `Spot context unavailable${spot.errorMessage ? `: ${spot.errorMessage}` : ''}. No figures are invented.`}
          </p>
        )}
        {spot.state === 'stale' && (
          <p className="tool-muted">Showing last valid snapshot{spot.errorMessage ? ` (${spot.errorMessage})` : ''}.</p>
        )}
      </div>

      <div className="tool-card">
        <div className="tool-head">
          <h3><Flame size={15} /> Phoenix funding &amp; OI heatmap</h3>
          <span className="tool-muted">
            OI {formatUsdCompact(heatmap.totalOpenInterestUsd)} · Vol 24h {formatUsdCompact(heatmap.totalVolume24hUsd)} ·
            crowded long {heatmap.longCrowdedCount} / short {heatmap.shortCrowdedCount}
          </span>
        </div>
        <div className="heatmap-grid">
          {(
            [
              ['Funding extremes', heatmap.fundingExtremes],
              ['Largest open interest', heatmap.largestOpenInterest],
              ['Mark/oracle deviation', heatmap.largestBasis],
            ] as const
          ).map(([label, entries]) => (
            <div key={label}>
              <h4>{label}</h4>
              {entries.length === 0 && <p className="tool-muted">Waiting for Phoenix data…</p>}
              {entries.map((e) => (
                <button key={e.item.id} className="heatmap-row" onClick={() => onSelectItem(e.item)}>
                  <span>{e.item.perp?.symbol ?? e.item.assetTag}</span>
                  <strong>{e.display}</strong>
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="tool-card">
        <div className="tool-head">
          <h3><Calculator size={15} /> Position risk calculator</h3>
          <div className="seg-group" role="group" aria-label="Direction">
            {(['long', 'short'] as const).map((d) => (
              <button key={d} className={`seg-btn ${direction === d ? 'active' : ''}`} onClick={() => setDirection(d)}>
                {d}
              </button>
            ))}
          </div>
        </div>
        <div className="tool-fields">
          {num('Capital (USD)', capital, setCapital)}
          {num('Leverage (x)', leverage, setLeverage, '0.5')}
          {num('Entry price', entry, setEntry)}
          {num('Risk at stop (% capital)', riskPct, setRiskPct, '0.1')}
        </div>
        {calc ? (
          <div className="calc-out">
            <span>Notional <strong>{formatUsdCompact(calc.notionalUsd)}</strong></span>
            <span>Size <strong>{calc.positionSizeBase.toPrecision(4)}</strong></span>
            <span>Stop <strong>{calc.stopPrice != null ? formatPrice(calc.stopPrice) : '—'}</strong></span>
            <span>Risk <strong>{formatUsdCompact(calc.riskUsd)} ({calc.riskPctOfCapital.toFixed(1)}%)</strong></span>
            <span>Est. liquidation <strong>{formatPrice(calc.liquidationPrice)}</strong> ({calc.liquidationDistancePct.toFixed(1)}% away)</span>
          </div>
        ) : (
          <p className="tool-muted">Enter capital, leverage ≥ 1, and an entry price.</p>
        )}
        <p className="tool-muted">
          Simplified isolated-margin estimate (0.5% maintenance). Ignores fees, funding, and venue
          leverage tiers — educational only, not financial advice.
        </p>
      </div>

      <div className="tool-card">
        <div className="tool-head">
          <h3><Bell size={15} /> Local threshold alerts</h3>
          <button className="seg-btn" onClick={exportCsv} disabled={filteredItems.length === 0}>
            <Download size={13} /> Export filtered CSV ({filteredItems.length})
          </button>
        </div>
        <div className="tool-fields">
          {num('Min strength (0=off)', String(thresholds.minStrength), (v) =>
            setThresholds((t) => ({ ...t, minStrength: Number(v) || 0 })), '1')}
          {num('Min |funding| APR % (0=off)', String(thresholds.minAbsFundingAprPct), (v) =>
            setThresholds((t) => ({ ...t, minAbsFundingAprPct: Number(v) || 0 })), '1')}
          {num('Extreme Yes % (≤100−x or ≥x; 0=off)', String(thresholds.minYesProbPct), (v) =>
            setThresholds((t) => ({ ...t, minYesProbPct: Number(v) || 0 })), '1')}
        </div>
        {alerts.length > 0 ? (
          <div className="alert-list">
            {visibleAlerts.map((a, idx) => {
              const item = items.find((i) => i.id === a.itemId);
              return (
                <button
                  key={`${a.itemId}-${idx}`}
                  className="heatmap-row"
                  onClick={() => item && onSelectItem(item)}
                >
                  <span>{a.title}</span>
                  <strong>{a.reason}</strong>
                </button>
              );
            })}
            {alerts.length > 8 && (
              <button
                type="button"
                className="seg-btn"
                aria-expanded={showAllAlerts}
                onClick={() => setShowAllAlerts((v) => !v)}
              >
                {showAllAlerts ? 'Show fewer alerts' : `Show all ${alerts.length} alerts (+${alerts.length - 8} more)`}
              </button>
            )}
          </div>
        ) : (
          <p className="tool-muted">No thresholds triggered right now. Settings persist in this browser only.</p>
        )}
      </div>
    </section>
  );
}
