import { describe, expect, it } from 'vitest';
import { PerpMetrics, PredictionMetrics } from '../../types';
import {
  buildSentimentPairs,
  PHOENIX_NEUTRAL_FUNDING_1H_PCT,
  scorePerpMarket,
  scorePredictionMarket,
} from '../scoring';

function makePerp(overrides: Partial<PerpMetrics> = {}): PerpMetrics {
  return {
    symbol: 'SOL',
    name: 'Solana',
    assetClass: 'crypto',
    logoUri: null,
    markPx: 62.0,
    oraclePx: 61.95,
    midPx: 62.0,
    prevDayPx: 55.0,
    change24hPct: 12.73,
    basisBps: 8.07,
    funding1hPct: 0.00127,
    fundingAprPct: 0.00127 * 24 * 365,
    fundingExcess1hPct: 0.00127 - PHOENIX_NEUTRAL_FUNDING_1H_PCT,
    openInterestBase: 28_000,
    openInterestUsd: 1_736_000,
    openInterestCapBase: 100_000,
    oiCapUtilizationPct: 28,
    volume24hUsd: 7_000_000,
    maxLeverage: 20,
    isAfterHours: false,
    sessionPriceDeltaPct: 0.5,
    sessionFundingDeltaBps: 0.01,
    slot: 478_192_000,
    ...overrides,
  };
}

function makePred(overrides: Partial<PredictionMetrics> = {}): PredictionMetrics {
  return {
    eventId: 'POLY-89525',
    slug: 'what-price-will-solana-hit-in-2026',
    title: 'What price will Solana hit in 2026?',
    category: 'crypto',
    subcategory: 'sol',
    imageUrl: null,
    provider: 'polymarket',
    volume24hUsd: 250_000,
    totalVolumeUsd: 1_000_000,
    freshFlowPct: 25,
    closeTimeIso: '2027-01-01T00:00:00Z',
    headlineMarket: {
      marketId: 'POLY-1',
      title: '↑ 80',
      status: 'open',
      provider: 'polymarket',
      buyYesUsd: 0.68,
      sellYesUsd: 0.67,
      buyNoUsd: 0.33,
      sellNoUsd: 0.32,
      yesProbPct: 67.5,
      spreadPp: 1.0,
      volumeUsd: 400_000,
      closeTimeSec: 1800000000,
      rulesPrimary: 'Resolves Yes if SOL trades at or above $80.',
    },
    subMarkets: [],
    sessionProbDeltaPp: 1.5,
    ...overrides,
  };
}

describe('Deterministic Perps Scoring', () => {
  it('computes bounded strength, components, and bullish direction for high-volume rally', () => {
    const score = scorePerpMarket(makePerp());
    expect(score.direction).toBe('Bullish');
    expect(score.strength).toBeGreaterThanOrEqual(45);
    expect(score.strength).toBeLessThanOrEqual(100);
    expect(score.risk).toBe('Low');
    expect(score.reasons.length).toBeGreaterThan(0);

    const sumStrength = score.strengthComponents.reduce((acc, c) => acc + c.points, 0);
    expect(Math.abs(Math.round(sumStrength) - score.strength)).toBeLessThanOrEqual(1);
  });

  it('flags Crowded Long when funding excess and 24h rally are steep', () => {
    const score = scorePerpMarket(
      makePerp({
        funding1hPct: 0.005,
        fundingAprPct: 0.005 * 24 * 365,
        fundingExcess1hPct: 0.005 - PHOENIX_NEUTRAL_FUNDING_1H_PCT,
        change24hPct: 9.5,
      }),
    );
    expect(score.direction).toBe('Crowded Long');
    expect(score.directionPolarity).toBe('warning');
  });

  it('flags Short Squeeze Setup when spot rallies while funding stays deeply negative', () => {
    const score = scorePerpMarket(
      makePerp({
        funding1hPct: -0.004,
        fundingAprPct: -0.004 * 24 * 365,
        fundingExcess1hPct: -0.004 - PHOENIX_NEUTRAL_FUNDING_1H_PCT,
        change24hPct: 6.2,
      }),
    );
    expect(score.direction).toBe('Short Squeeze Setup');
  });

  it('assigns High risk for thin liquidity and after-hours dislocation', () => {
    const score = scorePerpMarket(
      makePerp({
        symbol: 'COPPER',
        assetClass: 'commodities',
        volume24hUsd: 8_000,
        openInterestUsd: 12_000,
        basisBps: 28,
        isAfterHours: true,
        funding1hPct: 0.008,
        fundingExcess1hPct: 0.00675,
      }),
    );
    expect(score.risk).toBe('High');
    expect(score.riskScore).toBeGreaterThanOrEqual(60);
  });
});

describe('Deterministic Prediction Scoring', () => {
  it('scores Yes Favored with low risk when spread is tight and 24h flow is deep', () => {
    const score = scorePredictionMarket(makePred());
    expect(score.direction).toBe('Yes Favored');
    expect(score.strength).toBeGreaterThanOrEqual(65);
    expect(score.risk).toBe('Low');
  });

  it('dampens conviction points at extreme >=96% tail odds and flags spread risk when wide', () => {
    const extreme = scorePredictionMarket(
      makePred({
        volume24hUsd: 3_000,
        freshFlowPct: 2,
        headlineMarket: {
          ...makePred().headlineMarket,
          yesProbPct: 98.5,
          spreadPp: 7.5,
        },
      }),
    );
    expect(extreme.risk).toBe('High');
    expect(extreme.riskScore).toBeGreaterThanOrEqual(60);
    const skewComp = extreme.strengthComponents.find((c) => c.id === 'odds_skew');
    expect(skewComp?.points).toBeLessThanOrEqual(7.5);
  });
});

describe('Cross-Venue Sentiment Pairing', () => {
  it('pairs Phoenix SOL perp with Jupiter SOL prediction and detects alignment', () => {
    const perp = makePerp();
    const pred = makePred();
    const items = [
      {
        id: 'phoenix:SOL',
        source: 'phoenix' as const,
        marketType: 'perp' as const,
        assetTag: 'SOL',
        title: 'SOL-PERP',
        subtitle: 'Solana · CRYPTO',
        deepLink: 'https://www.phoenix.trade/SOL',
        capturedAt: Date.now(),
        isStale: false,
        score: scorePerpMarket(perp),
        perp,
      },
      {
        id: 'jupiter:POLY-89525',
        source: 'jupiter' as const,
        marketType: 'prediction' as const,
        assetTag: 'SOL',
        title: pred.title,
        subtitle: 'CRYPTO · polymarket',
        deepLink: 'https://jup.ag/prediction/POLY-89525',
        capturedAt: Date.now(),
        isStale: false,
        score: scorePredictionMarket(pred),
        prediction: pred,
      },
    ];

    const pairs = buildSentimentPairs(items);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].asset).toBe('SOL');
    expect(pairs[0].alignment).toBe('Aligned Bullish');
  });
});
