// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { BinancePriceFeed } from './binance-price';
import type { PriceTick, PriceFeedStatus } from './provider';
import { MockWebSocket } from '../test-websocket';

beforeAll(() => vi.stubGlobal('WebSocket', MockWebSocket));
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.useFakeTimers();
  MockWebSocket.reset();
});
afterEach(() => vi.useRealTimers());

const expectReconnectAfter = (ms: number): void => {
  const before = MockWebSocket.instances.length;
  vi.advanceTimersByTime(ms - 1);
  expect(MockWebSocket.instances.length).toBe(before);
  vi.advanceTimersByTime(1);
  expect(MockWebSocket.instances.length).toBe(before + 1);
};

const miniTicker = (symbol: string, close: string): unknown => ({
  stream: `${symbol.toLowerCase()}@miniTicker`,
  data: { e: '24hrMiniTicker', E: 1, s: symbol, c: close },
});

const startFeed = (assets: readonly string[] = ['bitcoin', 'ethereum']): BinancePriceFeed => {
  const feed = new BinancePriceFeed(assets);
  feed.start();
  return feed;
};

describe('BinancePriceFeed — connection', () => {
  it('connects to a combined miniTicker stream for the mapped assets', () => {
    startFeed(['bitcoin', 'ethereum']);
    expect(MockWebSocket.latest().url).toBe(
      'wss://stream.binance.com:9443/stream?streams=btcusdt@miniTicker/ethusdt@miniTicker',
    );
  });

  it('skips assets without a Binance symbol', () => {
    startFeed(['bitcoin', 'not-a-coin']);
    expect(MockWebSocket.latest().url).toBe(
      'wss://stream.binance.com:9443/stream?streams=btcusdt@miniTicker',
    );
  });

  it('does not open a socket when no asset maps to a Binance symbol', () => {
    const feed = new BinancePriceFeed(['not-a-coin']);
    const status = vi.fn();
    feed.onStatus(status);
    feed.start();
    expect(MockWebSocket.instances).toHaveLength(0);
    expect(status).toHaveBeenLastCalledWith('idle');
  });

  it('reports status transitions idle → connecting → open → closed', () => {
    const feed = new BinancePriceFeed(['bitcoin']);
    const seen: PriceFeedStatus[] = [];
    feed.onStatus((s) => seen.push(s));
    feed.start();
    MockWebSocket.latest().simulateOpen();
    MockWebSocket.latest().simulateServerClose();
    expect(seen).toEqual(['idle', 'connecting', 'open', 'closed']);
  });
});

describe('BinancePriceFeed — messages', () => {
  it('maps the symbol back to the asset id and emits a tick', () => {
    const feed = startFeed();
    const ticks: PriceTick[] = [];
    feed.onTick((t) => ticks.push(t));
    vi.setSystemTime(2_000_000);
    MockWebSocket.latest().simulateMessage(miniTicker('ETHUSDT', '3200.25'));
    expect(ticks).toEqual([{ asset: 'ethereum', price: 3200.25, receivedAt: 2_000_000 }]);
  });

  it('maps remapped pairs to their asset id (POLUSDT → polygon)', () => {
    const feed = startFeed(['polygon']);
    const fn = vi.fn();
    feed.onTick(fn);
    MockWebSocket.latest().simulateMessage(miniTicker('POLUSDT', '0.2'));
    expect(fn.mock.calls[0][0]).toMatchObject({ asset: 'polygon', price: 0.2 });
  });

  it('ignores malformed JSON, other event types, unknown symbols and bad prices', () => {
    const feed = startFeed();
    const fn = vi.fn();
    feed.onTick(fn);
    const ws = MockWebSocket.latest();
    ws.simulateMessage('{not json');
    ws.simulateMessage({ result: null, id: 1 });
    ws.simulateMessage({ stream: 'x', data: { e: 'trade', s: 'BTCUSDT', c: '1' } });
    ws.simulateMessage(miniTicker('ZZZUSDT', '1'));
    ws.simulateMessage(miniTicker('BTCUSDT', 'oops'));
    expect(fn).not.toHaveBeenCalled();
  });

  it('stops delivering ticks to a listener after it unsubscribes', () => {
    const feed = startFeed();
    const fn = vi.fn();
    feed.onTick(fn)();
    MockWebSocket.latest().simulateMessage(miniTicker('BTCUSDT', '1'));
    expect(fn).not.toHaveBeenCalled();
  });
});

describe('BinancePriceFeed — reconnect backoff', () => {
  it('backs off exponentially from 500 ms and caps at 30 s', () => {
    startFeed();
    for (const delay of [500, 1000, 2000, 4000, 8000, 16000, 30000, 30000]) {
      MockWebSocket.latest().simulateServerClose();
      expectReconnectAfter(delay);
    }
  });

  it('closes the socket on error, which triggers a reconnect', () => {
    startFeed();
    const ws = MockWebSocket.latest();
    ws.simulateError();
    expect(ws.closeCalls).toBe(1);
    expectReconnectAfter(500);
  });

  it('reconnects to the same stream URL', () => {
    startFeed();
    const url = MockWebSocket.latest().url;
    MockWebSocket.latest().simulateServerClose();
    vi.advanceTimersByTime(500);
    expect(MockWebSocket.latest().url).toBe(url);
  });

  it('does not reset backoff when the connection drops before 10 s', () => {
    startFeed();
    MockWebSocket.latest().simulateServerClose();
    expectReconnectAfter(500);
    MockWebSocket.latest().simulateOpen();
    vi.advanceTimersByTime(9_999);
    MockWebSocket.latest().simulateServerClose();
    expectReconnectAfter(1000);
  });

  it('resets backoff after a connection stays open for 10 s', () => {
    startFeed();
    MockWebSocket.latest().simulateServerClose();
    expectReconnectAfter(500);
    MockWebSocket.latest().simulateServerClose();
    expectReconnectAfter(1000);
    MockWebSocket.latest().simulateOpen();
    vi.advanceTimersByTime(10_000);
    MockWebSocket.latest().simulateServerClose();
    expectReconnectAfter(500);
  });
});

describe('BinancePriceFeed — stop', () => {
  it('closes the socket, detaches handlers and reports closed', () => {
    const feed = startFeed();
    const ws = MockWebSocket.latest();
    ws.simulateOpen();
    const status = vi.fn();
    feed.onStatus(status);
    feed.stop();
    expect(ws.closeCalls).toBe(1);
    expect(ws.onmessage).toBeNull();
    expect(ws.onclose).toBeNull();
    expect(status).toHaveBeenLastCalledWith('closed');
  });

  it('cancels a pending reconnect and never reconnects', () => {
    const feed = startFeed();
    MockWebSocket.latest().simulateServerClose();
    feed.stop();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(60_000);
    expect(MockWebSocket.instances).toHaveLength(1);
  });
});
