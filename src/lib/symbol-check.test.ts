// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  buildMiniTickerUrl,
  parseTickerSymbol,
  classifyExchangeInfo,
  checkBinanceSymbols,
  type OpenSocket,
  type SocketHandlers,
  type FetchJson,
} from './symbol-check';

const tick = (symbol: string): string =>
  JSON.stringify({ stream: `${symbol.toLowerCase()}@miniTicker`, data: { e: '24hrMiniTicker', s: symbol, c: '1' } });

// Fake socket: captures handlers so the test can drive open/message/close.
const makeSocket = (): { open: OpenSocket; handlers: () => SocketHandlers; url: () => string; close: ReturnType<typeof vi.fn> } => {
  let h: SocketHandlers | null = null;
  let u = '';
  const close = vi.fn();
  const open: OpenSocket = (url, handlers) => {
    u = url;
    h = handlers;
    return { close };
  };
  return {
    open,
    handlers: () => {
      if (h === null) throw new Error('socket not opened');
      return h;
    },
    url: () => u,
    close,
  };
};

describe('buildMiniTickerUrl', () => {
  it('builds a combined stream URL with lower-case symbols', () => {
    expect(buildMiniTickerUrl(['BTCUSDT', 'ETHUSDT'])).toBe(
      'wss://stream.binance.com:9443/stream?streams=btcusdt@miniTicker/ethusdt@miniTicker',
    );
  });
});

describe('parseTickerSymbol', () => {
  it('extracts the symbol from a combined-stream message', () => {
    expect(parseTickerSymbol(tick('BTCUSDT'))).toBe('BTCUSDT');
  });

  it('upper-cases the symbol', () => {
    expect(parseTickerSymbol(JSON.stringify({ data: { s: 'btcusdt' } }))).toBe('BTCUSDT');
  });

  it('returns null for malformed input', () => {
    expect(parseTickerSymbol('not json')).toBeNull();
    expect(parseTickerSymbol('null')).toBeNull();
    expect(parseTickerSymbol(JSON.stringify({ result: null, id: 1 }))).toBeNull();
    expect(parseTickerSymbol(JSON.stringify({ data: { s: 42 } }))).toBeNull();
  });
});

describe('classifyExchangeInfo', () => {
  it('reports invalid symbols as unknown', () => {
    expect(classifyExchangeInfo(400, { code: -1121, msg: 'Invalid symbol.' }).status).toBe('unknown');
  });

  it('reports TRADING pairs as quiet', () => {
    expect(classifyExchangeInfo(200, { symbols: [{ symbol: 'XUSDT', status: 'TRADING' }] }).status).toBe('quiet');
  });

  it('reports non-TRADING pairs as halted, including the status', () => {
    const r = classifyExchangeInfo(200, { symbols: [{ symbol: 'XUSDT', status: 'BREAK' }] });
    expect(r.status).toBe('halted');
    expect(r.detail).toContain('BREAK');
  });

  it('reports anything else as error', () => {
    expect(classifyExchangeInfo(429, null).status).toBe('error');
    expect(classifyExchangeInfo(400, { code: -1100 }).status).toBe('error');
    expect(classifyExchangeInfo(200, { symbols: [] }).status).toBe('error');
  });
});

describe('checkBinanceSymbols', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('marks assets without a Binance mapping as unmapped without opening a socket', async () => {
    const sock = makeSocket();
    const results = await checkBinanceSymbols({ assets: ['nope'], openSocket: sock.open });
    expect(results).toEqual([
      { asset: 'nope', symbol: null, status: 'unmapped', detail: 'no Binance symbol mapped' },
    ]);
    expect(sock.close).not.toHaveBeenCalled();
  });

  it('finishes early when every symbol has ticked, without REST calls', async () => {
    const sock = makeSocket();
    const fetchJson = vi.fn<FetchJson>();
    const p = checkBinanceSymbols({ assets: ['bitcoin', 'ethereum'], openSocket: sock.open, fetchJson });
    sock.handlers().onOpen();
    sock.handlers().onMessage(tick('BTCUSDT'));
    sock.handlers().onMessage(tick('ETHUSDT'));
    const results = await p;
    expect(results.map((r) => r.status)).toEqual(['live', 'live']);
    expect(fetchJson).not.toHaveBeenCalled();
    expect(sock.close).toHaveBeenCalledOnce();
    expect(sock.url()).toContain('btcusdt@miniTicker/ethusdt@miniTicker');
  });

  it('verifies silent symbols over REST after the window', async () => {
    const sock = makeSocket();
    const fetchJson = vi.fn<FetchJson>(async (url) => {
      if (url.endsWith('POLUSDT')) return { status: 200, body: { symbols: [{ status: 'BREAK' }] } };
      if (url.endsWith('ADAUSDT')) return { status: 200, body: { symbols: [{ status: 'TRADING' }] } };
      return { status: 400, body: { code: -1121 } };
    });
    const onProgress = vi.fn();
    const p = checkBinanceSymbols({
      assets: ['bitcoin', 'polygon', 'cardano'],
      windowMs: 1000,
      openSocket: sock.open,
      fetchJson,
      onProgress,
    });
    sock.handlers().onOpen();
    sock.handlers().onMessage(tick('BTCUSDT'));
    await vi.advanceTimersByTimeAsync(1000);
    const results = await p;

    expect(results.map((r) => [r.asset, r.status])).toEqual([
      ['bitcoin', 'live'],
      ['polygon', 'halted'],
      ['cardano', 'quiet'],
    ]);
    expect(fetchJson).toHaveBeenCalledTimes(2);
    expect(fetchJson.mock.calls[0][0]).toBe('https://api.binance.com/api/v3/exchangeInfo?symbol=POLUSDT');
    expect(onProgress).toHaveBeenCalledWith({ phase: 'verifying', seen: 1, total: 3 });
  });

  it('ignores ticks for symbols that were not requested and duplicates', async () => {
    const sock = makeSocket();
    const onProgress = vi.fn();
    const fetchJson = vi.fn<FetchJson>(async () => ({ status: 200, body: { symbols: [{ status: 'TRADING' }] } }));
    const p = checkBinanceSymbols({ assets: ['bitcoin', 'ethereum'], windowMs: 1000, openSocket: sock.open, fetchJson, onProgress });
    sock.handlers().onOpen();
    sock.handlers().onMessage(tick('BTCUSDT'));
    sock.handlers().onMessage(tick('BTCUSDT'));
    sock.handlers().onMessage(tick('DOGEUSDT'));
    await vi.advanceTimersByTimeAsync(1000);
    const results = await p;
    expect(results.map((r) => r.status)).toEqual(['live', 'quiet']);
    const streamingSeen = onProgress.mock.calls
      .map(([prog]) => prog as { phase: string; seen: number })
      .filter((prog) => prog.phase === 'streaming')
      .map((prog) => prog.seen);
    expect(streamingSeen).toEqual([0, 1]);
  });

  it('blames the connection, not the symbols, when the stream never opens', async () => {
    const sock = makeSocket();
    const fetchJson = vi.fn<FetchJson>();
    const p = checkBinanceSymbols({ assets: ['bitcoin', 'ethereum'], openSocket: sock.open, fetchJson });
    sock.handlers().onClose();
    const results = await p;
    expect(results.every((r) => r.status === 'error' && r.detail === 'stream connection failed')).toBe(true);
    expect(fetchJson).not.toHaveBeenCalled();
  });

  it('handles a socket that closes synchronously while opening', async () => {
    const close = vi.fn();
    const open: OpenSocket = (_url, h) => {
      h.onClose();
      return { close };
    };
    const results = await checkBinanceSymbols({ assets: ['bitcoin'], openSocket: open });
    expect(results[0].status).toBe('error');
    expect(close).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('reports REST network failures as error', async () => {
    const sock = makeSocket();
    const fetchJson = vi.fn<FetchJson>(async () => {
      throw new Error('offline');
    });
    const p = checkBinanceSymbols({ assets: ['bitcoin'], windowMs: 1000, openSocket: sock.open, fetchJson });
    sock.handlers().onOpen();
    await vi.advanceTimersByTimeAsync(1000);
    const results = await p;
    expect(results[0].status).toBe('error');
    expect(results[0].detail).toContain('network');
  });

  it('stops early and skips REST calls when aborted', async () => {
    const sock = makeSocket();
    const fetchJson = vi.fn<FetchJson>();
    const ctrl = new AbortController();
    const p = checkBinanceSymbols({ assets: ['bitcoin'], openSocket: sock.open, fetchJson, signal: ctrl.signal });
    sock.handlers().onOpen();
    ctrl.abort();
    const results = await p;
    expect(sock.close).toHaveBeenCalledOnce();
    expect(fetchJson).not.toHaveBeenCalled();
    expect(results[0].detail).toBe('check cancelled');
    expect(vi.getTimerCount()).toBe(0);
  });
});
