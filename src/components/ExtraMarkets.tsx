import { useMemo, useState } from 'react';
import { ExternalLink, Search } from 'lucide-react';
import { ExtraMarketsState, ExtraSource } from '../hooks/useExtraMarkets';
import { PoolSpot } from '../lib/extraMarkets';
import { formatPrice, formatRelativeAge, formatSignedPct, formatUsdCompact } from '../lib/format';
import { OpportunityItem } from '../types';

function SourcePill<T>({ label, source, nowMs }: { label: string; source: ExtraSource<T>; nowMs: number }) {
  return (
    <span className={`source-pill ${source.state}`}>
      {label} · {source.state}
      {source.lastUpdatedAt ? ` · ${formatRelativeAge(source.lastUpdatedAt, nowMs)}` : ''}
    </span>
  );
}

function PoolList({ pools }: { pools: PoolSpot[] }) {
  return (
    <div className="spot-grid">
      {pools.map((p) => (
        <a key={`${p.venue}-${p.address}`} className="spot-cell" href={p.url} target="_blank" rel="noreferrer">
          <span className="spot-pair">
            {p.pairLabel} <ExternalLink size={11} />
          </span>
          <strong>Vol {formatUsdCompact(p.volume24hUsd)}</strong>
          <span className="tool-muted">TVL {formatUsdCompact(p.tvlUsd)}</span>
        </a>
      ))}
    </div>
  );
}

function PoolCard({
  title,
  source,
  nowMs,
  filteredOut = false,
}: {
  title: string;
  source: ExtraSource<PoolSpot>;
  nowMs: number;
  filteredOut?: boolean;
}) {
  return (
    <div className="tool-card">
      <div className="tool-head">
        <h3>{title}</h3>
        <SourcePill label={title} source={source} nowMs={nowMs} />
      </div>
      {source.items.length > 0 ? (
        <PoolList pools={source.items} />
      ) : (
        <p className="tool-muted">
          {source.state === 'connecting'
            ? `Loading ${title} pools…`
            : filteredOut
              ? 'No pools match this panel filter.'
              : `${title} unavailable${source.errorMessage ? `: ${source.errorMessage}` : ''}. No figures are invented.`}
        </p>
      )}
      {source.state === 'stale' && (
        <p className="tool-muted">Showing last valid snapshot{source.errorMessage ? ` (${source.errorMessage})` : ''}.</p>
      )}
    </div>
  );
}

export function ExtraMarkets({
  items,
  extra,
  nowMs,
}: {
  items: OpportunityItem[];
  extra: ExtraMarketsState;
  nowMs: number;
}) {
  const phoenixByAsset = new Map(
    items.filter((i) => i.perp).map((i) => [i.assetTag.toUpperCase(), i.perp!]),
  );
  const velocity = extra.velocity;
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const match = (text: string) => !q || text.toLowerCase().includes(q);
  const velocityItems = useMemo(
    () => velocity.items.filter((v) => match(`${v.symbol} ${v.baseAsset} velocity`)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [velocity.items, q],
  );
  const filterPools = (pools: PoolSpot[]) =>
    pools.filter((pool) => match(`${pool.pairLabel} ${pool.venue} ${pool.address}`));

  return (
    <section className="trader-tools" aria-label="More Solana markets">
      <div className="tool-card extra-search-card">
        <div className="tool-head">
          <h3>More Solana markets</h3>
          <span className="tool-muted">Panel sources are searchable here; main feed scoring stays Phoenix + Jupiter.</span>
        </div>
        <label className="search-wrap">
          <Search size={13} />
          <input type="search" className="search-input" style={{ width: '100%' }}
            placeholder="Filter Velocity, Raydium, Meteora pools…"
            value={query} onChange={(e) => setQuery(e.target.value)}
            aria-label="Search additional Solana markets" />
        </label>
      </div>
      <div className="tool-card">
        <div className="tool-head">
          <h3>Velocity perps vs Phoenix</h3>
          <SourcePill label="Velocity" source={velocity} nowMs={nowMs} />
        </div>
        {velocityItems.length > 0 ? (
          <div className="heatmap-grid">
            <div>
              <h4>Market · mark · 24h</h4>
              {velocityItems.slice(0, 6).map((v) => {
                const phoenix = phoenixByAsset.get(v.baseAsset.toUpperCase());
                return (
                  <a key={v.symbol} className="heatmap-row" href={v.url} target="_blank" rel="noreferrer">
                    <span>
                      {v.symbol} {formatPrice(v.markPrice)}
                      {v.priceChange24hPct != null ? ` (${formatSignedPct(v.priceChange24hPct)})` : ''}
                    </span>
                    <strong>
                      {phoenix
                        ? `Phoenix ${formatPrice(phoenix.markPx)} · fund ${phoenix.fundingAprPct.toFixed(1)}% APR`
                        : 'No Phoenix pair'}
                    </strong>
                  </a>
                );
              })}
            </div>
            <div>
              <h4>Velocity funding 24h · OI long/short</h4>
              {velocityItems.slice(0, 6).map((v) => (
                <div key={v.symbol} className="heatmap-row">
                  <span>{v.symbol}</span>
                  <strong>
                    {v.funding24hFraction != null
                      ? `${formatSignedPct(v.funding24hFraction * 100)} / 24h`
                      : 'funding —'}{' '}
                    · OI {v.openInterestLongBase.toPrecision(3)}/{v.openInterestShortBase.toPrecision(3)}
                  </strong>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="tool-muted">
            {velocity.state === 'connecting'
              ? 'Loading Velocity perps…'
              : q && velocity.items.length > 0
                ? 'No Velocity markets match this panel filter.'
                : `Velocity unavailable in this browser${velocity.errorMessage ? `: ${velocity.errorMessage}` : ''}. Its Data API sends no CORS header, so browser fetches may be blocked; no figures are invented.`}
          </p>
        )}
        {velocity.state === 'stale' && (
          <p className="tool-muted">
            Showing last valid snapshot{velocity.errorMessage ? ` (${velocity.errorMessage})` : ''}.
          </p>
        )}
      </div>

      <PoolCard title="Raydium top pools by volume" source={{ ...extra.raydium, items: filterPools(extra.raydium.items) }} nowMs={nowMs} filteredOut={Boolean(q) && extra.raydium.items.length > 0} />
      <PoolCard title="Meteora DLMM top pools by volume" source={{ ...extra.meteoraDlmm, items: filterPools(extra.meteoraDlmm.items) }} nowMs={nowMs} filteredOut={Boolean(q) && extra.meteoraDlmm.items.length > 0} />
      <PoolCard title="Meteora DAMM v2 top pools by volume" source={{ ...extra.meteoraDamm, items: filterPools(extra.meteoraDamm.items) }} nowMs={nowMs} filteredOut={Boolean(q) && extra.meteoraDamm.items.length > 0} />
    </section>
  );
}
