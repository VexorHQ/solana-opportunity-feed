import { describe, expect, it } from 'vitest';
import {
  buildFeedCsv,
  buildPhoenixHeatmap,
  calculatePositionRisk,
  evaluateAlerts,
  normalizeDexSpot,
} from '../traderTools';
import { OpportunityItem } from '../../types';

function perpItem(symbol: string, fundingAprPct: number, oiUsd: number, basisBps: number, strength = 50): OpportunityItem {
  return {
    id: `phoenix:${symbol}`,
    source: 'phoenix',
    marketType: 'perp',
    assetTag: symbol,
    title: `${symbol}-PERP`,
    subtitle: '',
    deepLink: `https://www.phoenix.trade/${symbol}`,
    capturedAt: 0,
    isStale: false,
    score: {
      direction: 'Neutral', directionPolarity: 'neutral', strength,
      strengthTier: 'Watch', riskScore: 10, risk: 'Low', reasons: ['test, reason'],
      strengthComponents: [], riskComponents: [],
    },
    perp: {
      symbol, name: symbol, assetClass: 'crypto', logoUri: null, markPx: 100, oraclePx: 100,
      midPx: 100, prevDayPx: 100, change24hPct: 0, basisBps, funding1hPct: 0,
      fundingAprPct, fundingExcess1hPct: 0, openInterestBase: 1, openInterestUsd: oiUsd,
      openInterestCapBase: null, oiCapUtilizationPct: null, volume24hUsd: 1000,
      maxLeverage: 20, isAfterHours: false, sessionPriceDeltaPct: 0,
      sessionFundingDeltaBps: 0, slot: null,
    },
  };
}

describe('calculatePositionRisk', () => {
  it('computes notional, size, stop and liquidation for a long', () => {
    const r = calculatePositionRisk({ capitalUsd: 100, leverage: 5, entryPrice: 50, direction: 'long', riskPctOfCapital: 2 });
    expect(r).not.toBeNull();
    expect(r!.notionalUsd).toBe(500);
    expect(r!.positionSizeBase).toBe(10);
    expect(r!.riskUsd).toBe(2);
    expect(r!.stopPrice).toBeCloseTo(49.8);
    expect(r!.liquidationPrice).toBeCloseTo(50 * (1 - (0.2 - 0.005)));
  });
  it('mirrors liquidation above entry for a short and rejects bad input', () => {
    const r = calculatePositionRisk({ capitalUsd: 100, leverage: 10, entryPrice: 50, direction: 'short' });
    expect(r!.liquidationPrice).toBeGreaterThan(50);
    expect(calculatePositionRisk({ capitalUsd: 0, leverage: 5, entryPrice: 50, direction: 'long' })).toBeNull();
    expect(calculatePositionRisk({ capitalUsd: 100, leverage: 0.5, entryPrice: 50, direction: 'long' })).toBeNull();
  });
});

describe('buildPhoenixHeatmap', () => {
  it('ranks funding extremes, OI and basis, counts crowding', () => {
    const items = [perpItem('SOL', 90, 5_000, 3), perpItem('BTC', -40, 50_000, -30), perpItem('ETH', 11, 9_000, 1)];
    const h = buildPhoenixHeatmap(items, 2);
    expect(h.fundingExtremes[0].item.assetTag).toBe('SOL');
    expect(h.largestOpenInterest[0].item.assetTag).toBe('BTC');
    expect(h.largestBasis[0].item.assetTag).toBe('BTC');
    expect(h.totalOpenInterestUsd).toBe(64_000);
    expect(h.longCrowdedCount).toBe(1);
    expect(h.shortCrowdedCount).toBe(1);
  });
});

describe('evaluateAlerts', () => {
  it('triggers on strength and funding thresholds only when enabled', () => {
    const items = [perpItem('SOL', 90, 1, 0, 85), perpItem('ETH', 11, 1, 0, 10)];
    const alerts = evaluateAlerts(items, { minStrength: 80, minAbsFundingAprPct: 60, minYesProbPct: 0 });
    expect(alerts).toHaveLength(2);
    expect(evaluateAlerts(items, { minStrength: 0, minAbsFundingAprPct: 0, minYesProbPct: 0 })).toHaveLength(0);
  });
});

describe('buildFeedCsv', () => {
  it('escapes commas and includes header plus rows', () => {
    const csv = buildFeedCsv([perpItem('SOL', 90, 5000, 3)]);
    const lines = csv.split('\n');
    expect(lines[0]).toContain('funding_apr_pct');
    expect(lines[1]).toContain('"test, reason"');
    expect(lines[1]).toContain('phoenix:SOL');
  });
});

describe('normalizeDexSpot', () => {
  it('picks deepest Solana pair and rejects empty payloads', () => {
    const payload = [
      { chainId: 'solana', url: 'https://dexscreener.com/solana/a', baseToken: { symbol: 'SOL' }, quoteToken: { symbol: 'USDC' }, priceUsd: '60.9', volume: { h24: 100 }, priceChange: { h24: 2.5 }, liquidity: { usd: 1000 } },
      { chainId: 'solana', url: 'https://dexscreener.com/solana/b', baseToken: { symbol: 'SOL' }, quoteToken: { symbol: 'USDT' }, priceUsd: '61.0', volume: { h24: 200 }, priceChange: { h24: 2.6 }, liquidity: { usd: 5000 } },
      { chainId: 'base', url: 'x', baseToken: { symbol: 'SOL' }, quoteToken: { symbol: 'USDC' }, priceUsd: '1', liquidity: { usd: 99999 } },
    ];
    const spot = normalizeDexSpot(payload, 'SOL');
    expect(spot?.pairLabel).toBe('SOL/USDT');
    expect(spot?.liquidityUsd).toBe(5000);
    expect(normalizeDexSpot([], 'SOL')).toBeNull();
    expect(normalizeDexSpot(null, 'SOL')).toBeNull();
  });
});
