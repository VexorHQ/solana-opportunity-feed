import { describe, expect, it } from 'vitest';
import {
  activeFilterPresets,
  applyFilterPreset,
  DEFAULT_FEED_FILTER_STATE,
  FeedFilterState,
  hasActiveFeedFilters,
  isExpirySoon,
  isExtremeFunding,
  isQuickAssetActive,
  toggleQuickAssetQuery,
} from '../filterPresets';
import { OpportunityItem } from '../../types';

function perpItem(fundingAprPct: number): OpportunityItem {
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
      direction: 'Neutral',
      directionPolarity: 'neutral',
      strength: 50,
      strengthTier: 'Watch',
      riskScore: 10,
      risk: 'Low',
      reasons: ['test'],
      strengthComponents: [],
      riskComponents: [],
    },
    perp: {
      symbol: 'SOL',
      name: 'Solana',
      assetClass: 'crypto',
      logoUri: null,
      markPx: 100,
      oraclePx: 100,
      midPx: 100,
      prevDayPx: 100,
      change24hPct: 0,
      basisBps: 0,
      funding1hPct: 0,
      fundingAprPct,
      fundingExcess1hPct: 0,
      openInterestBase: 1,
      openInterestUsd: 100_000,
      openInterestCapBase: null,
      oiCapUtilizationPct: null,
      volume24hUsd: 100_000,
      maxLeverage: 20,
      isAfterHours: false,
      sessionPriceDeltaPct: 0,
      sessionFundingDeltaBps: 0,
      slot: null,
    },
  };
}

function predictionItem(closeTimeIso: string | null): OpportunityItem {
  return {
    id: 'jupiter:POLY-1',
    source: 'jupiter',
    marketType: 'prediction',
    assetTag: 'SOL',
    title: 'Solana event',
    subtitle: '',
    deepLink: 'https://jup.ag/prediction/POLY-1',
    capturedAt: 0,
    isStale: false,
    score: {
      direction: 'Contested',
      directionPolarity: 'neutral',
      strength: 50,
      strengthTier: 'Watch',
      riskScore: 10,
      risk: 'Low',
      reasons: ['test'],
      strengthComponents: [],
      riskComponents: [],
    },
    prediction: {
      eventId: 'POLY-1',
      slug: 'solana-event',
      title: 'Solana event',
      category: 'crypto',
      subcategory: '',
      imageUrl: null,
      provider: 'test',
      volume24hUsd: 100_000,
      totalVolumeUsd: 500_000,
      freshFlowPct: 0,
      closeTimeIso,
      headlineMarket: {
        marketId: 'm1',
        title: 'Yes?',
        status: 'active',
        provider: 'test',
        buyYesUsd: 0.6,
        sellYesUsd: 0.59,
        buyNoUsd: 0.41,
        sellNoUsd: 0.4,
        yesProbPct: 60,
        spreadPp: 1,
        volumeUsd: 500_000,
        closeTimeSec: null,
        rulesPrimary: '',
      },
      subMarkets: [],
      sessionProbDeltaPp: 0,
    },
  };
}

describe('applyFilterPreset', () => {
  it('Semua resets every filter including asset search', () => {
    const dirty: FeedFilterState = {
      ...DEFAULT_FEED_FILTER_STATE,
      venue: 'perp',
      strength: 'strong',
      query: 'SOL',
      fundingExtremeOnly: true,
      sort: 'funding',
    };
    expect(applyFilterPreset(dirty, 'all')).toEqual(DEFAULT_FEED_FILTER_STATE);
    expect(activeFilterPresets(DEFAULT_FEED_FILTER_STATE)).toEqual(['all']);
    expect(hasActiveFeedFilters(DEFAULT_FEED_FILTER_STATE)).toBe(false);
  });

  it('presets set real filters and sort while preserving the asset chip query', () => {
    const withSol = { ...DEFAULT_FEED_FILTER_STATE, query: 'SOL' };

    expect(applyFilterPreset(withSol, 'strong')).toMatchObject({
      query: 'SOL',
      strength: 'strong',
      sort: 'strength',
    });
    expect(applyFilterPreset(withSol, 'low-risk')).toMatchObject({
      query: 'SOL',
      risk: 'Low',
      sort: 'risk',
    });
    expect(applyFilterPreset(withSol, 'liquid')).toMatchObject({
      query: 'SOL',
      minLiquidityUsd: 100_000,
      minVolumeUsd: 100_000,
      sort: 'volume',
    });
    expect(applyFilterPreset(withSol, 'funding-extreme')).toMatchObject({
      query: 'SOL',
      venue: 'perp',
      fundingExtremeOnly: true,
      expirySoonOnly: false,
      sort: 'funding',
    });
    expect(applyFilterPreset(withSol, 'expiry-soon')).toMatchObject({
      query: 'SOL',
      venue: 'prediction',
      expirySoonOnly: true,
      fundingExtremeOnly: false,
      sort: 'expiry',
    });
    expect(applyFilterPreset(withSol, 'watchlist')).toMatchObject({
      query: 'SOL',
      savedOnly: true,
    });
  });

  it('replacing one preset clears the previous preset dimensions', () => {
    const funding = applyFilterPreset(DEFAULT_FEED_FILTER_STATE, 'funding-extreme');
    const expiry = applyFilterPreset(funding, 'expiry-soon');
    expect(expiry.fundingExtremeOnly).toBe(false);
    expect(expiry.expirySoonOnly).toBe(true);
    expect(activeFilterPresets(expiry)).toEqual(['expiry-soon']);
  });

  it('clicking an active preset toggles it off', () => {
    const strong = applyFilterPreset(DEFAULT_FEED_FILTER_STATE, 'strong');
    expect(activeFilterPresets(strong)).toEqual(['strong']);
    expect(applyFilterPreset(strong, 'strong')).toEqual(DEFAULT_FEED_FILTER_STATE);

    const liquid = applyFilterPreset(DEFAULT_FEED_FILTER_STATE, 'liquid');
    const off = applyFilterPreset(liquid, 'liquid');
    expect(off.minLiquidityUsd).toBe(0);
    expect(off.minVolumeUsd).toBe(0);
    expect(off.sort).toBe('strength');
  });

  it('manual combinations can show more than one active preset', () => {
    const combined: FeedFilterState = {
      ...DEFAULT_FEED_FILTER_STATE,
      strength: 'strong',
      risk: 'Low',
      savedOnly: true,
    };
    expect(activeFilterPresets(combined)).toEqual(['strong', 'low-risk', 'watchlist']);
    expect(hasActiveFeedFilters(combined)).toBe(true);
  });
});

describe('funding and expiry preset predicates', () => {
  it('funding extreme is at least 30 APR points from the 10.95 baseline', () => {
    expect(isExtremeFunding(perpItem(40.95))).toBe(true);
    expect(isExtremeFunding(perpItem(-19.05))).toBe(true);
    expect(isExtremeFunding(perpItem(40.94))).toBe(false);
    expect(isExtremeFunding(perpItem(10.95))).toBe(false);
    expect(isExtremeFunding(predictionItem(null))).toBe(false);
  });

  it('expiry soon only matches future Jupiter close times within 7 days', () => {
    const now = Date.parse('2026-12-06T00:00:00Z');
    expect(isExpirySoon(predictionItem('2026-12-13T00:00:00Z'), now)).toBe(true);
    expect(isExpirySoon(predictionItem('2026-12-13T00:00:01Z'), now)).toBe(false);
    expect(isExpirySoon(predictionItem('2026-12-05T00:00:00Z'), now)).toBe(false);
    expect(isExpirySoon(predictionItem(null), now)).toBe(false);
    expect(isExpirySoon(perpItem(90), now)).toBe(false);
  });
});

describe('quick asset chips', () => {
  it('toggles the exact asset query on and off', () => {
    expect(toggleQuickAssetQuery('', 'SOL')).toBe('SOL');
    expect(toggleQuickAssetQuery('SOL', 'SOL')).toBe('');
    expect(toggleQuickAssetQuery('sol', 'SOL')).toBe('');
    expect(toggleQuickAssetQuery('SOL', 'BONK')).toBe('BONK');
    expect(isQuickAssetActive('SOL', 'SOL')).toBe(true);
    expect(isQuickAssetActive('SOL Fed', 'SOL')).toBe(false);
  });
});
