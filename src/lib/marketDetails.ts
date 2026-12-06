import { OpportunityItem } from '../types';

/* ---------- Orderbook cumulative depth + simple walk estimates ---------- */

export interface PhoenixDepthRow {
  price: number;
  sizeBase: number;
  cumulativeBase: number;
  cumulativeUsd: number;
}

export function cumulativePhoenixDepth(levels: Array<[number, number]>): PhoenixDepthRow[] {
  let cumulativeBase = 0;
  let cumulativeUsd = 0;
  const rows: PhoenixDepthRow[] = [];
  for (const [price, sizeBase] of levels) {
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(sizeBase) || sizeBase <= 0) continue;
    cumulativeBase += sizeBase;
    cumulativeUsd += price * sizeBase;
    rows.push({ price, sizeBase, cumulativeBase, cumulativeUsd });
  }
  return rows;
}

export interface JupiterDepthRow {
  priceCents: number;
  sizeUsd: number;
  cumulativeUsd: number;
}

export function cumulativeJupiterDepth(
  levels: Array<{ priceCents: number; sizeUsd: number }>,
): JupiterDepthRow[] {
  let cumulativeUsd = 0;
  const rows: JupiterDepthRow[] = [];
  for (const level of levels) {
    if (
      !Number.isFinite(level.priceCents) || level.priceCents <= 0 || level.priceCents > 100 ||
      !Number.isFinite(level.sizeUsd) || level.sizeUsd <= 0
    ) continue;
    cumulativeUsd += level.sizeUsd;
    rows.push({ ...level, cumulativeUsd });
  }
  return rows;
}

export interface BookWalkEstimate {
  requestedUsd: number;
  filledUsd: number;
  fillPct: number;
  averagePrice: number | null;
  bestPrice: number | null;
  /** Positive = worse than best displayed level, in basis points. */
  slippageBps: number | null;
  levelsUsed: number;
}

/**
 * Walk displayed Phoenix levels for a USD notional. Buy walks asks,
 * sell walks bids. This is a snapshot estimate only: it ignores fees,
 * hidden liquidity, latency, and levels beyond those returned by the API.
 */
export function estimatePhoenixSlippage(
  levels: Array<[number, number]>,
  side: 'buy' | 'sell',
  notionalUsd: number,
): BookWalkEstimate | null {
  if (!Number.isFinite(notionalUsd) || notionalUsd <= 0) return null;
  const valid = levels.filter(([price, size]) => Number.isFinite(price) && price > 0 && Number.isFinite(size) && size > 0);
  if (valid.length === 0) return null;
  let remaining = notionalUsd;
  let filledUsd = 0;
  let filledBase = 0;
  let levelsUsed = 0;
  for (const [price, sizeBase] of valid) {
    if (remaining <= 0) break;
    const levelUsd = price * sizeBase;
    const takeUsd = Math.min(remaining, levelUsd);
    filledUsd += takeUsd;
    filledBase += takeUsd / price;
    remaining -= takeUsd;
    levelsUsed += 1;
  }
  const bestPrice = valid[0][0];
  const averagePrice = filledBase > 0 ? filledUsd / filledBase : null;
  const slippageBps = averagePrice === null
    ? null
    : ((side === 'buy' ? averagePrice - bestPrice : bestPrice - averagePrice) / bestPrice) * 10_000;
  return {
    requestedUsd: notionalUsd,
    filledUsd,
    fillPct: (filledUsd / notionalUsd) * 100,
    averagePrice,
    bestPrice,
    slippageBps,
    levelsUsed,
  };
}

/**
 * Walk displayed Jupiter bid depth. Jupiter's snapshot exposes Yes/No bids,
 * not executable asks, so this estimates depth consumption only and must not
 * be presented as a fill quote.
 */
export function estimateJupiterDepthWalk(
  levels: Array<{ priceCents: number; sizeUsd: number }>,
  notionalUsd: number,
): BookWalkEstimate | null {
  if (!Number.isFinite(notionalUsd) || notionalUsd <= 0) return null;
  const valid = levels.filter(
    (l) => Number.isFinite(l.priceCents) && l.priceCents > 0 && l.priceCents <= 100 &&
      Number.isFinite(l.sizeUsd) && l.sizeUsd > 0,
  );
  if (valid.length === 0) return null;
  let remaining = notionalUsd;
  let filledUsd = 0;
  let weightedPrice = 0;
  let levelsUsed = 0;
  for (const level of valid) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, level.sizeUsd);
    filledUsd += take;
    weightedPrice += take * level.priceCents;
    remaining -= take;
    levelsUsed += 1;
  }
  const bestPrice = valid[0].priceCents;
  const averagePrice = filledUsd > 0 ? weightedPrice / filledUsd : null;
  return {
    requestedUsd: notionalUsd,
    filledUsd,
    fillPct: (filledUsd / notionalUsd) * 100,
    averagePrice,
    bestPrice,
    slippageBps: averagePrice === null ? null : ((bestPrice - averagePrice) / bestPrice) * 10_000,
    levelsUsed,
  };
}

/* ---------- Prediction-market payoff calculator ---------- */

export interface PredictionPayoff {
  shares: number;
  maxPayoutUsd: number;
  maxProfitUsd: number;
  maxLossUsd: number;
  /** Probability needed to break even before fees/slippage, percent. */
  breakEvenProbPct: number;
  returnOnStakePct: number;
}

export function calculatePredictionPayoff(stakeUsd: number, priceCents: number): PredictionPayoff | null {
  if (
    !Number.isFinite(stakeUsd) || stakeUsd <= 0 ||
    !Number.isFinite(priceCents) || priceCents <= 0 || priceCents >= 100
  ) return null;
  const price = priceCents / 100;
  const shares = stakeUsd / price;
  return {
    shares,
    maxPayoutUsd: shares,
    maxProfitUsd: shares - stakeUsd,
    maxLossUsd: stakeUsd,
    breakEvenProbPct: priceCents,
    returnOnStakePct: ((shares - stakeUsd) / stakeUsd) * 100,
  };
}

/* ---------- Per-market alerts ---------- */

export type MarketAlertMetric = 'strength' | 'fundingAbsApr' | 'yesExtreme';

export interface MarketAlert {
  id: string;
  itemId: string;
  title: string;
  metric: MarketAlertMetric;
  threshold: number;
  createdAt: number;
}

export interface TriggeredMarketAlert {
  alert: MarketAlert;
  item: OpportunityItem;
  reason: string;
}

export function marketAlertReason(alert: MarketAlert, item: OpportunityItem): string | null {
  if (alert.metric === 'strength' && item.score.strength >= alert.threshold) {
    return `Strength ${item.score.strength} ≥ ${alert.threshold}`;
  }
  if (
    alert.metric === 'fundingAbsApr' && item.perp &&
    Math.abs(item.perp.fundingAprPct) >= alert.threshold
  ) {
    return `Funding ${item.perp.fundingAprPct.toFixed(1)}% APR (|x| ≥ ${alert.threshold}%)`;
  }
  if (alert.metric === 'yesExtreme' && item.prediction && alert.threshold > 50 && alert.threshold <= 100) {
    const p = item.prediction.headlineMarket.yesProbPct;
    const low = 100 - alert.threshold;
    if (p >= alert.threshold || p <= low) {
      return `Yes probability ${p.toFixed(1)}% (extreme: ≤ ${low.toFixed(0)}% or ≥ ${alert.threshold}%)`;
    }
  }
  return null;
}

export function evaluateMarketAlerts(
  items: OpportunityItem[],
  alerts: MarketAlert[],
): TriggeredMarketAlert[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const out: TriggeredMarketAlert[] = [];
  for (const alert of alerts) {
    const item = byId.get(alert.itemId);
    if (!item) continue;
    const reason = marketAlertReason(alert, item);
    if (reason) out.push({ alert, item, reason });
  }
  return out;
}

export const ALERT_NOTIFICATION_COOLDOWN_MS = 15 * 60_000;

export function shouldNotifyAlert(
  lastNotifiedAt: number | undefined,
  nowMs: number,
  cooldownMs = ALERT_NOTIFICATION_COOLDOWN_MS,
): boolean {
  return lastNotifiedAt === undefined || nowMs - lastNotifiedAt >= cooldownMs;
}
