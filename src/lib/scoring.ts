import {
  DeterministicScore,
  DirectionLabel,
  OpportunityItem,
  PerpMetrics,
  PredictionMetrics,
  RiskLevel,
  ScoreComponent,
  SentimentPair,
  StrengthTier,
} from '../types';
import { clamp, formatSignedPct, formatUsdCompact } from './format';

export const PHOENIX_NEUTRAL_FUNDING_1H_PCT = 0.00125; // ~10.95% APR standard interest baseline
const HOURS_PER_YEAR = 24 * 365;

function strengthTierFromScore(score: number): StrengthTier {
  if (score >= 65) return 'Strong';
  if (score >= 40) return 'Moderate';
  return 'Watch';
}

function riskLevelFromScore(score: number): RiskLevel {
  if (score >= 60) return 'High';
  if (score >= 32) return 'Medium';
  return 'Low';
}

/**
 * Deterministic scoring formula for Phoenix Perpetual Futures.
 * Weights: Funding Pressure (32) + 24h Momentum (28) + Mark/Oracle Basis (18) + Liquidity Conviction (22) = 100.
 */
export function scorePerpMarket(m: PerpMetrics): DeterministicScore {
  const fundingExcessApr = Math.abs(m.fundingExcess1hPct) * HOURS_PER_YEAR;
  const fundingPts = clamp(0, 32, (fundingExcessApr / 45) * 32);

  const momentumPts = clamp(0, 28, (Math.abs(m.change24hPct) / 15) * 28);

  const basisPts = clamp(0, 18, (Math.abs(m.basisBps) / 25) * 18);

  const volLog = Math.log10(Math.max(m.volume24hUsd, 100));
  const oiLog = Math.log10(Math.max(m.openInterestUsd, 100));
  const volPts = clamp(0, 14, ((volLog - 3) / 4.2) * 14);
  const oiPts = clamp(0, 8, ((oiLog - 3) / 4) * 8);
  const activityPts = volPts + oiPts;

  const strength = Math.round(clamp(0, 100, fundingPts + momentumPts + basisPts + activityPts));

  // Direction classification
  let direction: DirectionLabel = 'Neutral';
  let directionPolarity: DeterministicScore['directionPolarity'] = 'neutral';

  if (m.fundingExcess1hPct > 0.0015 && m.change24hPct > 3) {
    direction = 'Crowded Long';
    directionPolarity = 'warning';
  } else if (m.fundingExcess1hPct < -0.0015 && m.change24hPct < -3) {
    direction = 'Crowded Short';
    directionPolarity = 'warning';
  } else if (m.fundingExcess1hPct < -0.002 && m.change24hPct > 2.5) {
    direction = 'Short Squeeze Setup';
    directionPolarity = 'positive';
  } else if (m.change24hPct >= 2 || (m.fundingExcess1hPct >= 0.0005 && m.basisBps >= 0)) {
    direction = 'Bullish';
    directionPolarity = 'positive';
  } else if (m.change24hPct <= -2 || (m.fundingExcess1hPct <= -0.0005 && m.basisBps <= 0)) {
    direction = 'Bearish';
    directionPolarity = 'negative';
  }

  // Risk calculation (0..100)
  let liquidityRiskPts = 2;
  if (m.volume24hUsd < 25_000) liquidityRiskPts = 35;
  else if (m.volume24hUsd < 100_000) liquidityRiskPts = 22;
  else if (m.volume24hUsd < 500_000) liquidityRiskPts = 10;

  const crowdingRiskPts = clamp(0, 25, (fundingExcessApr / 60) * 25);
  const basisDislocationPts = clamp(0, 20, (Math.abs(m.basisBps) / 30) * 20);
  const afterHoursRiskPts = m.isAfterHours ? 10 : 0;
  const volRiskPts = clamp(0, 12, (Math.abs(m.change24hPct) / 20) * 12);
  const oiCapRiskPts =
    m.oiCapUtilizationPct !== null ? clamp(0, 8, (m.oiCapUtilizationPct / 80) * 8) : 0;

  const riskScore = Math.round(
    clamp(
      0,
      100,
      liquidityRiskPts + crowdingRiskPts + basisDislocationPts + afterHoursRiskPts + volRiskPts + oiCapRiskPts,
    ),
  );

  // Concise deterministic reasons
  const reasons: string[] = [];
  if (Math.abs(m.fundingExcess1hPct) >= 0.001) {
    reasons.push(
      `Funding ${formatSignedPct(m.funding1hPct, 4)}/h (${formatSignedPct(m.fundingAprPct, 1)} APR) vs +10.95% baseline`,
    );
  } else {
    reasons.push(`Funding near neutral at ${formatSignedPct(m.funding1hPct, 4)}/h (${formatSignedPct(m.fundingAprPct, 1)} APR)`);
  }

  if (Math.abs(m.change24hPct) >= 2) {
    reasons.push(`24h move ${formatSignedPct(m.change24hPct, 2)} on ${formatUsdCompact(m.volume24hUsd)} volume`);
  } else {
    reasons.push(`OI ${formatUsdCompact(m.openInterestUsd)} with ${formatUsdCompact(m.volume24hUsd)} 24h turnover`);
  }

  if (Math.abs(m.basisBps) >= 8) {
    reasons.push(`Mark/Oracle basis ${m.basisBps >= 0 ? '+' : ''}${m.basisBps.toFixed(1)} bps`);
  } else if (m.isAfterHours) {
    reasons.push('After-hours reference pricing band active; wider mark/oracle tolerance');
  }

  const strengthComponents: ScoreComponent[] = [
    {
      id: 'funding_pressure',
      label: 'Funding Deviation',
      rawDisplay: `${formatSignedPct(m.funding1hPct, 4)}/h (${formatSignedPct(m.fundingAprPct, 1)} APR)`,
      points: Number(fundingPts.toFixed(1)),
      maxPoints: 32,
      formulaHint: 'min(32, |APR - 10.95%| / 45% × 32)',
    },
    {
      id: 'momentum_24h',
      label: '24h Price Impulse',
      rawDisplay: formatSignedPct(m.change24hPct, 2),
      points: Number(momentumPts.toFixed(1)),
      maxPoints: 28,
      formulaHint: 'min(28, |24h Change%| / 15% × 28)',
    },
    {
      id: 'mark_oracle_basis',
      label: 'Mark / Oracle Basis',
      rawDisplay: `${m.basisBps >= 0 ? '+' : ''}${m.basisBps.toFixed(1)} bps`,
      points: Number(basisPts.toFixed(1)),
      maxPoints: 18,
      formulaHint: 'min(18, |Basis bps| / 25 × 18)',
    },
    {
      id: 'liquidity_conviction',
      label: 'Volume & OI Depth',
      rawDisplay: `${formatUsdCompact(m.volume24hUsd)} vol / ${formatUsdCompact(m.openInterestUsd)} OI`,
      points: Number(activityPts.toFixed(1)),
      maxPoints: 22,
      formulaHint: 'Log-scaled 24h volume (14) + OI USD (8)',
    },
  ];

  const riskComponents: ScoreComponent[] = [
    {
      id: 'liquidity_risk',
      label: '24h Turnover Depth',
      rawDisplay: formatUsdCompact(m.volume24hUsd),
      points: liquidityRiskPts,
      maxPoints: 35,
      formulaHint: '<$25K: 35, <$100K: 22, <$500K: 10, ≥$500K: 2',
    },
    {
      id: 'crowding_risk',
      label: 'Funding Extremity',
      rawDisplay: `${fundingExcessApr.toFixed(1)}% excess APR`,
      points: Number(crowdingRiskPts.toFixed(1)),
      maxPoints: 25,
      formulaHint: 'min(25, |APR - 10.95%| / 60% × 25)',
    },
    {
      id: 'basis_afterhours',
      label: 'Oracle Basis & Session',
      rawDisplay: `${Math.abs(m.basisBps).toFixed(1)} bps${m.isAfterHours ? ' · After-Hours' : ''}`,
      points: Number((basisDislocationPts + afterHoursRiskPts).toFixed(1)),
      maxPoints: 30,
      formulaHint: 'min(20, |Basis|/30 × 20) + (10 if after-hours)',
    },
    {
      id: 'volatility_oicap',
      label: 'Volatility & OI Cap',
      rawDisplay: `${Math.abs(m.change24hPct).toFixed(1)}% move · ${m.oiCapUtilizationPct !== null ? m.oiCapUtilizationPct.toFixed(1) + '% cap' : 'n/a'}`,
      points: Number((volRiskPts + oiCapRiskPts).toFixed(1)),
      maxPoints: 20,
      formulaHint: '24h volatility (12) + OI cap utilization (8)',
    },
  ];

  return {
    direction,
    directionPolarity,
    strength,
    strengthTier: strengthTierFromScore(strength),
    riskScore,
    risk: riskLevelFromScore(riskScore),
    reasons: reasons.slice(0, 3),
    strengthComponents,
    riskComponents,
  };
}

/**
 * Deterministic scoring formula for Jupiter Prediction Markets.
 * Weights: 24h Flow (35) + Odds Skew Conviction (20) + Fresh Flow Share (20) + Spread Tightness (15) + Session Move (10) = 100.
 */
export function scorePredictionMarket(p: PredictionMetrics): DeterministicScore {
  const hm = p.headlineMarket;

  const flowLog = Math.log10(Math.max(p.volume24hUsd, 100));
  const flowPts = clamp(0, 35, ((flowLog - 2) / 5) * 35);

  const skewFromFifty = Math.abs(hm.yesProbPct - 50);
  const nearCertaintyDampener = hm.yesProbPct >= 96 || hm.yesProbPct <= 4 ? 0.35 : 1.0;
  const convictionPts = clamp(0, 20, (skewFromFifty / 40) * 20) * nearCertaintyDampener;

  const freshFlowPts = clamp(0, 20, p.freshFlowPct); // 20%+ 24h share of total volume => full 20 pts

  const tightnessPts = clamp(0, 15, (1 - Math.min(hm.spreadPp, 10) / 10) * 15);

  const sessionDeltaPts = clamp(0, 10, Math.abs(p.sessionProbDeltaPp) * 2);

  const strength = Math.round(
    clamp(0, 100, flowPts + convictionPts + freshFlowPts + tightnessPts + sessionDeltaPts),
  );

  // Direction classification
  let direction: DirectionLabel = 'Contested';
  let directionPolarity: DeterministicScore['directionPolarity'] = 'neutral';

  if (hm.yesProbPct >= 62) {
    direction = 'Yes Favored';
    directionPolarity = 'positive';
  } else if (hm.yesProbPct <= 38) {
    direction = 'No Favored';
    directionPolarity = 'negative';
  }

  // Risk calculation (0..100)
  const spreadRiskPts = clamp(0, 40, (hm.spreadPp / 8) * 40);

  let liquidityRiskPts = 3;
  if (p.volume24hUsd < 5_000) liquidityRiskPts = 35;
  else if (p.volume24hUsd < 25_000) liquidityRiskPts = 22;
  else if (p.volume24hUsd < 100_000) liquidityRiskPts = 10;

  let horizonRiskPts = 4;
  const nowSec = Date.now() / 1000;
  if (hm.closeTimeSec && hm.closeTimeSec - nowSec > 0 && hm.closeTimeSec - nowSec < 86_400) {
    horizonRiskPts = 16; // binary gap risk within 24h of resolution
  }
  if (hm.yesProbPct >= 96 || hm.yesProbPct <= 4) {
    horizonRiskPts += 9; // asymmetric tail payout risk
  }

  const riskScore = Math.round(clamp(0, 100, spreadRiskPts + liquidityRiskPts + horizonRiskPts));

  const reasons: string[] = [];
  reasons.push(
    `"${hm.title}" implied Yes ${hm.yesProbPct.toFixed(1)}% (${hm.spreadPp.toFixed(1)}¢ spread)`,
  );
  reasons.push(
    `24h flow ${formatUsdCompact(p.volume24hUsd)} (${p.freshFlowPct.toFixed(1)}% of ${formatUsdCompact(p.totalVolumeUsd)} total)`,
  );
  if (Math.abs(p.sessionProbDeltaPp) >= 0.5) {
    reasons.push(
      `Session odds shift ${p.sessionProbDeltaPp > 0 ? '+' : ''}${p.sessionProbDeltaPp.toFixed(1)} pp since first capture`,
    );
  } else if (p.subMarkets.length > 1) {
    reasons.push(`${p.subMarkets.length} active outcome brackets in event (${p.provider})`);
  }

  const strengthComponents: ScoreComponent[] = [
    {
      id: 'flow_24h',
      label: '24h Event Volume',
      rawDisplay: formatUsdCompact(p.volume24hUsd),
      points: Number(flowPts.toFixed(1)),
      maxPoints: 35,
      formulaHint: 'Log-scaled 24h USD volume ($100 to $10M)',
    },
    {
      id: 'odds_skew',
      label: 'Implied Odds Conviction',
      rawDisplay: `${hm.yesProbPct.toFixed(1)}% Yes${nearCertaintyDampener < 1 ? ' (tail dampened)' : ''}`,
      points: Number(convictionPts.toFixed(1)),
      maxPoints: 20,
      formulaHint: '|Prob - 50%| / 40% × 20 (×0.35 if ≥96% or ≤4%)',
    },
    {
      id: 'fresh_flow',
      label: '24h Turnover Velocity',
      rawDisplay: `${p.freshFlowPct.toFixed(1)}% of lifetime vol`,
      points: Number(freshFlowPts.toFixed(1)),
      maxPoints: 20,
      formulaHint: 'min(20, (24h Vol / Total Vol) × 100)',
    },
    {
      id: 'spread_tightness',
      label: 'Quote Tightness',
      rawDisplay: `${hm.spreadPp.toFixed(1)}¢ spread`,
      points: Number(tightnessPts.toFixed(1)),
      maxPoints: 15,
      formulaHint: '(1 - min(Spread¢, 10) / 10) × 15',
    },
    {
      id: 'session_delta',
      label: 'Session Odds Move',
      rawDisplay: `${p.sessionProbDeltaPp >= 0 ? '+' : ''}${p.sessionProbDeltaPp.toFixed(1)} pp`,
      points: Number(sessionDeltaPts.toFixed(1)),
      maxPoints: 10,
      formulaHint: 'min(10, |Session Δ pp| × 2)',
    },
  ];

  const riskComponents: ScoreComponent[] = [
    {
      id: 'spread_risk',
      label: 'Bid-Ask Slippage',
      rawDisplay: `${hm.spreadPp.toFixed(1)}¢`,
      points: Number(spreadRiskPts.toFixed(1)),
      maxPoints: 40,
      formulaHint: 'min(40, Spread¢ / 8 × 40)',
    },
    {
      id: 'pred_liquidity_risk',
      label: '24h Market Depth',
      rawDisplay: formatUsdCompact(p.volume24hUsd),
      points: liquidityRiskPts,
      maxPoints: 35,
      formulaHint: '<$5K: 35, <$25K: 22, <$100K: 10, ≥$100K: 3',
    },
    {
      id: 'horizon_tail_risk',
      label: 'Expiry & Tail Risk',
      rawDisplay: `${hm.yesProbPct.toFixed(1)}% prob`,
      points: horizonRiskPts,
      maxPoints: 25,
      formulaHint: 'Base 4 + 12 if <24h expiry + 9 if extreme tail (≥96%/≤4%)',
    },
  ];

  return {
    direction,
    directionPolarity,
    strength,
    strengthTier: strengthTierFromScore(strength),
    riskScore,
    risk: riskLevelFromScore(riskScore),
    reasons: reasons.slice(0, 3),
    strengthComponents,
    riskComponents,
  };
}

/**
 * Matches Phoenix Perps against Jupiter Prediction events on overlapping underlyings
 * (BTC, ETH, SOL, XRP, DOGE, HYPE, NVDA, GOLD) for side-by-side sentiment comparison.
 */
export function buildSentimentPairs(items: OpportunityItem[]): SentimentPair[] {
  const perpsByAsset = new Map<string, OpportunityItem>();
  const predsByAsset = new Map<string, OpportunityItem[]>();

  for (const item of items) {
    if (item.marketType === 'perp') {
      perpsByAsset.set(item.assetTag, item);
    } else if (item.assetTag !== 'MACRO') {
      const list = predsByAsset.get(item.assetTag) ?? [];
      list.push(item);
      predsByAsset.set(item.assetTag, list);
    }
  }

  const pairs: SentimentPair[] = [];
  for (const [asset, perpItem] of perpsByAsset.entries()) {
    const candidates = predsByAsset.get(asset);
    if (!candidates || candidates.length === 0 || !perpItem.perp) continue;

    // Pick highest 24h volume prediction event for this asset
    const sorted = [...candidates].sort(
      (a, b) => (b.prediction?.volume24hUsd ?? 0) - (a.prediction?.volume24hUsd ?? 0),
    );
    const predItem = sorted[0];
    const pred = predItem.prediction;
    if (!pred) continue;

    const perp = perpItem.perp;
    const hm = pred.headlineMarket;

    const perpBullish = perp.change24hPct > 1.5 || perp.fundingExcess1hPct > 0.0004;
    const perpBearish = perp.change24hPct < -1.5 || perp.fundingExcess1hPct < -0.0005;

    // Note: if headline contract title starts with '↓' (downside target), high Yes prob means bearish sentiment!
    const isDownsideContract = hm.title.includes('↓') || /bankruptcy|out as|below/i.test(hm.title + ' ' + pred.title);
    const bullishProb = isDownsideContract ? 100 - hm.yesProbPct : hm.yesProbPct;

    const predBullish = bullishProb >= 58;
    const predBearish = bullishProb <= 42;

    let alignment: SentimentPair['alignment'] = 'Mixed / Neutral';
    if (perpBullish && predBullish) alignment = 'Aligned Bullish';
    else if (perpBearish && predBearish) alignment = 'Aligned Bearish';
    else if ((perpBullish && predBearish) || (perpBearish && predBullish)) alignment = 'Divergent';

    const summary =
      `${perp.symbol} perp ${formatSignedPct(perp.change24hPct, 1)} (funding ${formatSignedPct(perp.funding1hPct, 4)}/h) vs ` +
      `"${hm.title}" @ ${hm.yesProbPct.toFixed(0)}% Yes`;

    pairs.push({
      asset,
      perpItem,
      predictionItem: predItem,
      alignment,
      summary,
    });
  }

  return pairs.sort(
    (a, b) =>
      (b.perpItem.perp?.volume24hUsd ?? 0) +
      (b.predictionItem.prediction?.volume24hUsd ?? 0) -
      ((a.perpItem.perp?.volume24hUsd ?? 0) + (a.predictionItem.prediction?.volume24hUsd ?? 0)),
  );
}
