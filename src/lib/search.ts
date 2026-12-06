import { OpportunityItem } from '../types';

const ALIAS_GROUPS: string[][] = [
  ['sol', 'solana'],
  ['btc', 'bitcoin'],
  ['eth', 'ethereum'],
  ['doge', 'dogecoin'],
  ['xrp', 'ripple'],
  ['hype', 'hyperliquid'],
  ['nvda', 'nvidia'],
  ['tsla', 'tesla'],
  ['aapl', 'apple'],
  ['amzn', 'amazon'],
  ['msft', 'microsoft'],
  ['goog', 'google', 'alphabet'],
  ['coin', 'coinbase'],
  ['hood', 'robinhood'],
  ['pltr', 'palantir'],
  ['mstr', 'microstrategy'],
  ['fed', 'fomc', 'federal'],
  ['avax', 'avalanche'],
  ['link', 'chainlink'],
  ['ada', 'cardano'],
  ['wtioil', 'wti', 'oil'],
];

const ALIAS_MAP = new Map<string, string[]>();
for (const group of ALIAS_GROUPS) {
  for (const term of group) {
    ALIAS_MAP.set(term, group);
  }
}

/**
 * Splits text into lowercase alphanumeric tokens on word/symbol boundaries.
 */
export function tokenizeSearchText(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * Token-aware / word-boundary search across an OpportunityItem.
 * Matches exact tokens (and known ticker/asset aliases like SOL <-> Solana)
 * so querying "SOL" finds "SOL-PERP" and "Solana" without matching "solved" or "solve".
 */
export function matchesSearchQuery(item: OpportunityItem, query: string): boolean {
  const trimmed = query.trim();
  if (!trimmed) return true;

  const queryTokens = tokenizeSearchText(trimmed);
  if (queryTokens.length === 0) return false;

  const itemTokens = new Set<string>();
  const fields = [
    item.title,
    item.subtitle,
    item.assetTag,
    item.perp?.symbol ?? '',
    item.perp?.name ?? '',
    item.prediction?.headlineMarket.title ?? '',
    item.prediction?.category ?? '',
    item.prediction?.subcategory ?? '',
    item.score.direction,
  ];

  for (const field of fields) {
    if (!field) continue;
    for (const token of tokenizeSearchText(field)) {
      itemTokens.add(token);
    }
  }

  return queryTokens.every((qt) => {
    const candidates = ALIAS_MAP.get(qt);
    if (!candidates) return itemTokens.has(qt);
    return candidates.some((candidate) => itemTokens.has(candidate));
  });
}
