import { describe, expect, it } from 'vitest';
import { appendScoreJournal, summarizeScoreJournal } from '../scoreJournal';
import { validateScoreJournal } from '../storage';
import { OpportunityItem } from '../../types';

function item(id: string, strength: number, markPx: number): OpportunityItem {
  return {
    id, source: 'phoenix', marketType: 'perp', assetTag: 'SOL',
    title: id, subtitle: '', deepLink: '', capturedAt: 0, isStale: false,
    score: {
      direction: 'Bullish', directionPolarity: 'positive', strength,
      strengthTier: 'Strong', riskScore: 10, risk: 'Low', reasons: [],
      strengthComponents: [], riskComponents: [],
    },
    perp: { markPx } as OpportunityItem['perp'],
  };
}

describe('score journal', () => {
  it('records top markets, throttles batches, and caps entries', () => {
    const first = appendScoreJournal([], [item('phoenix:SOL', 90, 60), item('phoenix:BTC', 50, 100)], 1_000, { topN: 1 });
    expect(first).toHaveLength(1);
    expect(first[0].itemId).toBe('phoenix:SOL');
    const throttled = appendScoreJournal(first, [item('phoenix:SOL', 91, 61)], 2_000);
    expect(throttled).toBe(first);
    const second = appendScoreJournal(first, [item('phoenix:SOL', 80, 66)], 1_000 + 5 * 60_000, { maxEntries: 2 });
    expect(second).toHaveLength(2);
  });

  it('summarizes descriptively without accuracy fields', () => {
    const entries = [
      { itemId: 'phoenix:SOL', title: 'SOL', source: 'phoenix' as const, capturedAt: 1, strength: 90, riskScore: 10, direction: 'Bullish', primaryValue: 60 },
      { itemId: 'phoenix:SOL', title: 'SOL', source: 'phoenix' as const, capturedAt: 2, strength: 80, riskScore: 12, direction: 'Bullish', primaryValue: 66 },
    ];
    const summary = summarizeScoreJournal(entries);
    expect(summary.batchCount).toBe(2);
    expect(summary.moves[0].primaryDelta).toBeCloseTo(10);
    expect(summary).not.toHaveProperty('accuracy');
    expect(validateScoreJournal([...entries, { bad: true }])).toHaveLength(2);
  });
});
