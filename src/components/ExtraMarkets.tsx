import { ExternalLink } from 'lucide-react';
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
}: {
  title: string;
  source: ExtraSource<PoolSpot>;
  nowMs: number;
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

  return (
    <section className="trader-tools" aria-label="More Solana markets">
      <div className="tool-card">
        <div className="tool-head">
          <h3>Velocity perps vs Phoenix</h3>
          <SourcePill label="Velocity" source={velocity} nowMs={nowMs} />
        </div>
        {velocity.items.length > 0 ? (
          <div className="heatmap-grid">
            <div>
              <h4>Market · mark · 24h</h4>
              {velocity.items.slice(0, 6).map((v) => {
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
              {velocity.items.slice(0, 6).map((v) => (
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
              : `Velocity unavailable in this browser${velocity.errorMessage ? `: ${velocity.errorMessage}` : ''}. Its Data API sends no CORS header, so browser fetches may be blocked; no figures are invented.`}
          </p>
        )}
        {velocity.state === 'stale' && (
          <p className="tool-muted">
            Showing last valid snapshot{velocity.errorMessage ? ` (${velocity.errorMessage})` : ''}.
          </p>
        )}
      </div>

      <PoolCard title="Raydium top pools by volume" source={extra.raydium} nowMs={nowMs} />
      <PoolCard title="Meteora DLMM top pools by volume" source={extra.meteoraDlmm} nowMs={nowMs} />
      <PoolCard title="Meteora DAMM v2 top pools by volume" source={extra.meteoraDamm} nowMs={nowMs} />
    </section>
  );
}
