/**
 * Additional Solana market sources, verified live 2026-12-06:
 * - Velocity Data API GET https://data.velocity.exchange/stats/markets -> 200,
 *   no API key. NOTE: response carries no Access-Control-Allow-Origin header,
 *   so browser fetches may be CORS-blocked; the UI reports that honestly.
 * - Raydium API v3 GET https://api-v3.raydium.io/pools/info/list -> 200, CORS *.
 * - Meteora DLMM GET https://dlmm.datapi.meteora.ag/pools -> 200, CORS *.
 * - Meteora DAMM v2 GET https://damm-v2.datapi.meteora.ag/pools -> 200, CORS *.
 */

export interface VelocityPerp {
  symbol: string; // e.g. SOL-PERP
  baseAsset: string;
  markPrice: number;
  oraclePrice: number;
  priceChange24hPct: number | null;
  quoteVolume24hUsd: number;
  openInterestLongBase: number;
  openInterestShortBase: number; // absolute value
  /** fundingRate24h as a fraction (0.001152 = 0.1152% over 24h). */
  funding24hFraction: number | null;
  url: string;
}

export interface PoolSpot {
  venue: 'Raydium' | 'Meteora DLMM' | 'Meteora DAMM v2';
  address: string;
  pairLabel: string;
  tvlUsd: number;
  volume24hUsd: number;
  url: string;
}

function num(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value) : typeof value === 'number' ? value : NaN;
  return Number.isFinite(n) ? n : null;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

export function normalizeVelocityPerps(payload: unknown): VelocityPerp[] {
  if (!isRecord(payload) || !Array.isArray(payload.markets)) return [];
  const out: VelocityPerp[] = [];
  for (const raw of payload.markets) {
    if (!isRecord(raw) || raw.marketType !== 'perp' || raw.status !== 'active') continue;
    const symbol = typeof raw.symbol === 'string' ? raw.symbol : '';
    const markPrice = num(raw.markPrice);
    const oraclePrice = num(raw.oraclePrice);
    if (!symbol || markPrice == null || markPrice <= 0 || oraclePrice == null) continue;
    const oi = isRecord(raw.openInterest) ? raw.openInterest : {};
    out.push({
      symbol,
      baseAsset: typeof raw.baseAsset === 'string' ? raw.baseAsset : symbol.replace(/-PERP$/, ''),
      markPrice,
      oraclePrice,
      priceChange24hPct: num(raw.priceChange24hPercent),
      quoteVolume24hUsd: num(raw.quoteVolume) ?? 0,
      openInterestLongBase: Math.abs(num(oi.long) ?? 0),
      openInterestShortBase: Math.abs(num(oi.short) ?? 0),
      funding24hFraction: num(raw.fundingRate24h),
      url: `https://app.velocity.exchange/trade/${symbol}`,
    });
  }
  return out.sort((a, b) => b.quoteVolume24hUsd - a.quoteVolume24hUsd);
}

export function normalizeRaydiumPools(payload: unknown, limit = 6): PoolSpot[] {
  if (!isRecord(payload) || payload.success !== true || !isRecord(payload.data)) return [];
  const rows = Array.isArray(payload.data.data) ? payload.data.data : [];
  const out: PoolSpot[] = [];
  for (const raw of rows) {
    if (!isRecord(raw) || typeof raw.id !== 'string') continue;
    const mintA = isRecord(raw.mintA) ? raw.mintA : {};
    const mintB = isRecord(raw.mintB) ? raw.mintB : {};
    const day = isRecord(raw.day) ? raw.day : {};
    const tvl = num(raw.tvl);
    const volume = num(day.volume);
    if (tvl == null || volume == null) continue;
    out.push({
      venue: 'Raydium',
      address: raw.id,
      pairLabel: `${String(mintA.symbol ?? '?')}/${String(mintB.symbol ?? '?')}`,
      tvlUsd: tvl,
      volume24hUsd: volume,
      url: `https://raydium.io/liquidity/increase/?mode=add&pool_id=${raw.id}`,
    });
  }
  return out.sort((a, b) => b.volume24hUsd - a.volume24hUsd).slice(0, limit);
}

export function normalizeMeteoraPools(
  payload: unknown,
  venue: 'Meteora DLMM' | 'Meteora DAMM v2',
  limit = 6,
): PoolSpot[] {
  if (!isRecord(payload) || !Array.isArray(payload.data)) return [];
  const out: PoolSpot[] = [];
  for (const raw of payload.data) {
    if (!isRecord(raw) || typeof raw.address !== 'string' || raw.is_blacklisted === true) continue;
    const volume = isRecord(raw.volume) ? num(raw.volume['24h']) : null;
    const tvl = num(raw.tvl);
    if (tvl == null || volume == null) continue;
    out.push({
      venue,
      address: raw.address,
      pairLabel: typeof raw.name === 'string' ? raw.name : raw.address.slice(0, 8),
      tvlUsd: tvl,
      volume24hUsd: volume,
      url:
        venue === 'Meteora DLMM'
          ? `https://app.meteora.ag/dlmm/${raw.address}`
          : `https://www.meteora.ag/dammv2/${raw.address}`,
    });
  }
  return out.sort((a, b) => b.volume24hUsd - a.volume24hUsd).slice(0, limit);
}
