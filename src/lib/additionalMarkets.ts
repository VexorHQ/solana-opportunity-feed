import { PoolSpot, VelocityPerp } from './extraMarkets';
import { SpotContext } from './traderTools';

/**
 * Unified model for additional Solana sources (Velocity, Raydium, Meteora,
 * DexScreener). These items intentionally carry NO main opportunity score:
 * their units and market mechanics differ from Phoenix/Jupiter, so inventing
 * a comparable strength/risk score would be misleading. They are still
 * searchable, filterable, watchlist-able, exportable, and inspectable.
 */
export type AdditionalSource =
  | 'velocity'
  | 'raydium'
  | 'meteora-dlmm'
  | 'meteora-damm'
  | 'dexscreener';

export const ADDITIONAL_SOURCE_LABELS: Record<AdditionalSource, string> = {
  velocity: 'Velocity',
  raydium: 'Raydium',
  'meteora-dlmm': 'Meteora DLMM',
  'meteora-damm': 'Meteora DAMM v2',
  dexscreener: 'DexScreener',
};

export interface AdditionalMarketItem {
  id: string;
  source: AdditionalSource;
  sourceLabel: string;
  kind: 'perp' | 'pool' | 'spot';
  title: string;
  subtitle: string;
  assetTag: string;
  priceUsd: number | null;
  change24hPct: number | null;
  volume24hUsd: number;
  /** TVL / spot liquidity USD; Velocity: derived OI notional approx (see metrics). */
  liquidityUsd: number;
  url: string;
  metrics: Array<{ label: string; value: string }>;
  searchText: string;
}

export interface AdditionalMarketsInput {
  velocity: VelocityPerp[];
  raydium: PoolSpot[];
  meteoraDlmm: PoolSpot[];
  meteoraDamm: PoolSpot[];
  spots: SpotContext[];
}

function poolItem(pool: PoolSpot, source: AdditionalSource): AdditionalMarketItem {
  return {
    id: `${source}:${pool.address}`,
    source,
    sourceLabel: ADDITIONAL_SOURCE_LABELS[source],
    kind: 'pool',
    title: pool.pairLabel,
    subtitle: `${pool.venue} pool`,
    assetTag: pool.pairLabel.split(/[/-]/)[0]?.toUpperCase() ?? '',
    priceUsd: null,
    change24hPct: null,
    volume24hUsd: pool.volume24hUsd,
    liquidityUsd: pool.tvlUsd,
    url: pool.url,
    metrics: [
      { label: 'TVL', value: `$${Math.round(pool.tvlUsd).toLocaleString('en-US')}` },
      { label: '24h volume', value: `$${Math.round(pool.volume24hUsd).toLocaleString('en-US')}` },
      { label: 'Pool address', value: pool.address },
    ],
    searchText: `${pool.pairLabel} ${pool.venue} ${pool.address}`.toLowerCase(),
  };
}

export function buildAdditionalMarkets(input: AdditionalMarketsInput): AdditionalMarketItem[] {
  const velocity: AdditionalMarketItem[] = input.velocity.map((v) => {
    // Derived, labeled as approximation wherever shown: OI base units × mark.
    const oiNotionalApprox =
      ((v.openInterestLongBase + v.openInterestShortBase) / 2) * v.markPrice;
    return {
      id: `velocity:${v.symbol}`,
      source: 'velocity',
      sourceLabel: 'Velocity',
      kind: 'perp',
      title: v.symbol,
      subtitle: 'Velocity perpetual',
      assetTag: v.baseAsset.toUpperCase(),
      priceUsd: v.markPrice,
      change24hPct: v.priceChange24hPct,
      volume24hUsd: v.quoteVolume24hUsd,
      liquidityUsd: oiNotionalApprox,
      url: v.url,
      metrics: [
        { label: 'Mark price', value: `$${v.markPrice}` },
        { label: 'Oracle price', value: `$${v.oraclePrice}` },
        {
          label: 'Funding (24h)',
          value: v.funding24hFraction != null ? `${(v.funding24hFraction * 100).toFixed(4)}% / 24h` : '—',
        },
        {
          label: 'Open interest long/short (base units)',
          value: `${v.openInterestLongBase.toPrecision(4)} / ${v.openInterestShortBase.toPrecision(4)}`,
        },
        {
          label: 'OI notional approx (derived)',
          value: `$${Math.round(oiNotionalApprox).toLocaleString('en-US')}`,
        },
        { label: '24h quote volume', value: `$${Math.round(v.quoteVolume24hUsd).toLocaleString('en-US')}` },
      ],
      searchText: `${v.symbol} ${v.baseAsset} velocity perp`.toLowerCase(),
    };
  });

  const spots: AdditionalMarketItem[] = input.spots.map((s) => ({
    id: `dexscreener:${s.symbol}`,
    source: 'dexscreener',
    sourceLabel: 'DexScreener',
    kind: 'spot',
    title: s.pairLabel,
    subtitle: 'Deepest Solana spot pair (DexScreener)',
    assetTag: s.symbol.toUpperCase(),
    priceUsd: s.priceUsd,
    change24hPct: s.priceChange24hPct,
    volume24hUsd: s.volume24hUsd,
    liquidityUsd: s.liquidityUsd,
    url: s.url,
    metrics: [
      { label: 'Price', value: `$${s.priceUsd}` },
      { label: 'Liquidity', value: `$${Math.round(s.liquidityUsd).toLocaleString('en-US')}` },
      { label: '24h volume', value: `$${Math.round(s.volume24hUsd).toLocaleString('en-US')}` },
    ],
    searchText: `${s.symbol} ${s.pairLabel} dexscreener spot`.toLowerCase(),
  }));

  return [
    ...velocity,
    ...input.raydium.map((p) => poolItem(p, 'raydium')),
    ...input.meteoraDlmm.map((p) => poolItem(p, 'meteora-dlmm')),
    ...input.meteoraDamm.map((p) => poolItem(p, 'meteora-damm')),
    ...spots,
  ].sort((a, b) => b.volume24hUsd - a.volume24hUsd);
}

export type AdditionalSourceFilter = 'all' | AdditionalSource;

export function filterAdditionalMarkets(
  items: AdditionalMarketItem[],
  opts: {
    query?: string;
    source?: AdditionalSourceFilter;
    savedOnly?: boolean;
    watchlist?: Set<string>;
    minLiquidityUsd?: number;
    minVolumeUsd?: number;
  },
): AdditionalMarketItem[] {
  const tokens = (opts.query ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    if (opts.source && opts.source !== 'all' && item.source !== opts.source) return false;
    if (opts.savedOnly && !opts.watchlist?.has(item.id)) return false;
    if ((opts.minLiquidityUsd ?? 0) > 0 && item.liquidityUsd < (opts.minLiquidityUsd ?? 0)) return false;
    if ((opts.minVolumeUsd ?? 0) > 0 && item.volume24hUsd < (opts.minVolumeUsd ?? 0)) return false;
    return tokens.every((t) => item.searchText.includes(t) || item.title.toLowerCase().includes(t));
  });
}

function csvCell(value: string | number): string {
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV for additional-source items. No score columns: these are unscored. */
export function buildAdditionalCsv(items: AdditionalMarketItem[]): string {
  const header = [
    'id', 'source', 'kind', 'asset', 'title', 'price_usd', 'change_24h_pct',
    'volume_24h_usd', 'liquidity_or_tvl_usd', 'scored', 'deep_link',
  ];
  const rows = items.map((i) =>
    [
      i.id, i.sourceLabel, i.kind, i.assetTag, i.title,
      i.priceUsd ?? '', i.change24hPct ?? '',
      Math.round(i.volume24hUsd), Math.round(i.liquidityUsd),
      'no — additional source, no main opportunity score', i.url,
    ].map(csvCell).join(','),
  );
  return [header.join(','), ...rows].join('\n');
}

/* ---------- Local alerts for additional items (volume / liquidity) ---------- */

export interface AdditionalMarketAlert {
  id: string;
  itemId: string;
  title: string;
  metric: 'volume24h' | 'liquidity';
  thresholdUsd: number;
  createdAt: number;
}

export function evaluateAdditionalAlerts(
  items: AdditionalMarketItem[],
  alerts: AdditionalMarketAlert[],
): Array<{ alert: AdditionalMarketAlert; reason: string }> {
  const byId = new Map(items.map((i) => [i.id, i]));
  const out: Array<{ alert: AdditionalMarketAlert; reason: string }> = [];
  for (const alert of alerts) {
    const item = byId.get(alert.itemId);
    if (!item) continue;
    const value = alert.metric === 'volume24h' ? item.volume24hUsd : item.liquidityUsd;
    if (value >= alert.thresholdUsd) {
      out.push({
        alert,
        reason: `${alert.metric === 'volume24h' ? '24h volume' : 'Liquidity/TVL'} $${Math.round(value).toLocaleString('en-US')} ≥ $${Math.round(alert.thresholdUsd).toLocaleString('en-US')}`,
      });
    }
  }
  return out;
}
