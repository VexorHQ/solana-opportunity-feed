import { MarketAlert, MarketAlertMetric } from './marketDetails';
import { SpotContext } from './traderTools';
import { MarketSnapshotRecord, OpportunityItem } from '../types';
import { AdditionalMarketAlert } from './additionalMarkets';
import { ScoreJournalEntry, SCORE_JOURNAL_MAX_ENTRIES } from './scoreJournal';

/** Runtime validation for anything read back from localStorage. */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

export interface AlertThresholdShape {
  minStrength: number;
  minAbsFundingAprPct: number;
  minYesProbPct: number;
}

export function validateAlertThresholds(
  value: unknown,
  defaults: AlertThresholdShape,
): AlertThresholdShape {
  if (!isRecord(value)) return defaults;
  const pick = (key: keyof AlertThresholdShape, max: number) => {
    const n = value[key];
    return finite(n) && n >= 0 && n <= max ? n : defaults[key];
  };
  return {
    minStrength: pick('minStrength', 100),
    minAbsFundingAprPct: pick('minAbsFundingAprPct', 100_000),
    minYesProbPct: pick('minYesProbPct', 100),
  };
}

const MARKET_ALERT_METRICS: MarketAlertMetric[] = ['strength', 'fundingAbsApr', 'yesExtreme'];

export function validateMarketAlerts(value: unknown): MarketAlert[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: MarketAlert[] = [];
  for (const raw of value) {
    if (!isRecord(raw)) continue;
    if (
      !nonEmptyString(raw.id) || seen.has(raw.id) ||
      !nonEmptyString(raw.itemId) || !nonEmptyString(raw.title) ||
      !MARKET_ALERT_METRICS.includes(raw.metric as MarketAlertMetric) ||
      !finite(raw.threshold) || raw.threshold <= 0 || raw.threshold > 100_000 ||
      !finite(raw.createdAt) || raw.createdAt <= 0
    ) continue;
    seen.add(raw.id);
    out.push({
      id: raw.id,
      itemId: raw.itemId,
      title: raw.title,
      metric: raw.metric as MarketAlertMetric,
      threshold: raw.threshold,
      createdAt: raw.createdAt,
    });
  }
  return out.slice(0, 100);
}

export function validateNotificationLog(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {};
  const out: Record<string, number> = {};
  for (const [key, at] of Object.entries(value)) {
    if (key && finite(at) && at > 0) out[key] = at;
  }
  return out;
}

export function validateWatchlist(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(nonEmptyString))].slice(0, 500);
}

export function validateBaselineMap(
  value: unknown,
  nowMs: number,
  ttlMs: number,
): Record<string, MarketSnapshotRecord> {
  if (!isRecord(value)) return {};
  const out: Record<string, MarketSnapshotRecord> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (!isRecord(raw)) continue;
    if (
      raw.id !== key || !nonEmptyString(raw.marketId) ||
      (raw.source !== 'phoenix' && raw.source !== 'jupiter') ||
      (raw.marketType !== 'perp' && raw.marketType !== 'prediction') ||
      !finite(raw.capturedAt) || nowMs - raw.capturedAt > ttlMs || raw.capturedAt > nowMs + 60_000 ||
      !finite(raw.primaryValue) || !finite(raw.secondaryValue)
    ) continue;
    out[key] = raw as unknown as MarketSnapshotRecord;
  }
  return out;
}

function isCachedItem(value: unknown): value is OpportunityItem {
  if (!isRecord(value) || !isRecord(value.score)) return false;
  return (
    nonEmptyString(value.id) && nonEmptyString(value.title) &&
    (value.source === 'phoenix' || value.source === 'jupiter') &&
    (value.marketType === 'perp' || value.marketType === 'prediction') &&
    finite(value.capturedAt) &&
    finite(value.score.strength) && finite(value.score.riskScore) &&
    Array.isArray(value.score.reasons)
  );
}

export function validateCachedSourcePayload(
  value: unknown,
): { capturedAt: number; items: OpportunityItem[] } | null {
  if (!isRecord(value) || !finite(value.capturedAt) || !Array.isArray(value.items)) return null;
  const items = value.items.filter(isCachedItem);
  return items.length > 0 ? { capturedAt: value.capturedAt, items } : null;
}

function isSpotContext(value: unknown): value is SpotContext {
  return (
    isRecord(value) &&
    nonEmptyString(value.symbol) && nonEmptyString(value.pairLabel) &&
    finite(value.priceUsd) && value.priceUsd > 0 &&
    finite(value.liquidityUsd) && value.liquidityUsd >= 0 &&
    finite(value.volume24hUsd) && value.volume24hUsd >= 0 &&
    (value.priceChange24hPct === null || finite(value.priceChange24hPct)) &&
    nonEmptyString(value.url)
  );
}

export function validateSpotCache(
  value: unknown,
): { spots: SpotContext[]; at: number } | null {
  if (!isRecord(value) || !finite(value.at) || !Array.isArray(value.spots)) return null;
  const spots = value.spots.filter(isSpotContext);
  return spots.length > 0 ? { spots, at: value.at } : null;
}

export type ExtraCacheShape = Partial<Record<string, { items: unknown[]; at: number }>>;

/**
 * Extra-market cache items are re-normalized shapes (Velocity/pool rows).
 * Keep only entries whose rows are plain records with a string identity
 * field, so corrupt storage cannot inject primitives into the panels.
 */
export function validateExtraCache(value: unknown): ExtraCacheShape {
  if (!isRecord(value)) return {};
  const out: ExtraCacheShape = {};
  for (const [key, raw] of Object.entries(value)) {
    if (!isRecord(raw) || !finite(raw.at) || !Array.isArray(raw.items)) continue;
    const items = raw.items.filter(
      (item) => isRecord(item) && (nonEmptyString(item.symbol) || nonEmptyString(item.address)),
    );
    if (items.length > 0) out[key] = { items, at: raw.at };
  }
  return out;
}

export function validateAdditionalAlerts(value: unknown): AdditionalMarketAlert[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: AdditionalMarketAlert[] = [];
  for (const raw of value) {
    if (!isRecord(raw)) continue;
    if (
      !nonEmptyString(raw.id) || seen.has(raw.id) ||
      !nonEmptyString(raw.itemId) || !nonEmptyString(raw.title) ||
      (raw.metric !== 'volume24h' && raw.metric !== 'liquidity') ||
      !finite(raw.thresholdUsd) || raw.thresholdUsd <= 0 ||
      !finite(raw.createdAt) || raw.createdAt <= 0
    ) continue;
    seen.add(raw.id);
    out.push({
      id: raw.id, itemId: raw.itemId, title: raw.title,
      metric: raw.metric, thresholdUsd: raw.thresholdUsd, createdAt: raw.createdAt,
    });
  }
  return out.slice(0, 100);
}

export function validateScoreJournal(value: unknown): ScoreJournalEntry[] {
  if (!Array.isArray(value)) return [];
  const out: ScoreJournalEntry[] = [];
  for (const raw of value) {
    if (!isRecord(raw)) continue;
    if (
      !nonEmptyString(raw.itemId) || !nonEmptyString(raw.title) ||
      (raw.source !== 'phoenix' && raw.source !== 'jupiter') ||
      !finite(raw.capturedAt) || raw.capturedAt <= 0 ||
      !finite(raw.strength) || raw.strength < 0 || raw.strength > 100 ||
      !finite(raw.riskScore) || raw.riskScore < 0 || raw.riskScore > 100 ||
      !nonEmptyString(raw.direction) || !finite(raw.primaryValue)
    ) continue;
    out.push({
      itemId: raw.itemId, title: raw.title, source: raw.source,
      capturedAt: raw.capturedAt, strength: raw.strength,
      riskScore: raw.riskScore, direction: raw.direction,
      primaryValue: raw.primaryValue,
    });
  }
  return out.slice(-SCORE_JOURNAL_MAX_ENTRIES);
}
