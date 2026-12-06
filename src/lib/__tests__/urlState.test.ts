import { describe, expect, it } from 'vitest';
import { buildUrlFromState, parseUrlState } from '../urlState';

describe('Deep-link URL state serialization & parsing', () => {
  it('parses defaults cleanly from empty search and hash', () => {
    expect(parseUrlState('')).toEqual({
      view: 'feed',
      venue: 'all',
      market: null,
    });
  });

  it('parses view (feed/sentiment/methodology), venue, and market from query params', () => {
    expect(parseUrlState('?view=sentiment&venue=perp&market=phoenix%3ASOL')).toEqual({
      view: 'pairs',
      venue: 'perp',
      market: 'phoenix:SOL',
    });

    expect(parseUrlState('?view=methodology&venue=prediction')).toEqual({
      view: 'methodology',
      venue: 'prediction',
      market: null,
    });

    expect(parseUrlState('?view=invalid&venue=bogus&market=')).toEqual({
      view: 'feed',
      venue: 'all',
      market: null,
    });
  });

  it('supports hash fallback for static hosting', () => {
    expect(parseUrlState('', '#view=sentiment&venue=paired&market=jupiter:POLY-1')).toEqual({
      view: 'pairs',
      venue: 'paired',
      market: 'jupiter:POLY-1',
    });
  });

  it('preserves GitHub Pages subpath and unrelated query params when building URLs', () => {
    const base = 'https://user.github.io/solana-perps-prediction/?utm_source=demo';
    const next = buildUrlFromState(base, {
      view: 'pairs',
      venue: 'perp',
      market: 'phoenix:SOL',
    });

    expect(next).toBe(
      '/solana-perps-prediction/?utm_source=demo&view=sentiment&venue=perp&market=phoenix%3ASOL',
    );

    const reset = buildUrlFromState(`https://user.github.io${next}`, {
      view: 'feed',
      venue: 'all',
      market: null,
    });

    expect(reset).toBe('/solana-perps-prediction/?utm_source=demo');
  });
});
