// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

// Drives App through fake sockets and a fake Binance REST API: when signals are
// evaluated, and how they reach the paper trading store and the log.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, render } from '@testing-library/svelte';
import { get } from 'svelte/store';
import App from './App.svelte';
import { MockWebSocket } from './test-websocket';
import { INTERVAL_MS } from './lib/candle-freshness';
import { addAlert, alerts, removeAlert } from './lib/alerts';
import { candleStores, prependCandles, pruneCandles } from './lib/candles';
import { CANDLE_INTERVALS, type CandleInterval } from './lib/config';
import { clearLogs, logs } from './lib/logs';
import { paper, resetPaper } from './lib/paper-store';
import { pruneAssets } from './lib/prices';
import { resetCooldowns } from './lib/proposals';

const START = Date.UTC(2026, 11, 18, 12, 0, 30);

// 200 closed candles up to now, falling ever faster: RSI is 0 (buy), and MACD stays
// below its signal line without crossing it, so nothing says sell.
const klines = (interval: CandleInterval): (number | string)[][] => {
  const step = INTERVAL_MS[interval];
  const current = Math.floor(Date.now() / step) * step;
  return Array.from({ length: 200 }, (_, i) => {
    const close = String(1000 - (i * i) / 100);
    const openTime = current - (200 - i) * step;
    return [openTime, close, close, close, close, '1', openTime + step - 1];
  });
};

const respond = async (url: string): Promise<{ ok: boolean; json: () => Promise<unknown> }> => {
  const interval = new URL(url).searchParams.get('interval') as CandleInterval;
  return { ok: true, json: async () => klines(interval) };
};

const priceSocket = (): MockWebSocket => {
  const sockets = MockWebSocket.instances.filter((ws) => ws.url.includes('miniTicker'));
  return sockets[sockets.length - 1];
};

const tick = (price = 600): void => {
  vi.setSystemTime(Date.now() + 5_000);
  priceSocket().simulateMessage({
    stream: 'btcusdt@miniTicker',
    data: { e: '24hrMiniTicker', E: Date.now(), s: 'BTCUSDT', c: String(price) }
  });
};

const kinds = (): string[] => get(logs).map((e) => e.kind);
const loaded = (interval: CandleInterval): Promise<void> =>
  vi.waitFor(() => expect(get(candleStores[interval]).bitcoin?.length).toBe(200), { timeout: 3000 });

const fetchMock = vi.fn(respond);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: START });
  MockWebSocket.reset();
  fetchMock.mockReset().mockImplementation(respond);
  vi.stubGlobal('WebSocket', MockWebSocket);
  vi.stubGlobal('fetch', fetchMock);
  resetCooldowns();
  resetPaper();
  clearLogs();
  for (const alert of get(alerts)) removeAlert(alert.id);
  pruneAssets(new Set(['bitcoin']));
  pruneCandles(new Set(['bitcoin']));
});

// Let the app's downloads finish, so they don't leak into the next test.
afterEach(async () => {
  for (const interval of CANDLE_INTERVALS) await loaded(interval);
  await new Promise((r) => setTimeout(r, 0));
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('App — signals and paper trading', () => {
  it('opens and logs a simulated trade from a buy proposal', async () => {
    render(App);
    await loaded('1m');
    priceSocket().simulateOpen();
    tick();
    expect(get(paper).positions['bitcoin:1m']).toBeDefined();
    expect(kinds()).toContain('tradeProposed');
    expect(kinds()).toContain('paperOpened');
    expect(get(paper).lastSeenAt.bitcoin).toBe(Date.now());
  });

  it('waits for the backfill before judging candles from the last session', async () => {
    const day = 24 * 60 * 60 * 1000;
    vi.setSystemTime(START - day);
    const old = klines('1m').map(([openTime, , , , close, , closeTime]) => ({
      openTime: Number(openTime), closeTime: Number(closeTime),
      open: Number(close), high: Number(close), low: Number(close), close: Number(close), baseVolume: 1
    }));
    prependCandles('1m', 'bitcoin', old);
    vi.setSystemTime(START);
    addAlert({ asset: 'bitcoin', interval: '1m', kind: 'rsiBelow', value: 30 });
    let release = (): void => {};
    const gate = new Promise<void>((r) => { release = r; });
    fetchMock.mockImplementation(async (url) => { await gate; return respond(url); });

    render(App);
    priceSocket().simulateOpen();
    tick();
    expect(get(logs)).toEqual([]);

    const before = get(candleStores['1m']).bitcoin;
    release();
    await vi.waitFor(() => expect(get(candleStores['1m']).bitcoin).not.toBe(before));
    tick();
    expect(kinds()).toContain('paperOpened');
    expect(kinds()).toContain('alertDispatched');
  });

  it('refills candles missed while disconnected', async () => {
    render(App);
    for (const interval of CANDLE_INTERVALS) await loaded(interval);
    priceSocket().simulateOpen();
    await new Promise((r) => setTimeout(r, 0));
    expect(fetchMock).toHaveBeenCalledTimes(5); // nothing missing: no second download

    const first = priceSocket();
    first.simulateServerClose();
    vi.setSystemTime(START + 2 * 60 * 60 * 1000);
    await vi.waitFor(() => expect(priceSocket()).not.toBe(first), { timeout: 3000 });
    priceSocket().simulateOpen();
    await vi.waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(5));
  }, 15_000);
});

describe('App — old prices', () => {
  it('does not evaluate on a price from before a long silence', async () => {
    render(App);
    await loaded('1m');
    priceSocket().simulateOpen();
    // A price that is already two minutes old when it is evaluated
    const { applyTick } = await import('./lib/prices');
    applyTick('bitcoin', 600, Date.now() - 120_000);
    expect(get(logs)).toEqual([]);
    tick();
    expect(kinds()).toContain('tradeProposed');
  });
});
