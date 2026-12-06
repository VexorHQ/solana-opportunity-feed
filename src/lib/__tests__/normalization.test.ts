import { describe, expect, it } from 'vitest';
import { normalizeJupiterEvent } from '../jupiterApi';
import {
  buildPhoenixOpportunityItem,
  normalizePerpAssetTag,
  resolvePhoenixAssetClass,
  selectPhoenixSymbolsToStream,
} from '../phoenixApi';

describe('Phoenix API normalization & validation', () => {
  it('filters halted markets and keeps active crypto & priority equities', () => {
    const selected = selectPhoenixSymbolsToStream([
      { symbol: 'BTC', marketStatus: 'active', metadata: { assetClass: 'crypto' } },
      { symbol: 'HALTED', marketStatus: 'paused', metadata: { assetClass: 'crypto' } },
      { symbol: 'NVDA', marketStatus: 'active', metadata: { assetClass: 'equities' } },
      { symbol: 'COPPER', marketStatus: 'active', metadata: { assetClass: 'commodities' }, openInterest: { ui: '152.7' } },
    ]);
    expect(selected.has('BTC')).toBe(true);
    expect(selected.has('NVDA')).toBe(true);
    expect(selected.has('COPPER')).toBe(true);
    expect(selected.has('HALTED')).toBe(false);
  });

  it('normalizes k-prefixed meme tickers and rejects NaN / non-positive prices', () => {
    expect(normalizePerpAssetTag('kBONK')).toBe('BONK');
    expect(normalizePerpAssetTag('SOL')).toBe('SOL');

    const invalid = buildPhoenixOpportunityItem(
      {
        channel: 'market',
        symbol: 'BTC',
        dayNtlVlm: 100_000,
        prevDayPx: 42_000,
        markPx: -1,
        midPx: 42_000,
        funding: 0.0012,
        openInterest: 100,
        oraclePx: 42_000,
      },
      { symbol: 'BTC', marketStatus: 'active', metadata: { name: 'Bitcoin', assetClass: 'crypto' } },
      478_192_000,
      {},
      Date.now(),
    );
    expect(invalid).toBeNull();
  });

  it('builds valid Phoenix deep-link and calculates OI USD accurately', () => {
    const item = buildPhoenixOpportunityItem(
      {
        channel: 'market',
        symbol: 'BTC',
        dayNtlVlm: 13_000_000,
        prevDayPx: 42_000,
        markPx: 46_000,
        midPx: 46_000,
        funding: 0.00125,
        openInterest: 150,
        oraclePx: 45_950,
      },
      {
        symbol: 'BTC',
        marketStatus: 'active',
        metadata: { name: 'Bitcoin', assetClass: 'crypto' },
        openInterestCap: { ui: '735' },
        leverageTiers: [{ maxLeverage: 40 }],
      },
      478_192_000,
      {},
      1_796_562_000_000,
    );
    expect(item).not.toBeNull();
    expect(item?.deepLink).toBe('https://www.phoenix.trade/BTC');
    expect(item?.perp?.openInterestUsd).toBe(6_900_000);
    expect(item?.perp?.maxLeverage).toBe(40);
  });
});

describe('Phoenix FX asset class', () => {
  it('classifies known FX pairs as FX even when metadata says crypto or is missing', () => {
    for (const symbol of ['EURUSD', 'GBPUSD', 'USDJPY']) {
      expect(resolvePhoenixAssetClass(symbol, 'crypto')).toBe('fx');
      expect(resolvePhoenixAssetClass(symbol, undefined)).toBe('fx');
    }
    expect(resolvePhoenixAssetClass('SOL', 'crypto')).toBe('crypto');
    expect(resolvePhoenixAssetClass('NVDA', 'equities')).toBe('equities');
    const fx = buildPhoenixOpportunityItem(
      {
        channel: 'market', symbol: 'EURUSD', dayNtlVlm: 1000, prevDayPx: 1.1,
        markPx: 1.11, midPx: 1.11, funding: 0.0001, openInterest: 100, oraclePx: 1.11,
      },
      { symbol: 'EURUSD', marketStatus: 'active', metadata: { name: 'Euro / US Dollar', assetClass: 'crypto' } },
      null, {}, Date.now(),
    );
    expect(fx?.perp?.assetClass).toBe('fx');
    expect(fx?.subtitle).toContain('FX');
  });
});

describe('Jupiter API normalization & validation', () => {
  it('converts micro-USD event volumes accurately and builds eventId deep-link', () => {
    const item = normalizeJupiterEvent(
      {
        eventId: 'POLY-89502',
        isActive: true,
        category: 'crypto',
        subcategory: 'btc',
        metadata: {
          slug: 'what-price-will-bitcoin-hit-before-2027',
          title: 'What price will Bitcoin hit in 2026?',
          closeTime: '2027-01-01T05:00:00Z',
        },
        volumeUsd: '112937583000000',
        volume24hr: '5224888000000',
        markets: [
          {
            provider: 'polymarket',
            marketId: 'POLY-1339768',
            status: 'open',
            title: '↓ 40,000',
            pricing: {
              buyYesPriceUsd: 457_000,
              sellYesPriceUsd: 456_000,
              buyNoPriceUsd: 544_000,
              sellNoPriceUsd: 543_000,
              volume: 5_559_879,
            },
          },
        ],
      },
      {},
      1_796_562_000_000,
    );

    expect(item).not.toBeNull();
    expect(item?.assetTag).toBe('BTC');
    expect(item?.deepLink).toBe('https://jup.ag/prediction/POLY-89502');
    expect(item?.prediction?.volume24hUsd).toBeCloseTo(5_224_888, 0);
    expect(item?.prediction?.headlineMarket.yesProbPct).toBeCloseTo(45.65, 2);
    expect(item?.prediction?.headlineMarket.volumeUsd).toBe(5_559_879);
  });

  it('drops inactive or closed-only Jupiter events', () => {
    const dropped = normalizeJupiterEvent(
      {
        eventId: 'POLY-CLOSED',
        isActive: true,
        category: 'crypto',
        metadata: { title: 'Expired event' },
        volumeUsd: '1000000000',
        volume24hr: '500000000',
        markets: [
          {
            marketId: 'M1',
            status: 'closed',
            pricing: { buyYesPriceUsd: 0, sellYesPriceUsd: 0, volume: 1000 },
          },
        ],
      },
      {},
      Date.now(),
    );
    expect(dropped).toBeNull();
  });
});
