export function MethodologyView() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="methodology-grid">
        <section className="method-card">
          <h3>Live Data Sources & Transport</h3>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
            All market metrics are fetched directly from public, keyless Solana protocol APIs in
            the browser—no fabricated figures, no backend proxy, and no wallet signatures.
          </p>
          <div className="method-formula mono">
            <div>• Phoenix Metadata: GET https://perp-api.phoenix.trade/<wbr />v1/<wbr />view/<wbr />markets</div>
            <div>• Phoenix Live Stream: wss://perp-api.phoenix.trade/<wbr />v1/<wbr />ws (channel: market)</div>
            <div>• Phoenix L2 Book: GET https://perp-api.phoenix.trade/<wbr />v1/<wbr />view/<wbr />orderbook/<wbr />{'{symbol}'}</div>
            <div>• Jupiter Events: GET https://api.jup.ag/<wbr />prediction/<wbr />v1/<wbr />events</div>
            <div>• Velocity Perps: GET https://data.velocity.exchange/<wbr />stats/<wbr />markets (no CORS header; may show unavailable in-browser)</div>
            <div>• Raydium Pools: GET https://api-v3.raydium.io/<wbr />pools/<wbr />info/<wbr />list (top by 24h volume)</div>
            <div>• Meteora DLMM Pools: GET https://dlmm.datapi.meteora.ag/<wbr />pools (top by 24h volume)</div>
            <div>• Meteora DAMM v2 Pools: GET https://damm-v2.datapi.meteora.ag/<wbr />pools (top by 24h volume)</div>
            <div>• Jupiter L2 Book: GET https://api.jup.ag/<wbr />prediction/<wbr />v1/<wbr />orderbook/<wbr />{'{marketId}'}</div>
            <div>• Solana Spot: GET https://api.dexscreener.com/<wbr />tokens/<wbr />v1/<wbr />solana/<wbr />{'{mint}'} (deepest pair per token)</div>
          </div>
          <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
            If a live endpoint fails or times out, the app displays the source as{' '}
            <strong>Stale</strong> (falling back to the last valid browser snapshot in{' '}
            <code>localStorage</code>) or <strong>Unavailable</strong> with the concrete HTTP/network
            error.
          </p>
        </section>

        <section className="method-card">
          <h3>Phoenix Perps Deterministic Score (0–100)</h3>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
            Measures derivatives positioning extremity, price impulse, oracle dislocation, and real
            turnover depth. Phoenix baseline neutral funding is +0.00125%/h (+10.95% APR).
          </p>
          <div className="method-formula mono">
            <div>1. Funding Deviation (0–32): min(32, |APR - 10.95%| / 45% × 32)</div>
            <div>2. 24h Impulse (0–28): min(28, |24h Change%| / 15% × 28)</div>
            <div>3. Mark/Oracle Basis (0–18): min(18, |Basis bps| / 25 × 18)</div>
            <div>4. Liquidity Conviction (0–22): log10(24h Vol) [14] + log10(OI USD) [8]</div>
          </div>
          <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
            <strong>Perps Risk (0–100):</strong> Combines thin 24h turnover (&lt;$25K = 35 pts),
            funding crowding extremity (25), mark/oracle dislocation &amp; after-hours equity/commodity
            status (30), and volatility/OI cap utilization (20). Low &lt;32, Medium 32–59, High ≥60.
          </p>
        </section>

        <section className="method-card">
          <h3>Jupiter Prediction Deterministic Score (0–100)</h3>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
            Evaluates real-money event liquidity, probability skew conviction, fresh 24h flow
            velocity, quote spread tightness, and live session odds drift.
          </p>
          <div className="method-formula mono">
            <div>1. 24h Volume (0–35): log10(24h USD Vol) scaled $100 → $10M</div>
            <div>2. Odds Conviction (0–20): |Yes% - 50%| / 40% × 20 (×0.35 if ≥96% or ≤4%)</div>
            <div>3. Turnover Velocity (0–20): min(20, (24h Vol / Total Vol) × 100)</div>
            <div>4. Quote Tightness (0–15): (1 - min(Spread¢, 10) / 10) × 15</div>
            <div>5. Session Odds Move (0–10): min(10, |Session Δ pp| × 2)</div>
          </div>
          <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
            <strong>Prediction Risk (0–100):</strong> Combines bid-ask slippage spread (0–40), thin
            24h volume (&lt;$5K = 35 pts), and binary expiry/tail concentration (0–25).
          </p>
        </section>

        <section className="method-card">
          <h3>Cross-Venue Pairing &amp; Limitations</h3>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <li>
              <strong>Non-equivalent payoffs:</strong> Perpetual futures track continuous spot/index
              returns with funding payments; prediction markets settle binary 0/100¢ outcomes on
              discrete date rules. Divergence is a sentiment cue, never a risk-free hedge.
            </li>
            <li>
              <strong>Session-only probability delta:</strong> Jupiter’s public events endpoint
              provides live bid/ask quotes and 24h volume without historical candle arrays, so
              session odds delta (pp) starts at 0.0 on first browser capture and updates as local
              snapshots accumulate.
            </li>
            <li>
              <strong>Read-only &amp; non-custodial:</strong> The application never requests a
              wallet connection, transaction signature, private key, or seed phrase, and never
              executes trades internally.
            </li>
          </ul>
        </section>

        <section className="method-card">
          <h3>Trader Tools</h3>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <li><strong>Spot context:</strong> deepest DexScreener Solana pair for SOL, JUP, ETH, BONK, PYTH, RAY — price, 24h change, liquidity, volume, with live/stale/unavailable status.</li>
            <li><strong>Funding &amp; OI heatmap:</strong> Phoenix funding extremes vs the +10.95% APR baseline, largest open interest, largest mark/oracle deviation.</li>
            <li><strong>Calculators:</strong> position risk (entry auto-filled from selected Phoenix mark; simplified isolated-margin estimate, 0.5% maintenance; ignores fees/funding/tiers) and prediction payoff (stake + Yes/No cents auto-filled from selected Jupiter quote; shares, max payout/profit/loss, break-even probability, before fees/spread/slippage). Educational only.</li>
            <li><strong>Local alerts &amp; CSV:</strong> global threshold alerts plus per-market alerts created from the inspector run in-browser (validated localStorage, no server); extreme Yes probability is two-tailed (≤100−x% or ≥x%). Browser notifications are opt-in only with 15-minute dedupe/cooldown per alert. Filtered feed exports to CSV. Keyboard: / focuses search, 1/2/3 switch views, Enter/Space opens a focused feed row/card.</li>
            <li><strong>Session trend sparklines:</strong> mark price / Yes probability sampled while the page stays open (throttled, capped). Table, inspector, and watchlist share one page-open baseline (perp %, prediction pp). Session trend only — not long history or candles; the scoring session-odds component separately uses the first local capture.</li>
            <li><strong>Expiry calendar &amp; watchlist:</strong> soonest Jupiter close times from the events API close-time fields; watchlist summary shows saved count, average strength, strongest market, and average page-open move.</li>
            <li><strong>Density, filters &amp; sharing:</strong> compact table mode, minimum liquidity-proxy (perp open interest / prediction total volume — a proxy, not orderbook depth) and minimum 24h volume filters, copy-link for the current view/filter/detail state.</li>
            <li><strong>Selected-market risk panel:</strong> funding, mark/oracle deviation, liquidity proxy, volume, and crowded/thin/stale warnings for the inspected market.</li>
            <li><strong>Inspector orderbook:</strong> refreshes every 10 seconds with fetched-age and cumulative depth. The USD walk estimate is a snapshot calculation from displayed levels (Phoenix asks/bids; Jupiter displayed bids only, not an executable quote) and ignores fees, latency, and hidden liquidity. All Jupiter sub-markets are listed, resolution rules expand in full, and expiry shows local time plus UTC.</li>
            <li><strong>Filter presets:</strong> Semua (reset), Peluang kuat (strength ≥65), Risiko rendah (Low risk, lowest-risk sort), Likuid (liquidity proxy and 24h volume ≥$100k), Funding ekstrem (Phoenix funding APR ≥30 points from the +10.95% baseline), Expiry dekat (Jupiter close within 7 days, soonest first), Watchlist (saved only). Presets compose with SOL/BTC/ETH/JUP/BONK asset chips and sync to the URL.</li>
            <li><strong>Units:</strong> Phoenix OI is USD; Velocity OI long/short is base units and its funding is % per 24h — not directly comparable with Phoenix OI USD or APR. Jupiter spread/payoff prices are cents; prediction liquidity proxy is total volume, not depth. Pool TVL/volume and DexScreener liquidity/volume are USD.</li>
            <li><strong>Unified additional sources:</strong> DexScreener, Velocity, Raydium, and Meteora items share the main search query and liquidity/volume thresholds, with source chips, saved-only filter, the same watchlist, unscored CSV export, a simple detail view, and local volume/liquidity alerts. They are not merged into the scored feed and carry no strength/risk score. Velocity OI notional used for filtering is a derived approximation (mean long/short base OI × mark), labeled as such. Velocity sends no CORS header, no proxy is used, and it may be unavailable in-browser.</li>
            <li><strong>Local forward score journal:</strong> top-20 main-feed markets are snapshot at most every 5 minutes, capped at 600 entries in validated localStorage. The summary is descriptive only — not a backtest, win rate, or accuracy proof.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
