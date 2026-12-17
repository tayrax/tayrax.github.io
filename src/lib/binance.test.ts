// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { BinanceKlineFeed, type ClosedCandle } from './binance';
import { CANDLE_INTERVALS } from './config';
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

type KlineFields = { s?: string; i?: string; x?: boolean; o?: string; h?: string; l?: string; c?: string; v?: string };

const kline = (f: KlineFields = {}): unknown => {
  const s = f.s ?? 'BTCUSDT';
  const i = f.i ?? '1m';
  return {
    stream: `${s.toLowerCase()}@kline_${i}`,
    data: {
      e: 'kline',
      s,
      k: {
        t: 1_000, T: 60_999, s, i,
        x: f.x ?? true,
        o: f.o ?? '100', h: f.h ?? '110', l: f.l ?? '90', c: f.c ?? '105', v: f.v ?? '12.5',
      },
    },
  };
};

const startFeed = (
  assets: readonly string[] = ['bitcoin'],
  intervals = CANDLE_INTERVALS,
): BinanceKlineFeed => {
  const feed = new BinanceKlineFeed(assets, intervals);
  feed.start();
  return feed;
};

describe('BinanceKlineFeed — connection', () => {
  it('subscribes to every asset × interval on one combined stream', () => {
    startFeed(['bitcoin', 'ethereum'], ['1m', '1h']);
    expect(MockWebSocket.instances).toHaveLength(1);
    expect(MockWebSocket.latest().url).toBe(
      'wss://stream.binance.com:9443/stream?streams=' +
        'btcusdt@kline_1m/btcusdt@kline_1h/ethusdt@kline_1m/ethusdt@kline_1h',
    );
  });

  it('defaults to all CANDLE_INTERVALS', () => {
    const feed = new BinanceKlineFeed(['bitcoin']);
    feed.start();
    const url = MockWebSocket.latest().url;
    for (const i of CANDLE_INTERVALS) expect(url).toContain(`btcusdt@kline_${i}`);
  });

  it('does not open a socket when no asset maps to a Binance symbol', () => {
    startFeed(['not-a-coin']);
    expect(MockWebSocket.instances).toHaveLength(0);
  });
});

describe('BinanceKlineFeed — messages', () => {
  it('emits a parsed candle when a kline closes', () => {
    const feed = startFeed(['bitcoin'], ['1h']);
    const candles: ClosedCandle[] = [];
    feed.onCandleClosed((c) => candles.push(c));
    MockWebSocket.latest().simulateMessage(kline({ i: '1h' }));
    expect(candles).toEqual([
      {
        asset: 'bitcoin', interval: '1h', openTime: 1_000, closeTime: 60_999,
        open: 100, high: 110, low: 90, close: 105, baseVolume: 12.5,
      },
    ]);
  });

  it('ignores updates for a candle that is still open', () => {
    const feed = startFeed();
    const fn = vi.fn();
    feed.onCandleClosed(fn);
    MockWebSocket.latest().simulateMessage(kline({ x: false }));
    expect(fn).not.toHaveBeenCalled();
  });

  it('ignores intervals the feed was not created for', () => {
    const feed = startFeed(['bitcoin'], ['1m']);
    const fn = vi.fn();
    feed.onCandleClosed(fn);
    MockWebSocket.latest().simulateMessage(kline({ i: '4h' }));
    expect(fn).not.toHaveBeenCalled();
  });

  it('ignores unknown symbols, malformed JSON and messages without a kline', () => {
    const feed = startFeed();
    const fn = vi.fn();
    feed.onCandleClosed(fn);
    const ws = MockWebSocket.latest();
    ws.simulateMessage(kline({ s: 'ZZZUSDT' }));
    ws.simulateMessage('{not json');
    ws.simulateMessage({ result: null, id: 1 });
    expect(fn).not.toHaveBeenCalled();
  });

  it.each(['o', 'h', 'l', 'c', 'v'] as const)('drops a candle whose %s field is not numeric', (field) => {
    const feed = startFeed();
    const fn = vi.fn();
    feed.onCandleClosed(fn);
    MockWebSocket.latest().simulateMessage(kline({ [field]: 'bad' }));
    expect(fn).not.toHaveBeenCalled();
  });

  it('stops delivering candles to a listener after it unsubscribes', () => {
    const feed = startFeed();
    const fn = vi.fn();
    feed.onCandleClosed(fn)();
    MockWebSocket.latest().simulateMessage(kline());
    expect(fn).not.toHaveBeenCalled();
  });
});

describe('BinanceKlineFeed — reconnect backoff', () => {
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
});

describe('BinanceKlineFeed — stop', () => {
  it('closes the socket and detaches handlers', () => {
    const feed = startFeed();
    const ws = MockWebSocket.latest();
    feed.stop();
    expect(ws.closeCalls).toBe(1);
    expect(ws.onmessage).toBeNull();
    expect(ws.onclose).toBeNull();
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
