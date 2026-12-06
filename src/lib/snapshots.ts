import { MarketSnapshotRecord, MarketSource, OpportunityItem } from '../types';

const SNAPSHOT_BASELINE_KEY = 'solana_opp_feed_baselines_v1';
const CACHED_ITEMS_PREFIX = 'solana_opp_feed_cache_v1_';
const WATCHLIST_KEY = 'solana_opp_feed_watchlist_v1';

const BASELINE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours session window

function safeGetStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // ignore storage access errors
  }
  return null;
}

export function loadBaselineMap(): Record<string, MarketSnapshotRecord> {
  const storage = safeGetStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(SNAPSHOT_BASELINE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, MarketSnapshotRecord>;
    const now = Date.now();
    const valid: Record<string, MarketSnapshotRecord> = {};
    for (const [k, rec] of Object.entries(parsed)) {
      if (rec && typeof rec.capturedAt === 'number' && now - rec.capturedAt <= BASELINE_TTL_MS) {
        valid[k] = rec;
      }
    }
    return valid;
  } catch {
    return {};
  }
}

export function getOrRecordBaseline(
  baselines: Record<string, MarketSnapshotRecord>,
  record: MarketSnapshotRecord,
): MarketSnapshotRecord {
  const existing = baselines[record.id];
  if (existing && Number.isFinite(existing.primaryValue) && existing.primaryValue > 0) {
    return existing;
  }
  baselines[record.id] = record;
  return record;
}

export function saveBaselineMap(baselines: Record<string, MarketSnapshotRecord>): void {
  const storage = safeGetStorage();
  if (!storage) return;
  try {
    storage.setItem(SNAPSHOT_BASELINE_KEY, JSON.stringify(baselines));
  } catch {
    // ignore quota exceeded
  }
}

export interface CachedSourcePayload {
  capturedAt: number;
  items: OpportunityItem[];
}

export function saveCachedSourceItems(source: MarketSource, items: OpportunityItem[], capturedAt: number): void {
  const storage = safeGetStorage();
  if (!storage || items.length === 0) return;
  try {
    const payload: CachedSourcePayload = { capturedAt, items };
    storage.setItem(CACHED_ITEMS_PREFIX + source, JSON.stringify(payload));
  } catch {
    // ignore quota exceeded
  }
}

export function loadCachedSourceItems(source: MarketSource): CachedSourcePayload | null {
  const storage = safeGetStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(CACHED_ITEMS_PREFIX + source);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedSourcePayload;
    if (
      parsed &&
      typeof parsed.capturedAt === 'number' &&
      Array.isArray(parsed.items) &&
      parsed.items.length > 0
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function loadWatchlist(): string[] {
  const storage = safeGetStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(WATCHLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveWatchlist(ids: string[]): void {
  const storage = safeGetStorage();
  if (!storage) return;
  try {
    storage.setItem(WATCHLIST_KEY, JSON.stringify(ids));
  } catch {
    // ignore
  }
}
