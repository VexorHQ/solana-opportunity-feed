import { useEffect, useMemo, useState } from 'react';
import { Bell, Download, ExternalLink, Star, Trash2, X } from 'lucide-react';
import { ExtraMarketsState, ExtraSource } from '../hooks/useExtraMarkets';
import { SpotContextState } from '../hooks/useSpotContext';
import {
  ADDITIONAL_SOURCE_LABELS,
  AdditionalMarketAlert,
  AdditionalMarketItem,
  AdditionalSource,
  AdditionalSourceFilter,
  buildAdditionalCsv,
  buildAdditionalMarkets,
  evaluateAdditionalAlerts,
  filterAdditionalMarkets,
} from '../lib/additionalMarkets';
import { formatPrice, formatRelativeAge, formatSignedPct, formatUsdCompact } from '../lib/format';
import { validateAdditionalAlerts } from '../lib/storage';
import { OpportunityItem } from '../types';

const ALERTS_KEY = 'sof-additional-alerts-v1';
const SOURCE_FILTERS: Array<{ id: AdditionalSourceFilter; label: string }> = [
  { id: 'all', label: 'Semua sumber tambahan' },
  ...(Object.entries(ADDITIONAL_SOURCE_LABELS) as Array<[AdditionalSource, string]>).map(
    ([id, label]) => ({ id, label }),
  ),
];

function loadAlerts(): AdditionalMarketAlert[] {
  try {
    const raw = localStorage.getItem(ALERTS_KEY);
    return raw ? validateAdditionalAlerts(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

function SourcePill<T>({ label, source, nowMs }: { label: string; source: ExtraSource<T>; nowMs: number }) {
  return (
    <span className={`source-pill ${source.state}`}>
      {label} · {source.state}
      {source.lastUpdatedAt ? ` · ${formatRelativeAge(source.lastUpdatedAt, nowMs)}` : ''}
    </span>
  );
}

/**
 * Unified additional-source experience: Velocity / Raydium / Meteora /
 * DexScreener items share the main search query and liquidity/volume
 * thresholds, and can be source-filtered, saved to the same watchlist,
 * exported to CSV, opened in a simple detail view, and alerted on
 * volume/liquidity. They carry no main opportunity score, by design.
 */
export function ExtraMarkets({
  items,
  extra,
  spot,
  nowMs,
  searchQuery,
  watchlist,
  onToggleWatchlist,
  minLiquidityUsd,
  minVolumeUsd,
}: {
  items: OpportunityItem[];
  extra: ExtraMarketsState;
  spot: SpotContextState;
  nowMs: number;
  searchQuery: string;
  watchlist: Set<string>;
  onToggleWatchlist: (id: string) => void;
  minLiquidityUsd: number;
  minVolumeUsd: number;
}) {
  const [sourceFilter, setSourceFilter] = useState<AdditionalSourceFilter>('all');
  const [savedOnly, setSavedOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<AdditionalMarketAlert[]>(loadAlerts);
  const [alertMetric, setAlertMetric] = useState<'volume24h' | 'liquidity'>('volume24h');
  const [alertThreshold, setAlertThreshold] = useState('1000000');

  useEffect(() => {
    try {
      localStorage.setItem(ALERTS_KEY, JSON.stringify(alerts));
    } catch {
      /* best-effort */
    }
  }, [alerts]);

  const allItems = useMemo(
    () =>
      buildAdditionalMarkets({
        velocity: extra.velocity.items,
        raydium: extra.raydium.items,
        meteoraDlmm: extra.meteoraDlmm.items,
        meteoraDamm: extra.meteoraDamm.items,
        spots: spot.spots,
      }),
    [extra, spot.spots],
  );

  const filtered = useMemo(
    () =>
      filterAdditionalMarkets(allItems, {
        query: searchQuery,
        source: sourceFilter,
        savedOnly,
        watchlist,
        minLiquidityUsd,
        minVolumeUsd,
      }),
    [allItems, searchQuery, sourceFilter, savedOnly, watchlist, minLiquidityUsd, minVolumeUsd],
  );

  const selected: AdditionalMarketItem | null =
    allItems.find((i) => i.id === selectedId) ?? null;
  const triggered = useMemo(() => evaluateAdditionalAlerts(allItems, alerts), [allItems, alerts]);

  const phoenixByAsset = useMemo(
    () => new Map(items.filter((i) => i.perp).map((i) => [i.assetTag.toUpperCase(), i.perp!])),
    [items],
  );
  const selectedPhoenix =
    selected?.source === 'velocity' ? phoenixByAsset.get(selected.assetTag) : undefined;

  const exportCsv = () => {
    const blob = new Blob([buildAdditionalCsv(filtered)], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `solana-additional-markets-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const addAlert = () => {
    if (!selected) return;
    const thresholdUsd = Number(alertThreshold);
    if (!Number.isFinite(thresholdUsd) || thresholdUsd <= 0) return;
    setAlerts((prev) => [
      ...prev,
      {
        id: `additional-${Date.now()}-${selected.id}`,
        itemId: selected.id,
        title: `${selected.title} (${selected.sourceLabel})`,
        metric: alertMetric,
        thresholdUsd,
        createdAt: Date.now(),
      },
    ]);
  };

  const sourceStatuses: Array<{ label: string; source: ExtraSource<unknown> }> = [
    { label: 'Velocity', source: extra.velocity as ExtraSource<unknown> },
    { label: 'Raydium', source: extra.raydium as ExtraSource<unknown> },
    { label: 'Meteora DLMM', source: extra.meteoraDlmm as ExtraSource<unknown> },
    { label: 'Meteora DAMM v2', source: extra.meteoraDamm as ExtraSource<unknown> },
  ];

  return (
    <section className="trader-tools" aria-label="More Solana markets">
      <div className="tool-card">
        <div className="tool-head">
          <h3>More Solana markets — sumber tambahan terpadu</h3>
          <button type="button" className="seg-btn" onClick={exportCsv} disabled={filtered.length === 0}>
            <Download size={13} /> Export CSV ({filtered.length})
          </button>
        </div>
        <p className="tool-muted">
          Velocity, Raydium, Meteora, dan DexScreener memakai pencarian utama serta filter
          likuiditas/volume yang sama, bisa disimpan ke watchlist yang sama, diekspor, dan dibuka
          detailnya. Item ini <strong>tidak diberi skor peluang utama</strong> karena satuan dan
          mekanik pasarnya berbeda dari Phoenix/Jupiter.
          {searchQuery.trim() ? ` Pencarian aktif: “${searchQuery.trim()}”.` : ''}
        </p>
        <div className="additional-status-row">
          {sourceStatuses.map(({ label, source }) => (
            <SourcePill key={label} label={label} source={source} nowMs={nowMs} />
          ))}
          <span className={`source-pill ${spot.state}`}>
            DexScreener · {spot.state}
            {spot.lastUpdatedAt ? ` · ${formatRelativeAge(spot.lastUpdatedAt, nowMs)}` : ''}
          </span>
        </div>
        {extra.velocity.state === 'unavailable' && (
          <p className="tool-muted">
            Velocity unavailable in this browser
            {extra.velocity.errorMessage ? `: ${extra.velocity.errorMessage}` : ''}. Its Data API
            sends no CORS header, so browser fetches may be blocked; no proxy is used and no
            figures are invented.
          </p>
        )}
        <div className="filter-chip-row" role="group" aria-label="Filter additional sources">
          {SOURCE_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`filter-chip ${sourceFilter === f.id ? 'active' : ''}`}
              aria-pressed={sourceFilter === f.id}
              onClick={() => setSourceFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
          <button
            type="button"
            className={`filter-chip ${savedOnly ? 'active' : ''}`}
            aria-pressed={savedOnly}
            onClick={() => setSavedOnly((v) => !v)}
          >
            Watchlist saja
          </button>
        </div>

        {filtered.length > 0 ? (
          <div className="alert-list">
            {filtered.map((item) => (
              <div key={item.id} className="heatmap-row additional-row">
                <button
                  type="button"
                  className="alert-target"
                  aria-pressed={selectedId === item.id}
                  onClick={() => setSelectedId(item.id)}
                >
                  <span>
                    {item.title} · {item.sourceLabel}
                    {item.priceUsd != null ? ` · ${formatPrice(item.priceUsd)}` : ''}
                    {item.change24hPct != null ? ` (${formatSignedPct(item.change24hPct)})` : ''}
                  </span>
                  <strong>
                    Vol {formatUsdCompact(item.volume24hUsd)} · Liq/TVL{' '}
                    {formatUsdCompact(item.liquidityUsd)}
                  </strong>
                </button>
                <button
                  type="button"
                  className={`icon-btn ${watchlist.has(item.id) ? 'starred' : ''}`}
                  aria-label={`${watchlist.has(item.id) ? 'Remove' : 'Save'} ${item.title} ${watchlist.has(item.id) ? 'from' : 'to'} watchlist`}
                  aria-pressed={watchlist.has(item.id)}
                  onClick={() => onToggleWatchlist(item.id)}
                >
                  <Star size={14} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="tool-muted">
            {allItems.length === 0
              ? 'Sumber tambahan belum tersedia / masih memuat. Status tiap sumber ada di atas; tidak ada angka karangan.'
              : 'Tidak ada item sumber tambahan yang cocok dengan pencarian/filter saat ini.'}
          </p>
        )}

        {selected && (
          <div className="additional-detail" aria-label={`Detail ${selected.title}`}>
            <div className="tool-head">
              <h4>{selected.title} · {selected.sourceLabel}</h4>
              <button type="button" className="icon-btn" aria-label="Close additional market detail"
                onClick={() => setSelectedId(null)}>
                <X size={14} />
              </button>
            </div>
            <p className="tool-muted">
              {selected.subtitle}. Tanpa skor peluang utama — konteks pasar saja, bukan sinyal.
            </p>
            <div className="calc-out">
              {selected.metrics.map((m) => (
                <span key={m.label}>{m.label} <strong>{m.value}</strong></span>
              ))}
              {selectedPhoenix && (
                <span>
                  Phoenix pembanding{' '}
                  <strong>
                    {formatPrice(selectedPhoenix.markPx)} · funding{' '}
                    {selectedPhoenix.fundingAprPct.toFixed(1)}% APR
                  </strong>
                </span>
              )}
            </div>
            <div className="additional-detail-actions">
              <a className="seg-btn" href={selected.url} target="_blank" rel="noreferrer">
                Buka di {selected.sourceLabel} <ExternalLink size={12} />
              </a>
              <button type="button" className="seg-btn" aria-pressed={watchlist.has(selected.id)}
                onClick={() => onToggleWatchlist(selected.id)}>
                <Star size={13} /> {watchlist.has(selected.id) ? 'Tersimpan' : 'Simpan watchlist'}
              </button>
            </div>
            <div className="tool-fields">
              <label className="tool-field">
                <span>Alert metrik</span>
                <select value={alertMetric}
                  onChange={(e) => setAlertMetric(e.target.value as 'volume24h' | 'liquidity')}>
                  <option value="volume24h">Volume 24 jam ≥ USD</option>
                  <option value="liquidity">Likuiditas/TVL ≥ USD</option>
                </select>
              </label>
              <label className="tool-field">
                <span>Threshold USD</span>
                <input type="number" inputMode="decimal" min="0" step="any"
                  value={alertThreshold} onChange={(e) => setAlertThreshold(e.target.value)} />
              </label>
            </div>
            <button type="button" className="seg-btn" onClick={addAlert}>
              <Bell size={13} /> Buat alert lokal
            </button>
          </div>
        )}

        {alerts.length > 0 && (
          <>
            <h4 style={{ marginTop: 12 }}>Alert sumber tambahan ({alerts.length})</h4>
            <div className="alert-list">
              {alerts.map((alert) => {
                const hit = triggered.find((t) => t.alert.id === alert.id);
                return (
                  <div key={alert.id} className="heatmap-row">
                    <span>{alert.title}</span>
                    <strong>
                      {hit ? hit.reason : `${alert.metric === 'volume24h' ? 'Volume 24h' : 'Likuiditas/TVL'} ≥ $${Math.round(alert.thresholdUsd).toLocaleString('en-US')} · waiting`}
                    </strong>
                    <button type="button" className="icon-btn"
                      aria-label={`Delete alert for ${alert.title}`}
                      onClick={() => setAlerts((prev) => prev.filter((a) => a.id !== alert.id))}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
