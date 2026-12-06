import {
  MarketSnapshotRecord,
  OpportunityItem,
  PerpMetrics,
  PhoenixOrderbookSnapshot,
} from '../types';
import { isFiniteNonNegative, isFinitePositive } from './format';
import { fetchJsonWithRetry } from './http';
import { PHOENIX_NEUTRAL_FUNDING_1H_PCT, scorePerpMarket } from './scoring';
import { getOrRecordBaseline } from './snapshots';

export const PHOENIX_REST_BASE = 'https://perp-api.phoenix.trade';
export const PHOENIX_WS_URL = 'wss://perp-api.phoenix.trade/v1/ws';

export interface PhoenixRawMarketMeta {
  symbol: string;
  marketStatus?: string;
  metadata?: {
    name?: string;
    assetClass?: string;
    logoUri?: string | null;
    classifications?: string[];
  };
  commodityMetadata?: {
    isAfterHours?: boolean;
  };
  openInterest?: {
    ui?: string;
  };
  openInterestCap?: {
    ui?: string;
  };
  leverageTiers?: Array<{ maxLeverage?: number }>;
}

export interface PhoenixRawMarketsResponse {
  slot?: number;
  markets?: PhoenixRawMarketMeta[];
}

export interface PhoenixWsMarketTick {
  channel: 'market';
  symbol: string;
  dayNtlVlm: number;
  prevDayPx: number;
  markPx: number;
  midPx: number;
  funding: number;
  openInterest: number;
  oraclePx: number;
}

const PRIORITY_EQUITIES_COMMODITIES = new Set([
  'NVDA',
  'TSLA',
  'COIN',
  'SPY',
  'HOOD',
  'AAPL',
  'AMZN',
  'MSFT',
  'META',
  'GOOG',
  'AMD',
  'MSTR',
  'PLTR',
  'GOLD',
  'SILVER',
  'WTIOIL',
  'COPPER',
  'TLT',
]);

const FX_SYMBOLS = new Set([
  'EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'NZDUSD', 'USDCAD', 'USDCHF',
  'EURGBP', 'EURJPY', 'GBPJPY', 'USDCNH', 'USDMXN', 'USDZAR', 'USDTRY',
]);

/**
 * Resolve the display asset class. Known FX pairs are always FX even when
 * venue metadata is missing or mislabels them as crypto.
 */
export function resolvePhoenixAssetClass(symbol: string, rawAssetClass?: string): string {
  if (FX_SYMBOLS.has(symbol.toUpperCase())) return 'fx';
  return rawAssetClass ?? 'crypto';
}

export function normalizePerpAssetTag(symbol: string): string {
  const clean = symbol.toUpperCase().replace(/^K(?=[A-Z]{3,})/, '');
  return clean;
}

export function selectPhoenixSymbolsToStream(rawMarkets: PhoenixRawMarketMeta[]): Map<string, PhoenixRawMarketMeta> {
  const map = new Map<string, PhoenixRawMarketMeta>();
  for (const m of rawMarkets) {
    if (!m || typeof m.symbol !== 'string' || m.marketStatus !== 'active') continue;
    const assetClass = m.metadata?.assetClass ?? 'other';
    const oiUi = Number(m.openInterest?.ui ?? 0);
    const isCrypto = assetClass === 'crypto';
    const isPriorityRwa = PRIORITY_EQUITIES_COMMODITIES.has(m.symbol);
    const hasOpenInterest = Number.isFinite(oiUi) && oiUi > 0;
    if (isCrypto || isPriorityRwa || hasOpenInterest) {
      map.set(m.symbol, m);
    }
  }
  return map;
}

export function buildPhoenixOpportunityItem(
  tick: PhoenixWsMarketTick,
  meta: PhoenixRawMarketMeta,
  slot: number | null,
  baselines: Record<string, MarketSnapshotRecord>,
  capturedAt: number,
  isStale = false,
): OpportunityItem | null {
  if (
    !tick ||
    typeof tick.symbol !== 'string' ||
    !isFinitePositive(tick.markPx) ||
    !isFinitePositive(tick.oraclePx) ||
    typeof tick.funding !== 'number' ||
    !Number.isFinite(tick.funding) ||
    !isFiniteNonNegative(tick.openInterest) ||
    !isFiniteNonNegative(tick.dayNtlVlm)
  ) {
    return null;
  }

  const prevDayPx = isFinitePositive(tick.prevDayPx) ? tick.prevDayPx : tick.markPx;
  const midPx = isFinitePositive(tick.midPx) ? tick.midPx : tick.markPx;
  const change24hPct = ((tick.markPx - prevDayPx) / prevDayPx) * 100;
  const basisBps = ((tick.markPx - tick.oraclePx) / tick.oraclePx) * 10_000;
  const funding1hPct = tick.funding;
  const fundingAprPct = funding1hPct * 24 * 365;
  const fundingExcess1hPct = funding1hPct - PHOENIX_NEUTRAL_FUNDING_1H_PCT;
  const openInterestUsd = tick.openInterest * tick.markPx;
  const capUi = Number(meta.openInterestCap?.ui);
  const openInterestCapBase = Number.isFinite(capUi) && capUi > 0 ? capUi : null;
  const oiCapUtilizationPct =
    openInterestCapBase !== null ? Math.min(100, (tick.openInterest / openInterestCapBase) * 100) : null;
  const maxLeverage = meta.leverageTiers?.[0]?.maxLeverage ?? 1;
  const assetClass = resolvePhoenixAssetClass(tick.symbol, meta.metadata?.assetClass);
  const isAfterHours = Boolean(meta.commodityMetadata?.isAfterHours);

  const id = `phoenix:${tick.symbol}`;
  const baseline = getOrRecordBaseline(baselines, {
    id,
    source: 'phoenix',
    marketId: tick.symbol,
    marketType: 'perp',
    capturedAt,
    primaryValue: tick.markPx,
    secondaryValue: funding1hPct,
  });

  const sessionPriceDeltaPct =
    baseline.primaryValue > 0 ? ((tick.markPx - baseline.primaryValue) / baseline.primaryValue) * 100 : 0;
  const sessionFundingDeltaBps = (funding1hPct - baseline.secondaryValue) * 100;

  const perp: PerpMetrics = {
    symbol: tick.symbol,
    name: meta.metadata?.name ?? tick.symbol,
    assetClass,
    logoUri: meta.metadata?.logoUri ?? null,
    markPx: tick.markPx,
    oraclePx: tick.oraclePx,
    midPx,
    prevDayPx,
    change24hPct,
    basisBps,
    funding1hPct,
    fundingAprPct,
    fundingExcess1hPct,
    openInterestBase: tick.openInterest,
    openInterestUsd,
    openInterestCapBase,
    oiCapUtilizationPct,
    volume24hUsd: tick.dayNtlVlm,
    maxLeverage,
    isAfterHours,
    sessionPriceDeltaPct,
    sessionFundingDeltaBps,
    slot,
  };

  const score = scorePerpMarket(perp);

  return {
    id,
    source: 'phoenix',
    marketType: 'perp',
    assetTag: normalizePerpAssetTag(tick.symbol),
    title: `${tick.symbol}-PERP`,
    subtitle: `${perp.name} · ${assetClass.toUpperCase()}`,
    deepLink: `https://www.phoenix.trade/${encodeURIComponent(tick.symbol)}`,
    capturedAt,
    isStale,
    score,
    perp,
  };
}

export async function fetchPhoenixMetadata(): Promise<{
  slot: number | null;
  metaBySymbol: Map<string, PhoenixRawMarketMeta>;
}> {
  const data = await fetchJsonWithRetry<PhoenixRawMarketsResponse>(
    `${PHOENIX_REST_BASE}/v1/view/markets`,
    { timeoutMs: 10_000, maxRetries: 1 },
  );
  if (!data || !Array.isArray(data.markets)) {
    throw new Error('Invalid Phoenix /v1/view/markets schema');
  }
  const metaBySymbol = selectPhoenixSymbolsToStream(data.markets);
  return {
    slot: typeof data.slot === 'number' ? data.slot : null,
    metaBySymbol,
  };
}

export async function fetchPhoenixOrderbook(symbol: string): Promise<PhoenixOrderbookSnapshot> {
  interface RawOrderbook {
    slot?: number;
    symbol?: string;
    bids?: Array<[number, number]>;
    asks?: Array<[number, number]>;
    mid?: number;
  }
  const data = await fetchJsonWithRetry<RawOrderbook>(
    `${PHOENIX_REST_BASE}/v1/view/orderbook/${encodeURIComponent(symbol)}`,
    { timeoutMs: 8_000, maxRetries: 1 },
  );
  const bids = Array.isArray(data.bids)
    ? data.bids.filter((lvl) => Array.isArray(lvl) && isFinitePositive(lvl[0]) && isFinitePositive(lvl[1])).slice(0, 6)
    : [];
  const asks = Array.isArray(data.asks)
    ? data.asks.filter((lvl) => Array.isArray(lvl) && isFinitePositive(lvl[0]) && isFinitePositive(lvl[1])).slice(0, 6)
    : [];
  const topBid = bids[0]?.[0];
  const topAsk = asks[0]?.[0];
  const mid = isFinitePositive(data.mid)
    ? data.mid
    : topBid && topAsk
      ? (topBid + topAsk) / 2
      : null;
  const spreadBps = topBid && topAsk && mid ? ((topAsk - topBid) / mid) * 10_000 : null;

  return {
    symbol: data.symbol ?? symbol,
    slot: typeof data.slot === 'number' ? data.slot : 0,
    mid,
    bids,
    asks,
    spreadBps,
    fetchedAt: Date.now(),
  };
}
