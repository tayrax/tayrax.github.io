// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { describe, it, expect } from 'vitest';
import {
  applyProposals,
  closeManually,
  emptyPaperState,
  recordActivity,
  removeAssets,
  summarize,
  type PaperState
} from './paper-trading';
import {
  PAPER_ACTIVITY_INTERVAL_MS,
  PAPER_GAP_MIN_MS,
  PAPER_PRICE_MAX_AGE_MS,
  PAPER_TRADES_MAX,
  type CandleInterval
} from './config';
import type { PriceState } from './prices';
import type { TradeDirection, TradeProposal } from './proposals';

const NOW = 1_000_000_000;

const at = (price: number, updatedAt = NOW): PriceState => ({
  price,
  prevPrice: null,
  updatedAt,
  history: []
});

const proposal = (
  direction: TradeDirection,
  asset = 'bitcoin',
  interval: CandleInterval = '1h'
): TradeProposal => ({
  asset,
  interval,
  direction,
  signal: direction === 'buy' ? 'rsiOversold' : 'rsiOverbought',
  indicatorValue: 0,
  price: 0,
  message: ''
});

const buy = (state: PaperState, price: number, asset?: string, interval?: CandleInterval): PaperState =>
  applyProposals(state, [proposal('buy', asset, interval)], at(price), NOW).state;
const sell = (state: PaperState, price: number, asset?: string, interval?: CandleInterval): PaperState =>
  applyProposals(state, [proposal('sell', asset, interval)], at(price), NOW).state;

describe('applyProposals', () => {
  it('opens a 100 USDT position on a buy, with slippage and fee', () => {
    const { state, event } = applyProposals(emptyPaperState(), [proposal('buy')], at(1000), NOW);
    const position = state.positions['bitcoin:1h'];
    expect(event).toEqual({ kind: 'opened', position });
    expect(position.entryPrice).toBeCloseTo(1000.5);
    expect(position.quantity).toBeCloseTo(100 / 1000.5);
    expect(position.entryFee).toBeCloseTo(0.1);
    expect(position.signal).toBe('rsiOversold');
  });

  it('closes on a sell, with costs taken from the result', () => {
    const { state, event } = applyProposals(
      buy(emptyPaperState(), 1000), [proposal('sell')], at(1100), NOW + 5
    );
    expect(state.positions).toEqual({});
    expect(event).toEqual({ kind: 'closed', trade: state.trades[0] });
    // 100/1000.5 units sold at 1100 × 0.9995 = 109.8901; less 0.10989 and 0.1 in fees
    expect(state.trades[0].pnl).toBeCloseTo(9.68021, 4);
    expect(state.trades[0]).toMatchObject({ closedAt: NOW + 5, exitReason: 'rsiOverbought' });
    expect(state.books['bitcoin:1h']).toMatchObject({ closed: 1, wins: 1 });
  });

  it('loses money on an unchanged price, because of costs', () => {
    const state = sell(buy(emptyPaperState(), 1000), 1000);
    expect(state.trades[0].pnl).toBeLessThan(-0.25);
    expect(state.books['bitcoin:1h']).toMatchObject({ closed: 1, wins: 0 });
  });

  it('does not add to an open position', () => {
    const open = buy(emptyPaperState(), 1000);
    expect(applyProposals(open, [proposal('buy')], at(900), NOW)).toEqual({ state: open, event: null });
  });

  it('ignores a sell with nothing open', () => {
    const state = emptyPaperState();
    expect(applyProposals(state, [proposal('sell')], at(1000), NOW)).toEqual({ state, event: null });
  });

  it('keeps coins and intervals apart', () => {
    let state = buy(emptyPaperState(), 1000, 'bitcoin', '1h');
    state = buy(state, 1000, 'bitcoin', '4h');
    state = buy(state, 50, 'ethereum', '1h');
    state = sell(state, 1000, 'bitcoin', '4h');
    expect(Object.keys(state.positions).sort()).toEqual(['bitcoin:1h', 'ethereum:1h']);
  });

  it('with contradicting signals, closes an open position but opens none', () => {
    const both = [proposal('buy'), proposal('sell')];
    expect(applyProposals(emptyPaperState(), both, at(1000), NOW).event).toBeNull();
    const closed = applyProposals(buy(emptyPaperState(), 1000), both, at(1000), NOW);
    expect(closed.event?.kind).toBe('closed');
    expect(closed.state.positions).toEqual({});
  });

  it('never trades on an old or missing price', () => {
    const buys = [proposal('buy')];
    const limit = NOW - PAPER_PRICE_MAX_AGE_MS;
    expect(applyProposals(emptyPaperState(), buys, at(1000, limit), NOW).event).not.toBeNull();
    expect(applyProposals(emptyPaperState(), buys, at(1000, limit - 1), NOW).event).toBeNull();
    expect(applyProposals(emptyPaperState(), buys, undefined, NOW).event).toBeNull();
  });

  it('trims the trade list but keeps the totals', () => {
    let state = emptyPaperState();
    for (let i = 0; i < PAPER_TRADES_MAX + 3; i++) state = sell(buy(state, 1000), 1100);
    expect(state.trades).toHaveLength(PAPER_TRADES_MAX);
    expect(state.books['bitcoin:1h'].closed).toBe(PAPER_TRADES_MAX + 3);
    expect(state.books['bitcoin:1h'].realizedPnl).toBeCloseTo(9.68021 * (PAPER_TRADES_MAX + 3), 1);
  });
});

describe('closeManually', () => {
  it('closes the chosen position only', () => {
    const open = buy(buy(emptyPaperState(), 1000, 'bitcoin', '1h'), 1000, 'bitcoin', '4h');
    const { state } = closeManually(open, 'bitcoin', '1h', at(1100), NOW);
    expect(Object.keys(state.positions)).toEqual(['bitcoin:4h']);
    expect(state.trades[0].exitReason).toBe('manual');
  });

  it('does nothing without a position or a fresh price', () => {
    const open = buy(emptyPaperState(), 1000);
    expect(closeManually(open, 'bitcoin', '4h', at(1000), NOW).event).toBeNull();
    expect(closeManually(open, 'bitcoin', '1h', at(1000, 0), NOW).event).toBeNull();
  });
});

describe('recordActivity', () => {
  const watched = recordActivity(buy(emptyPaperState(), 1000), ['bitcoin'], NOW);

  it('is a no-op when called again shortly after', () => {
    expect(recordActivity(watched, ['bitcoin'], NOW + PAPER_ACTIVITY_INTERVAL_MS - 1)).toBe(watched);
  });

  it('does not count short silences as gaps', () => {
    const next = recordActivity(watched, ['bitcoin'], NOW + PAPER_GAP_MIN_MS - 1);
    expect(next.lastSeenAt.bitcoin).toBe(NOW + PAPER_GAP_MIN_MS - 1);
    expect(next.positions['bitcoin:1h'].gapMs).toBe(0);
  });

  it('adds long silences up, on the position, its book and the closed trade', () => {
    const hour = 60 * 60 * 1000;
    let state = recordActivity(watched, ['bitcoin'], NOW + hour);
    state = recordActivity(state, ['bitcoin'], NOW + 3 * hour);
    expect(state.positions['bitcoin:1h'].gapMs).toBe(3 * hour);
    expect(state.books['bitcoin:1h'].gapMs).toBe(3 * hour);
    expect(sell(state, 1000).trades[0].gapMs).toBe(3 * hour);
  });

  it('tracks each coin separately, so a disabled coin builds up its own gap', () => {
    const hour = 60 * 60 * 1000;
    let state = recordActivity(buy(watched, 50, 'ethereum'), ['bitcoin', 'ethereum'], NOW);
    for (let t = 1; t <= 60; t++) state = recordActivity(state, ['bitcoin'], NOW + t * 60_000);
    state = recordActivity(state, ['bitcoin', 'ethereum'], NOW + hour);
    expect(state.positions['bitcoin:1h'].gapMs).toBe(0);
    expect(state.positions['ethereum:1h'].gapMs).toBe(hour);
  });

  it('recovers when the clock moves backwards', () => {
    const next = recordActivity(watched, ['bitcoin'], NOW - 60 * 60 * 1000);
    expect(next.lastSeenAt.bitcoin).toBe(NOW - 60 * 60 * 1000);
    expect(next.positions['bitcoin:1h'].gapMs).toBe(0);
  });
});

describe('summarize', () => {
  it('matches holding while the first position is still open', () => {
    const [row] = summarize(buy(emptyPaperState(), 1000), { bitcoin: at(1100) });
    expect(row.unrealizedPnl).toBeCloseTo(9.68021, 4);
    expect(row.totalPnl).toBeCloseTo(row.holdPnl);
  });

  it('compares realized plus open results with holding since the first entry', () => {
    let state = sell(buy(emptyPaperState(), 1000), 1100);
    state = buy(state, 900);
    const [row] = summarize(state, { bitcoin: at(1000) });
    expect(row.realizedPnl).toBeCloseTo(9.68021, 4);
    expect(row.unrealizedPnl).toBeGreaterThan(10);
    expect(row.totalPnl).toBeCloseTo(row.realizedPnl + row.unrealizedPnl);
    expect(row.holdPnl).toBeCloseTo(-0.29985, 3);
  });

  it('leaves out coins without a price', () => {
    expect(summarize(buy(emptyPaperState(), 1000), {})).toEqual([]);
  });
});

describe('removeAssets', () => {
  it('drops every trace of the given coins and nothing else', () => {
    let state = buy(emptyPaperState(), 1000);
    for (const asset of ['ethereum', 'bitcoin']) {
      state = buy(sell(buy(state, 50, asset, '4h'), 60, asset, '4h'), 50, asset, '4h');
    }
    state = recordActivity(state, ['bitcoin', 'ethereum'], NOW);
    const next = removeAssets(state, new Set(['ethereum']));
    expect(JSON.stringify(next)).not.toContain('ethereum');
    expect(Object.keys(next.positions).sort()).toEqual(['bitcoin:1h', 'bitcoin:4h']);
    expect(next.trades).toHaveLength(1);
    expect(next.lastSeenAt).toEqual({ bitcoin: NOW });
  });
});
