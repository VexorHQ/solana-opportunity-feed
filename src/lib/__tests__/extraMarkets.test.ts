import { describe, expect, it } from 'vitest';
import {
  normalizeMeteoraPools,
  normalizeRaydiumPools,
  normalizeVelocityPerps,
} from '../extraMarkets';

describe('normalizeVelocityPerps', () => {
  it('keeps active perps, parses string numbers, sorts by quote volume', () => {
    const out = normalizeVelocityPerps({
      success: true,
      markets: [
        { symbol: 'SOL', marketType: 'spot', status: 'active', markPrice: '61' },
        {
          symbol: 'SOL-PERP', marketType: 'perp', status: 'active', baseAsset: 'SOL',
          markPrice: '61.2595', oraclePrice: '61.222795', quoteVolume: '9618.11',
          openInterest: { long: '591.26', short: '-556.27' },
          fundingRate24h: '0.001152', priceChange24hPercent: '9.07',
        },
        {
          symbol: 'BTC-PERP', marketType: 'perp', status: 'active', baseAsset: 'BTC',
          markPrice: '46372.15', oraclePrice: '46345.39', quoteVolume: '4674.22',
          openInterest: { long: '0.0259', short: '-0.4418' }, fundingRate24h: '-0.0028',
        },
      ],
    });
    expect(out.map((v) => v.symbol)).toEqual(['SOL-PERP', 'BTC-PERP']);
    expect(out[0].openInterestShortBase).toBeCloseTo(556.27);
    expect(out[0].funding24hFraction).toBeCloseTo(0.001152);
  });

  it('returns empty on malformed payload', () => {
    expect(normalizeVelocityPerps(null)).toEqual([]);
    expect(normalizeVelocityPerps({ markets: 'nope' })).toEqual([]);
  });
});

describe('normalizeRaydiumPools', () => {
  it('maps pools and sorts by 24h volume', () => {
    const out = normalizeRaydiumPools({
      success: true,
      data: {
        data: [
          { id: 'pool1', mintA: { symbol: 'WSOL' }, mintB: { symbol: 'USDC' }, tvl: 4912887, day: { volume: 25645020 } },
          { id: 'pool2', mintA: { symbol: 'WSOL' }, mintB: { symbol: 'RAY' }, tvl: 1157270, day: { volume: 5382842 } },
          { id: 'bad', mintA: {}, mintB: {}, tvl: null, day: {} },
        ],
      },
    });
    expect(out).toHaveLength(2);
    expect(out[0].pairLabel).toBe('WSOL/USDC');
    expect(out[0].url).toContain('pool1');
  });
});

describe('normalizeMeteoraPools', () => {
  it('maps DLMM pools, drops blacklisted, sorts by volume', () => {
    const out = normalizeMeteoraPools(
      {
        data: [
          { address: 'a1', name: 'SOL-USDC', tvl: 3490830, volume: { '24h': 25478342 } },
          { address: 'a2', name: 'cbBTC-USDC', tvl: 100, volume: { '24h': 26902055 } },
          { address: 'a3', name: 'BAD-SOL', tvl: 10, volume: { '24h': 999 }, is_blacklisted: true },
        ],
      },
      'Meteora DLMM',
    );
    expect(out.map((p) => p.pairLabel)).toEqual(['cbBTC-USDC', 'SOL-USDC']);
    expect(out[0].url).toContain('app.meteora.ag/dlmm/a2');
  });

  it('uses DAMM v2 deep link', () => {
    const out = normalizeMeteoraPools(
      { data: [{ address: 'd1', name: 'MET-USDC', tvl: 2019679, volume: { '24h': 714071 } }] },
      'Meteora DAMM v2',
    );
    expect(out[0].url).toContain('meteora.ag/dammv2/d1');
  });
});
