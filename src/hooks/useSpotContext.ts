import { useEffect, useRef, useState } from 'react';
import { fetchJsonWithRetry } from '../lib/http';
import { normalizeDexSpot, SpotContext } from '../lib/traderTools';

/**
 * Solana spot context from the public, keyless DexScreener API.
 * Verified live from the build environment on 2026-12-06:
 * GET https://api.dexscreener.com/tokens/v1/solana/{mint} -> 200, no key.
 * Mints below were each verified to resolve to the named token's deepest
 * Solana pair (SOL/USDC, JUP, WETH, BONK, PYTH, RAY).
 */
const SPOT_TOKENS: Array<{ symbol: string; mint: string }> = [
  { symbol: 'SOL', mint: 'So11111111111111111111111111111111111111112' },
  { symbol: 'JUP', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' },
  { symbol: 'ETH', mint: '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs' },
  { symbol: 'BONK', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
  { symbol: 'PYTH', mint: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3' },
  { symbol: 'RAY', mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R' },
];

const CACHE_KEY = 'sof-spot-context-v1';
const POLL_MS = 60_000;

export type SpotState = 'connecting' | 'live' | 'stale' | 'unavailable';

export interface SpotContextState {
  spots: SpotContext[];
  state: SpotState;
  lastUpdatedAt: number | null;
  errorMessage: string | null;
}

function readCache(): { spots: SpotContext[]; at: number } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { spots: SpotContext[]; at: number };
    return Array.isArray(parsed.spots) && parsed.spots.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function useSpotContext(): SpotContextState {
  const [state, setState] = useState<SpotContextState>({
    spots: [],
    state: 'connecting',
    lastUpdatedAt: null,
    errorMessage: null,
  });
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    let timer: number | undefined;

    const load = async () => {
      const results = await Promise.allSettled(
        SPOT_TOKENS.map(async (t) => {
          const payload = await fetchJsonWithRetry<unknown>(
            `https://api.dexscreener.com/tokens/v1/solana/${t.mint}`,
            { timeoutMs: 10_000, maxRetries: 1 },
          );
          return normalizeDexSpot(payload, t.symbol);
        }),
      );
      if (!mountedRef.current) return;
      const spots = results
        .filter((r): r is PromiseFulfilledResult<SpotContext | null> => r.status === 'fulfilled')
        .map((r) => r.value)
        .filter((s): s is SpotContext => s !== null);
      if (spots.length > 0) {
        const at = Date.now();
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({ spots, at }));
        } catch {
          /* cache is best-effort */
        }
        setState({ spots, state: 'live', lastUpdatedAt: at, errorMessage: null });
      } else {
        const firstError = results.find((r) => r.status === 'rejected') as
          | PromiseRejectedResult
          | undefined;
        const message =
          firstError?.reason instanceof Error ? firstError.reason.message : 'DexScreener request failed';
        const cache = readCache();
        if (cache) {
          setState({ spots: cache.spots, state: 'stale', lastUpdatedAt: cache.at, errorMessage: message });
        } else {
          setState({ spots: [], state: 'unavailable', lastUpdatedAt: null, errorMessage: message });
        }
      }
      timer = window.setTimeout(load, POLL_MS);
    };

    void load();
    return () => {
      mountedRef.current = false;
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  return state;
}
