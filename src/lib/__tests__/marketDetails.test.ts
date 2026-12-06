import { describe, expect, it } from 'vitest';
import {
  calculatePredictionPayoff,
  cumulativeJupiterDepth,
  cumulativePhoenixDepth,
  estimateJupiterDepthWalk,
  estimatePhoenixSlippage,
  evaluateMarketAlerts,
  shouldNotifyAlert,
} from '../marketDetails';
import {
  validateAlertThresholds,
  validateBaselineMap,
  validateCachedSourcePayload,
  validateExtraCache,
  validateMarketAlerts,
  validateNotificationLog,
  validateSpotCache,
  validateWatchlist,
} from '../storage';
import { formatLocalAndUtcTime } from '../format';
import { OpportunityItem } from '../../types';

function item(overrides: Partial<OpportunityItem> = {}): OpportunityItem {
  return {
    id: 'phoenix:SOL',
    source: 'phoenix',
    marketType: 'perp',
    assetTag: 'SOL',
    title: 'SOL-PERP',
    subtitle: '',
    deepLink: 'https://www.phoenix.trade/SOL',
    capturedAt: 0,
    isStale: false,
    score: {
      direction: 'Neutral', directionPolarity: 'neutral', strength: 85,
      strengthTier: 'Strong', riskScore: 10, risk: 'Low', reasons: ['test'],
      strengthComponents: [], riskComponents: [],
    },
    perp: {
      symbol: 'SOL', name: 'SOL', assetClass: 'crypto', logoUri: null, markPx: 100,
      oraclePx: 100, midPx: 100, prevDayPx: 100, change24hPct: 0, basisBps: 0,
      funding1hPct: 0, fundingAprPct: 90, fundingExcess1hPct: 0, openInterestBase: 1,
      openInterestUsd: 1000, openInterestCapBase: null, oiCapUtilizationPct: null,
      volume24hUsd: 1000, maxLeverage: 20, isAfterHours: false,
      sessionPriceDeltaPct: 0, sessionFundingDeltaBps: 0, slot: null,
    },
    ...overrides,
  };
}

describe('orderbook depth and slippage estimates', () => {
  it('accumulates Phoenix base and USD depth, skipping invalid levels', () => {
    const rows = cumulativePhoenixDepth([[100, 2], [101, 1], [0, 5], [102, Number.NaN]]);
    expect(rows).toHaveLength(2);
    expect(rows[1].cumulativeBase).toBe(3);
    expect(rows[1].cumulativeUsd).toBe(301);
  });

  it('walks asks for a buy and reports partial fills honestly', () => {
    const asks: Array<[number, number]> = [[100, 1], [110, 1]];
    const full = estimatePhoenixSlippage(asks, 'buy', 150);
    expect(full?.filledUsd).toBe(150);
    expect(full?.averagePrice).toBeCloseTo(150 / (1 + 50 / 110));
    expect(full?.slippageBps).toBeGreaterThan(0);
    const partial = estimatePhoenixSlippage(asks, 'buy', 1_000);
    expect(partial?.filledUsd).toBe(210);
    expect(partial?.fillPct).toBeCloseTo(21);
    expect(estimatePhoenixSlippage([], 'buy', 100)).toBeNull();
    expect(estimatePhoenixSlippage(asks, 'buy', 0)).toBeNull();
  });

  it('walks Jupiter bid depth in cents', () => {
    const rows = cumulativeJupiterDepth([
      { priceCents: 60, sizeUsd: 100 },
      { priceCents: 55, sizeUsd: 100 },
      { priceCents: 101, sizeUsd: 100 },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[1].cumulativeUsd).toBe(200);
    const walk = estimateJupiterDepthWalk(rows, 150);
    expect(walk?.averagePrice).toBeCloseTo((100 * 60 + 50 * 55) / 150);
    expect(walk?.slippageBps).toBeGreaterThan(0);
  });
});

describe('prediction payoff calculator', () => {
  it('computes shares, payout, profit, loss, and break-even', () => {
    const payoff = calculatePredictionPayoff(100, 60);
    expect(payoff?.shares).toBeCloseTo(166.67, 1);
    expect(payoff?.maxPayoutUsd).toBeCloseTo(166.67, 1);
    expect(payoff?.maxProfitUsd).toBeCloseTo(66.67, 1);
    expect(payoff?.maxLossUsd).toBe(100);
    expect(payoff?.breakEvenProbPct).toBe(60);
    expect(calculatePredictionPayoff(100, 100)).toBeNull();
    expect(calculatePredictionPayoff(0, 60)).toBeNull();
  });
});

describe('per-market alerts', () => {
  it('evaluates strength and funding alerts only for their market', () => {
    const alerts = [
      { id: 'a1', itemId: 'phoenix:SOL', title: 'SOL-PERP', metric: 'strength' as const, threshold: 80, createdAt: 1 },
      { id: 'a2', itemId: 'phoenix:SOL', title: 'SOL-PERP', metric: 'fundingAbsApr' as const, threshold: 60, createdAt: 1 },
      { id: 'a3', itemId: 'phoenix:ETH', title: 'ETH-PERP', metric: 'strength' as const, threshold: 10, createdAt: 1 },
    ];
    const triggered = evaluateMarketAlerts([item()], alerts);
    expect(triggered.map((t) => t.alert.id)).toEqual(['a1', 'a2']);
  });

  it('dedupes notifications with a cooldown', () => {
    expect(shouldNotifyAlert(undefined, 1_000)).toBe(true);
    expect(shouldNotifyAlert(1_000, 2_000)).toBe(false);
    expect(shouldNotifyAlert(1_000, 1_000 + 15 * 60_000)).toBe(true);
  });
});

describe('localStorage validation', () => {
  it('rejects corrupt thresholds, alerts, watchlist, and logs', () => {
    const defaults = { minStrength: 80, minAbsFundingAprPct: 60, minYesProbPct: 90 };
    expect(validateAlertThresholds({ minStrength: 'x', minYesProbPct: 95 }, defaults))
      .toEqual({ ...defaults, minYesProbPct: 95 });
    expect(validateAlertThresholds(null, defaults)).toEqual(defaults);
    expect(validateWatchlist(['a', 'a', 3, ''])).toEqual(['a']);
    expect(validateNotificationLog({ a: 5, b: 'x' })).toEqual({ a: 5 });
    const alerts = validateMarketAlerts([
      { id: '1', itemId: 'phoenix:SOL', title: 'SOL', metric: 'strength', threshold: 80, createdAt: 1 },
      { id: '1', itemId: 'phoenix:SOL', title: 'dup', metric: 'strength', threshold: 80, createdAt: 1 },
      { id: '2', itemId: 'x', title: 'bad', metric: 'nope', threshold: 1, createdAt: 1 },
      'junk',
    ]);
    expect(alerts).toHaveLength(1);
  });

  it('validates baselines, cached items, spot, and extra caches', () => {
    const now = 10_000_000;
    const baselines = validateBaselineMap({
      'phoenix:SOL': {
        id: 'phoenix:SOL', source: 'phoenix', marketId: 'SOL', marketType: 'perp',
        capturedAt: now - 1000, primaryValue: 100, secondaryValue: 1,
      },
      bad: { id: 'other', capturedAt: now, primaryValue: 'x' },
    }, now, 60_000);
    expect(Object.keys(baselines)).toEqual(['phoenix:SOL']);

    expect(validateCachedSourcePayload({ capturedAt: 1, items: [item(), { id: 3 }] })?.items)
      .toHaveLength(1);
    expect(validateCachedSourcePayload({ capturedAt: 'x', items: [] })).toBeNull();

    const spot = validateSpotCache({
      at: 5,
      spots: [
        { symbol: 'SOL', pairLabel: 'SOL/USDC', priceUsd: 60, liquidityUsd: 1, volume24hUsd: 2, priceChange24hPct: null, url: 'https://example.com' },
        { symbol: 'BAD', priceUsd: -1 },
      ],
    });
    expect(spot?.spots).toHaveLength(1);

    expect(validateExtraCache({
      raydium: { at: 5, items: [{ address: 'abc' }, 42, { nope: true }] },
      broken: { at: 'x', items: [] },
    })).toEqual({ raydium: { at: 5, items: [{ address: 'abc' }] } });
  });
});

describe('expiry time formatting', () => {
  it('shows local time and explicit UTC', () => {
    const text = formatLocalAndUtcTime(Date.parse('2026-12-07T05:00:00Z'));
    expect(text).toContain('UTC');
    expect(text).toContain('05:00');
    expect(formatLocalAndUtcTime(null)).toBe('—');
  });
});
