// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { fireEvent, render, within } from '@testing-library/svelte';
import { get } from 'svelte/store';
import Paper from './Paper.svelte';
import { applyTick, pruneAssets } from './lib/prices';
import { clearLogs, logs } from './lib/logs';
import { markPaperActivity, paper, resetPaper, tradeProposals } from './lib/paper-store';
import type { PriceState } from './lib/prices';
import type { TradeProposal } from './lib/proposals';

const at = (price: number, updatedAt: number): PriceState => ({ price, prevPrice: null, updatedAt, history: [] });
const proposal = (direction: 'buy' | 'sell'): TradeProposal => ({
  asset: 'bitcoin',
  interval: '1h',
  direction,
  signal: direction === 'buy' ? 'rsiOversold' : 'rsiOverbought',
  indicatorValue: 0,
  price: 0,
  message: ''
});
const trade = (direction: 'buy' | 'sell', price: number, now = Date.now()): void => {
  tradeProposals([proposal(direction)], at(price, now), now);
};

beforeEach(() => {
  resetPaper();
  clearLogs();
  pruneAssets(new Set(['bitcoin']));
});
afterEach(() => vi.restoreAllMocks());

describe('Paper view', () => {
  it('shows the empty state and a disabled reset', () => {
    const { getByText, getByRole } = render(Paper);
    expect(getByText(/No simulated trades yet/)).toBeInTheDocument();
    expect(getByRole('button', { name: 'Reset' })).toBeDisabled();
  });

  it('lists an open position with its current result and unwatched time', () => {
    const now = Date.now();
    markPaperActivity(['bitcoin'], now - 2 * 3_600_000);
    trade('buy', 1000, now - 2 * 3_600_000);
    markPaperActivity(['bitcoin'], now);
    applyTick('bitcoin', 1100, now);
    const { getByRole } = render(Paper);
    const row = within(getByRole('table', { name: 'Open positions' })).getAllByRole('row')[1];
    expect(row).toHaveTextContent('RSI oversold');
    expect(row).toHaveTextContent('+9.68');
    expect(row).toHaveTextContent('2h 0m');
  });

  it('closes a position by hand and logs it', async () => {
    trade('buy', 1000);
    applyTick('bitcoin', 900, Date.now());
    const { getByRole, getByText } = render(Paper);
    await fireEvent.click(getByRole('button', { name: 'Close bitcoin 1h' }));
    expect(getByText('Nothing open.')).toBeInTheDocument();
    const row = within(getByRole('table', { name: 'Closed trades' })).getAllByRole('row')[1];
    expect(row).toHaveTextContent('closed by hand');
    expect(row).toHaveTextContent('−10.');
    expect(get(logs)).toHaveLength(1);
    expect(get(logs)[0]).toMatchObject({ kind: 'paperClosed', asset: 'bitcoin' });
  });

  it('explains why a position cannot be closed without a live price', async () => {
    trade('buy', 1000);
    const { getByRole } = render(Paper);
    await fireEvent.click(getByRole('button', { name: 'Close bitcoin 1h' }));
    expect(getByRole('alert')).toHaveTextContent('No live price for bitcoin');
    expect(Object.keys(get(paper).positions)).toHaveLength(1);
    expect(get(logs)).toEqual([]);
  });

  it('shows results next to holding', () => {
    trade('buy', 1000);
    trade('sell', 1100);
    applyTick('bitcoin', 1000, Date.now());
    const { getByRole } = render(Paper);
    const row = within(getByRole('table', { name: 'Results by coin and interval' })).getAllByRole('row')[1];
    expect(row).toHaveTextContent('100%');
    expect(row).toHaveTextContent('+9.68');
    expect(row).toHaveTextContent('−0.30');
  });

  it('says when results are hidden for lack of a price', () => {
    trade('buy', 1000);
    const { getByText } = render(Paper);
    expect(getByText(/1 result not shown/)).toBeInTheDocument();
  });

  it('resets only after confirmation', async () => {
    trade('buy', 1000);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { getByRole, getByText } = render(Paper);
    await fireEvent.click(getByRole('button', { name: 'Reset' }));
    expect(Object.keys(get(paper).positions)).toHaveLength(1);
    confirm.mockReturnValue(true);
    await fireEvent.click(getByRole('button', { name: 'Reset' }));
    expect(getByText(/No simulated trades yet/)).toBeInTheDocument();
  });
});
