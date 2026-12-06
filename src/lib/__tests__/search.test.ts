import { describe, expect, it } from 'vitest';
import { OpportunityItem } from '../../types';
import { matchesSearchQuery, tokenizeSearchText } from '../search';

function makeItem(overrides: Partial<OpportunityItem> = {}): OpportunityItem {
  return {
    id: 'jupiter:TEST-1',
    source: 'jupiter',
    marketType: 'prediction',
    assetTag: 'MACRO',
    title: 'Test Market',
    subtitle: 'ECONOMICS · polymarket',
    deepLink: 'https://jup.ag/prediction/TEST-1',
    capturedAt: 1_796_562_000_000,
    isStale: false,
    score: {
      direction: 'Yes Favored',
      directionPolarity: 'positive',
      strength: 55,
      strengthTier: 'Moderate',
      riskScore: 30,
      risk: 'Low',
      reasons: ['Test reason'],
      strengthComponents: [],
      riskComponents: [],
    },
    ...overrides,
  };
}

describe('Token-aware search', () => {
  it('tokenizes text on punctuation and whitespace boundaries', () => {
    expect(tokenizeSearchText('SOL-PERP · $SOL / Solana')).toEqual(['sol', 'perp', 'sol', 'solana']);
    expect(tokenizeSearchText("Will Solana's price rise?")).toEqual([
      'will',
      'solana',
      's',
      'price',
      'rise',
    ]);
  });

  it('matches SOL symbol and Solana word without matching solved or solve', () => {
    const solPerp = makeItem({
      id: 'phoenix:SOL',
      source: 'phoenix',
      marketType: 'perp',
      assetTag: 'SOL',
      title: 'SOL-PERP',
      subtitle: 'Solana · CRYPTO',
    });

    const solanaPrediction = makeItem({
      id: 'jupiter:POLY-SOL',
      assetTag: 'CRYPTO',
      title: 'Will Solana reach a new all-time high in 2026?',
      subtitle: 'CRYPTO · polymarket',
    });

    const solvedPrediction = makeItem({
      id: 'jupiter:POLY-SOLVED',
      assetTag: 'POLITICS',
      title: 'Will the border dispute be solved before Q4?',
      subtitle: 'POLITICS · polymarket',
    });

    const solvePrediction = makeItem({
      id: 'jupiter:POLY-SOLVE',
      assetTag: 'TECH',
      title: 'Can AI solve protein folding benchmarks this year?',
      subtitle: 'TECH · polymarket',
    });

    const resolvePrediction = makeItem({
      id: 'jupiter:POLY-RESOLVE',
      assetTag: 'MACRO',
      title: 'Will Congress resolve the funding impasse?',
      subtitle: 'ECONOMICS · polymarket',
    });

    expect(matchesSearchQuery(solPerp, 'SOL')).toBe(true);
    expect(matchesSearchQuery(solPerp, 'sol')).toBe(true);
    expect(matchesSearchQuery(solanaPrediction, 'SOL')).toBe(true);
    expect(matchesSearchQuery(solanaPrediction, 'Solana')).toBe(true);
    expect(matchesSearchQuery(solPerp, 'Solana')).toBe(true);

    expect(matchesSearchQuery(solvedPrediction, 'SOL')).toBe(false);
    expect(matchesSearchQuery(solvePrediction, 'SOL')).toBe(false);
    expect(matchesSearchQuery(resolvePrediction, 'SOL')).toBe(false);
  });

  it('supports multi-token AND matching and normalized asset tags like kBONK', () => {
    const bonkPerp = makeItem({
      id: 'phoenix:kBONK',
      source: 'phoenix',
      marketType: 'perp',
      assetTag: 'BONK',
      title: 'kBONK-PERP',
      subtitle: 'Bonk · CRYPTO',
    });

    const fedPred = makeItem({
      id: 'jupiter:POLY-FED',
      assetTag: 'MACRO',
      title: 'Will the FOMC cut rates in June?',
      subtitle: 'ECONOMICS · polymarket',
    });

    expect(matchesSearchQuery(bonkPerp, 'BONK')).toBe(true);
    expect(matchesSearchQuery(bonkPerp, 'kBONK')).toBe(true);
    expect(matchesSearchQuery(bonkPerp, 'BONK perp')).toBe(true);
    expect(matchesSearchQuery(bonkPerp, 'BONK prediction')).toBe(false);

    expect(matchesSearchQuery(fedPred, 'Fed')).toBe(true);
    expect(matchesSearchQuery(fedPred, 'FOMC cut')).toBe(true);
    expect(matchesSearchQuery(fedPred, '')).toBe(true);
    expect(matchesSearchQuery(fedPred, '   ')).toBe(true);
  });
});
