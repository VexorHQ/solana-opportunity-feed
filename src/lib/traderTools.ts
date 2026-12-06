import { OpportunityItem } from '../types';

/* ---------- Position risk calculator (educational estimate only) ---------- */

export interface RiskCalcInput {
  capitalUsd: number;
  leverage: number;
  entryPrice: number;
  direction: 'long' | 'short';
  /** Fraction of capital the trader is willing to lose at the stop, e.g. 2 = 2%. */
  riskPctOfCapital?: number;
  /** Assumed maintenance margin rate, percent of notional. Default 0.5%. */
  maintenanceMarginPct?: number;
}

export interface RiskCalcResult {
  notionalUsd: number;
  positionSizeBase: number;
  /** Simplified isolated-margin liquidation estimate; ignores fees/funding/tiers. */
  liquidationPrice: number;
  /** Price move (percent) from entry to liquidation estimate. */
  liquidationDistancePct: number;
  /** Suggested stop price if riskPctOfCapital given, else null. */
  stopPrice: number | null;
  /** Loss in USD at the stop (or at liquidation when no stop given). */
  riskUsd: number;
  riskPctOfCapital: number;
}

export function calculatePositionRisk(input: RiskCalcInput): RiskCalcResult | null {
  const { capitalUsd, leverage, entryPrice, direction } = input;
  if (
    !Number.isFinite(capitalUsd) || capitalUsd <= 0 ||
    !Number.isFinite(leverage) || leverage < 1 ||
    !Number.isFinite(entryPrice) || entryPrice <= 0
  ) {
    return null;
  }
  const mmr = (input.maintenanceMarginPct ?? 0.5) / 100;
  const notionalUsd = capitalUsd * leverage;
  const positionSizeBase = notionalUsd / entryPrice;
  // Isolated margin, simplified: liquidation when loss = margin - maintenance.
  const adverseMoveFrac = Math.max(0, 1 / leverage - mmr);
  const liquidationPrice =
    direction === 'long'
      ? entryPrice * (1 - adverseMoveFrac)
      : entryPrice * (1 + adverseMoveFrac);
  const liquidationDistancePct = adverseMoveFrac * 100;

  let stopPrice: number | null = null;
  let riskUsd = capitalUsd * (1 - mmr * leverage > 0 ? 1 - mmr * leverage : 1);
  let riskPct = (riskUsd / capitalUsd) * 100;
  if (input.riskPctOfCapital != null && Number.isFinite(input.riskPctOfCapital) && input.riskPctOfCapital > 0) {
    riskPct = Math.min(input.riskPctOfCapital, 100);
    riskUsd = (capitalUsd * riskPct) / 100;
    const stopMoveFrac = riskUsd / notionalUsd;
    stopPrice =
      direction === 'long'
        ? entryPrice * (1 - stopMoveFrac)
        : entryPrice * (1 + stopMoveFrac);
  }
  return {
    notionalUsd,
    positionSizeBase,
    liquidationPrice,
    liquidationDistancePct,
    stopPrice,
    riskUsd,
    riskPctOfCapital: riskPct,
  };
}

/* ---------- Phoenix funding / OI / basis heatmap summary ---------- */

export interface HeatmapEntry {
  item: OpportunityItem;
  value: number;
  display: string;
}

export interface PhoenixHeatmap {
  fundingExtremes: HeatmapEntry[]; // by |funding APR - baseline|
  largestOpenInterest: HeatmapEntry[];
  largestBasis: HeatmapEntry[]; // by |mark/oracle basis bps|
  totalOpenInterestUsd: number;
  totalVolume24hUsd: number;
  longCrowdedCount: number; // funding APR well above baseline
  shortCrowdedCount: number; // funding APR well below baseline / negative
}

const FUNDING_BASELINE_APR = 10.95;

export function buildPhoenixHeatmap(items: OpportunityItem[], topN = 5): PhoenixHeatmap {
  const perps = items.filter((i) => i.perp);
  const by = (fn: (i: OpportunityItem) => number, fmt: (i: OpportunityItem) => string) =>
    [...perps]
      .sort((a, b) => Math.abs(fn(b)) - Math.abs(fn(a)))
      .slice(0, topN)
      .map((item) => ({ item, value: fn(item), display: fmt(item) }));
  return {
    fundingExtremes: by(
      (i) => (i.perp?.fundingAprPct ?? 0) - FUNDING_BASELINE_APR,
      (i) => `${(i.perp?.fundingAprPct ?? 0).toFixed(1)}% APR`,
    ),
    largestOpenInterest: [...perps]
      .sort((a, b) => (b.perp?.openInterestUsd ?? 0) - (a.perp?.openInterestUsd ?? 0))
      .slice(0, topN)
      .map((item) => ({
        item,
        value: item.perp?.openInterestUsd ?? 0,
        display: `$${Math.round(item.perp?.openInterestUsd ?? 0).toLocaleString('en-US')}`,
      })),
    largestBasis: by(
      (i) => i.perp?.basisBps ?? 0,
      (i) => `${(i.perp?.basisBps ?? 0).toFixed(1)} bps`,
    ),
    totalOpenInterestUsd: perps.reduce((s, i) => s + (i.perp?.openInterestUsd ?? 0), 0),
    totalVolume24hUsd: perps.reduce((s, i) => s + (i.perp?.volume24hUsd ?? 0), 0),
    longCrowdedCount: perps.filter((i) => (i.perp?.fundingAprPct ?? 0) > FUNDING_BASELINE_APR + 30).length,
    shortCrowdedCount: perps.filter((i) => (i.perp?.fundingAprPct ?? 0) < FUNDING_BASELINE_APR - 30).length,
  };
}

/* ---------- Local threshold alerts ---------- */

export interface AlertThresholds {
  minStrength: number; // 0 disables
  minAbsFundingAprPct: number; // 0 disables
  minYesProbPct: number; // 0 disables; also matches <= 100 - value
}

export const DEFAULT_ALERT_THRESHOLDS: AlertThresholds = {
  minStrength: 80,
  minAbsFundingAprPct: 60,
  minYesProbPct: 90,
};

export interface TriggeredAlert {
  itemId: string;
  title: string;
  reason: string;
}

export function evaluateAlerts(items: OpportunityItem[], t: AlertThresholds): TriggeredAlert[] {
  const out: TriggeredAlert[] = [];
  for (const item of items) {
    if (t.minStrength > 0 && item.score.strength >= t.minStrength) {
      out.push({ itemId: item.id, title: item.title, reason: `Strength ${item.score.strength} ≥ ${t.minStrength}` });
    }
    if (item.perp && t.minAbsFundingAprPct > 0 && Math.abs(item.perp.fundingAprPct) >= t.minAbsFundingAprPct) {
      out.push({
        itemId: item.id,
        title: item.title,
        reason: `Funding ${item.perp.fundingAprPct.toFixed(1)}% APR (|x| ≥ ${t.minAbsFundingAprPct}%)`,
      });
    }
    if (item.prediction && t.minYesProbPct > 50) {
      const p = item.prediction.headlineMarket.yesProbPct;
      const lowTail = 100 - t.minYesProbPct;
      if (p >= t.minYesProbPct || p <= lowTail) {
        out.push({
          itemId: item.id,
          title: item.title,
          reason: `Yes probability ${p.toFixed(1)}% (extreme: ≤ ${lowTail.toFixed(0)}% or ≥ ${t.minYesProbPct}%)`,
        });
      }
    }
  }
  return out;
}

/* ---------- CSV export of the filtered feed ---------- */

function csvCell(value: string | number): string {
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildFeedCsv(items: OpportunityItem[]): string {
  const header = [
    'id', 'venue', 'asset', 'title', 'direction', 'strength', 'risk',
    'price_or_yes_pct', 'funding_apr_pct', 'open_interest_usd',
    'volume_24h_usd', 'reasons', 'deep_link', 'captured_at_iso',
  ];
  const rows = items.map((i) =>
    [
      i.id,
      i.source,
      i.assetTag,
      i.title,
      i.score.direction,
      i.score.strength,
      i.score.risk,
      i.perp ? i.perp.markPx : (i.prediction?.headlineMarket.yesProbPct ?? ''),
      i.perp ? i.perp.fundingAprPct.toFixed(2) : '',
      i.perp ? Math.round(i.perp.openInterestUsd) : '',
      Math.round(i.perp?.volume24hUsd ?? i.prediction?.volume24hUsd ?? 0),
      i.score.reasons.join('; '),
      i.deepLink,
      new Date(i.capturedAt).toISOString(),
    ]
      .map(csvCell)
      .join(','),
  );
  return [header.join(','), ...rows].join('\n');
}

/* ---------- DexScreener spot context normalization ---------- */

export interface SpotContext {
  symbol: string;
  pairLabel: string;
  priceUsd: number;
  liquidityUsd: number;
  volume24hUsd: number;
  priceChange24hPct: number | null;
  url: string;
}

interface DexPair {
  chainId?: string;
  url?: string;
  baseToken?: { symbol?: string };
  quoteToken?: { symbol?: string };
  priceUsd?: string;
  volume?: { h24?: number };
  priceChange?: { h24?: number };
  liquidity?: { usd?: number };
}

/** Pick the deepest Solana pair from a DexScreener tokens response. */
export function normalizeDexSpot(payload: unknown, symbol: string): SpotContext | null {
  const pairs: DexPair[] = Array.isArray(payload)
    ? (payload as DexPair[])
    : ((payload as { pairs?: DexPair[] })?.pairs ?? []);
  const candidates = pairs.filter(
    (p) =>
      p.chainId === 'solana' &&
      Number.isFinite(Number(p.priceUsd)) &&
      Number(p.priceUsd) > 0 &&
      Number.isFinite(p.liquidity?.usd),
  );
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0));
  const p = candidates[0];
  return {
    symbol,
    pairLabel: `${p.baseToken?.symbol ?? symbol}/${p.quoteToken?.symbol ?? '?'}`,
    priceUsd: Number(p.priceUsd),
    liquidityUsd: p.liquidity?.usd ?? 0,
    volume24hUsd: p.volume?.h24 ?? 0,
    priceChange24hPct: Number.isFinite(p.priceChange?.h24) ? (p.priceChange?.h24 as number) : null,
    url: p.url ?? 'https://dexscreener.com/solana',
  };
}

/* ---------- Session trend sparklines (page-open history only) ---------- */

export interface SessionPoint {
  t: number;
  /** Mark price (perp) or Yes probability % (prediction). */
  primary: number;
  /** Funding APR % (perp) or spread pp (prediction). */
  secondary: number;
}

export type SessionHistory = Record<string, SessionPoint[]>;

export function sessionPointFor(item: OpportunityItem, nowMs: number): SessionPoint | null {
  if (item.perp) {
    return { t: nowMs, primary: item.perp.markPx, secondary: item.perp.fundingAprPct };
  }
  if (item.prediction) {
    return {
      t: nowMs,
      primary: item.prediction.headlineMarket.yesProbPct,
      secondary: item.prediction.headlineMarket.spreadPp,
    };
  }
  return null;
}

/**
 * Append a point to a session series, throttled by minIntervalMs and capped
 * at maxPoints. Returns the same array reference when nothing changed so
 * callers can skip re-renders. This is page-open history only — never a
 * substitute for long price history.
 */
export function appendSessionPoint(
  series: SessionPoint[] | undefined,
  point: SessionPoint,
  maxPoints = 60,
  minIntervalMs = 5_000,
): SessionPoint[] {
  if (!Number.isFinite(point.primary) || !Number.isFinite(point.secondary)) {
    return series ?? [];
  }
  const prev = series ?? [];
  const last = prev[prev.length - 1];
  if (last && point.t - last.t < minIntervalMs) return prev;
  const next = [...prev, point];
  return next.length > maxPoints ? next.slice(next.length - maxPoints) : next;
}

/** SVG polyline points string for values, scaled into width×height with padding. */
export function sparklinePoints(values: number[], width = 72, height = 22, pad = 2): string {
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length === 0) return '';
  if (finite.length === 1) {
    const y = height / 2;
    return `${pad},${y.toFixed(1)} ${(width - pad).toFixed(1)},${y.toFixed(1)}`;
  }
  const min = Math.min(...finite);
  const max = Math.max(...finite);
  const span = max - min || 1;
  const stepX = (width - pad * 2) / (finite.length - 1);
  return finite
    .map((v, i) => {
      const x = pad + i * stepX;
      const y = pad + (1 - (v - min) / span) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

/** Percent change first→last; null when not computable. */
/**
 * Page-open session delta in the unit shown everywhere (table sparkline,
 * inspector, watchlist): perp price percent, prediction probability
 * percentage points. One shared baseline — the first sample collected
 * since this page opened — so every surface reports the same number.
 * Distinct from the scoring baseline (first local capture, persisted).
 */
export function sessionDeltaForItem(
  item: OpportunityItem,
  history: SessionHistory,
): number | null {
  const series = history[item.id];
  if (!series || series.length < 2) return null;
  if (item.prediction) {
    return series[series.length - 1].primary - series[0].primary;
  }
  return sessionChangePct(series);
}

export function sessionChangePct(series: SessionPoint[] | undefined): number | null {
  if (!series || series.length < 2) return null;
  const first = series[0].primary;
  const last = series[series.length - 1].primary;
  if (!Number.isFinite(first) || first === 0) return null;
  return ((last - first) / Math.abs(first)) * 100;
}

/* ---------- Liquidity / volume filters ---------- */

/**
 * Liquidity proxy available in the feed without extra requests:
 * perp open interest USD; prediction total traded volume USD.
 * Labeled as a proxy in the UI — it is not orderbook depth.
 */
export function itemLiquidityProxyUsd(item: OpportunityItem): number {
  return item.perp?.openInterestUsd ?? item.prediction?.totalVolumeUsd ?? 0;
}

export function itemVolume24hUsd(item: OpportunityItem): number {
  return item.perp?.volume24hUsd ?? item.prediction?.volume24hUsd ?? 0;
}

export const MIN_LIQUIDITY_OPTIONS = [0, 10_000, 100_000, 1_000_000] as const;
export const MIN_VOLUME_OPTIONS = [0, 10_000, 100_000, 1_000_000, 10_000_000] as const;

export function passesLiquidityVolume(
  item: OpportunityItem,
  minLiquidityUsd: number,
  minVolumeUsd: number,
): boolean {
  if (minLiquidityUsd > 0 && itemLiquidityProxyUsd(item) < minLiquidityUsd) return false;
  if (minVolumeUsd > 0 && itemVolume24hUsd(item) < minVolumeUsd) return false;
  return true;
}

/* ---------- Prediction expiry calendar ---------- */

export interface PredictionCalendarEntry {
  item: OpportunityItem;
  closeAtMs: number;
  msRemaining: number;
  countdownLabel: string;
}

/** Verified fields: metadata.closeTime (ISO) and sub-market closeTime (epoch s). */
export function predictionCloseAtMs(item: OpportunityItem): number | null {
  const pred = item.prediction;
  if (!pred) return null;
  if (pred.closeTimeIso) {
    const parsed = Date.parse(pred.closeTimeIso);
    if (Number.isFinite(parsed)) return parsed;
  }
  const sec = pred.headlineMarket.closeTimeSec;
  if (sec != null && Number.isFinite(sec) && sec > 0) return sec * 1000;
  return null;
}

export function formatCountdown(msRemaining: number): string {
  if (msRemaining <= 0) return 'closing now';
  const minutes = Math.floor(msRemaining / 60_000);
  if (minutes < 60) return `${Math.max(1, minutes)}m left`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h ${minutes % 60}m left`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h left`;
}

/** Soonest-closing active prediction events; past/unknown close times excluded. */
export function buildPredictionCalendar(
  items: OpportunityItem[],
  nowMs: number,
  limit = 6,
): PredictionCalendarEntry[] {
  const entries: PredictionCalendarEntry[] = [];
  for (const item of items) {
    const closeAtMs = predictionCloseAtMs(item);
    if (closeAtMs === null || closeAtMs <= nowMs) continue;
    entries.push({
      item,
      closeAtMs,
      msRemaining: closeAtMs - nowMs,
      countdownLabel: formatCountdown(closeAtMs - nowMs),
    });
  }
  return entries.sort((a, b) => a.closeAtMs - b.closeAtMs).slice(0, limit);
}

/* ---------- Watchlist summary ---------- */

export interface WatchlistSummary {
  savedCount: number;
  presentCount: number;
  missingCount: number;
  avgStrength: number | null;
  strongest: OpportunityItem | null;
  /** Mean session move of present saved markets (perp % / prediction pp mixed as reported). */
  avgSessionDelta: number | null;
}

export function summarizeWatchlist(
  items: OpportunityItem[],
  watchlist: Set<string>,
  sessionHistory: SessionHistory = {},
): WatchlistSummary {
  const present = items.filter((i) => watchlist.has(i.id));
  const strongest =
    present.length > 0
      ? [...present].sort((a, b) => b.score.strength - a.score.strength)[0]
      : null;
  // Same page-open baseline as the sparkline/inspector; markets with fewer
  // than two samples are excluded rather than counted as zero move.
  const deltas = present
    .map((i) => sessionDeltaForItem(i, sessionHistory))
    .filter((d): d is number => d !== null);
  return {
    savedCount: watchlist.size,
    presentCount: present.length,
    missingCount: Math.max(0, watchlist.size - present.length),
    avgStrength:
      present.length > 0
        ? present.reduce((s, i) => s + i.score.strength, 0) / present.length
        : null,
    strongest,
    avgSessionDelta:
      deltas.length > 0 ? deltas.reduce((s, d) => s + d, 0) / deltas.length : null,
  };
}

/* ---------- Selected-market risk summary ---------- */

export interface SelectedRiskSummary {
  rows: Array<{ label: string; value: string }>;
  warnings: string[];
}

export function buildSelectedRiskSummary(item: OpportunityItem): SelectedRiskSummary {
  const rows: Array<{ label: string; value: string }> = [];
  const warnings: string[] = [];
  const liquidity = itemLiquidityProxyUsd(item);
  const volume = itemVolume24hUsd(item);

  if (item.perp) {
    const p = item.perp;
    rows.push({ label: 'Funding APR', value: `${p.fundingAprPct.toFixed(1)}%` });
    rows.push({ label: 'Mark/oracle deviation', value: `${p.basisBps >= 0 ? '+' : ''}${p.basisBps.toFixed(1)} bps` });
    rows.push({ label: 'Liquidity proxy (OI)', value: `$${Math.round(liquidity).toLocaleString('en-US')}` });
    rows.push({ label: '24h volume', value: `$${Math.round(volume).toLocaleString('en-US')}` });
    if (p.fundingAprPct > FUNDING_BASELINE_APR + 30) {
      warnings.push('Crowded long: funding well above baseline, longs pay to hold.');
    }
    if (p.fundingAprPct < FUNDING_BASELINE_APR - 30) {
      warnings.push('Crowded short: funding well below baseline, shorts pay / squeeze risk.');
    }
    if (Math.abs(p.basisBps) >= 25) {
      warnings.push('Mark price dislocated from oracle by ≥25 bps.');
    }
    if (p.isAfterHours) warnings.push('After-hours market: thinner books, wider gaps possible.');
  } else if (item.prediction) {
    const pred = item.prediction;
    const hm = pred.headlineMarket;
    rows.push({ label: 'Yes probability', value: `${hm.yesProbPct.toFixed(1)}%` });
    rows.push({ label: 'Spread', value: `${hm.spreadPp.toFixed(1)}¢` });
    rows.push({ label: 'Liquidity proxy (total vol)', value: `$${Math.round(liquidity).toLocaleString('en-US')}` });
    rows.push({ label: '24h volume', value: `$${Math.round(volume).toLocaleString('en-US')}` });
    if (hm.spreadPp >= 5) warnings.push('Wide spread: entry/exit slippage can erase edge.');
    if (hm.yesProbPct >= 95 || hm.yesProbPct <= 5) {
      warnings.push('Tail probability: small payout, binary expiry risk.');
    }
  }

  if (liquidity > 0 && liquidity < 25_000) {
    warnings.push('Thin liquidity proxy (<$25k): size carefully, expect slippage.');
  }
  if (volume > 0 && volume < 10_000) {
    warnings.push('Thin 24h volume (<$10k): quotes may be stale between trades.');
  }
  if (item.isStale) warnings.push('Stale snapshot: figures may not reflect the live market.');
  if (warnings.length === 0) warnings.push('No crowded/thin warnings triggered by current thresholds.');

  return { rows, warnings };
}
