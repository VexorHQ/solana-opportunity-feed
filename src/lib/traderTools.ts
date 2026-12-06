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
    if (item.prediction && t.minYesProbPct > 0) {
      const p = item.prediction.headlineMarket.yesProbPct;
      if (p >= t.minYesProbPct || p <= 100 - t.minYesProbPct) {
        out.push({ itemId: item.id, title: item.title, reason: `Yes probability ${p.toFixed(1)}% (extreme ≥ ${t.minYesProbPct}%)` });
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
