import { ExtraMarketsState } from '../hooks/useExtraMarkets';
import { SpotContextState } from '../hooks/useSpotContext';
import { formatRelativeAge } from '../lib/format';
import { SourceStatus } from '../types';

interface Entry {
  label: string;
  state: string;
  detail: string;
  lastUpdatedAt: number | null;
  note?: string;
}

/** Every data source's health in one place, including panel-only sources. */
export function SourceOverview({
  phoenixStatus,
  jupiterStatus,
  spot,
  extra,
  nowMs,
}: {
  phoenixStatus: SourceStatus;
  jupiterStatus: SourceStatus;
  spot: SpotContextState;
  extra: ExtraMarketsState;
  nowMs: number;
}) {
  const entries: Entry[] = [
    {
      label: 'Phoenix Perps',
      state: phoenixStatus.state,
      detail: `${phoenixStatus.itemCount} markets`,
      lastUpdatedAt: phoenixStatus.lastUpdatedAt,
    },
    {
      label: 'Jupiter Prediction',
      state: jupiterStatus.state,
      detail: `${jupiterStatus.itemCount} events`,
      lastUpdatedAt: jupiterStatus.lastUpdatedAt,
    },
    {
      label: 'DexScreener spot',
      state: spot.state,
      detail: `${spot.spots.length} pairs`,
      lastUpdatedAt: spot.lastUpdatedAt,
    },
    {
      label: 'Velocity Perps',
      state: extra.velocity.state,
      detail: `${extra.velocity.items.length} markets`,
      lastUpdatedAt: extra.velocity.lastUpdatedAt,
      note: 'API sends no CORS header; may be unavailable in-browser',
    },
    {
      label: 'Raydium pools',
      state: extra.raydium.state,
      detail: `${extra.raydium.items.length} pools`,
      lastUpdatedAt: extra.raydium.lastUpdatedAt,
    },
    {
      label: 'Meteora DLMM',
      state: extra.meteoraDlmm.state,
      detail: `${extra.meteoraDlmm.items.length} pools`,
      lastUpdatedAt: extra.meteoraDlmm.lastUpdatedAt,
    },
    {
      label: 'Meteora DAMM v2',
      state: extra.meteoraDamm.state,
      detail: `${extra.meteoraDamm.items.length} pools`,
      lastUpdatedAt: extra.meteoraDamm.lastUpdatedAt,
    },
  ];

  return (
    <section className="source-overview" aria-label="All data source status">
      <span className="quick-filter-label">Sources</span>
      {entries.map((entry) => (
        <span
          key={entry.label}
          className="source-pill"
          title={entry.note ?? `${entry.label}: ${entry.state}`}
        >
          <span className={`source-dot ${entry.state}`} />
          <strong>{entry.label}</strong>
          <span className="mono" style={{ fontSize: 11 }}>
            {entry.state} · {entry.detail}
            {entry.lastUpdatedAt ? ` · ${formatRelativeAge(entry.lastUpdatedAt, nowMs)}` : ''}
          </span>
        </span>
      ))}
    </section>
  );
}
