import {
  JupiterOrderbookSnapshot,
  MarketSnapshotRecord,
  OpportunityItem,
  PredictionMetrics,
  PredictionSubMarket,
} from '../types';
import { isFiniteNonNegative } from './format';
import { fetchJsonWithRetry } from './http';
import { scorePredictionMarket } from './scoring';
import { getOrRecordBaseline } from './snapshots';

export const JUPITER_PREDICTION_BASE = 'https://api.jup.ag/prediction/v1';

interface JupiterRawSubMarket {
  provider?: string;
  marketId?: string;
  status?: string;
  title?: string;
  openTime?: number;
  closeTime?: number;
  rulesPrimary?: string;
  pricing?: {
    buyYesPriceUsd?: number;
    sellYesPriceUsd?: number;
    buyNoPriceUsd?: number;
    sellNoPriceUsd?: number;
    volume?: number;
  };
}

interface JupiterRawEvent {
  eventId?: string;
  isActive?: boolean;
  category?: string;
  subcategory?: string;
  metadata?: {
    slug?: string;
    title?: string;
    imageUrl?: string | null;
    closeTime?: string | null;
  };
  volumeUsd?: string | number;
  volume24hr?: string | number;
  markets?: JupiterRawSubMarket[];
}

interface JupiterEventsResponse {
  data?: JupiterRawEvent[];
}

export function normalizePredictionAssetTag(ev: JupiterRawEvent): string {
  const sub = (ev.subcategory ?? '').toUpperCase();
  const title = (ev.metadata?.title ?? '').toUpperCase();
  if (sub === 'BTC' || /\b(BTC|BITCOIN|SATOSHI)\b/.test(title)) return 'BTC';
  if (sub === 'ETH' || /\b(ETH|ETHEREUM)\b/.test(title)) return 'ETH';
  if (sub === 'SOL' || /\b(SOL|SOLANA)\b/.test(title)) return 'SOL';
  if (sub === 'XRP' || /\bXRP\b/.test(title)) return 'XRP';
  if (sub === 'DOGE' || /\bDOGE(COIN)?\b/.test(title)) return 'DOGE';
  if (sub === 'HYPE' || /\bHYPERLIQUID\b/.test(title)) return 'HYPE';
  if (/\b(NVIDIA|JENSEN HUANG|NVDA)\b/.test(title)) return 'NVDA';
  if (/\bGOLD\b/.test(title)) return 'GOLD';
  if (/\b(FED|FOMC|INFLATION|CPI|RATE CUT|RATE HIKE|S&P)\b/.test(title)) return 'MACRO';
  return (ev.category ?? 'CRYPTO').toUpperCase();
}

function parseSubMarket(raw: JupiterRawSubMarket): PredictionSubMarket | null {
  if (!raw || typeof raw.marketId !== 'string' || raw.status !== 'open' || !raw.pricing) {
    return null;
  }
  const buyYesMicro = raw.pricing.buyYesPriceUsd;
  const sellYesMicro = raw.pricing.sellYesPriceUsd;
  const buyNoMicro = raw.pricing.buyNoPriceUsd ?? 0;
  const sellNoMicro = raw.pricing.sellNoPriceUsd ?? 0;

  if (!isFiniteNonNegative(buyYesMicro) || !isFiniteNonNegative(sellYesMicro)) return null;
  // Require at least one positive quote below $1.00
  if (buyYesMicro <= 0 && sellYesMicro <= 0) return null;
  if (buyYesMicro > 1_000_000 || sellYesMicro > 1_000_000) return null;

  const buyYesUsd = buyYesMicro / 1_000_000;
  const sellYesUsd = sellYesMicro / 1_000_000;
  const buyNoUsd = buyNoMicro / 1_000_000;
  const sellNoUsd = sellNoMicro / 1_000_000;

  const midYesUsd =
    buyYesUsd > 0 && sellYesUsd > 0 ? (buyYesUsd + sellYesUsd) / 2 : Math.max(buyYesUsd, sellYesUsd);
  const yesProbPct = midYesUsd * 100;
  const spreadPp = buyYesUsd > 0 && sellYesUsd > 0 ? Math.max(0, (buyYesUsd - sellYesUsd) * 100) : 5;
  const volumeUsd = isFiniteNonNegative(raw.pricing.volume) ? raw.pricing.volume : 0;

  return {
    marketId: raw.marketId,
    title: raw.title?.trim() || 'Outcome',
    status: raw.status,
    provider: raw.provider ?? 'polymarket',
    buyYesUsd,
    sellYesUsd,
    buyNoUsd,
    sellNoUsd,
    yesProbPct,
    spreadPp,
    volumeUsd,
    closeTimeSec: typeof raw.closeTime === 'number' && Number.isFinite(raw.closeTime) ? raw.closeTime : null,
    rulesPrimary: raw.rulesPrimary ?? '',
  };
}

function pickHeadlineMarket(subMarkets: PredictionSubMarket[]): PredictionSubMarket {
  // Prefer contested active contracts (5%..95%) with highest volume; fallback to highest volume overall
  const contested = subMarkets.filter((m) => m.yesProbPct >= 5 && m.yesProbPct <= 95);
  const pool = contested.length > 0 ? contested : subMarkets;
  return [...pool].sort((a, b) => b.volumeUsd - a.volumeUsd)[0];
}

export function normalizeJupiterEvent(
  raw: JupiterRawEvent,
  baselines: Record<string, MarketSnapshotRecord>,
  capturedAt: number,
  isStale = false,
): OpportunityItem | null {
  if (!raw || typeof raw.eventId !== 'string' || raw.isActive === false || !raw.metadata?.title) {
    return null;
  }

  const volume24hUsd = Number(raw.volume24hr) / 1_000_000;
  const totalVolumeUsd = Number(raw.volumeUsd) / 1_000_000;
  if (!isFiniteNonNegative(volume24hUsd) || !isFiniteNonNegative(totalVolumeUsd)) return null;
  // Minimum activity threshold so dead 0-volume items do not clutter the feed
  if (volume24hUsd < 100 && totalVolumeUsd < 1_000) return null;

  const parsedSubs = (raw.markets ?? [])
    .map(parseSubMarket)
    .filter((m): m is PredictionSubMarket => m !== null);
  if (parsedSubs.length === 0) return null;

  const sortedSubs = [...parsedSubs].sort((a, b) => b.volumeUsd - a.volumeUsd);
  const headlineMarket = pickHeadlineMarket(sortedSubs);
  const freshFlowPct = totalVolumeUsd > 0 ? Math.min(100, (volume24hUsd / totalVolumeUsd) * 100) : 0;

  const id = `jupiter:${raw.eventId}`;
  const baseline = getOrRecordBaseline(baselines, {
    id,
    source: 'jupiter',
    marketId: raw.eventId,
    marketType: 'prediction',
    capturedAt,
    primaryValue: headlineMarket.yesProbPct,
    secondaryValue: headlineMarket.spreadPp,
  });

  const sessionProbDeltaPp = headlineMarket.yesProbPct - baseline.primaryValue;
  const category = raw.category ?? 'crypto';
  const subcategory = raw.subcategory ?? '';

  const prediction: PredictionMetrics = {
    eventId: raw.eventId,
    slug: raw.metadata.slug ?? raw.eventId,
    title: raw.metadata.title,
    category,
    subcategory,
    imageUrl: raw.metadata.imageUrl ?? null,
    provider: headlineMarket.provider,
    volume24hUsd,
    totalVolumeUsd,
    freshFlowPct,
    closeTimeIso: raw.metadata.closeTime ?? null,
    headlineMarket,
    subMarkets: sortedSubs.slice(0, 12),
    sessionProbDeltaPp,
  };

  const score = scorePredictionMarket(prediction);

  return {
    id,
    source: 'jupiter',
    marketType: 'prediction',
    assetTag: normalizePredictionAssetTag(raw),
    title: raw.metadata.title,
    subtitle: `${category.toUpperCase()} · ${headlineMarket.provider}`,
    deepLink: `https://jup.ag/prediction/${encodeURIComponent(raw.eventId)}`,
    capturedAt,
    isStale,
    score,
    prediction,
  };
}

export async function fetchJupiterPredictionOpportunities(
  baselines: Record<string, MarketSnapshotRecord>,
): Promise<{
  items: OpportunityItem[];
  droppedCount: number;
  capturedAt: number;
}> {
  const categories = [
    { category: 'crypto', limit: 45 },
    { category: 'economics', limit: 12 },
    { category: 'finance', limit: 12 },
    { category: 'tech', limit: 12 },
  ];

  const responses = await Promise.allSettled(
    categories.map(({ category, limit }) =>
      fetchJsonWithRetry<JupiterEventsResponse>(
        `${JUPITER_PREDICTION_BASE}/events?category=${category}&limit=${limit}&sortBy=volume24hr&sortDirection=desc`,
        { timeoutMs: 10_000, maxRetries: 1 },
      ),
    ),
  );

  // If ALL category requests failed, bubble up the first concrete error honestly
  const fulfilled = responses.filter(
    (r): r is PromiseFulfilledResult<JupiterEventsResponse> => r.status === 'fulfilled',
  );
  if (fulfilled.length === 0) {
    const firstRejected = responses.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    throw firstRejected?.reason instanceof Error
      ? firstRejected.reason
      : new Error('Jupiter Prediction API unreachable');
  }

  const capturedAt = Date.now();
  const deduped = new Map<string, OpportunityItem>();
  let droppedCount = 0;

  for (const res of fulfilled) {
    const events = Array.isArray(res.value?.data) ? res.value.data : [];
    for (const ev of events) {
      if (!ev?.eventId) {
        droppedCount++;
        continue;
      }
      const key = `jupiter:${ev.eventId}`;
      if (deduped.has(key)) continue;
      const item = normalizeJupiterEvent(ev, baselines, capturedAt, false);
      if (item) {
        deduped.set(key, item);
      } else {
        droppedCount++;
      }
    }
  }

  return {
    items: Array.from(deduped.values()),
    droppedCount,
    capturedAt,
  };
}

export async function fetchJupiterOrderbook(marketId: string): Promise<JupiterOrderbookSnapshot> {
  interface RawJupOrderbook {
    yes?: Array<[number, number]>;
    no?: Array<[number, number]>;
  }
  const data = await fetchJsonWithRetry<RawJupOrderbook>(
    `${JUPITER_PREDICTION_BASE}/orderbook/${encodeURIComponent(marketId)}`,
    { timeoutMs: 8_000, maxRetries: 1 },
  );

  const parseSide = (rows?: Array<[number, number]>) =>
    (Array.isArray(rows) ? rows : [])
      .filter((r) => Array.isArray(r) && typeof r[0] === 'number' && isFiniteNonNegative(r[1]) && r[0] > 0)
      .slice(-6)
      .reverse()
      .map(([priceCents, sizeUsd]) => ({ priceCents, sizeUsd }));

  const yesBids = parseSide(data.yes);
  const noBids = parseSide(data.no);
  const totalDepthUsd = [...(data.yes ?? []), ...(data.no ?? [])].reduce(
    (sum, r) => sum + (Array.isArray(r) && isFiniteNonNegative(r[1]) ? r[1] : 0),
    0,
  );

  return {
    marketId,
    yesBids,
    noBids,
    totalDepthUsd,
    fetchedAt: Date.now(),
  };
}
