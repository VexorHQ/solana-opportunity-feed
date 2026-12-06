import { describe, expect, it } from 'vitest';
import { buildUrlFromState, DEFAULT_URL_STATE, parseUrlState } from '../urlState';

describe('Deep-link URL state serialization & parsing', () => {
  it('parses defaults cleanly from empty search and hash', () => {
    expect(parseUrlState('')).toEqual(DEFAULT_URL_STATE);
  });

  it('parses view (feed/sentiment/methodology), venue, and market from query params', () => {
    expect(parseUrlState('?view=sentiment&venue=perp&market=phoenix%3ASOL')).toEqual({
      ...DEFAULT_URL_STATE,
      view: 'pairs',
      venue: 'perp',
      market: 'phoenix:SOL',
    });

    expect(parseUrlState('?view=methodology&venue=prediction')).toEqual({
      ...DEFAULT_URL_STATE,
      view: 'methodology',
      venue: 'prediction',
    });

    expect(parseUrlState('?view=invalid&venue=bogus&market=')).toEqual(DEFAULT_URL_STATE);
  });

  it('supports hash fallback for static hosting', () => {
    expect(parseUrlState('', '#view=sentiment&venue=paired&market=jupiter:POLY-1')).toEqual({
      ...DEFAULT_URL_STATE,
      view: 'pairs',
      venue: 'paired',
      market: 'jupiter:POLY-1',
    });
  });

  it('parses search, strength, risk, sort, and saved-only filters', () => {
    expect(
      parseUrlState('?q=SOL&strength=strong&risk=Low&sort=volume&saved=1&market=phoenix%3ASOL'),
    ).toEqual({
      ...DEFAULT_URL_STATE,
      market: 'phoenix:SOL',
      query: 'SOL',
      strength: 'strong',
      risk: 'Low',
      sort: 'volume',
      savedOnly: true,
    });

    expect(parseUrlState('?strength=bogus&risk=extreme&sort=random&saved=yes')).toEqual(
      DEFAULT_URL_STATE,
    );
  });

  it('round-trips the full filter state through build + parse', () => {
    const state = {
      ...DEFAULT_URL_STATE,
      venue: 'paired' as const,
      market: 'jupiter:POLY-1479396',
      query: 'Solana',
      strength: 'moderate' as const,
      risk: 'Medium' as const,
      sort: 'recent' as const,
      savedOnly: true,
    };
    const url = buildUrlFromState('https://user.github.io/solana-opportunity-feed/', state);
    const search = url.slice(url.indexOf('?'));
    expect(parseUrlState(search)).toEqual(state);
  });

  it('preserves GitHub Pages subpath and unrelated query params when building URLs', () => {
    const base = 'https://user.github.io/solana-perps-prediction/?utm_source=demo';
    const next = buildUrlFromState(base, {
      ...DEFAULT_URL_STATE,
      view: 'pairs',
      venue: 'perp',
      market: 'phoenix:SOL',
    });

    expect(next).toBe(
      '/solana-perps-prediction/?utm_source=demo&view=sentiment&venue=perp&market=phoenix%3ASOL',
    );

    const reset = buildUrlFromState(`https://user.github.io${next}`, DEFAULT_URL_STATE);

    expect(reset).toBe('/solana-perps-prediction/?utm_source=demo');
  });
});


describe('density and liquidity/volume URL state', () => {
  it('parses compact density and allowed thresholds, rejects others', () => {
    expect(parseUrlState('?density=compact&minLiq=100000&minVol=1000000')).toEqual({
      ...DEFAULT_URL_STATE,
      density: 'compact',
      minLiquidityUsd: 100000,
      minVolumeUsd: 1000000,
    });
    expect(parseUrlState('?density=wide&minLiq=123&minVol=-5')).toEqual(DEFAULT_URL_STATE);
  });
  it('round-trips density and thresholds', () => {
    const state = {
      ...DEFAULT_URL_STATE,
      density: 'compact' as const,
      minLiquidityUsd: 10000,
      minVolumeUsd: 10000000,
    };
    const url = buildUrlFromState('https://user.github.io/solana-opportunity-feed/', state);
    expect(parseUrlState(url.slice(url.indexOf('?')))).toEqual(state);
  });
});

describe('preset filter URL state', () => {
  it('parses funding/expiry preset filters and their sorts', () => {
    expect(parseUrlState('?venue=perp&funding=extreme&sort=funding&q=SOL')).toEqual({
      ...DEFAULT_URL_STATE,
      venue: 'perp',
      query: 'SOL',
      sort: 'funding',
      fundingExtremeOnly: true,
    });
    expect(parseUrlState('?venue=prediction&expiry=soon&sort=expiry')).toEqual({
      ...DEFAULT_URL_STATE,
      venue: 'prediction',
      sort: 'expiry',
      expirySoonOnly: true,
    });
    expect(parseUrlState('?funding=high&expiry=later')).toEqual(DEFAULT_URL_STATE);
  });

  it('round-trips preset filters through build + parse', () => {
    const state = {
      ...DEFAULT_URL_STATE,
      venue: 'perp' as const,
      query: 'BONK',
      sort: 'funding' as const,
      fundingExtremeOnly: true,
    };
    const url = buildUrlFromState('https://user.github.io/solana-opportunity-feed/', state);
    expect(url).toContain('funding=extreme');
    expect(parseUrlState(url.slice(url.indexOf('?')))).toEqual(state);
  });
});
