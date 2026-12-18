<!-- Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com> -->
<!-- See LICENSE file. -->
<script lang="ts">
</script>

<section>
  <h2>How it works</h2>
  <dl>
    <details>
      <summary>Prices</summary>
      <p>Prices update every few seconds from a live Binance feed. What you see is never more than 5 seconds old.</p>
    </details>
    <details>
      <summary>Volume</summary>
      <p>Volume figures reflect the most recently completed 1-minute window. They update once per minute.</p>
    </details>
    <details>
      <summary>Cached badge</summary>
      <p>The <em>cached</em> label on a price card means the live feed has gone quiet for more than 30 seconds. Your internet connection may be intermittent, or the data source is temporarily unavailable.</p>
    </details>
    <details>
      <summary>Volume-spike alerts</summary>
      <p>These alerts need about 10 minutes of data after the app loads before they can fire. This warm-up period is intentional — it prevents false alarms on a cold start.</p>
    </details>
    <details>
      <summary>Charts and indicators</summary>
      <p>When you open the app, recent price history is loaded automatically so charts and indicators (SMA, EMA, Bollinger Bands, RSI, MACD) are ready immediately. If that initial load fails, everything still works — it just takes a few minutes of live data to catch up. Use the ⚙ button on any chart to adjust indicator periods to your preference.</p>
      <p>Dashboard charts show completed candles only. On the 1-day chart, for example, today's candle appears once the day is over (midnight UTC). For the current price, look at the price card.</p>
    </details>
    <details>
      <summary>Indicator alerts</summary>
      <p>RSI, MACD, and Bollinger Band alerts need a short warm-up period to gather enough history before they can fire. With a normal internet connection this is invisible — the data loads in the background before you notice anything. After the app has been closed or offline, indicator signals wait until the missing history has been loaded. A MACD crossover alert fires once, when the trend flips in the direction you chose. It won't repeat while that trend continues.</p>
    </details>
    <details>
      <summary>Trade proposals</summary>
      <p>When the indicators suggest a potential trade opportunity, the app logs a proposal on the <em>Logs</em> page. A proposal can appear when a coin looks oversold or overbought (RSI), when its trend flips (MACD), or when its price breaks out of its usual range (Bollinger Bands). These are suggestions only — no orders are placed and no exchange account is needed. Each type of signal is rate-limited to one proposal per 30 minutes per coin and chart interval to keep the log readable, even if you reload the app. A MACD proposal appears only when the trend flips, not for as long as it lasts. Stablecoins such as USDC never get proposals, because their price barely moves.</p>
    </details>
    <details>
      <summary>Paper trading</summary>
      <p>The <em>Paper trading</em> page shows how the proposals would have done, using simulated trades and no real money. Every buy proposal opens a trade of 100 USDT, with at most one open per coin and chart interval. The next sell proposal for that coin and interval closes it, or you can close it yourself. After closing one by hand, a later buy proposal can open a new one, but reloading the app doesn't bring the same one back. A typical fee (0.1%) and a slightly worse price (0.05%) are counted on each buy and sell, so a trade at an unchanged price loses about 0.30.</p>
      <p><em>Just holding</em> is what you would have if you had bought the same amount at the first trade and kept it. If holding does better, the signals aren't helping.</p>
      <p>Trades happen only while the app is open and connected, so signals are missed the rest of the time. <em>Not watched</em> shows how long that was for each coin; the longer it is, the less the result tells you. The last 500 closed trades are listed, but the results count all of them. <em>Reset</em> deletes everything and starts over.</p>
    </details>
    <details>
      <summary>History</summary>
      <p>The History page shows a full candlestick chart with indicators for any enabled coin. Choose a time range and the chart loads the right level of detail automatically — 5-minute bars for 1D and 3D, hourly for 1W, 4-hour for 1M, daily for 6M and 1Y, weekly for 3Y and 5Y, and monthly bars for the ALL preset. The ALL preset shows the complete monthly history available on the exchange; for most coins this goes back to 2017–2018. Data is fetched once and cached, so switching back to a recently viewed preset is instant. If a chart comes back empty, nothing is remembered, so the next visit tries again. Use ↻ to force a fresh fetch.</p>
      <p>Below the chart is an <strong>Analysis</strong> panel with three on-demand tools. <em>Candle Patterns</em> scans for classic formations such as Hammer, Engulfing, Morning Star, and Three White Soldiers, marking each match with a small triangle above or below the relevant candle. <em>Support &amp; Resistance</em> identifies price levels where the chart reversed or stalled at least twice and draws dashed lines across the chart. <em>Indicator Signals</em> highlights candles where two or more indicators fired at the same point — for example, RSI oversold plus a MACD bullish cross. Each result shows a confidence rating. Adjust the indicator periods in the ⚙ panel before running an analysis to use your preferred settings. Results are cleared automatically when you change asset or time range.</p>
    </details>
    <details>
      <summary>Adding coins</summary>
      <p>Type in the <em>Add coin…</em> box to find a coin by name or by ticker symbol, for example <em>BNB</em>, <em>DOT</em> or <em>avalanche</em>. Each suggestion shows the coin's ticker. Press Enter to add the top match, or click any suggestion. You can follow up to 4 coins at a time, and Bitcoin is always included.</p>
      <p>Not sure what to type? Click a category above the search box, such as <em>Layer 1</em>, <em>DeFi</em> or <em>Meme</em>, to see the coins in it. Typing while a category is selected searches only that category. Click the category again to go back to searching everything. Each coin appears in one category only, so a coin that fits several is listed under its main use.</p>
    </details>
    <details>
      <summary>Watching a stablecoin (USDC)</summary>
      <p>A stablecoin is meant to stay at $1. You can add USDC (find it under the <em>Stablecoin</em> category) to be warned if it slips. Its price is shown against Tether (USDT), another dollar coin, rather than against the dollar itself. Below 1 means USDC is losing value; above 1 means Tether may be the one slipping, which would also make every other coin's price look slightly higher. To watch both sides, set two alerts on USDC: one <em>below 0.99</em> and one <em>above 1.01</em>. Don't use a <em>range</em> alert for this, because it fires while the price is inside the range. USDC counts toward your 4 coins, and its chart will look mostly flat.</p>
    </details>
    <details>
      <summary>Notifications</summary>
      <p>When one of your alerts fires, the app can show a system notification. Allow notifications when asked to turn this on. Each alert gets its own notification, so several alerts firing at once are all shown. If the same alert fires again, its new notification replaces the old one. Clicking a notification brings the app to the front, or opens it.</p>
    </details>
    <details>
      <summary>App updates</summary>
      <p>The app silently checks for updates every 30 minutes. When a new version is ready, an <em>update</em> badge appears in the top-right corner. Click it to reload — otherwise the current version keeps running until you close the tab.</p>
    </details>
    <details>
      <summary>Coin stuck on "waiting for data"</summary>
      <p>Exchanges sometimes delist or rename a coin's trading pair. When that happens the coin's card stops getting prices: it shows "waiting for data", or an old cached price. If the app has been connected for 10 minutes and a coin still has no new price, its card shows a yellow note saying the pair may have been delisted. If your connection drops, that note never appears; you see the <em>cached</em> label instead. To check, open <strong>System</strong> from the menu and run the <em>Binance pairs</em> test. It takes about 15 seconds and lists any coin whose pair is no longer listed or no longer trading. A coin marked <em>quiet</em> is fine: it is still trading, just not very often, so no price change happened during the test. Its price card works normally and simply updates less frequently.</p>
      <p>When a coin can no longer be tracked, it is removed from the app. It disappears from your coin list, and any alerts you set for it are deleted. Coins that were renamed on the exchange (for example Polygon, Fantom and EOS) keep working under the same name in the app.</p>
    </details>
  </dl>
</section>

<style>
  section { display: flex; flex-direction: column; gap: 0.75rem; }

  h2 {
    font-size: 0.75rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #666;
    margin: 0;
  }

  dl {
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  details {
    border-bottom: 1px solid #1e2a3a;
    padding-bottom: 0.5rem;
  }
  details:last-child { border-bottom: none; }

  summary {
    color: #eee;
    font-weight: 600;
    font-size: 0.9rem;
    cursor: pointer;
    list-style: none;
    display: flex;
    align-items: center;
    gap: 0.4rem;
    user-select: none;
  }
  summary::-webkit-details-marker { display: none; }
  summary::before {
    content: '▶';
    font-size: 0.55rem;
    color: #555;
    transition: transform 0.15s ease;
    flex-shrink: 0;
  }
  details[open] > summary::before { transform: rotate(90deg); }

  details > p {
    margin: 0.35rem 0 0 1rem;
    color: #888;
    line-height: 1.6;
    font-size: 0.88rem;
  }
</style>
