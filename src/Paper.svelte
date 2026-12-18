<!-- Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com> -->
<!-- See LICENSE file. -->
<script lang="ts">
  import { prices } from './lib/prices';
  import { paper, closePaperPosition, resetPaper } from './lib/paper-store';
  import { summarize, type PaperPosition } from './lib/paper-trading';
  import { logPaperEvent, formatPnl, formatPrice, REASON_LABEL } from './lib/paper-log';

  let closeError = '';

  $: rows = summarize($paper, $prices);
  $: hidden = Object.keys($paper.books).length - rows.length;
  $: total = rows.reduce((sum, r) => sum + r.totalPnl, 0);
  $: holdTotal = rows.reduce((sum, r) => sum + r.holdPnl, 0);
  $: unrealized = new Map(rows.map((r) => [`${r.asset}:${r.interval}`, r.unrealizedPnl]));
  $: positions = Object.entries($paper.positions).sort(([, a], [, b]) => b.openedAt - a.openedAt);
  $: isEmpty = Object.keys($paper.books).length === 0;

  const formatTs = (ts: number): string => new Date(ts).toLocaleString();

  const formatGap = (ms: number): string => {
    const minutes = Math.round(ms / 60_000);
    if (minutes === 0) return '—';
    const d = Math.floor(minutes / 1440);
    const h = Math.floor((minutes % 1440) / 60);
    if (d > 0) return `${d}d ${h}h`;
    return h > 0 ? `${h}h ${minutes % 60}m` : `${minutes}m`;
  };

  const onClose = (p: PaperPosition): void => {
    const event = closePaperPosition(p.asset, p.interval, $prices[p.asset], Date.now());
    closeError = event ? '' : `No live price for ${p.asset} right now, so it can't be closed. Try again in a moment.`;
    logPaperEvent(event);
  };

  const onReset = (): void => {
    if (!window.confirm('Delete all simulated positions, trades and results? This cannot be undone.')) return;
    closeError = '';
    resetPaper();
  };
</script>

<main>
  <section>
    <div class="section-header">
      <h2>Paper trading</h2>
      <button type="button" class="btn-danger" on:click={onReset} disabled={isEmpty}>Reset</button>
    </div>
    <p class="hint">
      Simulated trades, no real money. Every buy proposal opens a 100 USDT trade, and the next sell
      proposal for the same coin and interval closes it. Results include fees and slippage.
    </p>

    {#if isEmpty}
      <div class="empty">No simulated trades yet. The first buy proposal will open one.</div>
    {:else}
      {#if rows.length > 0}
        <div class="totals">
          <div>
            <span class="label">Result</span>
            <span class="value" class:up={total > 0} class:down={total < 0}>{formatPnl(total)} USDT</span>
          </div>
          <div>
            <span class="label">Just holding</span>
            <span class="value" class:up={holdTotal > 0} class:down={holdTotal < 0}>{formatPnl(holdTotal)} USDT</span>
          </div>
        </div>
      {/if}
      {#if hidden > 0}
        <p class="hint">{hidden} result{hidden === 1 ? '' : 's'} not shown: no price for a disabled coin.</p>
      {/if}
    {/if}
  </section>

  {#if !isEmpty}
    <section>
      <h2>Open positions</h2>
      {#if closeError}<p class="error" role="alert">{closeError}</p>{/if}
      {#if positions.length === 0}
        <div class="empty">Nothing open.</div>
      {:else}
        <div class="table-wrap">
          <table aria-label="Open positions">
            <thead>
              <tr><th>Coin</th><th>Opened</th><th>Reason</th><th class="num">Entry</th><th class="num">Result now</th><th class="num">Not watched</th><th></th></tr>
            </thead>
            <tbody>
              {#each positions as [key, p] (key)}
                {@const pnl = unrealized.get(key)}
                <tr>
                  <td>{p.asset} <span class="interval">{p.interval}</span></td>
                  <td>{formatTs(p.openedAt)}</td>
                  <td>{REASON_LABEL[p.signal]}</td>
                  <td class="num">${formatPrice(p.entryPrice)}</td>
                  <td class="num" class:up={pnl !== undefined && pnl > 0} class:down={pnl !== undefined && pnl < 0}>
                    {pnl === undefined ? '—' : formatPnl(pnl)}
                  </td>
                  <td class="num">{formatGap(p.gapMs)}</td>
                  <td class="num">
                    <button type="button" class="btn-close" aria-label="Close {p.asset} {p.interval}" on:click={() => onClose(p)}>close</button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </section>

    {#if rows.length > 0}
      <section>
        <h2>Results by coin and interval</h2>
        <div class="table-wrap">
          <table aria-label="Results by coin and interval">
            <thead>
              <tr><th>Coin</th><th>Since</th><th class="num">Closed</th><th class="num">Won</th><th class="num">Result</th><th class="num">Just holding</th><th class="num">Not watched</th></tr>
            </thead>
            <tbody>
              {#each rows as r (`${r.asset}:${r.interval}`)}
                <tr>
                  <td>{r.asset} <span class="interval">{r.interval}</span></td>
                  <td>{formatTs(r.startedAt)}</td>
                  <td class="num">{r.closed}</td>
                  <td class="num">{r.closed === 0 ? '—' : `${Math.round((r.wins / r.closed) * 100)}%`}</td>
                  <td class="num" class:up={r.totalPnl > 0} class:down={r.totalPnl < 0}>{formatPnl(r.totalPnl)}</td>
                  <td class="num" class:up={r.holdPnl > 0} class:down={r.holdPnl < 0}>{formatPnl(r.holdPnl)}</td>
                  <td class="num">{formatGap(r.gapMs)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </section>
    {/if}

    <section>
      <h2>Closed trades</h2>
      {#if $paper.trades.length === 0}
        <div class="empty">No closed trades yet.</div>
      {:else}
        <div class="table-wrap">
          <table aria-label="Closed trades">
            <thead>
              <tr><th>Coin</th><th>Closed</th><th>Reason</th><th class="num">Entry</th><th class="num">Exit</th><th class="num">Result</th><th class="num">Not watched</th></tr>
            </thead>
            <tbody>
              {#each $paper.trades as t}
                <tr>
                  <td>{t.asset} <span class="interval">{t.interval}</span></td>
                  <td>{formatTs(t.closedAt)}</td>
                  <td>{REASON_LABEL[t.exitReason]}</td>
                  <td class="num">${formatPrice(t.entryPrice)}</td>
                  <td class="num">${formatPrice(t.exitPrice)}</td>
                  <td class="num" class:up={t.pnl > 0} class:down={t.pnl < 0}>{formatPnl(t.pnl)}</td>
                  <td class="num">{formatGap(t.gapMs)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </section>
  {/if}
</main>

<style>
  main {
    max-width: var(--view-max-width);
    margin: 0 auto;
    padding: var(--view-padding);
    display: flex;
    flex-direction: column;
    gap: 2rem;
  }
  section { display: flex; flex-direction: column; gap: 0.75rem; min-width: 0; }
  h2 {
    font-size: var(--text-sm);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--color-text-dim);
    margin: 0;
  }
  .section-header { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
  .hint { font-size: var(--text-base); color: var(--color-text-dim); margin: 0; line-height: 1.6; }
  .error { font-size: var(--text-base); color: #f87171; margin: 0; }
  .empty {
    padding: 2rem 1rem;
    text-align: center;
    color: var(--color-text-dim);
    background: var(--color-surface-1);
    border: 1px dashed var(--color-border-subtle);
    border-radius: var(--radius-md);
    font-size: var(--text-base);
  }
  .totals { display: flex; flex-wrap: wrap; gap: 1rem 2.5rem; }
  .totals div { display: flex; flex-direction: column; gap: 0.2rem; }
  .label { font-size: var(--text-sm); color: var(--color-text-dim); }
  .value { font-size: 1.2rem; font-weight: 600; font-variant-numeric: tabular-nums; }

  .table-wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: var(--text-base); }
  th, td { padding: 0.5rem 0.75rem; text-align: left; white-space: nowrap; border-bottom: 1px solid var(--color-border-subtle); }
  th { color: var(--color-text-dim); font-weight: 500; font-size: var(--text-sm); }
  td { color: var(--color-text-secondary); }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .interval { color: var(--color-text-muted); font-size: var(--text-sm); }
  .up { color: #4ade80; }
  .down { color: #f87171; }

  button { font: inherit; font-size: var(--text-sm); border-radius: var(--radius-sm); cursor: pointer; }
  .btn-close { background: transparent; color: var(--color-text-muted); border: 1px solid var(--color-border); padding: 0.2rem 0.6rem; }
  .btn-close:hover { background: var(--color-surface-2); }
  .btn-danger { background: #2d1a1a; color: #f87171; border: 1px solid #3a1f1f; padding: 0.3rem 0.75rem; }
  .btn-danger:hover:not(:disabled) { background: #3a1f1f; }
  .btn-danger:disabled { opacity: 0.4; cursor: default; }
</style>
