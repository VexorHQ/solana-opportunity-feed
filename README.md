# Solana Opportunity Feed — Phoenix Perps × Jupiter Prediction

A responsive, static web terminal that aggregates live market streams from **Phoenix Perpetuals** and **Jupiter Prediction Markets** on Solana, comparing derivatives trader positioning against public prediction market odds using **auditable deterministic formulas**.

Built strictly as a read-only analytics desk: no wallet connection, no transaction signatures, no private keys or seed phrases, and no in-app trade execution.

---

## Running Locally & Static Deployment

### Prerequisites
- **Node.js** 18+ (verified on Node v24.22.1) and **npm**

### Commands
```bash
# Install dependencies
npm install

# Start local development server
npm run dev

# Run unit tests (Vitest)
npm test

# Type-check and build static production bundle into dist/
npm run build

# Preview the built static site locally
npm run preview
```

Because `vite.config.ts` sets `base: './'` and all data is fetched directly from CORS-enabled public endpoints in the browser, the generated `dist/` directory can be hosted on any static host (GitHub Pages, Cloudflare Pages, Netlify, Vercel, or `npx serve dist`).

---

## Live Data Sources

Both protocol APIs were tested live from this workspace and confirmed **keyless** and **CORS-enabled** (`access-control-allow-origin: *`):

| Source | Endpoint | Transport | Keyless? | Data Retrieved |
| --- | --- | --- | --- | --- |
| **Phoenix Perps** | `https://perp-api.phoenix.trade/v1/view/markets` | REST | Yes | Active market symbols (115 total), asset classes, OI caps, leverage tiers, after-hours status |
| **Phoenix Perps** | `wss://perp-api.phoenix.trade/v1/ws` (`channel: "market"`) | WebSocket | Yes | Real-time `markPx`, `oraclePx`, `midPx`, `prevDayPx`, `funding` (1h %), `openInterest`, `dayNtlVlm` |
| **Phoenix Perps** | `https://perp-api.phoenix.trade/v1/view/orderbook/{symbol}` | REST | Yes | On-demand L2 bids/asks & spread bps inside Market Detail |
| **Jupiter Prediction** | `https://api.jup.ag/prediction/v1/events` | REST | Yes | Active prediction events (`crypto`, `economics`, `finance`, `tech`), binary Yes/No quotes, 24h & total USD volume, rules |
| **Jupiter Prediction** | `https://api.jup.ag/prediction/v1/orderbook/{marketId}` | REST | Yes | On-demand Yes/No orderbook depth in Market Detail |

### Verified Deep-Links
- **Phoenix Perps:** `https://www.phoenix.trade/{symbol}` (e.g. `https://www.phoenix.trade/BTC`)
- **Jupiter Prediction:** `https://jup.ag/prediction/{eventId}` (e.g. `https://jup.ag/prediction/POLY-89502`)

### Resilience & Honest Degradation
- Every HTTP request uses an `AbortController` timeout (8–10s) and bounded retry logic (`maxRetries: 1` for transient errors; immediate fail on `4xx` except `429`).
- Malformed, `NaN`, non-positive price, or closed-market records are filtered out and counted in `droppedCount`.
- Valid snapshots are cached locally in `localStorage`. If a live feed fails or rate-limits, the UI either displays the cached snapshot explicitly labeled **Stale** with its capture timestamp, or marks the source **Unavailable** with the concrete error—never substituting fabricated numbers.

---

## Deterministic Scoring Methodology

All scores (`0–100`) and labels are computed deterministically in `src/lib/scoring.ts` and decomposed line-by-line in the Market Detail inspector.

### 1. Phoenix Perps
- **Signal Strength (0–100):**
  - **Funding Deviation (0–32 pts):** `min(32, |APR - 10.95%| / 45% × 32)` where `10.95% APR` (`+0.00125%/h`) is Phoenix's neutral baseline funding rate.
  - **24h Price Impulse (0–28 pts):** `min(28, |24h Change%| / 15% × 28)`.
  - **Mark / Oracle Basis (0–18 pts):** `min(18, |Basis bps| / 25 × 18)`.
  - **Volume & OI Depth (0–22 pts):** Log-scaled 24h notional volume (`0–14`) + Open Interest USD (`0–8`).
- **Direction Labels:** `Crowded Long`, `Crowded Short`, `Short Squeeze Setup` (price rising while funding remains deeply negative), `Bullish`, `Bearish`, or `Neutral`.
- **Risk Score (0–100):** Thin 24h turnover (`<$25K` = 35 pts), funding extremity (0–25), mark/oracle dislocation + after-hours commodity/equity band (0–30), and volatility/OI-cap utilization (0–20). Mapped to `Low` (`<32`), `Medium` (`32–59`), or `High` (`≥60`).

### 2. Jupiter Prediction
- **Signal Strength (0–100):**
  - **24h Event Volume (0–35 pts):** Log-scaled 24h USD flow (`$100` to `$10M`).
  - **Implied Odds Conviction (0–20 pts):** `min(20, |Yes% - 50%| / 40% × 20)` dampened by `×0.35` for extreme tails (`≥96%` or `≤4%`).
  - **Turnover Velocity (0–20 pts):** `min(20, (24h Vol / Total Vol) × 100)`.
  - **Quote Tightness (0–15 pts):** `(1 - min(Spread¢, 10) / 10) × 15`.
  - **Session Odds Move (0–10 pts):** `min(10, |Session Δ pp| × 2)` tracked against the earliest local `market_snapshots` capture.
- **Direction Labels:** `Yes Favored` (`≥62%`), `No Favored` (`≤38%`), or `Contested` (`38–62%`).
- **Risk Score (0–100):** Bid-ask spread slippage (0–40), thin 24h volume (`<$5K` = 35 pts), and binary expiry/tail concentration (0–25).

### 3. Cross-Venue Sentiment Pairing
Overlapping assets (`BTC`, `ETH`, `SOL`, `XRP`, `DOGE`, `HYPE`, `NVDA`, `GOLD`) pair Phoenix perpetual positioning with the highest-volume active Jupiter prediction event for that underlying, classifying sentiment as `Aligned Bullish`, `Aligned Bearish`, `Divergent`, or `Mixed / Neutral`.

---

## Trader Tools
- **Solana spot context:** deepest DexScreener Solana pair (public, keyless `GET https://api.dexscreener.com/tokens/v1/solana/{mint}`, verified live 2026-12-06) for SOL, JUP, ETH, BONK, PYTH, RAY — price, 24h change, liquidity, volume, deep-link, with live/stale/unavailable status and cached last-valid snapshot.
- **More Solana markets:** Velocity perps vs Phoenix (mark, 24h change, 24h funding, long/short OI from the public keyless `GET https://data.velocity.exchange/stats/markets`, verified 200 live 2026-12-06; the API sends no CORS header, so browser fetches may be blocked and the panel then reports unavailable honestly), plus top pools by 24h volume from Raydium (`api-v3.raydium.io`, CORS `*`), Meteora DLMM (`dlmm.datapi.meteora.ag`, CORS `*`), and Meteora DAMM v2 (`damm-v2.datapi.meteora.ag`, CORS `*`) with TVL, volume, deep-links, and live/stale/unavailable status per source.
- **Phoenix funding & OI heatmap:** funding extremes vs the +10.95% APR baseline, largest open interest, largest mark/oracle deviation, crowded long/short counts.
- **Position risk calculator:** capital, leverage, entry, direction, risk % → notional, size, stop, risk USD/%, simplified isolated-margin liquidation estimate (0.5% maintenance; ignores fees/funding/tiers; educational only).
- **Local threshold alerts:** strength / |funding APR| / extreme Yes probability (two-tailed: ≤100−x% or ≥x%), evaluated in-browser, settings in `localStorage`, no server; the full triggered list can be expanded.
- **CSV export** of the currently filtered feed. **Keyboard:** `/` focuses search, `1`/`2`/`3` switch Feed/Pairs/Methodology.
- **Session trend sparklines:** mark price / Yes probability (and funding APR / spread in the inspector) sampled while the page stays open, throttled and capped — explicitly labeled session trend, not long history. Table, inspector, and watchlist all report the same page-open delta (perp price %, prediction odds pp) from one shared baseline; the scoring session-odds component separately uses the first local capture.
- **Prediction expiry calendar:** soonest Jupiter close times from the verified `metadata.closeTime` (ISO) / sub-market `closeTime` (epoch seconds) fields; past or unknown close times are excluded, never estimated.
- **Watchlist summary:** saved count, average strength, strongest saved market, average page-open move.
- **Copy link:** copies the current view/filter/detail URL state for sharing.
- **One-click filter presets:** Semua, Peluang kuat (strength ≥65), Risiko rendah, Likuid (liquidity proxy + 24h volume ≥$100k), Funding ekstrem (Phoenix funding APR ≥30 points from the +10.95% baseline), Expiry dekat (Jupiter close time within 7 days, soonest first), and Watchlist — plus SOL/BTC/ETH/JUP/BONK asset chips, Phoenix/Jupiter/Paired source chips, a clear Reset filter button, active-state highlighting, and horizontally scrollable chip rows on mobile. Presets change the real filters and URL state (`funding=extreme`, `expiry=soon`, preset sorts) and compose with the asset chips.
- **Compact density mode** for monitoring many markets, plus **minimum liquidity-proxy** (perp open interest / prediction total volume) and **minimum 24h volume** filters — all reflected in the URL.
- **Selected-market risk panel:** funding, mark/oracle deviation, liquidity proxy, volume, and crowded/thin/stale warnings for the inspected market.

## Limitations & Disclosures

- **Not Financial Advice / Not Arbitrage:** Phoenix perpetual futures and Jupiter prediction contracts have different settlement mechanics, expiries, and liquidity depths. Cross-venue divergence highlights differing sentiment, not risk-free hedging.
- **Session-Scoped Probability Delta:** Jupiter's public `/prediction/v1/events` endpoint returns live quotes and 24h volume without historical probability candles; therefore, `Session Odds Δ` starts at `0.0 pp` on initial browser load and updates as local snapshots accumulate.
- **Browser Local Storage:** Watchlists and baseline snapshots (`market_snapshots`) are stored locally in the browser (`localStorage`) with no server persistence.
