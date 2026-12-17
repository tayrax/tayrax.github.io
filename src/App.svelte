<!-- Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com> -->
<!-- See LICENSE file. -->
<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { get } from 'svelte/store';
  import PriceCard from './components/PriceCard.svelte';
  import AlertForm from './components/AlertForm.svelte';
  import AlertList from './components/AlertList.svelte';
  import NavMenu from './components/NavMenu.svelte';
  import Chart from './components/Chart.svelte';
  import CoinSelector from './components/CoinSelector.svelte';
  import Logs from './Logs.svelte';
  import System from './System.svelte';
  import History from './History.svelte';
  import Help from './Help.svelte';
  import { MANDATORY_ASSET, PRICE_PROVIDER, CANDLE_INTERVALS, DEFAULT_CHART_INTERVAL, SESSION_KEYS, type CandleInterval } from './lib/config';
  import type { AssetId } from './lib/config';
  import { enabledAssets, getExpiredDisabledAssets, clearExpiredDisabledAt, findUnsupportedAssets } from './lib/enabled-assets';
  import type { PriceFeedStatus, PriceProvider } from './lib/provider';
  import { PriceFeed } from './lib/websocket';
  import { BinancePriceFeed } from './lib/binance-price';
  import { BinanceKlineFeed } from './lib/binance';
  import { applyTick, prices, pruneAssets } from './lib/prices';
  import { applyCandle, volumes, pruneVolumes } from './lib/volumes';
  import { applyClosedCandle, candleStores, pruneCandles } from './lib/candles';
  import type { CandleMap } from './lib/candles';
  import { backfillAll } from './lib/backfill';
  import { computeIndicators } from './lib/indicators';
  import { alerts, evaluate, markFired, getAlertInterval, pruneAlertsForAssets } from './lib/alerts';
  import { evaluateProposals } from './lib/proposals';
  import { logAction } from './lib/logs';
  import {
    currentPermission,
    notify,
    requestPermission,
    type NotificationPermissionState
  } from './lib/notifications';
  import { updateWaiting, applyUpdate } from './lib/sw-update';

  const appStartTime: number = Date.now();

  let status: PriceFeedStatus = 'idle';
  // When the price feed last became 'open'; reset on every disconnect/reconnect.
  let feedOpenSince: number | null = null;
  let permission: NotificationPermissionState = currentPermission();
  let showCoinSelector = false;
  type AppView = 'dashboard' | 'logs' | 'system' | 'history';
  const VIEWS: AppView[] = ['dashboard', 'logs', 'system', 'history'];
  function restoreView(): AppView {
    const saved = sessionStorage.getItem(SESSION_KEYS.currentView);
    return VIEWS.includes(saved as AppView) ? (saved as AppView) : 'dashboard';
  }
  let currentView: AppView = restoreView();
  $: sessionStorage.setItem(SESSION_KEYS.currentView, currentView);
  let showHelp = false;

  // Track enabled assets — declared early so runEvaluation can reference it safely
  let mounted = false;
  let currentEnabledCache: AssetId[] = [];

  // Feed instances — created/recreated when enabled assets change
  let feed: PriceProvider | null = null;
  let klineFeed: BinanceKlineFeed | null = null;
  let unsubFeedStatus: (() => void) | null = null;
  let unsubFeedTick: (() => void) | null = null;
  let unsubFeedCandle: (() => void) | null = null;

  function createPriceFeed(assets: readonly AssetId[]): PriceProvider {
    if (PRICE_PROVIDER === 'binance') return new BinancePriceFeed(assets);
    return new PriceFeed({ assets });
  }

  function startFeeds(assets: readonly AssetId[]): void {
    // Tear down existing feeds
    unsubFeedStatus?.();
    unsubFeedTick?.();
    unsubFeedCandle?.();
    feed?.stop();
    klineFeed?.stop();

    feed = createPriceFeed(assets);
    klineFeed = new BinanceKlineFeed(assets);

    unsubFeedStatus = feed.onStatus((s) => {
      status = s;
      if (s === 'open') feedOpenSince ??= Date.now();
      else feedOpenSince = null;
    });
    unsubFeedTick = feed.onTick(({ asset, price, receivedAt }) => {
      applyTick(asset, price, receivedAt);
    });
    unsubFeedCandle = klineFeed.onCandleClosed((candle) => {
      if (candle.interval === '1m') {
        applyCandle(candle.asset, candle.baseVolume, candle.closeTime);
      }
      applyClosedCandle(candle.interval, candle);
    });

    feed.start();
    klineFeed.start();
  }

  const runEvaluation = (): void => {
    const now = Date.now();
    const priceMap = getPricesSnapshot();
    const volumeMap = getVolumesSnapshot();
    const enabled = new Set(currentEnabledCache);
    for (const alert of getAlertsSnapshot()) {
      if (!enabled.has(alert.asset as AssetId)) continue;
      const alertInterval = getAlertInterval(alert);
      const assetCandles = candlesByInterval[alertInterval][alert.asset] ?? [];
      const indicators = assetCandles.length > 0 ? computeIndicators(assetCandles) : undefined;
      const hit = evaluate(
        alert,
        { price: priceMap[alert.asset], volume: volumeMap[alert.asset], indicators },
        now
      );
      if (!hit) continue;
      markFired(alert.id, now);
      void notify(`tayrax · ${alert.asset}`, hit.message, `alert:${alert.id}`);
      logAction({
        kind: 'alertDispatched',
        asset: alert.asset,
        message: hit.message,
        data: { alertId: alert.id, alertKind: alert.kind }
      });
    }
    for (const interval of CANDLE_INTERVALS) {
      for (const asset of enabled) {
        const assetCandles = candlesByInterval[interval][asset] ?? [];
        if (assetCandles.length === 0) continue;
        const indicators = computeIndicators(assetCandles);
        const proposals = evaluateProposals(asset, interval, indicators, priceMap[asset], now);
        for (const p of proposals) {
          logAction({
            kind: 'tradeProposed',
            asset: p.asset,
            message: p.message,
            data: { interval: p.interval, signal: p.signal, direction: p.direction, indicatorValue: p.indicatorValue, price: p.price }
          });
        }
      }
    }
  };

  let currentAlertsCache: typeof $alerts = [];
  const unsubAlertsCache = alerts.subscribe((a) => (currentAlertsCache = a));
  function getAlertsSnapshot(): typeof $alerts {
    return currentAlertsCache;
  }

  let currentPricesCache: typeof $prices = {};
  const unsubPricesCache = prices.subscribe((p) => (currentPricesCache = p));
  function getPricesSnapshot(): typeof $prices {
    return currentPricesCache;
  }

  let currentVolumesCache: typeof $volumes = {};
  const unsubVolumesCache = volumes.subscribe((v) => (currentVolumesCache = v));
  function getVolumesSnapshot(): typeof $volumes {
    return currentVolumesCache;
  }

  let candlesByInterval: Record<CandleInterval, CandleMap> = Object.fromEntries(
    CANDLE_INTERVALS.map((iv) => [iv, {}])
  ) as Record<CandleInterval, CandleMap>;
  const _candleUnsubs = CANDLE_INTERVALS.map((iv) =>
    candleStores[iv].subscribe((map) => { candlesByInterval = { ...candlesByInterval, [iv]: map }; })
  );

  const unsubPriceEval = prices.subscribe(() => runEvaluation());
  const unsubVolumeEval = volumes.subscribe(() => runEvaluation());

  const handlePermission = async (): Promise<void> => {
    permission = await requestPermission();
  };

  let selectedAsset: string = MANDATORY_ASSET;
  let selectedInterval: CandleInterval = DEFAULT_CHART_INTERVAL;

  const unsubEnabled = enabledAssets.subscribe((enabled) => {
    if (!mounted) {
      currentEnabledCache = enabled;
      return;
    }
    const newAssets = enabled.filter((a) => !currentEnabledCache.includes(a));
    currentEnabledCache = enabled;
    startFeeds(enabled);
    if (newAssets.length > 0) void backfillAll(newAssets);
    if (!enabled.includes(selectedAsset as AssetId)) {
      selectedAsset = MANDATORY_ASSET;
    }
  });

  onMount(() => {
    // Prune assets that have been disabled beyond the grace period
    const expired = getExpiredDisabledAssets();
    if (expired.size > 0) {
      pruneAssets(expired);
      pruneCandles(expired);
      pruneVolumes(expired);
      clearExpiredDisabledAt(expired);
    }

    // Prune data for coins removed from SUPPORTED_ASSETS (e.g. delisted pairs).
    // These can never be enabled again, so no grace period applies.
    const unsupported = findUnsupportedAssets([
      ...Object.keys(get(prices)),
      ...Object.keys(get(volumes)),
      ...CANDLE_INTERVALS.flatMap((i) => Object.keys(get(candleStores[i]))),
      ...get(alerts).map((a) => a.asset),
    ]);
    if (unsupported.size > 0) {
      pruneAssets(unsupported);
      pruneCandles(unsupported);
      pruneVolumes(unsupported);
      pruneAlertsForAssets(unsupported);
    }

    mounted = true;
    startFeeds(currentEnabledCache);
    void backfillAll(currentEnabledCache);
  });

  onDestroy(() => {
    unsubFeedStatus?.();
    unsubFeedTick?.();
    unsubFeedCandle?.();
    unsubPriceEval();
    unsubVolumeEval();
    unsubAlertsCache();
    unsubPricesCache();
    unsubVolumesCache();
    _candleUnsubs.forEach((u) => u());
    unsubEnabled();
    feed?.stop();
    klineFeed?.stop();
  });
</script>

<header class="top">
  <div class="brand">
    <NavMenu size={32} {currentView} on:navigate={(e) => (currentView = e.detail)} />
    <h1>tayrax</h1>
  </div>
  <div class="right">
    {#if $updateWaiting}
      <button class="update-btn" type="button" on:click={() => applyUpdate()}>update</button>
    {/if}
    <div class="status" class:open={status === 'open'} class:closed={status === 'closed'}>
      {status}
    </div>
    <button class="help-btn" type="button" aria-label="Help" on:click={() => (showHelp = true)}>?</button>
  </div>
</header>

{#if currentView === 'dashboard'}
<main>
  {#if permission !== 'granted'}
    <div class="perm">
      {#if permission === 'unsupported'}
        Notifications are not supported in this browser.
      {:else if permission === 'denied'}
        Notifications are blocked. Alerts will still show in the list.
      {:else}
        <button type="button" on:click={handlePermission}>Enable browser notifications</button>
      {/if}
    </div>
  {/if}

  <section class="coins-section">
    <div class="coins-header">
      <h2>Coins</h2>
      <button
        type="button"
        class="toggle-btn"
        on:click={() => (showCoinSelector = !showCoinSelector)}
        aria-expanded={showCoinSelector}
      >{showCoinSelector ? 'hide' : 'configure'}</button>
    </div>
    {#if showCoinSelector}
      <CoinSelector />
    {/if}
  </section>

  <section class="grid">
    {#each $enabledAssets as asset}
      <PriceCard {asset} state={$prices[asset]} {feedOpenSince} selected={selectedAsset === asset} on:click={() => (selectedAsset = asset)} />
    {/each}
  </section>

  <section class="charts">
    <h2>Charts</h2>
    <Chart asset={selectedAsset} bind:selectedInterval />
  </section>

  <section>
    <h2>Alerts</h2>
    <AlertForm {selectedInterval} />
    <div class="list"><AlertList {selectedInterval} /></div>
  </section>
</main>
{:else if currentView === 'logs'}
<Logs />
{:else if currentView === 'system'}
<System startTime={appStartTime} />
{:else if currentView === 'history'}
<History />
{/if}

{#if showHelp}
  <div class="modal-wrap">
    <button class="modal-backdrop" type="button" aria-label="Close help" on:click={() => (showHelp = false)}></button>
    <div class="modal" role="dialog" aria-modal="true" aria-label="Help">
      <button class="modal-close" type="button" on:click={() => (showHelp = false)}>×</button>
      <Help />
    </div>
  </div>
{/if}

<style>
  :global(body) {
    font-family: system-ui, -apple-system, sans-serif;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 1rem var(--view-padding);
    border-bottom: 1px solid var(--color-border-subtle);
  }
  .brand { display: flex; align-items: center; gap: 0.6rem; }
  .brand h1 { font-size: 1.1rem; margin: 0; letter-spacing: 0.04em; }
  .right { display: flex; align-items: center; gap: 0.6rem; }
  .status {
    font-size: var(--text-base);
    padding: 0.25rem 0.6rem;
    border-radius: var(--radius-pill);
    background: var(--color-surface-2);
    color: var(--color-text-muted);
  }
  .status.open { background: #0f2e1d; color: #4ade80; }
  .status.closed { background: #3a1f1f; color: #f87171; }
  .update-btn {
    font-size: var(--text-base);
    padding: 0.25rem 0.6rem;
    border-radius: var(--radius-pill);
    background: #1a3a2a;
    color: #4ade80;
    border: 1px solid #2a5a3a;
    cursor: pointer;
    font-family: inherit;
  }
  .update-btn:hover { background: #1f4a34; color: #86efac; }
  .help-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 1.5rem;
    height: 1.5rem;
    border-radius: var(--radius-pill);
    border: 1px solid #444;
    background: var(--color-surface-2);
    color: var(--color-text-muted);
    font-size: var(--text-base);
    cursor: pointer;
    font-family: inherit;
    padding: 0;
  }
  .help-btn:hover { background: #333; color: #fff; }

  .modal-wrap {
    position: fixed;
    inset: 0;
    z-index: 200;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
  }
  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.75);
    border: none;
    cursor: default;
    padding: 0;
  }
  .modal {
    position: relative;
    z-index: 1;
    background: #111;
    border: 1px solid var(--color-border);
    border-radius: 8px;
    max-width: 600px;
    width: 100%;
    max-height: 80vh;
    overflow-y: auto;
    padding: 1.5rem;
  }
  .modal-close {
    position: absolute;
    top: 0.75rem;
    right: 0.75rem;
    background: none;
    border: none;
    color: var(--color-text-dim);
    font-size: 1.2rem;
    cursor: pointer;
    line-height: 1;
    padding: 0.25rem 0.5rem;
    font-family: inherit;
  }
  .modal-close:hover { color: var(--color-text-secondary); }

  main {
    max-width: var(--view-max-width);
    margin: 0 auto;
    padding: var(--view-padding);
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
  }
  .perm {
    background: var(--color-surface-1);
    border: 1px solid var(--color-surface-2);
    border-radius: var(--radius-md);
    padding: 0.75rem 1rem;
    font-size: 0.9rem;
  }
  .perm button {
    background: #2563eb;
    color: white;
    border: 0;
    border-radius: var(--radius-sm);
    padding: 0.4rem 0.8rem;
    cursor: pointer;
    font: inherit;
  }
  .coins-section { display: flex; flex-direction: column; gap: 0.5rem; }
  .coins-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .coins-header h2 { margin: 0; }
  .toggle-btn {
    font-size: var(--text-sm);
    padding: 0.2rem 0.6rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-text-dim);
    cursor: pointer;
    font-family: inherit;
  }
  .toggle-btn:hover { color: var(--color-text-muted); border-color: #444; }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 1rem;
  }
  h2 { font-size: 1rem; margin: 0 0 0.75rem 0; color: var(--color-text-secondary); }
  .list { margin-top: 0.75rem; }
</style>
