// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { PriceFeed, type PriceTick, type PriceFeedStatus } from './websocket';
import { MockWebSocket } from '../test-websocket';

beforeAll(() => vi.stubGlobal('WebSocket', MockWebSocket));
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.useFakeTimers();
  MockWebSocket.reset();
});
afterEach(() => vi.useRealTimers());

// Asserts that exactly `ms` after now (not 1 ms earlier) a new socket is opened.
const expectReconnectAfter = (ms: number): void => {
  const before = MockWebSocket.instances.length;
  vi.advanceTimersByTime(ms - 1);
  expect(MockWebSocket.instances.length).toBe(before);
  vi.advanceTimersByTime(1);
  expect(MockWebSocket.instances.length).toBe(before + 1);
};

const startFeed = (assets: readonly string[] = ['bitcoin', 'ethereum']): PriceFeed => {
  const feed = new PriceFeed({ assets });
  feed.start();
  return feed;
};

describe('PriceFeed — connection', () => {
  it('connects to the CoinCap URL with the requested assets', () => {
    startFeed(['bitcoin', 'solana']);
    expect(MockWebSocket.latest().url).toBe('wss://ws.coincap.io/prices?assets=bitcoin,solana');
  });

  it('uses a custom URL builder when provided', () => {
    const feed = new PriceFeed({ assets: ['bitcoin'], url: (a) => `wss://example.test/${a.join('+')}` });
    feed.start();
    expect(MockWebSocket.latest().url).toBe('wss://example.test/bitcoin');
  });

  it('does not connect until start() is called', () => {
    new PriceFeed({ assets: ['bitcoin'] });
    expect(MockWebSocket.instances).toHaveLength(0);
  });

  it('reports status transitions idle → connecting → open → closed', () => {
    const feed = new PriceFeed({ assets: ['bitcoin'] });
    const seen: PriceFeedStatus[] = [];
    feed.onStatus((s) => seen.push(s));
    feed.start();
    MockWebSocket.latest().simulateOpen();
    MockWebSocket.latest().simulateServerClose();
    expect(seen).toEqual(['idle', 'connecting', 'open', 'closed']);
  });

  it('onStatus emits the current status immediately to a late subscriber', () => {
    const feed = startFeed();
    MockWebSocket.latest().simulateOpen();
    const fn = vi.fn();
    feed.onStatus(fn);
    expect(fn).toHaveBeenCalledWith('open');
  });

  it('stops notifying a status listener after it unsubscribes', () => {
    const feed = new PriceFeed({ assets: ['bitcoin'] });
    const fn = vi.fn();
    const unsub = feed.onStatus(fn);
    unsub();
    feed.start();
    expect(fn).toHaveBeenCalledTimes(1); // only the initial 'idle'
  });
});

describe('PriceFeed — messages', () => {
  it('emits one tick per asset in a message', () => {
    const feed = startFeed();
    const ticks: PriceTick[] = [];
    feed.onTick((t) => ticks.push(t));
    MockWebSocket.latest().simulateOpen();
    vi.setSystemTime(1_000_000);
    MockWebSocket.latest().simulateMessage({ bitcoin: '65000.5', ethereum: '3200' });
    expect(ticks).toEqual([
      { asset: 'bitcoin', price: 65000.5, receivedAt: 1_000_000 },
      { asset: 'ethereum', price: 3200, receivedAt: 1_000_000 },
    ]);
  });

  it('skips non-numeric prices but keeps valid ones in the same message', () => {
    const feed = startFeed();
    const fn = vi.fn();
    feed.onTick(fn);
    MockWebSocket.latest().simulateMessage({ bitcoin: 'NaN', ethereum: 'abc', solana: '150' });
    expect(fn).toHaveBeenCalledOnce();
    expect(fn.mock.calls[0][0]).toMatchObject({ asset: 'solana', price: 150 });
  });

  it('ignores malformed JSON without throwing', () => {
    const feed = startFeed();
    const fn = vi.fn();
    feed.onTick(fn);
    expect(() => MockWebSocket.latest().simulateMessage('{not json')).not.toThrow();
    expect(fn).not.toHaveBeenCalled();
  });

  it('stops delivering ticks to a listener after it unsubscribes', () => {
    const feed = startFeed();
    const fn = vi.fn();
    const unsub = feed.onTick(fn);
    unsub();
    MockWebSocket.latest().simulateMessage({ bitcoin: '1' });
    expect(fn).not.toHaveBeenCalled();
  });
});

describe('PriceFeed — reconnect backoff', () => {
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

  it('does not count a socket that never opened as stable', () => {
    startFeed();
    vi.advanceTimersByTime(60_000); // handshake hangs, then fails
    MockWebSocket.latest().simulateServerClose();
    expectReconnectAfter(500);
    vi.advanceTimersByTime(60_000);
    MockWebSocket.latest().simulateServerClose();
    expectReconnectAfter(1000);
  });
});

describe('PriceFeed — stop', () => {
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

  it('does not reconnect after stop()', () => {
    const feed = startFeed();
    feed.stop();
    vi.advanceTimersByTime(60_000);
    expect(MockWebSocket.instances).toHaveLength(1);
  });

  it('cancels a pending reconnect', () => {
    const feed = startFeed();
    MockWebSocket.latest().simulateServerClose();
    expect(vi.getTimerCount()).toBe(1);
    feed.stop();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(60_000);
    expect(MockWebSocket.instances).toHaveLength(1);
  });

  it('can be restarted after stop()', () => {
    const feed = startFeed();
    feed.stop();
    feed.start();
    expect(MockWebSocket.instances).toHaveLength(2);
  });
});
