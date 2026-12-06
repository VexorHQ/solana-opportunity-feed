# Solana Opportunity Feed — Phoenix Perps × Jupiter Prediction

A responsive, static web terminal that aggregates live Solana market data from **Phoenix Perpetuals**, **Jupiter Prediction Markets**, **DexScreener** spot pairs, **Velocity** perps, and **Raydium / Meteora** pools. The scored main feed compares Phoenix derivatives positioning against Jupiter prediction odds using **auditable deterministic formulas**; the other sources form a unified additional-market list (shared search, source filter, watchlist, CSV export, detail view, volume/liquidity alerts) with honest live/stale/unavailable status — deliberately unscored, since their units and mechanics differ.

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

Because `vite.config.ts` sets `base: './'` and data is fetched directly from public endpoints in the browser (Velocity excepted — see its CORS note below), the generated `dist/` directory can be hosted on any static host (GitHub Pages, Cloudflare Pages, Netlify, Vercel, or `npx serve dist`).

---

## Live Data Sources

All sources below were tested live from this workspace on 2026-12-06 and are **keyless**. CORS is `access-control-allow-origin: *` except Velocity, whose Data API sends no CORS header:

| Source | Endpoint | Transport | Keyless? | Data Retrieved |
| --- | --- | --- | --- | --- |
| **Phoenix Perps** | `https://perp-api.phoenix.trade/v1/view/markets` | REST | Yes | Active market symbols (115 total), asset classes, OI caps, leverage tiers, after-hours status |
| **Phoenix Perps** | `wss://perp-api.phoenix.trade/v1/ws` (`channel: "market"`) | WebSocket | Yes | Real-time `markPx`, `oraclePx`, `midPx`, `prevDayPx`, `funding` (1h %), `openInterest`, `dayNtlVlm` |
| **Phoenix Perps** | `https://perp-api.phoenix.trade/v1/view/orderbook/{symbol}` | REST | Yes | On-demand L2 bids/asks & spread bps inside Market Detail |
| **Jupiter Prediction** | `https://api.jup.ag/prediction/v1/events` | REST | Yes | Active prediction events (`crypto`, `economics`, `finance`, `tech`), binary Yes/No quotes, 24h & total USD volume, rules |
| **Jupiter Prediction** | `https://api.jup.ag/prediction/v1/orderbook/{marketId}` | REST | Yes | On-demand Yes/No orderbook depth in Market Detail |
| **DexScreener** | `https://api.dexscreener.com/tokens/v1/solana/{mint}` | REST | Yes | Deepest Solana spot pair for SOL/JUP/ETH/BONK/PYTH/RAY: price, 24h change, liquidity, volume |
| **Velocity** | `https://data.velocity.exchange/stats/markets` | REST | Yes | Perp mark/oracle, 24h change, 24h funding, long/short OI. **No CORS header** — browser fetch may be blocked; panel then reports unavailable, never invented figures |
| **Raydium** | `https://api-v3.raydium.io/pools/info/list` | REST | Yes | Top pools by 24h volume with TVL |
| **Meteora DLMM** | `https://dlmm.datapi.meteora.ag/pools` | REST | Yes | Top DLMM pools by 24h volume with TVL |
| **Meteora DAMM v2** | `https://damm-v2.datapi.meteora.ag/pools` | REST | Yes | Top DAMM v2 pools by 24h volume with TVL |

### Verified Deep-Links
- **Phoenix Perps:** `https://www.phoenix.trade/{symbol}` (e.g. `https://www.phoenix.trade/BTC`)
- **Jupiter Prediction:** `https://jup.ag/prediction/{eventId}` (e.g. `https://jup.ag/prediction/POLY-89502`)

### Resilience & Honest Degradation
- Every HTTP request uses an `AbortController` timeout (8–10s) and bounded retry logic (`maxRetries: 1` for transient errors; immediate fail on `4xx` except `429`).
- Malformed, `NaN`, non-positive price, or closed-market records are filtered out and counted in `droppedCount`.
- Source health for all seven sources is shown in one overview strip, plus per-panel status.
- Valid snapshots are cached locally in `localStorage` and runtime-validated on read; corrupt entries are dropped. If a live feed fails or rate-limits, the UI either displays the cached snapshot explicitly labeled **Stale** with its capture timestamp, or marks the source **Unavailable** with the concrete error—never substituting fabricated numbers.

---

### Units (read before comparing venues)
- Phoenix funding is % per hour and annualized APR %; Phoenix open interest is shown in USD.
- Velocity funding is the 24h fraction converted to % per 24h; Velocity open interest long/short is in **base units** (e.g. SOL), not USD — do not compare it directly with Phoenix OI USD.
- Jupiter probabilities are %; spreads and payoff prices are cents (¢); prediction liquidity proxy is total traded volume USD, not orderbook depth.
- Pool TVL/volume (Raydium/Meteora) and DexScreener liquidity/volume are USD.
- Session trend delta is perp price % and prediction odds percentage points (pp), since page open only.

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
- **Position risk calculator:** capital, leverage, entry (auto-filled from the selected Phoenix mark), direction, risk % → notional, size, stop, risk USD/%, simplified isolated-margin liquidation estimate (0.5% maintenance; ignores fees/funding/tiers; educational only). **Prediction payoff calculator:** stake + Yes/No price in cents (auto-filled from the selected Jupiter quote) → shares, max payout/profit/loss, break-even probability, before fees/spread/slippage.
- **Local alerts:** global thresholds (strength / |funding APR| / two-tailed extreme Yes probability) plus **per-market alerts** created from the inspector. Evaluated in-browser, settings in validated `localStorage`, no server. Browser notifications are opt-in only, deduped with a 15-minute cooldown per alert.
- **CSV export** of the currently filtered feed. **Keyboard:** `/` focuses search, `1`/`2`/`3` switch Feed/Pairs/Methodology.
- **Session trend sparklines:** mark price / Yes probability (and funding APR / spread in the inspector) sampled while the page stays open, throttled and capped — explicitly labeled session trend, not long history. Table, inspector, and watchlist all report the same page-open delta (perp price %, prediction odds pp) from one shared baseline; the scoring session-odds component separately uses the first local capture.
- **Prediction expiry calendar:** soonest Jupiter close times from the verified `metadata.closeTime` (ISO) / sub-market `closeTime` (epoch seconds) fields; past or unknown close times are excluded, never estimated.
- **Watchlist summary:** saved count, average strength, strongest saved market, average page-open move.
- **Copy link:** copies the current view/filter/detail URL state for sharing.
- **One-click filter presets:** Semua, Peluang kuat (strength ≥65), Risiko rendah, Likuid (liquidity proxy + 24h volume ≥$100k), Funding ekstrem (Phoenix funding APR ≥30 points from the +10.95% baseline), Expiry dekat (Jupiter close time within 7 days, soonest first), and Watchlist — plus SOL/BTC/ETH/JUP/BONK asset chips, Phoenix/Jupiter/Paired source chips, a clear Reset filter button, active-state highlighting, and horizontally scrollable chip rows on mobile. Presets change the real filters and URL state (`funding=extreme`, `expiry=soon`, preset sorts) and compose with the asset chips.
- **Compact density mode** for monitoring many markets, plus **minimum liquidity-proxy** (perp open interest / prediction total volume) and **minimum 24h volume** filters — all reflected in the URL.
- **Selected-market risk panel:** funding, mark/oracle deviation, liquidity proxy, volume, and crowded/thin/stale warnings for the inspected market.
- **Inspector depth:** orderbook refreshes every 10 seconds with fetched-age, cumulative depth, and a simple snapshot walk/slippage estimate for a chosen USD notional (Jupiter shows displayed bid depth only, not an executable quote). All Jupiter sub-markets are listed, resolution rules expand in full, and expiry shows local time plus UTC.
- **Unified additional markets:** Velocity/Raydium/Meteora/DexScreener items share the main search query and liquidity/volume thresholds, with source chips, saved-only filter, the same watchlist, CSV export (marked unscored), a simple detail view, and local volume/liquidity alerts. They are not merged into the scored feed and carry no strength/risk score — that boundary is stated in the UI. Velocity OI notional shown for filtering is a derived approximation (mean long/short base OI × mark), labeled as such.
- **Local forward score journal:** top-20 main-feed markets snapshot at most every 5 minutes, capped at 600 entries in validated `localStorage`, with a descriptive summary (batches, unique markets, first→latest strength/price-or-odds move). Explicitly not a backtest, win rate, or accuracy proof.
- **First-visit onboarding:** short dismissible explainer (score limits, unscored additional sources, read-only), remembered locally.
- **CI:** GitHub Actions runs `npm ci`, `npm test`, and `npm run build` on push/PR. Light component tests use server rendering, no extra test dependencies.
- **Accessibility & resilience:** keyboard-operable feed rows/cards (Enter/Space), visible focus, skip link, reduced-motion support, and panel-level error boundaries.

## Limitations & Disclosures

- **Not Financial Advice / Not Arbitrage:** Phoenix perpetual futures and Jupiter prediction contracts have different settlement mechanics, expiries, and liquidity depths. Cross-venue divergence highlights differing sentiment, not risk-free hedging.
- **Session-Scoped Probability Delta:** Jupiter's public `/prediction/v1/events` endpoint returns live quotes and 24h volume without historical probability candles; therefore, `Session Odds Δ` starts at `0.0 pp` on initial browser load and updates as local snapshots accumulate.
- **Browser Local Storage:** Watchlists, baselines, caches, and alert settings are stored locally (`localStorage`, runtime-validated on read) with no server persistence.
- **Velocity CORS:** its Data API sends no CORS header, so the Velocity panel may be unavailable in-browser even though the API itself is live.
- **No accuracy claim:** scores are deterministic triage heuristics. There is no long history or backtest; the local forward journal is only a descriptive foundation, so signal accuracy remains unproven.
