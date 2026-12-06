import { describe, expect, it } from 'vitest';
import {
  appendSessionPoint,
  buildFeedCsv,
  buildPhoenixHeatmap,
  buildPredictionCalendar,
  buildSelectedRiskSummary,
  calculatePositionRisk,
  evaluateAlerts,
  formatCountdown,
  normalizeDexSpot,
  passesLiquidityVolume,
  sessionChangePct,
  sessionDeltaForItem,
  sparklinePoints,
  summarizeWatchlist,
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

describe('evaluateAlerts extreme probability label', () => {
  it('labels the low tail honestly and ignores non-extreme thresholds', () => {
    const low = predictionItem('LOW', null, 5.7);
    const alerts = evaluateAlerts([low], { minStrength: 0, minAbsFundingAprPct: 0, minYesProbPct: 90 });
    expect(alerts).toHaveLength(1);
    expect(alerts[0].reason).toContain('≤ 10% or ≥ 90%');
    const high = predictionItem('HIGH', null, 95);
    expect(
      evaluateAlerts([high], { minStrength: 0, minAbsFundingAprPct: 0, minYesProbPct: 90 })[0].reason,
    ).toContain('≤ 10% or ≥ 90%');
    // Threshold at/below 50 would match everything; treated as disabled.
    expect(
      evaluateAlerts([low], { minStrength: 0, minAbsFundingAprPct: 0, minYesProbPct: 40 }),
    ).toHaveLength(0);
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


function predictionItem(eventId: string, closeTimeIso: string | null, yesProbPct = 60, volume24hUsd = 5000, totalVolumeUsd = 50000, strength = 50): OpportunityItem {
  return {
    id: `jupiter:${eventId}`,
    source: 'jupiter',
    marketType: 'prediction',
    assetTag: 'BTC',
    title: `Event ${eventId}`,
    subtitle: '',
    deepLink: `https://jup.ag/prediction/${eventId}`,
    capturedAt: 0,
    isStale: false,
    score: {
      direction: 'Yes Favored', directionPolarity: 'positive', strength,
      strengthTier: 'Watch', riskScore: 10, risk: 'Low', reasons: ['test'],
      strengthComponents: [], riskComponents: [],
    },
    prediction: {
      eventId, slug: eventId, title: `Event ${eventId}`, category: 'crypto', subcategory: 'BTC',
      imageUrl: null, provider: 'polymarket', volume24hUsd, totalVolumeUsd,
      freshFlowPct: 10, closeTimeIso,
      headlineMarket: {
        marketId: `${eventId}-m`, title: 'Outcome', status: 'open', provider: 'polymarket',
        buyYesUsd: yesProbPct / 100, sellYesUsd: yesProbPct / 100 - 0.01,
        buyNoUsd: 0.4, sellNoUsd: 0.39, yesProbPct, spreadPp: 1,
        volumeUsd: totalVolumeUsd, closeTimeSec: null, rulesPrimary: '',
      },
      subMarkets: [], sessionProbDeltaPp: 2,
    },
  };
}

describe('session trend sparklines', () => {
  it('throttles, caps, and computes session change', () => {
    let series = appendSessionPoint(undefined, { t: 0, primary: 100, secondary: 10 });
    const same = appendSessionPoint(series, { t: 1000, primary: 101, secondary: 10 });
    expect(same).toBe(series);
    series = appendSessionPoint(series, { t: 6000, primary: 110, secondary: 12 });
    expect(series).toHaveLength(2);
    expect(sessionChangePct(series)).toBeCloseTo(10);
    for (let i = 0; i < 100; i++) {
      series = appendSessionPoint(series, { t: 12000 + i * 6000, primary: 110 + i, secondary: 12 }, 60);
    }
    expect(series).toHaveLength(60);
    expect(sessionChangePct(undefined)).toBeNull();
  });
  it('scales sparkline points into the box', () => {
    expect(sparklinePoints([])).toBe('');
    expect(sparklinePoints([5])).toContain(',');
    const pts = sparklinePoints([0, 10], 72, 22).split(' ');
    expect(pts).toHaveLength(2);
    expect(pts[0].endsWith(',20.0')).toBe(true);
    expect(pts[1].endsWith(',2.0')).toBe(true);
  });
});

describe('liquidity/volume filters', () => {
  it('uses perp OI and prediction total volume as liquidity proxy', () => {
    expect(passesLiquidityVolume(perpItem('SOL', 11, 5000, 0), 10000, 0)).toBe(false);
    expect(passesLiquidityVolume(perpItem('SOL', 11, 50000, 0), 10000, 0)).toBe(true);
    expect(passesLiquidityVolume(predictionItem('A', null, 60, 500, 50000), 10000, 1000)).toBe(false);
    expect(passesLiquidityVolume(predictionItem('A', null, 60, 5000, 50000), 10000, 1000)).toBe(true);
  });
});

describe('prediction expiry calendar', () => {
  it('sorts soonest close first and excludes past/unknown', () => {
    const now = Date.parse('2026-12-06T00:00:00Z');
    const items = [
      predictionItem('LATE', '2027-01-01T05:00:00Z'),
      predictionItem('SOON', '2026-12-07T05:00:00Z'),
      predictionItem('PAST', '2026-12-01T05:00:00Z'),
      predictionItem('UNKNOWN', null),
      perpItem('SOL', 11, 1000, 0),
    ];
    const cal = buildPredictionCalendar(items, now);
    expect(cal.map((c) => c.item.prediction!.eventId)).toEqual(['SOON', 'LATE']);
    expect(cal[0].countdownLabel).toBe('29h 0m left');
    expect(formatCountdown(30 * 60000)).toBe('30m left');
    expect(formatCountdown(0)).toBe('closing now');
  });
});

describe('sessionDeltaForItem shared baseline', () => {
  it('reports perp percent and prediction pp from the same page-open series', () => {
    const perp = perpItem('SOL', 11, 1000, 0);
    const pred = predictionItem('A', null, 51);
    const history = {
      [perp.id]: [
        { t: 0, primary: 100, secondary: 10 },
        { t: 6000, primary: 110, secondary: 10 },
      ],
      [pred.id]: [
        { t: 0, primary: 50, secondary: 1 },
        { t: 6000, primary: 51, secondary: 1 },
      ],
    };
    expect(sessionDeltaForItem(perp, history)).toBeCloseTo(10);
    // 50% -> 51% is +1 pp, not +2 percent.
    expect(sessionDeltaForItem(pred, history)).toBeCloseTo(1);
    expect(sessionDeltaForItem(perp, {})).toBeNull();
    expect(
      sessionDeltaForItem(perp, { [perp.id]: [{ t: 0, primary: 100, secondary: 10 }] }),
    ).toBeNull();
  });
});

describe('watchlist summary', () => {
  it('counts present/missing and averages strength', () => {
    const items = [perpItem('SOL', 11, 1000, 0, 80), predictionItem('A', null, 60, 5000, 50000, 40)];
    const summary = summarizeWatchlist(items, new Set(['phoenix:SOL', 'jupiter:A', 'phoenix:GONE']));
    expect(summary.savedCount).toBe(3);
    expect(summary.presentCount).toBe(2);
    expect(summary.missingCount).toBe(1);
    expect(summary.avgStrength).toBe(60);
    expect(summary.strongest?.id).toBe('phoenix:SOL');
    expect(summarizeWatchlist(items, new Set()).avgStrength).toBeNull();
    // Page-open move only counts markets with >=2 samples, never zero-fills.
    const history = {
      'phoenix:SOL': [
        { t: 0, primary: 100, secondary: 10 },
        { t: 6000, primary: 104, secondary: 10 },
      ],
    };
    const withHistory = summarizeWatchlist(items, new Set(['phoenix:SOL', 'jupiter:A']), history);
    expect(withHistory.avgSessionDelta).toBeCloseTo(4);
    expect(summarizeWatchlist(items, new Set(['phoenix:SOL'])).avgSessionDelta).toBeNull();
  });
});

describe('selected risk summary', () => {
  it('warns on crowded funding, dislocation, and thin liquidity', () => {
    const crowded = buildSelectedRiskSummary(perpItem('SOL', 90, 5000, 40));
    expect(crowded.warnings.join(' ')).toContain('Crowded long');
    expect(crowded.warnings.join(' ')).toContain('dislocated');
    expect(crowded.warnings.join(' ')).toContain('Thin liquidity');
    const calm = buildSelectedRiskSummary(perpItem('ETH', 11, 500000, 1));
    expect(calm.warnings).toHaveLength(1);
    expect(calm.rows.length).toBeGreaterThan(0);
  });
});
