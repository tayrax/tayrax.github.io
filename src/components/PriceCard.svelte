<!-- Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com> -->
<!-- See LICENSE file. -->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { PriceState } from '../lib/prices';
  import { pctChangeOverWindow } from '../lib/prices';
  import { isPairSilent } from '../lib/pair-health';

  export let asset: string;
  export let state: PriceState | undefined;
  export let selected = false;
  // When the price feed last opened (null while disconnected). Used to tell a
  // dead exchange pair from a network problem.
  export let feedOpenSince: number | null = null;

  const STALE_AFTER_MS = 30_000;

  let now = Date.now();
  const tick = setInterval(() => (now = Date.now()), 5_000);
  onDestroy(() => clearInterval(tick));

  $: pct = state ? pctChangeOverWindow(state) : null;
  $: ageMs = state ? now - state.updatedAt : null;
  $: stale = ageMs !== null && ageMs > STALE_AFTER_MS;
  $: silent = isPairSilent({ feedOpenSince, lastUpdate: state?.updatedAt ?? null, now });
  $: direction =
    state && state.prevPrice !== null
      ? state.price > state.prevPrice
        ? 'up'
        : state.price < state.prevPrice
          ? 'down'
          : 'flat'
      : 'flat';

  const fmt = (n: number): string =>
    n >= 100 ? n.toFixed(2) : n >= 1 ? n.toFixed(4) : n.toPrecision(4);

  const fmtAge = (ms: number): string => {
    const s = Math.floor(ms / 1000);
    if (s < 60) return `${s}s ago`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    return `${h}h ago`;
  };
</script>

<button type="button" class="card" class:stale class:selected on:click>
  <header>
    <h2>{asset}</h2>
    {#if stale && ageMs !== null}
      <span class="badge">cached · {fmtAge(ageMs)}</span>
    {/if}
  </header>
  {#if state}
    <div class="price {direction}">${fmt(state.price)}</div>
    <div class="meta">
      {#if pct !== null}
        <span class:up={pct > 0} class:down={pct < 0}>
          {pct >= 0 ? '+' : ''}{pct.toFixed(2)}% /1h
        </span>
      {:else}
        <span class="muted">collecting 1h window…</span>
      {/if}
    </div>
  {:else}
    <div class="price muted">—</div>
    <div class="meta muted">waiting for data</div>
  {/if}
  {#if silent}
    <div class="silent-hint" role="status">
      No price for 10+ min while connected. This coin's trading pair may have been
      delisted or renamed. Run <strong>System → Binance pairs</strong> to check.
    </div>
  {/if}
</button>

<style>
  .card {
    background: var(--color-surface-1);
    border: 1px solid var(--color-surface-2);
    border-radius: 8px;
    padding: 1rem 1.25rem;
    text-align: left;
    cursor: pointer;
    font: inherit;
    width: 100%;
  }
  .card:hover { border-color: #444; }
  .card.selected { border-color: #3730a3; background: #1a1a2e; }
  .card.stale { opacity: 0.7; border-style: dashed; }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.5rem;
  }
  h2 {
    margin: 0;
    font-size: 0.9rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--color-text-muted);
  }
  .badge {
    font-size: 0.7rem;
    color: #f59e0b;
    background: #2a1f0a;
    border: 1px solid #4a3714;
    border-radius: var(--radius-pill);
    padding: 0.1rem 0.5rem;
    white-space: nowrap;
  }
  .price {
    font-size: 1.75rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    transition: color 0.4s ease;
  }
  .price.up { color: #4ade80; }
  .price.down { color: #f87171; }
  .price.flat { color: #eee; }
  .meta { margin-top: 0.25rem; font-size: 0.85rem; }
  .meta .up { color: #4ade80; }
  .meta .down { color: #f87171; }
  .muted { color: #777; }
  .silent-hint {
    margin-top: 0.6rem;
    padding: 0.4rem 0.55rem;
    font-size: var(--text-sm);
    line-height: 1.4;
    color: #fbbf24;
    background: #2d2310;
    border: 1px solid #4a3714;
    border-radius: var(--radius-sm);
  }
</style>
