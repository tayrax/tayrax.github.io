# CLAUDE.md — tayrax

Guidelines for working on this project. Read `docs/tayrax.md` for the full product plan.

---

## Project Overview

**tayrax** is a crypto monitoring and trading assistant PWA.
- Real-time price data via WebSocket (Binance)
- Historical and backfill market data via REST (Binance)
- No backend — runs entirely in the browser
- Hosted at `tayrax.github.io`

---

## Tech Stack

- **Language:** TypeScript (strict mode)
- **Framework:** Svelte + Vite
- **App type:** PWA (Service Worker + Web App Manifest)
- **Styling:** plain CSS or CSS custom properties — no UI framework, no Tailwind

---

## Project Structure

```
tayrax/
├── src/
│   ├── lib/
│   │   ├── config.ts         # SUPPORTED_ASSETS, MANDATORY_ASSET, windows, storage keys
│   │   ├── provider.ts       # PriceProvider interface + shared types (PriceTick, etc.)
│   │   ├── binance-price.ts  # Binance miniTicker price WebSocket (BinancePriceFeed implements PriceProvider)
│   │   ├── binance.ts        # Binance multi-interval kline WebSocket (BinanceKlineFeed — all CandleIntervals on one combined stream)
│   │   ├── symbols.ts        # Asset id ↔ Binance symbol mapping
│   │   ├── coin-search.ts    # toTicker() + searchAssets(): ranked coin search by id or ticker (used by CoinSelector)
│   │   ├── coin-categories.ts # CATEGORIES, ASSET_CATEGORY (one per coin, hand-maintained), assetsInCategory() for CoinSelector browsing
│   │   ├── pair-health.ts    # isPairSilent(): dead-pair heuristic for the PriceCard hint
│   │   ├── symbol-check.ts   # System-view diagnostic: detects dead/delisted Binance pairs (stream + REST exchangeInfo)
│   │   ├── prices.ts         # Price store + 1h rolling history + snapshot cache
│   │   ├── volumes.ts        # Volume store + volumeSpikeRatio
│   │   ├── alerts.ts         # Alert rule types, store, evaluate() — Phase 1 + indicator rules (Phase 2)
│   │   ├── paper-trading.ts  # Paper trading rules: pure functions over PaperState (applyProposals, closeManually, recordActivity, summarize)
│   │   ├── paper-store.ts    # Persisted, cross-tab synced store around paper-trading.ts
│   │   ├── paper-log.ts      # Action-log entries and formatting for simulated trades
│   │   ├── candle-freshness.ts # candlesAreCurrent(): gate that keeps signals off old or incomplete candles
│   │   ├── proposals.ts      # Trade proposal types, evaluateProposals(asset, interval, …), per-asset+interval+signal cooldown (Phase 3)
│   │   ├── notifications.ts  # Notifications: permission helpers + notify(title, body, tag) via SW registration, falling back to `new Notification()`
│   │   ├── logs.ts           # Action log store (ring buffer, cross-tab synced)
│   │   ├── candles.ts        # OHLCV candle store (ring buffer, CANDLE_HISTORY_MAX, persistence)
│   │   ├── backfill.ts       # Binance REST /api/v3/klines historical seed on startup
│   │   ├── history-cache.ts  # IndexedDB cache for History view (TTL-based, keyed by asset:preset)
│   │   ├── history-fetch.ts  # Binance REST fetch for History presets (display + warm-up candles, single call)
│   │   ├── indicators.ts     # SMA, EMA, RSI, MACD, Bollinger Bands (Phase 2)
│   │   ├── chart-annotations.ts # ChartAnnotation union type (CandleMarker, HLine, SignalZone) + IndicatorParams struct
│   │   ├── candle-patterns.ts   # detectCandlePatterns() — 11 single/multi-candle formations with confidence scoring
│   │   ├── support-resistance.ts # findSupportResistance() — pivot clustering → horizontal S/R levels
│   │   ├── indicator-signals.ts  # detectIndicatorSignals() — per-candle multi-signal convergence scoring
│   │   ├── sw-update.ts      # SW update check: updateWaiting store, watchForUpdates(), applyUpdate()
│   │   └── enabled-assets.ts # enabledAssets store (persisted), toggleAsset(), grace-period pruning
│   ├── components/
│   │   ├── PriceCard.svelte
│   │   ├── AlertForm.svelte
│   │   ├── AlertList.svelte
│   │   ├── NavMenu.svelte      # Clickable logo → dropdown nav; dispatches navigate event with view name
│   │   ├── CoinSelector.svelte # Enabled-coin chips + category browse chips + type-ahead search by id or ticker (searchAssets); bitcoin locked; MAX_ENABLED_ASSETS cap; calls toggleAsset
│   │   └── Chart.svelte        # SVG candlestick chart with SMA/EMA/BB overlays + RSI/MACD sub-pane; ⚙ settings panel for per-session indicator periods; exports indicator period props (bind:) + accepts annotations: ChartAnnotation[] prop for overlay rendering
│   ├── App.test.ts           # Root app smoke tests (mounts, layout, WebSocket stubbed)
│   ├── test-setup.ts         # Vitest global setup: jest-dom matchers + afterEach cleanup
│   ├── test-websocket.ts     # Controllable MockWebSocket for feed unit tests (records instances, simulateOpen/Message/Error/ServerClose)
│   ├── vitest-matchers.d.ts  # TypeScript augmentation for jest-dom matchers on Vitest's Assertion
│   ├── App.svelte            # Persistent shell: core logic + view switching (dashboard / logs / system / history / paper) + Help modal
│   ├── System.svelte         # System diagnostic view (browser caps + WS/REST tests + Binance pair check) — rendered by App
│   ├── Logs.svelte           # Action-log view (reverse-chrono, filter, clear) — rendered by App
│   ├── History.svelte        # Historical chart view (preset selector, asset dropdown, Chart with warm-up candles, Analysis panel) — rendered by App
│   ├── Paper.svelte          # Paper trading view (open positions, results vs holding, closed trades, reset) — rendered by App
│   ├── Help.svelte           # Help content — rendered inside App's modal overlay
│   ├── app.css
│   └── main.ts
├── static/                   # Vite publicDir — copied to site root at build
│   ├── manifest.json         # PWA manifest
│   ├── sw.js                 # Service worker (stale-while-revalidate shell); skipWaiting only on 'SKIP_WAITING' message; notificationclick focuses/opens the app
│   ├── tayrax-logo.svg
│   └── tayrax-logo.png
├── .github/workflows/deploy.yml  # GitHub Pages deploy (main → Pages)
├── index.html                # Single app entry point
├── vite.config.ts            # publicDir: 'static', base: TAYRAX_CDN env var (falls back to / in prod, localhost:5173 in dev)
├── vitest.config.ts          # Vitest: jsdom env, svelte plugin, setupFiles
├── svelte.config.js
├── tsconfig.json
├── docs/tayrax.md            # Product plan and roadmap
└── CLAUDE.md                 # This file
```

Note: `static/` is Vite's `publicDir`. All files here are served from the site
root (`/manifest.json`, `/sw.js`, `/tayrax-logo.svg`). Do not create a separate
`public/` directory — keep PWA assets and logos together in `static/`.

---

## Development Phases

The project is built incrementally. Do not implement features from a later phase until the current one is complete and stable.

1. **Phase 1 — Simple Alerts:** live prices + user-defined alert rules + browser notifications ✅ Complete
2. **Phase 2 — Technical Indicators:** OHLCV charts, RSI/SMA/MACD/Bollinger Bands, signal alerts ✅ Complete
3. **Phase 3 — Semi-Automatic Trading:** indicator-driven trade proposals logged to action log (Phase 3a ✅ Complete, no exchange required); then **paper trading** (✅ built, collecting results; simulated trades, no exchange required; decisions in `docs/tayrax.md` → Paper Trading); then exchange API integration + order execution (Phase 3b — ⏸ on hold, not planned for now; see `docs/tayrax.md` → Phase 3b before starting)
4. **Phase 4 — Fully Automatic Trading:** autonomous execution of configured strategies (validated in paper trading first), risk management

---

## APIs

| API | Usage | Notes |
|---|---|---|
| Binance WebSocket | Real-time prices, candlesticks | `wss://stream.binance.com:9443/ws/...` |
| Binance REST | Candle backfill, History view, pair checks | `https://api.binance.com/api/v3/...` |

- Binance allows direct browser requests for public endpoints (CORS is open)
- No proxy or backend needed for public market data
- For Phase 3+, exchange API keys must **never** be hardcoded or committed to git
- CoinGecko is **not used** (dropped 2026-12-17): Binance covers prices, candles and history. Don't add it back without a concrete feature that needs it (e.g. market cap, coin categories); see `docs/tayrax.md` → Data Sources.
- Check a Binance pair: `curl -s 'https://api.binance.com/api/v3/exchangeInfo?symbol=POLUSDT'` (status `TRADING` / `BREAK`; error `-1121` = not listed). 24h trade counts: `/api/v3/ticker/24hr?symbols=["THETAUSDT","GRTUSDT"]` (URL-encode the brackets).

---

## Asset Configuration

`SUPPORTED_ASSETS` in `config.ts` is the static compile-time registry of all coins the app knows about. It is the source of truth for `CoinSelector` and for `AssetId` typing. Feeds are **not** started for all supported assets — only for the user's enabled set.

```typescript
export const SUPPORTED_ASSETS = ['bitcoin', 'ethereum', 'solana', 'cardano'] as const;
export const MANDATORY_ASSET: AssetId = 'bitcoin'; // always tracked, cannot be disabled
export const DEFAULT_ENABLED_ASSETS: AssetId[] = ['bitcoin']; // default on first load
```

`enabledAssets` (`src/lib/enabled-assets.ts`) is a persisted Svelte store holding the user's active coin selection. `toggleAsset(id)` adds or removes a coin (bitcoin is guarded). When a coin is disabled, its `disabledAt` timestamp is written to `STORAGE_KEYS.disabledAt`. On app startup, `getExpiredDisabledAssets()` returns coins disabled for longer than `DISABLED_ASSET_PRUNE_AFTER_MS` (3 days); `pruneAssets` / `pruneCandles` / `pruneVolumes` drop their data; `clearExpiredDisabledAt` cleans up the map. If the user re-enables a coin within the grace period, all persisted history is still intact.

**Feed reconnection:** `App.svelte` subscribes to `enabledAssets` after mount. Each time the set changes, it tears down the existing price and kline feeds and starts new ones with the updated list. Only newly added coins trigger a `backfillAll` call. This means with ~100 supported coins the app only streams data for the handful the user has enabled.

---

## Price Provider

Live prices come from `BinancePriceFeed` (`binance-price.ts`, `wss://stream.binance.com:9443/stream?streams=...@miniTicker`). `App.svelte` creates it directly in `startFeeds`, typed as the `PriceProvider` interface (`provider.ts`). To add another provider, implement `PriceProvider` and add a selection point in `startFeeds`.

**CoinCap was removed (2026-12-17).** Its WebSocket now rejects every connection without an API key (`Unauthorized: API key is required`), and its keyless v2 REST API is gone, so the provider could not work. It was deleted rather than kept behind a switch. Bringing it back means writing a new provider with API-key handling, which counts as storing sensitive data in the browser (see What to Avoid), so ask first.

---

## Coding Conventions

- Every source file must begin with the copyright header, followed by a blank line before the first line of code:
  - `.ts` files: `// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>` / `// See LICENSE file.`
  - `.svelte` files: `<!-- Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com> -->` / `<!-- See LICENSE file. -->`
- TypeScript strict mode — no `any`, no implicit types
- Prefer named exports over default exports in `.ts` files
- Svelte components use `<script lang="ts">`
- WebSocket connections must handle reconnection automatically (exponential backoff, capped at 30s)
- Keep business logic (alerts, indicators, WebSocket) in `src/lib/`, not inside components
- One responsibility per file — don't mix WebSocket logic with indicator math
- Unit tests and component tests live alongside source files as `*.test.ts`. Framework: Vitest (jsdom) for lib tests; `@testing-library/svelte` for component tests. `vitest.config.ts` must include the `svelteTesting()` plugin from `@testing-library/svelte/vite`, so that Svelte 5 resolves to its browser build (without it, `mount` throws `lifecycle_function_unavailable`). Global setup in `src/test-setup.ts`; jest-dom type augmentation in `src/vitest-matchers.d.ts`.
- jsdom has no `WebSocket`. Any test that renders `App.svelte` (or any component that calls `new WebSocket`) must stub it with `vi.stubGlobal('WebSocket', MockWebSocket)` in `beforeAll` and restore with `vi.unstubAllGlobals()` in `afterAll`. See `src/App.test.ts` for the reference implementation. When a test needs to *drive* the socket (open, send messages, close, inspect the URL), use `MockWebSocket` from `src/test-websocket.ts` instead: it records every instance in `MockWebSocket.instances` and exposes `simulateOpen` / `simulateMessage` / `simulateError` / `simulateServerClose`. Call `MockWebSocket.reset()` in `beforeEach`. See `src/lib/binance-price.test.ts` for the pattern, including fake-timer backoff assertions.
- Vitest runs with `pool: 'vmThreads'` so jsdom is created once per worker instead of once per test file (per-file module isolation is kept). Side effect: the global object *is* the jsdom window, so unforgeable properties like `location` cannot be replaced with `vi.stubGlobal` (throws `Cannot redefine property`). Make such dependencies injectable instead (see `applyUpdate(reload)` in `sw-update.ts`). Do not switch to `isolate: false`: lib modules hold module-level stores and would leak state across test files.
- Modules that read storage or globals at import (`enabled-assets.ts`, `history-cache.ts`, `sw-update.ts`): seed `localStorage`/stub globals first, then `vi.resetModules()` + `await import('./module')` in each test.
- `vi.stubGlobal` works for `navigator`, `indexedDB`, `Notification` and `fetch`; only unforgeable properties like `location` fail.
- jsdom has no IndexedDB and `fake-indexeddb` is not a dependency: reuse the in-memory fake in `src/lib/history-cache.test.ts`.
- When a fake resolves on microtasks, fake only the clock: `vi.useFakeTimers({ toFake: ['Date'] })`.
- After writing tests, temporarily break the code under test (e.g. `sed` a guard away, run, then restore the file) and confirm a test fails; negative assertions such as `not.toContain` can silently become always-true when rendered text changes.
- Vite `define` globals (`__APP_VERSION__`, `__APP_BUILD__`, `__APP_CDN__`) are declared in `vite.config.ts` and typed in `src/vite-env.d.ts`. Vitest does **not** inherit `vite.config.ts` — the same globals must also be declared in the `define` block of `vitest.config.ts` (use neutral test values: version/build `'test'`, CDN `'/'`). Whenever a new `define` entry is added to `vite.config.ts`, add a matching entry to `vitest.config.ts` or tests that render any component using that global will throw `ReferenceError` at runtime.
- CSS colours, border-radius, and font sizes must use the custom properties defined in `src/app.css` (`:root`). Categories: `--color-surface-*` (panel/element backgrounds), `--color-border[-subtle]` (borders and dividers), `--color-text-*` (text hierarchy), `--radius-*` (border-radius), `--text-*` (font sizes), `--view-max-width` / `--view-padding` (view layout). Only hardcode a value when none of the existing tokens fit; if the value will be reused across two or more components, add a new variable to `app.css` instead. SVG presentation attributes (`stroke=`, `fill=`) cannot use CSS variables and may stay as literals.
- Persisted state in `localStorage` must be versioned (see `STORAGE_KEYS` in `config.ts`) — bump the version key rather than mutating an existing schema
- Session state in `sessionStorage` must also be versioned (see `SESSION_KEYS` in `config.ts`); it clears automatically when the browser session ends so it is appropriate for ephemeral UI state like the active view

---

## Commands

- `npm run dev` — Vite dev server (HMR). Service worker is NOT registered in dev.
- `npm run check` — `svelte-check` over `.ts` and `.svelte` files; must pass with 0 errors.
- `npm run build` — runs `svelte-check` then `vite build` → `dist/`.
- `npm run preview` — serve `dist/` locally to test the production bundle + service worker.
- `npm test` — run the Vitest unit test suite once (CI mode, no watch).
- `npm run test:watch` — run Vitest in watch mode during development.
- `make check` — shell/python lint of repo-level scripts (shellcheck on `docker/*.sh`, `py_compile` on `upgrade.py`).
- `make ci-check` — what CI runs: `make check` + `npm ci` + `npm run check` + `npm run test` + `npm run build`. Run this locally before opening a PR if you want to mirror CI exactly.

## CI / Release

Two workflows live in `.github/workflows/`:

- **`check.yml`** — runs `make ci-check` on every push to `main` and on every PR targeting `main`. This is the gate for merges.
- **`deploy.yml`** — builds and deploys to GitHub Pages. Triggers ONLY on pushes of a tag matching `release/<version>`, where `<version>` is `x.y`, `x.y.z`, or `x.y.z-n` (e.g. `release/0.1`, `release/1.2.3`, `release/1.2.3-4`). A non-matching tag/ref fails in the `validate` job before any build work. `workflow_dispatch` is retained as a manual escape hatch but also runs through `validate`.

Releasing:

```sh
git tag release/0.1.0
git push origin release/0.1.0
```

The repo's Pages source must be set to **Source: GitHub Actions** for the deploy to succeed. Do NOT add a `release/*` branch trigger — releases are tag-driven; branches named `release/*` are not special.

**CDN split:** The `Make Dist` step passes `TAYRAX_CDN` (read from a GitHub Actions repository variable of the same name) to `vite build` as the `base` URL. When set, all built asset URLs (`<script>`, `<link>`, images) become absolute to that CDN origin while the HTML page files are uploaded to GitHub Pages at their normal paths. If `TAYRAX_CDN` is unset the build falls back to `/` (current behaviour). In dev mode the default is `http://localhost:5173/`. To activate, add a repository variable `TAYRAX_CDN` under **Settings → Secrets and variables → Actions → Variables**.

---

## Maintaining CLAUDE.md

Keep this file up to date. Whenever you make a change that affects project structure, tooling, conventions, or environment setup, update the relevant section. If no section fits, add one.

Whenever a deliberate UI layout or interaction decision is made (badge order, navigation behaviour, modal patterns, etc.), add or update an entry in `## UI Conventions` explaining the rule and the reason behind it.

---

## User-facing documentation

Any behavior that affects how the user perceives the app — update frequency, warm-up periods, limitations, badge meanings — must be documented in two places:

1. **`README.md`** — the `## Notes` section, one sub-heading per topic.
2. **Help page** — the `<dl>` inside `src/Help.svelte` (served at `/help/`).

Both must stay in sync. When you add, change, or remove a documented behavior, update both. Never write to one without checking the other.

**Tone:** Help entries are written for users, not developers. Avoid internal names (`WebSocket`, `REST`, `klines`, `miniTicker`, candle counts, signal period math). Explain what the user will observe and why, not how it is implemented. `README.md` Notes may be more technical since developers also read it, but Help.svelte must stay user-friendly.

---

## Single-page app — view switching

The app is a single HTML entry point (`index.html`). `App.svelte` is the permanent shell: it owns the header, all core logic (feeds, alerts, proposals), and a `currentView` variable that controls which view is rendered in the content area.

| View | Component | Purpose |
|---|---|---|
| `'dashboard'` | inline in `App.svelte` | Main trading dashboard (default) |
| `'logs'` | `src/Logs.svelte` | Action-log viewer: reverse-chrono list of bot actions |
| `'system'` | `src/System.svelte` | Diagnostic page: browser capabilities + live WebSocket tests |
| `'history'` | `src/History.svelte` | Historical chart view: preset selector, asset dropdown, full-resolution Chart |
| `'paper'` | `src/Paper.svelte` | Paper trading: simulated positions, results against holding, closed trades |

`NavMenu.svelte` dispatches a `navigate` event with the target view name; `App.svelte` handles it by setting `currentView`. The URL does not change on navigation — there is no router.

Help is a modal overlay (`showHelp` boolean in `App.svelte`). The `?` button in the header toggles it; clicking the backdrop or the close button dismisses it. `Help.svelte` renders only its content section — `App.svelte` provides the modal wrapper.

When adding a new view, create its component under `src/`, add it to the `currentView` union type in `App.svelte`, add a branch to the view switch in the template, and add its entry to `NavMenu.svelte`'s `items` array.

---

## Action Logging

Any action the app or bot takes that is meaningful to the user must be recorded via `logAction` in `src/lib/logs.ts`. Current logged actions: alert dispatched, trade proposed, simulated buy and sell (`paperOpened` / `paperClosed`, always via `logPaperEvent`). Future actions to log as they are implemented include (but are not limited to): trade confirmed, trade executed, trade cancelled, order placed, order filled, signal triggered.

Rules:
- Call `logAction` at the point where the action is taken, not after the fact.
- Every new action kind requires a new entry in the `LogKind` union in `src/lib/logs.ts`. The TypeScript compiler will then flag every render site that is missing a case (e.g. `KIND_LABEL` in `Logs.svelte`) — fix all flagged sites before committing.
- Do not log routine data updates (price ticks, candle closes) — only log discrete decisions or outputs the user would care to audit.
- Trade proposals (`tradeProposed`) are generated in `src/lib/proposals.ts` and logged via `logAction`. They are driven by indicator signals (RSI, MACD, BB) evaluated across all `CANDLE_INTERVALS`, and subject to `PROPOSAL_COOLDOWN_MS` per asset+interval+signal to avoid flooding the log. The `interval` is included in the log entry's `data` field and displayed as a badge in `Logs.svelte`.

---

## Known Behaviors

- **Volume-spike alerts** require ≥10 closed 1m candles (~10 minutes of uptime) before they can fire. Only 1m candles are routed to the volume store — `applyCandle` in `App.svelte` is guarded by `candle.interval === '1m'`. Baseline is the median of prior closed-candle base volumes from the Binance kline stream. Don't "fix" the warm-up by lowering the sample threshold — it exists to avoid false positives from a cold history.
- **Price tick throttle** — `applyTick` in `prices.ts` silently drops ticks that arrive within `PRICE_TICK_MIN_INTERVAL_MS` (default 5s) of the last accepted tick for the same asset. The first tick for a new asset always passes. Tune the constant in `config.ts`; don't lower it below 1s without a clear reason.
- **WebSocket reconnect backoff** — `reconnectAttempts` is only reset when a connection has been open for ≥10 s (`STABLE_CONNECTION_MS` in `binance-price.ts` and `binance.ts`). This prevents the backoff from being nullified when a server accepts the handshake but then immediately closes the connection (e.g. Origin rejection from a new deploy domain).
- **Action log ring buffer** — `logAction` in `src/lib/logs.ts` caps the stored entry list at `LOG_MAX_ENTRIES` (500, in `config.ts`). New entries are prepended so the store is always reverse-chronological. Persisted under `STORAGE_KEYS.logs` (`tayrax.logs.v1`); open tabs stay in sync via a module-level `storage` event listener. When adding a new action type, extend the `LogKind` union in `logs.ts` — the compiler will then flag every render site that hasn't been updated (e.g. `KIND_LABEL` in `Logs.svelte`).
- **Multi-interval candle stores** — `candleStores` in `src/lib/candles.ts` is a `Record<CandleInterval, Readable<CandleMap>>` with one independent Svelte store per interval (`1m`, `15m`, `1h`, `4h`, `1d`). Each store has its own `localStorage` key (see `CANDLE_STORAGE_KEYS` in `config.ts`). `applyClosedCandle(interval, candle)`, `prependCandles(interval, asset, historical)`, and `pruneCandles(toRemove)` (which prunes all intervals) are the public API. Alerts use the candle store for their own `interval` field. Proposals are evaluated across all intervals (`CANDLE_INTERVALS` loop in `App.svelte`). The chart has a per-component interval selector.
- **Candle history backfill** — On startup `backfillAll` in `src/lib/backfill.ts` fetches up to `CANDLE_HISTORY_MAX` (200) candles per asset per interval from the Binance REST API, iterating intervals sequentially with a 300 ms gap between each to avoid rate-limit issues. Failures are swallowed. `fetchKlines` drops the last row while its candle is still in progress (`closeTime` not yet past): the candle stores hold **closed candles only**, so signals can't fire on a value that later changes, and the dashboard chart ends at the last closed candle. Don't put the forming candle back in the stores to make the chart look live; that would need a separate display-only path.
- **Indicator warm-up** — Indicators are null until their minimum candle counts are met: SMA(n) / EMA(n) / BB(n) need n candles; RSI(14) needs 15; MACD(12,26,9) needs 34 (26 + 9 − 1), and `macdCross` needs 35. With a successful backfill these are met immediately at load time. Indicator-based alert rules return null (skip) when the required data isn't available yet — they do not fire false positives on insufficient history. Note: alert/proposal logic always uses fixed canonical defaults; only the chart overlays use user-configured periods.
- **MACD crossover signals** — `macdCross` in `indicators.ts` reports a histogram sign change on the latest candle, with that candle's `openTime` as `at`. Alerts and proposals must use it, not the histogram's sign, which is nearly always true one way or the other. The crossing stays visible until the next candle closes (a whole day on `1d`), so both also skip it when they last fired at or after `at`. The cooldown alone isn't enough. Proposal fire times are saved (`STORAGE_KEYS.proposalCooldowns`) and shared across tabs, so a reload doesn't repeat a crossing or reopen a paper trade closed by hand. Tests that evaluate proposals must call `resetCooldowns()` first.
- **Signal readiness gate** — `runEvaluation` in `App.svelte` skips coins whose price is older than `PRICE_MAX_AGE_MS` (60 s, `isPriceFresh`), and skips indicator alerts and proposals for an interval unless `candlesAreCurrent` (latest closed candle present, at most 3 missing among the last 35). Without it, the first tick after startup judged the previous session's candles, and one coin's tick judged other coins on saved prices. Check before calling `evaluateProposals`, not after: an emitted proposal uses up its cooldown. `refillGaps` downloads again on every price-feed `open` for coins that fail the check; without it, signals would stay blocked after a sleep or an offline start.
- **Paper trading** — always on, no switch. `applyProposals` takes one `evaluateProposals` batch (same asset and interval) and does at most one thing. Totals live in `books`, so trimming `trades` (500) doesn't change results. `markPaperActivity` runs before trading in `runEvaluation`, so a gap lands on the positions that went through it. Disabling a coin freezes its positions and counts as a gap; `prunePaper` is for unsupported coins only, because dropping disabled ones would let users hide losing trades by accident. `paper-store.ts` saves immediately, not debounced, so a second tab sees the position before evaluating the same signal.
- **Chart indicator settings** — `Chart.svelte` exposes a ⚙ toggle in the header that reveals an inline settings panel with number inputs for SMA fast/slow, EMA fast/slow, BB period/stddev, RSI period, and MACD fast/slow/signal. Settings are per-component-instance and not persisted (reset on page reload). Alerts and proposals are unaffected. All ten period variables are `export let` so `History.svelte` can read their current values via `bind:` — this has no visible effect on the dashboard (live chart) where those props are not bound.
- **History view analysis panel** — Below the chart in `History.svelte`, three on-demand analysis buttons scan the loaded candles and produce chart annotations + a results list. **Candle Patterns** detects 11 formations (Doji, Hammer, Engulfing, Star, Soldiers/Crows) and marks each with a triangle above/below the candle. **Support & Resistance** finds horizontal price levels where the chart reversed ≥2 times and draws dashed lines across the chart. **Indicator Signals** finds candles where ≥2 independent indicator signals (RSI, MACD cross, BB breach, SMA/EMA cross) coincide and highlights those columns. All three modes produce a confidence badge (Low/Medium/High/Strong). Results are ephemeral — cleared when the user picks a different asset or preset, or clicks Clear. Analysis runs against the full loaded candle array (including warm-up candles) for accurate indicator values; only matches within the visible window are annotated.
- **Candle deduplication** — `applyClosedCandle` deduplicates by `openTime` (new candle wins). `prependCandles` also deduplicates, with historical candles winning: both sources are final once closed, and this repairs partial candles saved by versions before 2026-12-18. On load, `candles.ts` also drops any saved candle that is still in progress. Both trim the result to `CANDLE_HISTORY_MAX` entries, keeping the most recent.
- **Disabled-asset grace period** — When a coin is toggled off, its `disabledAt` timestamp is stored under `STORAGE_KEYS.disabledAt`. Persisted price/candle data is kept for `DISABLED_ASSET_PRUNE_AFTER_MS` (3 days). On the next app startup after that window, `getExpiredDisabledAssets()` identifies expired entries and `pruneAssets` / `pruneCandles` / `pruneVolumes` / `clearExpiredDisabledAt` remove them. Re-enabling within 3 days recovers all history instantly without a new backfill.
- **History view warm-up candles** — Each History preset fetches more candles than it displays. The extra candles (200 for 1D/1W/1M/6M/1Y, 100 for 3D/3Y/5Y, 50 for ALL) are used only for indicator warm-up (RSI, MACD, EMA) so that every visible bar shows accurate values. The warm-up candles are never rendered. All presets fit in a single Binance REST call (under the 1000-candle limit). Preset intervals: 1D=5m, 3D=5m, 1W=1h, 1M=4h, 6M=1d, 1Y=1d, 3Y/5Y=1w, ALL=1M. Results are cached in IndexedDB (`tayrax-history`, DB version 2) with per-preset TTLs (`CACHE_TTL_MS` in `history-cache.ts`): 1D/3D→5 min, 1W→1 h, 1M→4 h, 6M/1Y/3Y/5Y→24 h, ALL→48 h. The TTL follows the candle interval: presets sharing an interval (1D/3D, 6M/1Y, 3Y/5Y) must share a TTL, so the still-forming last candle is equally fresh on both. `fetchHistory` never caches an empty result and treats an empty cached entry as a miss, so a transient empty response from Binance doesn't blank the chart for the whole TTL. The ALL preset shows the complete monthly history available on Binance; for most assets this goes back to 2017–2018. When fewer candles than the configured limit are returned, `History.svelte` reduces `effectiveDisplayCount` to ensure at least 34 warmup candles (MACD minimum) remain hidden.
- **Unsupported-asset pruning** — On startup, after the grace-period prune, `App.svelte` collects every asset id present in the price, volume, candle and alert stores and passes them to `findUnsupportedAssets` (`enabled-assets.ts`). Ids no longer in `SUPPORTED_ASSETS` are pruned immediately with `pruneAssets` / `pruneCandles` / `pruneVolumes` / `pruneAlertsForAssets`, with no grace period, because a removed coin can never be re-enabled (`loadEnabled` already drops it from the enabled set). To retire a coin, just delete it from `SUPPORTED_ASSETS` and `BINANCE_SYMBOL`. If the exchange migrated the token 1:1 under a new ticker, prefer remapping its `BINANCE_SYMBOL` entry and keeping the asset id.
- **Notifications** — `notify(title, body, tag)` in `src/lib/notifications.ts` shows nothing unless permission is `granted`, and never prompts. It prefers `navigator.serviceWorker.getRegistration()` → `registration.showNotification()`, because Chrome on Android throws `Illegal constructor` for `new Notification()`. It falls back to the constructor when there is no registration (dev mode), the lookup throws, or `showNotification` fails. Pass one tag per source: alerts use `alert:<id>`, so simultaneous alerts don't replace each other while a re-firing alert replaces its own notification. Don't reintroduce a single shared tag. `sw.js` handles `notificationclick` (focus an existing window in scope, else `openWindow`); without it, SW-shown notifications do nothing when clicked.
- **Dead pair hint** — `App.svelte` records `feedOpenSince` (set when the price feed status becomes `'open'`, cleared on any other status, so every reconnect restarts it) and passes it to each `PriceCard`. The card calls `isPairSilent` (`pair-health.ts`) on its existing 5 s tick. It's true when the feed has been open ≥ `PAIR_SILENT_AFTER_MS` (10 min) and the coin's last price (`state.updatedAt`, which may come from a previous session's snapshot) is older than that, or missing. The card then shows a yellow hint pointing to System → Binance pairs. Network outages never trigger it because the timer requires a continuous connection. Don't lower the threshold much: low-volume pairs (e.g. THETA) average a trade only every ~40 s.
- **Coin search** — `searchAssets(query, candidates)` in `coin-search.ts` matches the asset id or its Binance ticker (`toTicker`: the symbol minus `USDT`), case-insensitive. Ranks: exact id/ticker, then id/ticker prefix, then id substring; candidates keep their order within a rank. Tickers are not substring-matched, to avoid noise. Single-letter tickers mean an exact match can come first on one keystroke (typing `s` puts `fantom` (S) first), which is intended. Suggestion buttons render `<id> <TICKER>`, so tests read the id from `button.firstChild`.
- **Coin categories** — `ASSET_CATEGORY` in `coin-categories.ts` is a `Record<AssetId, Category>`, so adding a coin to `SUPPORTED_ASSETS` without a category is a compile error. Exactly one category per coin, by decision (simpler to maintain, each coin listed once); don't switch to multiple categories without asking. Categories are hand-maintained because CoinGecko was dropped; when a coin straddles categories, pick its main use. Tests assert every category is non-empty, so removing a category's last coin means removing the category too.
- **Stablecoin de-peg monitoring** — `usd-coin` (`USDCUSDT`) is the only stablecoin, in the `stablecoin` category. `isStablecoin` (`coin-categories.ts`) makes `evaluateProposals` return nothing for it: RSI/MACD/BB on a near-flat series would spam the log. Its price is in USDT, not USD, so a de-peg shows on *either* side of 1 (>1 = USDT weak); users watch it with a `below` + an `above` alert. The existing `range` alert fires *inside* the band, so it is not a de-peg alert. A dedicated band alert kind was considered and deferred. DAI can't be added (`DAIUSDT` is `BREAK`); USDT can't (it's the quote currency).
- **Binance pair check** — `checkBinanceSymbols` in `src/lib/symbol-check.ts` (run from the System view, on demand only — never at startup) opens one combined `@miniTicker` stream for all `SUPPORTED_ASSETS` and waits `SYMBOL_CHECK_WINDOW_MS` (15 s), finishing early once every pair has ticked. Silent pairs are then checked one at a time via REST `/api/v3/exchangeInfo?symbol=…` (sequential on purpose: high request weight) and classified as `unknown` (code `-1121`), `halted` (status ≠ `TRADING`), or `quiet` (trading, no ticks). `quiet` is intentionally a warning, and several low-volume pairs (THETA, GRT, GALA, …) show it on most runs. Don't lengthen the 15 s window or reclassify `quiet` as a pass to make them go away. Both options were considered and rejected: the dead/alive verdict comes from the REST lookup, so a longer window only makes the check slower without changing what it catches. If the stream never opens, all pairs are reported as `error` instead of being blamed individually. The socket and fetch are injectable (`openSocket`, `fetchJson`) so the logic is unit-tested without a real `WebSocket`. The check is cancelled via `AbortSignal` when the System view is destroyed.
- **SW update check** — `watchForUpdates(registration)` in `src/lib/sw-update.ts` is called from `main.ts` (PROD only) after the SW registers. It polls `registration.update()` every `SW_UPDATE_INTERVAL_MS` (30 minutes) and listens for `updatefound` → `statechange === 'installed'`. The `updateWaiting` readable store is set to `true` only when `navigator.serviceWorker.controller` is non-null (i.e. this is an upgrade, not the first install). `App.svelte` renders an **update** pill badge in the header when the store is true; clicking it calls `applyUpdate()`, which posts `'SKIP_WAITING'` to the waiting SW and reloads on `controllerchange`. Do not add `self.skipWaiting()` back to the `install` handler in `sw.js` — it would bypass the waiting state and make the badge impossible.

---

## Tool Use

- Prefer `Grep`, `Glob`, and `Read` directly for targeted searches — do not spawn subagents just to look something up
- Only use the `Agent` tool when the task genuinely requires unpredictable multi-step exploration (3+ search rounds that depend on each other)
- Subagent sessions multiply token costs; the default should always be direct tools first

---

## UI Conventions

- **Header badge order** — badges in the `.right` header cluster grow leftward. Stable anchors (`open`/`closed` status, `?` help button) stay rightmost so their positions never shift. Conditional badges (e.g. `update`) are inserted to the left of the status badge. Do not reorder them to put conditional badges after the status badge.
- **Active nav item highlight** — the current view is highlighted in the dropdown menu with a 2 px left border (`border-left-color: #2563eb`) and a dark blue-tinted row background (`#1e2a3a`). The `active` class is applied to the `<li>` element, not the `<button>` inside it. Do not change this to a background-only highlight, an underline, a bold label, or any other pattern — the left-border accent is intentional and must be preserved.
- **Help entries** — each term/description pair in `Help.svelte` is a native `<details>`/`<summary>` element, collapsed by default. No JS — the browser handles expand/collapse. A CSS `▶` arrow on `summary::before` rotates 90° on `details[open]`. Do not replace this with a JS accordion or custom toggle pattern.
- **Button group wrapping** — any flex container that holds a row of buttons (preset selectors, toggle groups, control bars) must have `flex-wrap: wrap` so buttons reflow onto multiple lines on narrow screens instead of overflowing off-screen. On portrait viewports (≤480 px), button group containers that share a row with other controls (e.g. a dropdown) should additionally take full width (`flex: 0 0 100%`) so the group gets its own row and wraps across the full available width. Companion action buttons (e.g. a refresh button that belongs to a preset row) should be placed inside the same wrapping container rather than as a sibling flex item, so they stay visually attached to the group on all screen sizes.
- **Chart settings panel** — the ⚙ button in the chart header toggles an inline `settings-panel` div between the header and the SVG. It is always the last item in the sub-pane controls group (alongside RSI/MACD), separated from them by a `.sep` spacer. On wide screens all controls appear in one row (intervals | RSI MACD | ⚙); on portrait/narrow screens (≤480 px) the header stacks: asset name, then interval buttons row, then sub-pane + ⚙ row. Settings are per-component-instance (not persisted) and affect only the chart's visual overlays — not alerts or proposals. On portrait screens (≤480 px) each settings fieldset (SMA, EMA, BB, RSI, MACD) takes full width (`flex: 0 0 100%`) and its labels are allowed to wrap (`flex-wrap: wrap`) so that groups with three inputs (e.g. MACD Fast/Slow/Signal) never overflow — the third input wraps to a second line rather than being clipped. Input boxes are narrowed from `3.5rem` to `2.5rem` at this breakpoint to fit two labels side-by-side on most narrow viewports.
- **CoinSelector category chips** — the browse chips sit *above* the search input, not below it, because the suggestions dropdown is absolutely positioned under the input and would cover them. They toggle (click the active chip to clear) and use `aria-pressed`. With a category active and an empty query the dropdown lists the whole category; typing searches within it. The active chip uses the same blue-tint palette as the removable coin chips; the inactive ones are outlined, so they don't read as enabled coins.
- **History analysis panel** — the `analysis-panel` `<div>` sits immediately below `<Chart>` inside `History.svelte`'s `{:else}` block. It contains: (a) a header row with an "Analysis" label and a button group (`analysis-btns`), and (b) a results section that appears only after a run. The button group follows the same `flex-wrap: wrap` + portrait full-width rule as preset buttons. Active mode is indicated with the same `preset-btn.active` styling used by preset buttons. Confidence badges use inline `style` with literal hex colors (not CSS tokens) because they are data-driven. Clicking a button always clears the previous results before running — there is never a state where two modes' results are shown simultaneously. The analysis panel is only rendered when `candles.length > 0` (i.e. not during loading or error states).

---

## What to Avoid

- Do not add a backend or server — this is a pure client-side app
- Do not introduce a CSS framework (Tailwind, Bootstrap, etc.) — plain CSS only
- Do not use `any` in TypeScript
- Do not store sensitive data (API keys, secrets) in localStorage without encryption — flag it and ask
- Do not jump ahead to a later phase feature without finishing the current phase
- Do not add dependencies without a clear reason — keep the bundle lean
- Do not bump `typescript` past the range `svelte-check` accepts as a peer (currently `^5 || ^6 || ^7.1`). TypeScript 7.0.x is rejected by npm with ERESOLVE; stay on `^6` until a stable 7.1 is released.
- Keep Svelte, `@sveltejs/vite-plugin-svelte`, Vite and Vitest upgraded together: their major versions are coupled.
