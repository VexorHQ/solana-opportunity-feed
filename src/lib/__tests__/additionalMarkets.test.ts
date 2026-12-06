import { describe, expect, it } from 'vitest';
import {
  buildAdditionalCsv,
  buildAdditionalMarkets,
  evaluateAdditionalAlerts,
  filterAdditionalMarkets,
} from '../additionalMarkets';
import { validateAdditionalAlerts } from '../storage';

const items = buildAdditionalMarkets({
  velocity: [{
    symbol: 'SOL-PERP', baseAsset: 'SOL', markPrice: 60, oraclePrice: 59.9,
    priceChange24hPct: 2, quoteVolume24hUsd: 10_000,
    openInterestLongBase: 100, openInterestShortBase: 80,
    funding24hFraction: 0.001, url: 'https://app.velocity.exchange/trade/SOL-PERP',
  }],
  raydium: [{ venue: 'Raydium', address: 'pool1', pairLabel: 'WSOL/USDC', tvlUsd: 5_000_000, volume24hUsd: 25_000_000, url: 'https://raydium.io/pool1' }],
  meteoraDlmm: [{ venue: 'Meteora DLMM', address: 'm1', pairLabel: 'SOL-USDC', tvlUsd: 3_000_000, volume24hUsd: 20_000_000, url: 'https://app.meteora.ag/dlmm/m1' }],
  meteoraDamm: [],
  spots: [{ symbol: 'JUP', pairLabel: 'JUP/SOL', priceUsd: 0.2, liquidityUsd: 1_000_000, volume24hUsd: 500_000, priceChange24hPct: -1, url: 'https://dexscreener.com/solana/jup' }],
});

describe('buildAdditionalMarkets', () => {
  it('unifies sources without a main score and derives labeled Velocity OI notional', () => {
    expect(items.map((i) => i.source)).toEqual(['raydium', 'meteora-dlmm', 'dexscreener', 'velocity']);
    const velocity = items.find((i) => i.source === 'velocity')!;
    expect(velocity.liquidityUsd).toBeCloseTo(90 * 60);
    expect(velocity.metrics.some((m) => m.label.includes('derived'))).toBe(true);
    expect(velocity).not.toHaveProperty('score');
  });

  it('filters by query, source, saved, liquidity, and volume', () => {
    expect(filterAdditionalMarkets(items, { query: 'sol' }).map((i) => i.id)).toContain('velocity:SOL-PERP');
    expect(filterAdditionalMarkets(items, { source: 'raydium' })).toHaveLength(1);
    expect(filterAdditionalMarkets(items, {
      savedOnly: true, watchlist: new Set(['dexscreener:JUP']),
    }).map((i) => i.id)).toEqual(['dexscreener:JUP']);
    expect(filterAdditionalMarkets(items, { minLiquidityUsd: 2_000_000 })).toHaveLength(2);
    expect(filterAdditionalMarkets(items, { minVolumeUsd: 21_000_000 })).toHaveLength(1);
  });

  it('exports CSV explicitly marked unscored', () => {
    const csv = buildAdditionalCsv(items);
    expect(csv).toContain('scored');
    expect(csv).toContain('no — additional source, no main opportunity score');
    expect(csv).toContain('velocity:SOL-PERP');
  });

  it('evaluates volume/liquidity alerts and validates stored alerts', () => {
    const alerts = validateAdditionalAlerts([
      { id: 'a1', itemId: 'raydium:pool1', title: 'WSOL/USDC', metric: 'volume24h', thresholdUsd: 1_000_000, createdAt: 1 },
      { id: 'bad', itemId: 'x', title: 'x', metric: 'strength', thresholdUsd: 1, createdAt: 1 },
    ]);
    expect(alerts).toHaveLength(1);
    expect(evaluateAdditionalAlerts(items, alerts)[0].reason).toContain('24h volume');
  });
});
