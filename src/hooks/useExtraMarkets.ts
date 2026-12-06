import { useEffect, useRef, useState } from 'react';
import { fetchJsonWithRetry } from '../lib/http';
import {
  normalizeMeteoraPools,
  normalizeRaydiumPools,
  normalizeVelocityPerps,
  PoolSpot,
  VelocityPerp,
} from '../lib/extraMarkets';
import { validateExtraCache } from '../lib/storage';

export type ExtraSourceState = 'connecting' | 'live' | 'stale' | 'unavailable';

export interface ExtraSource<T> {
  items: T[];
  state: ExtraSourceState;
  lastUpdatedAt: number | null;
  errorMessage: string | null;
}

export interface ExtraMarketsState {
  velocity: ExtraSource<VelocityPerp>;
  raydium: ExtraSource<PoolSpot>;
  meteoraDlmm: ExtraSource<PoolSpot>;
  meteoraDamm: ExtraSource<PoolSpot>;
}

const POLL_MS = 60_000;
const CACHE_KEY = 'sof-extra-markets-v1';

const SOURCES = [
  {
    key: 'velocity' as const,
    url: 'https://data.velocity.exchange/stats/markets',
    normalize: normalizeVelocityPerps,
  },
  {
    key: 'raydium' as const,
    url: 'https://api-v3.raydium.io/pools/info/list?poolType=all&poolSortField=volume24h&sortType=desc&pageSize=10&page=1',
    normalize: (p: unknown) => normalizeRaydiumPools(p),
  },
  {
    key: 'meteoraDlmm' as const,
    url: 'https://dlmm.datapi.meteora.ag/pools?page=1&limit=10&sort_by=volume_24h:desc',
    normalize: (p: unknown) => normalizeMeteoraPools(p, 'Meteora DLMM'),
  },
  {
    key: 'meteoraDamm' as const,
    url: 'https://damm-v2.datapi.meteora.ag/pools?page=1&limit=10&sort_by=volume_24h:desc',
    normalize: (p: unknown) => normalizeMeteoraPools(p, 'Meteora DAMM v2'),
  },
];

function empty<T>(): ExtraSource<T> {
  return { items: [], state: 'connecting', lastUpdatedAt: null, errorMessage: null };
}

function readCache(): Partial<Record<string, { items: unknown[]; at: number }>> {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? validateExtraCache(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

export function useExtraMarkets(): ExtraMarketsState {
  const [state, setState] = useState<ExtraMarketsState>({
    velocity: empty(),
    raydium: empty(),
    meteoraDlmm: empty(),
    meteoraDamm: empty(),
  });
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    let timer: number | undefined;

    const load = async () => {
      const results = await Promise.allSettled(
        SOURCES.map(async (s) => {
          const payload = await fetchJsonWithRetry<unknown>(s.url, { timeoutMs: 10_000, maxRetries: 1 });
          return s.normalize(payload);
        }),
      );
      if (!mountedRef.current) return;
      const cache = readCache();
      const nextCache: Partial<Record<string, { items: unknown[]; at: number }>> = { ...cache };
      const at = Date.now();
      setState((prev) => {
        const next = { ...prev };
        SOURCES.forEach((s, i) => {
          const r = results[i];
          if (r.status === 'fulfilled' && r.value.length > 0) {
            next[s.key] = { items: r.value, state: 'live', lastUpdatedAt: at, errorMessage: null } as never;
            nextCache[s.key] = { items: r.value as unknown[], at };
          } else {
            const message =
              r.status === 'rejected'
                ? r.reason instanceof Error
                  ? r.reason.message
                  : 'Request failed'
                : 'Empty response';
            const cached = cache[s.key];
            if (cached && Array.isArray(cached.items) && cached.items.length > 0) {
              next[s.key] = {
                items: cached.items,
                state: 'stale',
                lastUpdatedAt: cached.at,
                errorMessage: message,
              } as never;
            } else {
              next[s.key] = { items: [], state: 'unavailable', lastUpdatedAt: null, errorMessage: message } as never;
            }
          }
        });
        return next;
      });
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(nextCache));
      } catch {
        /* best-effort */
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
