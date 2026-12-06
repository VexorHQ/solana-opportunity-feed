import { OpportunityItem } from '../types';

/**
 * Local forward score journal: periodic snapshots of the strongest main-feed
 * markets, stored only in this browser. It is a foundation for future
 * validation — it does NOT prove accuracy and must never be presented as a
 * backtest or win rate.
 */
export interface ScoreJournalEntry {
  itemId: string;
  title: string;
  source: 'phoenix' | 'jupiter';
  capturedAt: number;
  strength: number;
  riskScore: number;
  direction: string;
  /** Mark price (perp) or Yes probability % (prediction) at capture. */
  primaryValue: number;
}

export const SCORE_JOURNAL_KEY = 'sof-score-journal-v1';
export const SCORE_JOURNAL_INTERVAL_MS = 5 * 60_000;
export const SCORE_JOURNAL_TOP_N = 20;
export const SCORE_JOURNAL_MAX_ENTRIES = 600;

export function appendScoreJournal(
  entries: ScoreJournalEntry[],
  items: OpportunityItem[],
  nowMs: number,
  opts: { topN?: number; minIntervalMs?: number; maxEntries?: number } = {},
): ScoreJournalEntry[] {
  if (items.length === 0) return entries;
  const minIntervalMs = opts.minIntervalMs ?? SCORE_JOURNAL_INTERVAL_MS;
  const lastCapturedAt = entries.reduce((max, e) => Math.max(max, e.capturedAt), 0);
  if (lastCapturedAt > 0 && nowMs - lastCapturedAt < minIntervalMs) return entries;

  const batch: ScoreJournalEntry[] = [...items]
    .sort((a, b) => b.score.strength - a.score.strength)
    .slice(0, opts.topN ?? SCORE_JOURNAL_TOP_N)
    .map((item) => ({
      itemId: item.id,
      title: item.title,
      source: item.source,
      capturedAt: nowMs,
      strength: item.score.strength,
      riskScore: item.score.riskScore,
      direction: item.score.direction,
      primaryValue: item.perp?.markPx ?? item.prediction?.headlineMarket.yesProbPct ?? 0,
    }))
    .filter((e) => Number.isFinite(e.primaryValue));

  if (batch.length === 0) return entries;
  const next = [...entries, ...batch];
  const maxEntries = opts.maxEntries ?? SCORE_JOURNAL_MAX_ENTRIES;
  return next.length > maxEntries ? next.slice(next.length - maxEntries) : next;
}

export interface ScoreJournalSummary {
  entryCount: number;
  uniqueMarkets: number;
  batchCount: number;
  firstAt: number | null;
  lastAt: number | null;
  latestAvgStrength: number | null;
  /** Markets captured at least twice: first→latest primary move, descriptive only. */
  moves: Array<{
    itemId: string;
    title: string;
    captures: number;
    firstStrength: number;
    latestStrength: number;
    primaryDelta: number;
    unit: '%' | 'pp';
  }>;
}

export function summarizeScoreJournal(entries: ScoreJournalEntry[]): ScoreJournalSummary {
  if (entries.length === 0) {
    return {
      entryCount: 0, uniqueMarkets: 0, batchCount: 0,
      firstAt: null, lastAt: null, latestAvgStrength: null, moves: [],
    };
  }
  const sorted = [...entries].sort((a, b) => a.capturedAt - b.capturedAt);
  const lastAt = sorted[sorted.length - 1].capturedAt;
  const latestBatch = sorted.filter((e) => e.capturedAt === lastAt);
  const byItem = new Map<string, ScoreJournalEntry[]>();
  for (const e of sorted) {
    const list = byItem.get(e.itemId) ?? [];
    list.push(e);
    byItem.set(e.itemId, list);
  }
  const moves = [...byItem.values()]
    .filter((list) => list.length >= 2)
    .map((list) => {
      const first = list[0];
      const latest = list[list.length - 1];
      const isPrediction = first.source === 'jupiter';
      const primaryDelta = isPrediction
        ? latest.primaryValue - first.primaryValue
        : first.primaryValue !== 0
          ? ((latest.primaryValue - first.primaryValue) / Math.abs(first.primaryValue)) * 100
          : 0;
      return {
        itemId: first.itemId,
        title: latest.title,
        captures: list.length,
        firstStrength: first.strength,
        latestStrength: latest.strength,
        primaryDelta,
        unit: (isPrediction ? 'pp' : '%') as '%' | 'pp',
      };
    })
    .sort((a, b) => Math.abs(b.primaryDelta) - Math.abs(a.primaryDelta))
    .slice(0, 5);

  return {
    entryCount: entries.length,
    uniqueMarkets: byItem.size,
    batchCount: new Set(sorted.map((e) => e.capturedAt)).size,
    firstAt: sorted[0].capturedAt,
    lastAt,
    latestAvgStrength:
      latestBatch.reduce((s, e) => s + e.strength, 0) / Math.max(1, latestBatch.length),
    moves,
  };
}
