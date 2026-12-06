# Solana Perps and Prediction Markets Hackathon — Submission Draft

Deadline: 9 December 2026, 04:00 WIB (8 December 2026, 16:00 ET)
Status: draft only. Not registered, not submitted. Final submit needs Junes's
explicit approval after reviewing this draft and the live demo.

## Project name
Solana Opportunity Feed

## Tagline
Phoenix perps positioning vs Jupiter prediction probabilities, in one
auditable real-time feed.

## Links
- Live demo: https://vexorhq.github.io/solana-opportunity-feed/
- Repository: https://github.com/VexorHQ/solana-opportunity-feed

## Description (paste-ready)
**The question this answers:** could this be a real product that people will
actually use?

**Who uses it:** Solana traders who already watch Phoenix perpetuals and
Jupiter prediction markets. Their problem is not a lack of data. It is that
the two most useful sentiment views on Solana live in separate tabs, update
at different speeds, and cannot be compared or audited side by side.

**What it does:** Solana Opportunity Feed merges both venues into one ranked,
live feed. Phoenix shows how leveraged traders are positioned right now:
funding, open interest, mark vs oracle deviation, and volume. Jupiter shows
what the crowd thinks will happen: event probabilities, price movement, and
liquidity. Every opportunity carries a deterministic score with direction,
strength, risk, plain-language reasons, and the full component breakdown, so
a trader can decide in seconds and an analyst can audit exactly why it
ranked there.

**Why it belongs on Solana:** the product only exists because Solana has
live perps and prediction markets with public, keyless data. It streams
Phoenix markets over WebSocket, polls Jupiter prediction events over REST,
and deep-links every opportunity back to the exact market on the venue where
the user acts. Remove Solana and there is no product left.

**Proof it works end to end:** the demo is public and live, the repository
is public, scoring and normalization are covered by unit tests, and source
freshness is always visible. If a venue fails or goes stale, the interface
says so and shows the last valid snapshot instead of inventing numbers. A
sentiment pairs view lines up overlapping assets across both venues with an
explicit warning that the contracts are not equivalent and the gap is not a
risk-free hedge.

No wallet connection, no signatures, and no trading execution inside the
app. The feed finds and explains the opportunity; the venue executes it.

## What was built during the hackathon
- Live Phoenix perps ingestion (REST metadata + WebSocket market stream).
- Live Jupiter prediction ingestion (events, sub-markets, orderbook).
- Deterministic scoring formulas for perps and prediction markets with
  auditable components; unit tests covering scoring, normalization, search, URL state, and trader tools.
- Ranked feed with one-click presets (Semua, Peluang kuat, Risiko rendah,
  Likuid, Funding ekstrem, Expiry dekat, Watchlist), SOL/BTC/ETH/JUP/BONK
  asset chips, Phoenix/Jupiter/Paired source chips, clear reset, venue/
  strength/risk filters, search, watchlist, URL-synced filter state, and
  responsive desktop/mobile layouts with scrollable chip rows.
- Market detail panel with metrics, 10-second orderbook refresh with age/cumulative depth/snapshot walk estimate, all Jupiter sub-markets, full resolution rules, local+UTC expiry, and score audit.
- Cross-venue sentiment pairs view with non-equivalence warnings.
- Methodology page documenting endpoints, weights, and limitations.
- Honest stale/unavailable source handling with cached last-valid snapshots.
- Solana spot context from the public DexScreener API (deepest Solana pair
  for SOL/JUP/ETH/BONK/PYTH/RAY: price, 24h change, liquidity, volume).
- More Solana markets: Velocity perps compared against Phoenix (mark, 24h
  funding, long/short open interest) and top pools by 24h volume from
  Raydium, Meteora DLMM, and Meteora DAMM v2, each with honest
  live/stale/unavailable status. Velocity's Data API sends no CORS header,
  so its panel may report unavailable in-browser rather than invent figures.
- Phoenix funding/open-interest heatmap (funding extremes, largest OI,
  mark/oracle deviation, crowded long/short counts).
- Position risk calculator (entry auto-filled from selected Phoenix mark)
  and prediction payoff calculator (price auto-filled from selected Jupiter
  quote), both with explicit estimate disclaimers.
- Local global + per-market alerts (in-browser only; browser notifications
  opt-in with dedupe/cooldown), filtered-feed CSV export, keyboard-operable
  rows/cards, skip link, reduced-motion support, and panel error boundaries.
- One source-status overview for Phoenix, Jupiter, DexScreener, Velocity,
  Raydium, and Meteora, plus a unified additional-market list sharing the
  main search and liquidity/volume filters, with source chips, the same
  watchlist, unscored CSV export, detail view, and local volume/liquidity
  alerts. Additional items carry no main score, by design.
- Local forward score journal (top-20 snapshots, throttled and capped,
  validated localStorage) with a descriptive summary — explicitly not a
  backtest or accuracy claim — plus dismissible first-visit onboarding and
  GitHub Actions CI (test + build).
- Session trend sparklines (page-open samples only, labeled as such),
  prediction expiry calendar from verified Jupiter close-time fields,
  watchlist summary, copy-link sharing of view/filter/detail state,
  compact density mode, minimum liquidity-proxy/volume filters, and a
  selected-market risk panel with crowded/thin warnings.

## How it works
Static React/Vite app, no backend. Phoenix markets stream over WebSocket;
Jupiter events are polled over REST. Responses are validated, normalized
(including micro-USD units), scored by transparent formulas, and rendered
with source freshness. Watchlist and snapshot cache live in localStorage.

## Limitations (stated honestly)
- Scores are heuristics for triage, not trading signals or financial advice.
- Phoenix and Jupiter contracts on overlapping assets are not equivalent;
  sentiment gaps are context, not arbitrage.
- No long history or backtest in this version; the local forward journal is
  descriptive only and does not prove signal accuracy.
- Public API availability and rate limits can degrade freshness; the UI
  labels stale data instead of hiding it.

## Demo script (60-90 seconds)
1. Open the live demo. Point at the source status pills: both venues live,
   with data age.
2. Scroll the ranked feed. Open the top item: direction, strength, risk,
   reasons, and the component audit.
3. Show a Phoenix detail: funding, open interest, mark/oracle deviation,
   orderbook, then the deep-link button to Phoenix.
4. Show a Jupiter detail: probability, movement, liquidity, deep-link.
5. Open Sentiment Pairs: same asset, two venues, non-equivalence warning.
6. Open Methodology: formulas, endpoints, limitations.
7. Close: one feed, two sentiment views, every score auditable.

## Checklist before submit
- [ ] Junes reviews live demo on phone and desktop.
- [ ] Register on hackathons.solana.com (email link) as Vexor.
- [ ] Confirm payout/KYC terms for winners if the site states them.
- [ ] Paste description, demo link, and repo link into Submit Project.
- [ ] Final submit only after Junes's explicit yes.
