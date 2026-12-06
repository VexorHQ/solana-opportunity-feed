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
