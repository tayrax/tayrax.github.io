# tayrax

A personalized crypto trading bot and monitoring dashboard.
Hosted at [tayrax.github.io](https://tayrax.github.io).

> Named after the tayra — a fast and precise wild predator native to South America.

## Notes

### Data freshness

Prices are streamed in real time from the Binance miniTicker WebSocket feed. To
avoid flooding the store, a tick is processed at most once every **5 seconds per
asset** — so the displayed price can lag up to 5 seconds behind the live market.
This interval is tunable via `PRICE_TICK_MIN_INTERVAL_MS` in `src/lib/config.ts`.

Volume data comes from the Binance 1-minute kline stream and updates once per
minute per asset, on closed-candle events.

A **cached** badge appears on a price card when no tick has been received for
more than 30 seconds, indicating a stale or disconnected feed.

### Volume-spike alerts

Volume-spike detection requires ≥10 closed 1-minute candles (≈10 minutes of
runtime) before a rule can fire. The baseline is the median of the previous
closed candles; firing earlier would produce false positives from a cold
history. If you just reloaded the app, expect a warm-up period before these
alerts become active.

### Charts and technical indicators

On startup, up to 200 recent candles per interval are fetched from the Binance
REST API (`/api/v3/klines`) for each monitored asset across all chart intervals
(`1m`, `15m`, `1h`, `4h`, `1d`). This seeds the chart and technical indicators
(SMA, EMA, Bollinger Bands, RSI, MACD — using their default periods) immediately.
If the backfill fetch fails (network error, rate limit), these indicators become
available as live candles arrive via the WebSocket stream instead.

Only closed candles are stored, so dashboard charts and indicators leave out the
candle still in progress: on `1d`, today's candle appears after it closes at
00:00 UTC. The current price is on the price card.

Chart indicator periods are user-configurable per chart via the ⚙ button
(defaults: SMA 20/50, EMA 12/26, BB 20/2σ, RSI 14, MACD 12/26/9). These
settings are per-session and reset on page reload. Alert and proposal logic
always uses the fixed canonical defaults regardless of chart settings.

Indicator-based alert rules (RSI, MACD crossover, Bollinger Band breakout)
require a minimum candle history to compute:

- **RSI(14)**: needs 15+ candles
- **MACD(12,26,9)**: needs 34+ candles (26 + 9 signal periods − 1); crossover
  alerts need one more, to compare with the previous candle
- **Bollinger Bands(20)**: needs 20+ candles

With a successful backfill these thresholds are met at load time. Without
backfill, expect a warm-up period before indicator alerts can fire.

Alerts and proposals are evaluated only with a live price (at most 60 seconds
old). Indicator signals also need up-to-date candles: after the app was closed or
offline, they wait for the missing candles to be downloaded, which also happens
on every reconnect.

MACD crossover alerts and proposals trigger when the histogram changes sign on
the latest candle, once per crossover. They do not repeat while the trend
continues.

### Trade proposals

When indicator conditions are met, the app emits a trade proposal and records it
in the action log (Logs page). Triggers: RSI oversold (<30) or overbought (>70),
MACD bullish or bearish crossover, Bollinger Band breakout above or below. Each
signal is subject to a **30-minute cooldown per asset per interval** to avoid
flooding the log. The cooldown is saved, so reloading the app doesn't reset it.
No exchange account is required — proposals are informational only. Stablecoins
(USDC) never get proposals: their price is nearly flat, so indicator signals on
them are noise (`isStablecoin` in `src/lib/coin-categories.ts`).

### Paper trading

The Paper trading page simulates the trade proposals: no real money, no exchange
account. Rules are in `src/lib/paper-trading.ts`, amounts in `src/lib/config.ts`.

- **Entry and exit:** every buy proposal opens a 100 USDT trade, with at most one
  open position per coin and interval. A sell proposal for the same coin and
  interval closes it, or the user does by hand. After a manual close, a later buy
  proposal can open a new one. If buy and sell proposals arrive together, an open
  position closes and no new one opens.
- **Costs:** 0.1% fee and 0.05% slippage per side, so a trade at an unchanged
  price loses about 0.30 USDT.
- **Just holding:** the comparison is buying the same amount at the first entry
  and keeping it, with the same costs.
- **Not watched:** trades happen only while the app is open and connected. Time
  without a live price (5 minutes or more) is added up per coin and shown.
- The last 500 closed trades are kept; the results count all of them.

### History view

The History page shows a candlestick chart with full technical indicators for a
chosen asset and time range. Available presets:

| Preset | Interval | Covers |
|--------|----------|--------|
| 1D | 5m | Last 24 hours |
| 3D | 5m | Last 3 days |
| 1W | 1h | Last 7 days |
| 1M | 4h | Last 30 days |
| 6M | 1d | Last 6 months |
| 1Y | 1d | Last year |
| 3Y | 1w | Last 3 years |
| 5Y | 1w | Last 5 years |
| ALL | 1M | All available monthly history |

Each preset fetches extra candles before the visible window (200 for 1D/1W/1M/6M/1Y,
100 for 3D/3Y/5Y, 50 for ALL) so that RSI, MACD, and EMA values are fully warmed-up
from the very first bar. All data is fetched in a single Binance REST call and
cached in IndexedDB. Empty results are never cached, so a coin or preset that
returned no data (e.g. a temporary Binance problem) is fetched again the next
time it's opened. The ↻ button forces a refresh, bypassing the cache. The ALL
preset shows the complete monthly history available on Binance; for most assets
this goes back to 2017–2018 rather than a full 10 years.

Below the chart, the **Analysis** panel provides three on-demand scanning tools:

- **Candle Patterns** — detects 11 formations (Doji, Hammer, Inverted Hammer, Hanging
  Man, Shooting Star, Bullish/Bearish Engulfing, Morning Star, Evening Star, Three
  White Soldiers, Three Black Crows). Each match is annotated with a triangle marker
  above (bearish) or below (bullish) the relevant candle.
- **Support & Resistance** — collects local pivot highs and lows, clusters those within
  0.5% of the median price, and draws dashed horizontal lines for levels with ≥2 touches.
- **Indicator Signals** — scores each visible candle by how many independent signals
  fire at that point (RSI extreme, MACD histogram cross, BB breach, SMA/EMA cross).
  Candles with ≥2 signals are highlighted as a coloured column.

All three modes produce a confidence badge (Low / Medium / High / Strong). The analysis
uses the same indicator periods currently set in the ⚙ panel. Results are ephemeral —
cleared when the asset or preset changes.

### Adding coins

Coins are added from the **Add coin…** search on the dashboard. It matches the
coin's name (its internal id, e.g. `binance-coin`) or its ticker (`BNB`), case
insensitive, and shows the ticker next to each suggestion. Exact matches come
first, then names or tickers that start with what you typed, then names that
contain it (`searchAssets` in `src/lib/coin-search.ts`). Enter adds the top
suggestion. Up to 4 coins can be enabled at once; Bitcoin is always on.

Above the search box, category chips (Layer 1, Layer 2, DeFi, Infra / AI,
Gaming, Meme, Stablecoin) let you browse without knowing what to type: click one to list
its coins, type to narrow within it, click it again to clear. Each coin belongs
to exactly one category. The list is maintained by hand in
`src/lib/coin-categories.ts`, so placements are a judgment call (e.g. Injective
is listed as Layer 1, not DeFi).

### Stablecoin de-peg monitoring

USDC (`usd-coin`) can be enabled to watch for a de-peg. It is the only
stablecoin: DAI's Binance pair is no longer trading, and USDT is Binance's quote
currency, so it has no pair of its own. The price shown is **USDC in USDT**, not
in US dollars, so read it both ways: below 1 means USDC is weaker than USDT,
above 1 means USDT is weaker than USDC (and every other coin's price is inflated
by the same amount). Watch both sides with two alerts, e.g. **below 0.99** and
**above 1.01**. Don't use a *range* alert for this: it fires while the price is
*inside* the range. USDC takes one of the 4 coin slots and never produces trade
proposals; its chart and indicators work but are mostly flat.

### Notifications

When an alert fires, the app shows a system notification (after you allow
notifications). Each alert rule has its own notification tag (`alert:<id>`):
several alerts firing together each get their own notification, and an alert
that fires again replaces its own previous notification instead of stacking
duplicates.

Notifications are shown through the service worker
(`registration.showNotification`) when one is registered. That's required on
Chrome for Android, which rejects `new Notification()`. Without a service
worker (e.g. `npm run dev`), the page-level `Notification` constructor is used.
Clicking a notification focuses the open app window, or opens one.

### App updates

The app checks for a new version every **30 minutes** by polling the service
worker registration. When an update is ready (the new service worker is
installed and waiting), an **update** badge appears in the top-right corner of
the header. Click it to apply the update and reload. If you never click it, the
old version continues running until the next full page reload.

### Dead or delisted trading pairs

Each coin is streamed through a fixed Binance pair (`BINANCE_SYMBOL` in
`src/lib/symbols.ts`). If Binance delists or renames a pair, the coin's card
stops receiving prices: it shows "waiting for data", or a **cached** badge with
the last price from an earlier session.

When the price feed has been connected for 10 minutes
(`PAIR_SILENT_AFTER_MS`) and a coin still hasn't received a single price in
that time, its card shows a yellow hint suggesting the pair may be dead and
pointing to the System check below (`isPairSilent` in `src/lib/pair-health.ts`).
The timer restarts whenever the feed reconnects, so network problems never
trigger it; they show as **cached** badges instead. 10 minutes is generous on
purpose: the thinnest supported pairs trade about every 40 s on average.

The **System** view has a **Binance pairs** check (`src/lib/symbol-check.ts`).
It opens one combined miniTicker stream for every supported coin and waits up
to 15 s. Each pair that stayed silent is then looked up via REST
`/api/v3/exchangeInfo`, which tells apart:

- **not listed** — Binance doesn't know the symbol (`-1121`)
- **not trading** — the pair is listed but its status isn't `TRADING` (e.g. `BREAK`, how Binance usually keeps delisted pairs)
- **quiet** — the pair is trading but had no ticks in the window (a warning, not a failure)

Low-volume pairs (e.g. THETA, GRT, GALA, at a few thousand trades a day) are
routinely reported as quiet. That's expected: the pair works in the app, its
price just updates less often. The 15 s window is deliberate. Doubling it would
roughly double the run time while still leaving the thinnest pairs quiet on most
runs, and it would not change which pairs are reported as dead, because that
verdict comes from the REST lookup, not the window.

If the stream itself never connects, every pair is reported as "check failed"
rather than being blamed individually. Fix dead pairs by updating `BINANCE_SYMBOL`.

When a coin is removed from `SUPPORTED_ASSETS`, the next app start drops it from
the user's enabled coins and prunes its saved prices, candles, volumes and alert
rules. The 3-day grace period doesn't apply, since the coin can't be re-enabled.
In December 2026 `toncoin`, `maker` and `mantle` were removed this way, and
`polygon`, `fantom` and `eos` were remapped to `POLUSDT`, `SUSDT` and `AUSDT`.
