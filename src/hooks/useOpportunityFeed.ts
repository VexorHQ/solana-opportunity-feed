import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MarketSnapshotRecord,
  OpportunityItem,
  SentimentPair,
  SourceStatus,
} from '../types';
import { ApiHttpError } from '../lib/http';
import { fetchJupiterPredictionOpportunities } from '../lib/jupiterApi';
import {
  buildPhoenixOpportunityItem,
  fetchPhoenixMetadata,
  PHOENIX_WS_URL,
  PhoenixRawMarketMeta,
  PhoenixWsMarketTick,
} from '../lib/phoenixApi';
import { buildSentimentPairs } from '../lib/scoring';
import {
  loadBaselineMap,
  loadCachedSourceItems,
  loadWatchlist,
  saveBaselineMap,
  saveCachedSourceItems,
  saveWatchlist,
} from '../lib/snapshots';

const JUPITER_POLL_MS = 45_000;
const PHOENIX_FLUSH_MS = 1_500;
const STALE_THRESHOLD_MS = 90_000;

export interface OpportunityFeedState {
  items: OpportunityItem[];
  pairs: SentimentPair[];
  phoenixStatus: SourceStatus;
  jupiterStatus: SourceStatus;
  watchlist: Set<string>;
  toggleWatchlist: (id: string) => void;
  /** True once Phoenix's initial load has settled (complete, cached, or unavailable). */
  phoenixReady: boolean;
  /** True once Jupiter's initial poll has settled (live, cached, or unavailable). */
  jupiterReady: boolean;
  /** True once both sources settled; deep-link validation must wait for this. */
  allSourcesReady: boolean;
  refreshAll: () => void;
  isRefreshing: boolean;
  nowMs: number;
}

export function useOpportunityFeed(): OpportunityFeedState {
  const baselinesRef = useRef<Record<string, MarketSnapshotRecord>>(loadBaselineMap());

  const [phoenixItems, setPhoenixItems] = useState<OpportunityItem[]>([]);
  const [jupiterItems, setJupiterItems] = useState<OpportunityItem[]>([]);

  const [phoenixStatus, setPhoenixStatus] = useState<SourceStatus>({
    source: 'phoenix',
    label: 'Phoenix Perps',
    transport: 'WS + REST',
    state: 'connecting',
    lastUpdatedAt: null,
    itemCount: 0,
    droppedCount: 0,
    errorMessage: null,
  });

  const [jupiterStatus, setJupiterStatus] = useState<SourceStatus>({
    source: 'jupiter',
    label: 'Jupiter Prediction',
    transport: 'REST',
    state: 'connecting',
    lastUpdatedAt: null,
    itemCount: 0,
    droppedCount: 0,
    errorMessage: null,
  });

  const [phoenixReady, setPhoenixReady] = useState(false);
  const phoenixReadyRef = useRef(false);
  const [jupiterReady, setJupiterReady] = useState(false);
  const [watchlistIds, setWatchlistIds] = useState<string[]>(() => loadWatchlist());
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [phoenixConnectNonce, setPhoenixConnectNonce] = useState(0);

  // Periodic 5s clock tick for crisp relative timestamps & stale detection
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 5_000);
    return () => clearInterval(id);
  }, []);

  const toggleWatchlist = useCallback((id: string) => {
    setWatchlistIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      saveWatchlist(next);
      return next;
    });
  }, []);

  // --- Jupiter Prediction REST poller ---
  const loadJupiter = useCallback(async () => {
    try {
      const result = await fetchJupiterPredictionOpportunities(baselinesRef.current);
      saveBaselineMap(baselinesRef.current);
      saveCachedSourceItems('jupiter', result.items, result.capturedAt);
      setJupiterItems(result.items);
      setJupiterStatus({
        source: 'jupiter',
        label: 'Jupiter Prediction',
        transport: 'REST',
        state: 'live',
        lastUpdatedAt: result.capturedAt,
        itemCount: result.items.length,
        droppedCount: result.droppedCount,
        errorMessage: null,
      });
    } catch (err) {
      const message =
        err instanceof ApiHttpError && (err.status === 401 || err.status === 403)
          ? `Access denied (HTTP ${err.status}): API key required`
          : err instanceof Error
            ? err.message
            : 'Jupiter API unreachable';

      const cached = loadCachedSourceItems('jupiter');
      if (cached) {
        setJupiterItems(cached.items.map((item) => ({ ...item, isStale: true })));
        setJupiterStatus({
          source: 'jupiter',
          label: 'Jupiter Prediction',
          transport: 'REST (cached)',
          state: 'stale',
          lastUpdatedAt: cached.capturedAt,
          itemCount: cached.items.length,
          droppedCount: 0,
          errorMessage: `Live poll failed (${message}); showing cached snapshot`,
        });
      } else {
        setJupiterItems([]);
        setJupiterStatus({
          source: 'jupiter',
          label: 'Jupiter Prediction',
          transport: 'REST',
          state: 'unavailable',
          lastUpdatedAt: null,
          itemCount: 0,
          droppedCount: 0,
          errorMessage: message,
        });
      }
    } finally {
      setJupiterReady(true);
    }
  }, []);

  useEffect(() => {
    void loadJupiter();
    const timer = setInterval(() => void loadJupiter(), JUPITER_POLL_MS);
    return () => clearInterval(timer);
  }, [loadJupiter]);

  // --- Phoenix Perps REST metadata + live WebSocket stream ---
  useEffect(() => {
    // A (re)connect — including manual Refresh — streams markets back
    // progressively. Until coverage settles again the source is not ready,
    // so selection validation waits instead of treating a not-yet-ticked
    // selected market as gone and jumping the inspector elsewhere.
    phoenixReadyRef.current = false;
    setPhoenixReady(false);
    let cancelled = false;
    let ws: WebSocket | null = null;
    let flushTimer: ReturnType<typeof setInterval> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let lastCacheSaveAt = 0;

    const tickMap = new Map<string, { tick: PhoenixWsMarketTick; receivedAt: number }>();
    let metaMap = new Map<string, PhoenixRawMarketMeta>();
    let currentSlot: number | null = null;
    let hasReceivedFirstTick = false;
    let firstTickAt: number | null = null;
    let initialLoadSettled = false;

    const flushTicks = () => {
      if (cancelled || tickMap.size === 0) return;
      const now = Date.now();
      const built: OpportunityItem[] = [];
      let dropped = 0;

      for (const [symbol, entry] of tickMap.entries()) {
        const meta = metaMap.get(symbol);
        if (!meta) continue;
        const item = buildPhoenixOpportunityItem(
          entry.tick,
          meta,
          currentSlot,
          baselinesRef.current,
          entry.receivedAt,
          now - entry.receivedAt > STALE_THRESHOLD_MS,
        );
        if (item) {
          built.push(item);
        } else {
          dropped++;
        }
      }

      if (built.length > 0) {
        saveBaselineMap(baselinesRef.current);
        setPhoenixItems(built);
        if (now - lastCacheSaveAt > 15_000) {
          saveCachedSourceItems('phoenix', built, now);
          lastCacheSaveAt = now;
        }
        // The first flush fires after only ~12 ticks. Calling that "Live"
        // (and letting deep-link validation run against a partial market
        // list) dropped URL markets that simply had not ticked yet.
        // Stay in "connecting" until nearly every subscribed market has
        // ticked, or a grace period passes for quiet after-hours markets.
        const expected = metaMap.size;
        const coverageComplete =
          expected === 0 || tickMap.size >= Math.max(12, Math.ceil(expected * 0.95));
        const graceElapsed = firstTickAt !== null && now - firstTickAt > 6_000;
        const complete = phoenixReadyRef.current || coverageComplete || graceElapsed;
        if (complete && !initialLoadSettled) {
          initialLoadSettled = true;
          phoenixReadyRef.current = true;
          setPhoenixReady(true);
        }
        setPhoenixStatus({
          source: 'phoenix',
          label: 'Phoenix Perps',
          transport: 'WS + REST',
          state: complete ? 'live' : 'connecting',
          lastUpdatedAt: now,
          itemCount: built.length,
          expectedCount: expected > 0 ? expected : null,
          droppedCount: dropped,
          errorMessage: null,
        });
      }
    };

    const fallbackToPhoenixCache = (reason: string) => {
      if (cancelled) return;
      if (!initialLoadSettled) {
        initialLoadSettled = true;
        phoenixReadyRef.current = true;
        setPhoenixReady(true);
      }
      const cached = loadCachedSourceItems('phoenix');
      if (cached) {
        setPhoenixItems(cached.items.map((item) => ({ ...item, isStale: true })));
        setPhoenixStatus({
          source: 'phoenix',
          label: 'Phoenix Perps',
          transport: 'WS (cached)',
          state: 'stale',
          lastUpdatedAt: cached.capturedAt,
          itemCount: cached.items.length,
          droppedCount: 0,
          errorMessage: reason,
        });
      } else {
        setPhoenixStatus((prev) => ({
          ...prev,
          state: prev.itemCount > 0 ? 'stale' : 'unavailable',
          errorMessage: reason,
        }));
      }
    };

    const start = async () => {
      try {
        setPhoenixStatus((prev) => ({
          ...prev,
          state: 'connecting',
          errorMessage: null,
        }));
        const { slot, metaBySymbol } = await fetchPhoenixMetadata();
        if (cancelled) return;
        metaMap = metaBySymbol;
        currentSlot = slot;

        ws = new WebSocket(PHOENIX_WS_URL);

        ws.addEventListener('open', () => {
          if (cancelled || !ws) return;
          for (const symbol of metaMap.keys()) {
            ws.send(
              JSON.stringify({
                type: 'subscribe',
                subscription: { channel: 'market', symbol },
              }),
            );
          }
        });

        ws.addEventListener('message', (event) => {
          if (cancelled) return;
          try {
            const payload = JSON.parse(String(event.data));
            if (payload && payload.channel === 'market' && typeof payload.symbol === 'string') {
              if (firstTickAt === null) firstTickAt = Date.now();
              tickMap.set(payload.symbol, {
                tick: payload as PhoenixWsMarketTick,
                receivedAt: Date.now(),
              });
              if (!hasReceivedFirstTick && tickMap.size >= Math.min(12, metaMap.size)) {
                hasReceivedFirstTick = true;
                flushTicks();
              }
            }
          } catch {
            // ignore non-JSON or malformed WS frames
          }
        });

        ws.addEventListener('error', () => {
          fallbackToPhoenixCache('Phoenix WebSocket connection error');
        });

        ws.addEventListener('close', () => {
          if (cancelled) return;
          fallbackToPhoenixCache('Phoenix WebSocket closed; retrying in 8s');
          reconnectTimer = setTimeout(() => {
            if (!cancelled) setPhoenixConnectNonce((n) => n + 1);
          }, 8_000);
        });

        flushTimer = setInterval(flushTicks, PHOENIX_FLUSH_MS);
        // Safety flush if fewer than 12 markets arrived early
        setTimeout(() => {
          if (!cancelled && !hasReceivedFirstTick && tickMap.size > 0) {
            hasReceivedFirstTick = true;
            flushTicks();
          }
        }, 1_800);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Phoenix API unavailable';
        fallbackToPhoenixCache(msg);
      }
    };

    void start();

    return () => {
      cancelled = true;
      if (flushTimer) clearInterval(flushTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close();
      }
    };
  }, [phoenixConnectNonce]);

  const refreshAll = useCallback(() => {
    setIsRefreshing(true);
    setJupiterReady(false);
    setPhoenixConnectNonce((n) => n + 1);
    void loadJupiter().finally(() => {
      setTimeout(() => setIsRefreshing(false), 600);
    });
  }, [loadJupiter]);

  const effectivePhoenixStatus = useMemo<SourceStatus>(() => {
    if (
      phoenixStatus.state === 'live' &&
      phoenixStatus.lastUpdatedAt &&
      nowMs - phoenixStatus.lastUpdatedAt > STALE_THRESHOLD_MS
    ) {
      return {
        ...phoenixStatus,
        state: 'stale',
        errorMessage: 'No WebSocket tick received in >90s',
      };
    }
    return phoenixStatus;
  }, [phoenixStatus, nowMs]);

  const effectiveJupiterStatus = useMemo<SourceStatus>(() => {
    if (
      jupiterStatus.state === 'live' &&
      jupiterStatus.lastUpdatedAt &&
      nowMs - jupiterStatus.lastUpdatedAt > STALE_THRESHOLD_MS * 2
    ) {
      return {
        ...jupiterStatus,
        state: 'stale',
        errorMessage: 'Last successful Jupiter poll is >3m old',
      };
    }
    return jupiterStatus;
  }, [jupiterStatus, nowMs]);

  const items = useMemo(() => {
    const merged = [...phoenixItems, ...jupiterItems];
    // Mark stale if source is stale
    return merged.map((item) => {
      const sourceIsStale =
        item.source === 'phoenix'
          ? effectivePhoenixStatus.state === 'stale'
          : effectiveJupiterStatus.state === 'stale';
      return sourceIsStale ? { ...item, isStale: true } : item;
    });
  }, [phoenixItems, jupiterItems, effectivePhoenixStatus.state, effectiveJupiterStatus.state]);

  const pairs = useMemo(() => buildSentimentPairs(items), [items]);
  const watchlist = useMemo(() => new Set(watchlistIds), [watchlistIds]);

  return {
    items,
    pairs,
    phoenixStatus: effectivePhoenixStatus,
    jupiterStatus: effectiveJupiterStatus,
    watchlist,
    toggleWatchlist,
    phoenixReady,
    jupiterReady,
    allSourcesReady: phoenixReady && jupiterReady,
    refreshAll,
    isRefreshing,
    nowMs,
  };
}
