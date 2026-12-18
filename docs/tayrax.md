# tayrax

A personalized crypto trading bot and monitoring dashboard, built as a PWA using TypeScript.
Hosted at [tayrax.github.io](https://tayrax.github.io).

> Named after the tayra — a fast and precise wild predator native to South America. Short, unique, and the GitHub organization was available.

---

## Goal

Build a web-based crypto monitoring and trading assistant that:
- Displays real-time price data for selected cryptocurrencies
- Runs entirely in the browser (PWA)
- Uses free public APIs — no paid subscriptions
- Starts simple (alerts) and evolves toward automated trading strategies

---

## Tech Stack

- **Language:** TypeScript
- **App type:** PWA (Progressive Web App)
- **Framework:** Svelte + Vite (see rationale below)
- **Hosting:** GitHub Pages (`tayrax.github.io`)

### Framework Rationale

The goal is a functional, useful UI without unnecessary complexity. Options considered:

| Option | Verdict |
|---|---|
| **Vanilla TypeScript** | Viable, but managing real-time DOM updates manually gets verbose quickly |
| **htmx** | Not suitable — designed for server-driven HTML, not client-side WebSocket apps |
| **Alpine.js** | Too limited for a reactive trading dashboard with complex state |
| **Preact** | No meaningful advantage over Svelte for this use case |
| **Svelte + Vite** | ✅ Chosen — compiles to plain JS (no framework at runtime), minimal bundle, clean reactive syntax |

**Why Svelte:**
- Reactivity is built into the language — no `useState`, no `useEffect`, no boilerplate
- The compiler produces plain JavaScript; there is no framework overhead at runtime
- Ideal for real-time dashboards where data changes frequently
- Gentle learning curve — the syntax is close to plain HTML + TypeScript

### Project Structure

High-level layout (see `CLAUDE.md` for the per-file breakdown):

```
tayrax/
├── src/
│   ├── lib/                 # Business logic: feeds, stores, alerts, indicators, proposals, analysis
│   ├── components/          # PriceCard, AlertForm, AlertList, Chart, CoinSelector, NavMenu
│   ├── App.svelte           # Persistent shell: feeds, alerts, proposals, view switching
│   ├── History.svelte       # Historical chart + analysis view
│   ├── Paper.svelte         # Paper trading view
│   ├── Logs.svelte          # Action log view
│   ├── System.svelte        # Diagnostics view
│   └── Help.svelte          # Help modal content
├── static/                  # PWA manifest, service worker, logos (Vite publicDir)
├── index.html               # Single app entry point
└── vite.config.ts
```

---

## Data Sources (Free APIs)

| API | Use case | Protocol |
|---|---|---|
| [CoinCap](https://docs.coincap.io/) | Real-time prices for most assets (removed: API key now required) | WebSocket + REST |
| [Binance](https://binance-docs.github.io/apidocs/spot/en/) | Real-time tickers, order book, candlesticks | WebSocket + REST |
| [CoinGecko](https://www.coingecko.com/api/documentation) | Market data, rankings, asset list (not used) | REST only |
| [Kraken](https://docs.kraken.com/api/) | Alternative exchange data | WebSocket + REST |

### Current usage
- **Binance WebSocket** → real-time prices (`@miniTicker`, the only price provider) and live candles for all chart intervals (combined kline stream)
- **Binance REST** → candle backfill on startup and History view data (`/api/v3/klines`)
- **CoinCap WebSocket** → removed (2026-12-17). It now rejects every connection without an API key, and the keyless v2 REST API is gone. The provider (`websocket.ts`), the `PRICE_PROVIDER` switch and the System view's CoinCap test were deleted.
- **CoinGecko REST** → dropped (decided 2026-12-17). Binance covers everything the app needs today. Revisit only if a feature needs data Binance lacks, such as market cap/rank on price cards or coin categories for the CoinSelector; that would also mean planning around the free-tier rate limit and, if a key is used, how to store it.
- **Kraken** → not used; listed as an alternative exchange

### Asset coverage
- CoinGecko: 15,000+ coins (most complete)
- CoinCap: ~3,000 coins (good altcoin coverage)
- Binance: ~400 pairs (top coins only, most liquid)

---

## Asset Configuration

Assets are defined in two layers — no separate implementation needed per coin:

- **`SUPPORTED_ASSETS`** (`src/lib/config.ts`) — the static registry of every coin the app knows about (currently 48). Adding a coin = adding its id here plus its Binance pair in `BINANCE_SYMBOL` (`src/lib/symbols.ts`).
- **`enabledAssets`** (`src/lib/enabled-assets.ts`) — the user's persisted selection, managed in the `CoinSelector` (removable chips for enabled coins plus a type-ahead "Add coin…" search). Only enabled coins are streamed, up to `MAX_ENABLED_ASSETS` (4) at a time. Bitcoin is mandatory and cannot be disabled; it is also the only coin enabled on first load.

A disabled coin keeps its stored history for 3 days, so re-enabling it within that window restores everything without a new backfill. After that its data is pruned on startup.

---

## Development Phases

### Phase 1 — Simple Alerts ✅ Completed (2026-04-14)
> The bot monitors prices and notifies the user. No trades are executed.

**Features (all implemented):**
- ✅ Connect to real-time WebSocket feeds with exponential-backoff reconnection (capped at 30s). Originally CoinCap for prices; prices now come from Binance (`src/lib/binance-price.ts`) behind the `PriceProvider` interface. CoinCap was removed on 2026-12-17 once it started requiring an API key. Candles come from Binance (`src/lib/binance.ts`)
- ✅ Display live prices for the user's enabled assets (see Asset Configuration)
- ✅ Alert rules (`src/lib/alerts.ts`, `evaluate()` + `EvalContext`):
  - ✅ Price threshold (`above`)
  - ✅ Price floor (`below`)
  - ✅ Price range (`range`)
  - ✅ % change /1h (`pctChange`) — backed by a 1h rolling history ring buffer in `src/lib/prices.ts`
  - ✅ Volume spike /1m (`volumeSpike`) — latest base volume ÷ median of previous ≥ multiplier (see `src/lib/volumes.ts`; requires ≥10 closed candles of warm-up)
- ✅ Browser notifications (`src/lib/notifications.ts`). Since 2026-12-17 they're shown through the service worker when available (needed on Chrome for Android), with one tag per alert so simultaneous alerts don't replace each other, and a `notificationclick` handler in `sw.js` that focuses or opens the app
- ✅ PWA: `static/manifest.json` + `static/sw.js` (stale-while-revalidate shell cache, last price snapshot persisted to `localStorage`, "cached" badge on stale cards)
- ✅ GitHub Pages deploy (`.github/workflows/deploy.yml`) — originally on every push to `main`; now triggered only by pushing a `release/<version>` tag. `check.yml` runs `make ci-check` on pushes and PRs to `main`
- ✅ SW update badge — the app polls for a new service worker every 30 minutes and shows an **update** badge in the header; clicking it activates the new version and reloads

**Why start here:**
- No exchange account needed
- Zero financial risk from bugs
- Validates the data pipeline before adding logic
- Already useful as a standalone tool

---

### Phase 2 — Technical Indicators ✅ Completed (2026-04-15)
> The bot calculates indicators from price data and generates trading signals.

**Implemented:**
- **SMA(20), SMA(50), EMA(12), EMA(26)** — `src/lib/indicators.ts`
- **RSI(14)** — Wilder smoothed averages
- **MACD(12,26,9)** — line, signal, histogram
- **Bollinger Bands(20)** — upper/middle/lower bands
- **Candlestick chart** — SVG-based, displays the last 60 candles with SMA/EMA/BB overlays and an RSI/MACD sub-pane (`src/components/Chart.svelte`). Per-chart interval selector (1m, 15m, 1h, 4h, 1d) and a ⚙ settings panel for indicator periods (per session, not persisted; affects only the chart overlays, not alerts or proposals)
- **Indicator-based alerts** — `rsiBelow`, `rsiAbove`, `macdCross`, `bbBreakout` added to `alerts.ts`, each evaluated on the candle interval chosen in the rule; `AlertForm.svelte` updated with grouped options
- **Multi-interval OHLCV candle stores** — `src/lib/candles.ts`: one store per interval in `CANDLE_INTERVALS` (`1m`, `15m`, `1h`, `4h`, `1d`), each a ring buffer of up to 200 candles per asset, persisted to `localStorage`. All intervals stream over one combined Binance kline WebSocket
- **Historical backfill** — `src/lib/backfill.ts`: fetches up to 200 candles per asset per interval from Binance REST on startup (intervals fetched sequentially, 300 ms apart) to seed indicators immediately. Closed candles only: the one in progress is skipped (since 2026-12-18)

**Added after Phase 2:**
- **History view** (`src/History.svelte`) — full-resolution historical chart with presets 1D, 3D, 1W, 1M, 6M, 1Y, 3Y, 5Y and ALL. Each preset fetches extra warm-up candles (never displayed) so indicators are accurate on every visible bar. Results are cached in IndexedDB with a TTL tied to the candle interval (`src/lib/history-cache.ts`, `src/lib/history-fetch.ts`)
- **History analysis panel** — on-demand scans of the loaded candles, each with a confidence badge and chart annotations:
  - Candle Patterns — 11 formations (Doji, Hammer, Engulfing, Star, Soldiers/Crows) (`src/lib/candle-patterns.ts`)
  - Support & Resistance — horizontal levels from clustered pivots (`src/lib/support-resistance.ts`)
  - Indicator Signals — candles where ≥2 independent indicator signals coincide (`src/lib/indicator-signals.ts`)
- **Views and navigation** — single-page shell (`App.svelte`) with Dashboard, Logs, System and History views switched from the logo dropdown (`NavMenu.svelte`), plus a Help modal
- **System view** (`src/System.svelte`) — browser capability checks, live WebSocket/REST connectivity tests, and a dead-pair check across all supported Binance pairs

---

### Phase 3 — Semi-Automatic Trading
> The bot suggests actions based on indicator signals. Order: 3a (proposals) → paper trading → 3b (real orders). Exchange integration and order execution are deferred to Phase 3b.

**Phase 3a — Trade Proposals ✅ Completed (2026-04-20) (no exchange account required):**
- `src/lib/proposals.ts` evaluates indicator state per asset on every price or volume update, using the stored candles, across all `CANDLE_INTERVALS`, and emits `TradeProposal` objects when signal conditions are met
- Signal triggers: RSI oversold/overbought, MACD bullish/bearish crossover, Bollinger Band breakout. Until 2026-12-18 the MACD alert and proposal fired on the histogram's sign rather than on a change of sign; both now use `macdCross` from `indicators.ts`, once per crossing
- Each proposal is logged via `logAction('tradeProposed', ...)` and appears on the Logs page with its interval shown as a badge
- Per-asset+interval+signal cooldown (`PROPOSAL_COOLDOWN_MS`, 30 min) prevents flooding the log. Saved in `localStorage` since 2026-12-18, so reloading doesn't repeat proposals or reopen simulated trades
- No exchange account or API key needed

**Paper Trading ✅ Built (2026-12-18), collecting results (no exchange account required):**
- Simulate trades from the proposals in `proposals.ts`, using live prices and no real money
- Track simulated positions, trade history and P&L
- Record every simulated trade in the action log, clearly marked as simulated

> **Moved ahead of Phase 3b (decided 2026-12-18).** It was part of Phase 4. It needs no exchange account or API key, and it shows whether the proposals are any good before real money is involved. Phase 3b keeps its name so existing references stay valid.
>
> Decisions (2026-12-18):
> - **Entry and exit:** every buy proposal opens a trade automatically, with at most one open position per coin and interval. A sell proposal for the same coin and interval closes it, or the user does by hand. This tests the signals, not the user's judgement. If buy and sell signals arrive together, an open position closes and no new one opens. There is no short selling.
> - **Size and costs:** 100 USDT per trade, 0.1% fee and 0.05% slippage per side. There is no account balance, so no signal is skipped for lack of funds.
> - **Time away:** gaps are accepted and shown. The app records how long each coin went unwatched (app closed, offline, coin disabled) on its positions, trades and totals. Replaying missed candles may come later.
> - **Measuring results:** per coin and interval, against buying the same amount at the first entry and holding it, with the same costs.

Implemented (2026-12-18):
- Rules in `src/lib/paper-trading.ts`, saved state in `src/lib/paper-store.ts`, log entries in `src/lib/paper-log.ts`, view in `src/Paper.svelte`. Connected in `runEvaluation` (`App.svelte`)
- Signals wait for a live price and up-to-date candles (`src/lib/candle-freshness.ts`), and missing candles are downloaded again on reconnect. Before this, alerts and proposals could fire on the previous session's data right after startup

Next: let it run for a few weeks and review the results against holding before deciding on Phase 3b.

**Phase 3b — Order execution (on hold, requires exchange API key):**
- Connect to exchange account via API key (Binance, Kraken, or Coinbase)
- Replace `logAction` call in proposal evaluation with an actual order submission
- User reviews open proposals and confirms/dismisses before orders execute
- Order history and basic P&L tracking

> **On hold (decided 2026-12-17).** Phase 3b is deliberately postponed; no work is planned on it for now. When it is picked up, start with a short design write-up before any code. It should answer:
> - **API key storage:** with no backend, the exchange key lives in the browser. Compare: key entered per session and kept only in memory; encrypted at rest with a user passphrase (Web Crypto); restricting the key on the exchange side (trade-only, no withdrawals, IP allowlist where possible). `CLAUDE.md` requires flagging any sensitive data before it goes into `localStorage`.
> - **Which exchange first:** Binance fits best (already the data source), but check whether its signed REST endpoints accept browser requests (CORS) for the needed calls.
> - **Confirm/dismiss flow:** how a proposal from `proposals.ts` becomes a user-confirmed order, and the new `LogKind` entries (trade confirmed, cancelled, order placed, filled).
> - **Safety limits** before any real order: max order size, a per-session enable switch, and the exchange's testnet first. Paper trading must be complete and its results reviewed before this phase starts.

---

### Phase 4 — Fully Automatic Trading
> The bot executes trades autonomously based on configured strategies.

**Features:**
- Define strategy rules (entry/exit conditions)
- Risk management: stop-loss, take-profit, max position size
- Strategy validation in the paper trading mode built before Phase 3b, extended to run the configured strategies
- Live trading mode with real exchange orders
- Audit log of all automated decisions

---

## Testing Strategy

### Unit tests (current)
Pure functions and Svelte store integration tests live alongside source files as `*.test.ts`. Framework: Vitest + jsdom. Run with `npm test`.

Covered: alerts, backfill, candles, candle patterns, enabled assets (load/fallbacks, toggle, cap, grace-period expiry, unsupported-coin detection), indicators, indicator signals, logs, paper trading (rules and store), prices, proposals, support/resistance, SW update, symbol check, symbols, volumes, and the two WebSocket feeds (`binance-price.ts`, `binance.ts`): URL building, message parsing, status transitions, stop/restart, and the reconnect backoff (500 ms doubling, 30 s cap, reset only after 10 s of stable connection).

Also covered: the History data layer. `history-cache.ts` is tested against an in-memory IndexedDB fake defined in its test file (no extra dependency): TTL expiry, keying, schema upgrade, connection reuse, and never throwing. `history-fetch.ts` is tested with the cache mocked: cache-first flow, request URL per preset, row parsing, errors, and `PRESET_CONFIG` invariants (≤ 1000 candles per request, ≥ 34 warm-up candles for MACD).

Also covered: `notifications.ts` (permission states, prompt only when undecided, notify only when granted, service-worker path with constructor fallback, per-alert tags, unsupported browsers). Not unit-tested: the `notificationclick` handler in `static/sw.js` (no SW test harness). Every `src/lib` module with logic now has unit tests; `chart-annotations.ts`, `config.ts` and `provider.ts` are types and constants only.

### Component tests (current)
`@testing-library/svelte` tests for `PriceCard`, `AlertForm`, `AlertList` and `CoinSelector`, plus app-level smoke tests (`App.test.ts`, `App.update-badge.test.ts`) `Logs.test.ts`, `Paper.test.ts` and `App.paper.test.ts` (price feed → proposals → simulated trades, with fake sockets and REST). Tests rendering, user interactions, and store-driven updates.

### E2E tests (deferred — decided 2026-12-17)
Full browser automation with [Playwright](https://playwright.dev) was considered and deferred. It would cover what unit tests can't: `static/sw.js` (offline shell, update badge, `notificationclick`), the `App.svelte` wiring from price feed to alert to notification and log, the production build, and narrow-viewport layout. Costs that tipped the decision: a new dev dependency plus a browser download, roughly 1–2 minutes more per CI run, and Chromium being unreliable on the 2 GB dev machine. If revisited, the plan is about 5 Chromium-only tests against `vite preview` with Binance faked via `page.route` / `page.routeWebSocket`, run as a separate CI job. E2E can't verify Android notifications; that still needs a real device.

---

## Notes

- CORS: Binance allows direct browser requests — no proxy needed for public data
- WebSocket reconnection logic is required (auto-reconnect on disconnect)
- CoinGecko (not used): free tier is 30 req/min without key, 50 req/min with free API key
- For Phase 3+: exchange API keys must be stored securely (never committed to git)
- Altcoins = all cryptocurrencies that are not Bitcoin (Ethereum, Solana, Cardano, XRP, DOGE, etc.)

---

## Deferred Ideas

Ideas that came up during development and are worth revisiting, but not prioritized yet.

### Stablecoin de-peg monitoring ✅ (minimal version, 2026-12-17)

Stablecoins were excluded from `SUPPORTED_ASSETS` because a $1 peg makes price cards, charts and indicators uninteresting, but de-peg events are a real risk signal (USDC briefly hit ~$0.87 during the SVB collapse, March 2023).

Implemented:
- `usd-coin` (`USDCUSDT`) added, in a new **Stablecoin** category. It is the most liquid stablecoin pair on Binance (~$2B/24h).
- `evaluateProposals` skips stablecoins (`isStablecoin` in `coin-categories.ts`).
- Users watch it with two existing alerts (`below 0.99`, `above 1.01`), documented in README and Help.

Findings that shaped it:
- **Quoted in USDT, not USD.** A USDT de-peg shows as USDC *above* 1 (and inflates every other price), so monitoring must be two-sided.
- **DAI**: `DAIUSDT` is `BREAK` (checked 2026-12-17), so the original plan to add it is dropped. **USDT** has no pair, being the quote currency.
- Other pairs trading today: FDUSD, USD1 (decent volume); USDe, TUSD (negligible volume). Not added.

Deferred: a dedicated "outside band" alert kind (one rule instead of two; the existing `range` kind fires *inside* the band); hiding indicators for flat series.

### SUPPORTED_ASSETS maintenance: Binance symbol drift

The `BINANCE_SYMBOL` map in `src/lib/symbols.ts` is a static snapshot. Exchange listings change over time — pairs get delisted, renamed, or added. Current known cases:
- **XMR** — delisted from Binance in 2024; `XMRUSDT` no longer streams data.
- **BSV** — delisted from Binance in 2019; would silently produce no data if added.
- **Fixed 2026-12-17** (found by the System view's pair check; `MATICUSDT`, `FTMUSDT`, `EOSUSDT`, `TONUSDT`, `MKRUSDT` all in `BREAK`; `MNTUSDT` never listed):
  - Remapped, keeping the asset id (1:1 token migrations, so saved history stays comparable): `polygon` → `POLUSDT` (MATIC → POL), `fantom` → `SUSDT` (Fantom → Sonic), `eos` → `AUSDT` (EOS → Vaulta).
  - Removed from `SUPPORTED_ASSETS`: `toncoin` (halted, no successor pair), `maker` (MKR → SKY is 1:24,000, so remapping would mix price scales in saved history and alerts), `mantle` (no Binance spot pair).
  - On startup, the app prunes saved prices, candles, volumes and alert rules for any coin no longer in `SUPPORTED_ASSETS` (`findUnsupportedAssets` in `enabled-assets.ts`).

The app handles stale/missing symbols gracefully: `toBinanceSymbol` returns `null`, the stream filter drops it silently, and the price card shows "waiting for data" indefinitely. No crash, but also no alert that something is wrong.

✅ **Diagnostic added:** the System view's **Binance pairs** check (`src/lib/symbol-check.ts`) streams every `SUPPORTED_ASSETS` pair for up to 15 s, then asks REST `exchangeInfo` about each silent one and reports it as not listed, not trading, or quiet. It is on-demand only.

✅ **Automatic hint added:** a price card that gets no price for 10 minutes while the feed stays connected shows a hint pointing to that check (`src/lib/pair-health.ts`).

### Asset ids

The asset ids (e.g. `sei-network`, `immutable-x`) originally followed CoinCap's slug convention. Since CoinCap was removed they are opaque internal keys: only the `BINANCE_SYMBOL` mapping decides what is streamed. Don't rename an id to follow an exchange rebrand; saved prices, candles, alerts and enabled-coin settings are keyed by it. Remap its `BINANCE_SYMBOL` entry instead (as done for `polygon`, `fantom`, `eos`).

### CoinSelector UX at scale

Partly addressed: the `CoinSelector` is no longer a flat checkbox list. It shows enabled coins as chips and adds new ones through a type-ahead search over `SUPPORTED_ASSETS`, so list length no longer matters for layout. ✅ Search also matches tickers (`BNB`, `DOT`, `AVAX`) and shows them next to each suggestion (`src/lib/coin-search.ts`). ✅ Category chips (Layer 1, Layer 2, DeFi, Infra / AI, Gaming, Meme, Stablecoin) let users browse without knowing what to type (`src/lib/coin-categories.ts`, one hand-maintained category per coin).
