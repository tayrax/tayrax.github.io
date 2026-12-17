// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { OHLCVCandle } from './candles';

vi.mock('./history-cache', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./history-cache')>();
  return { ...actual, getCached: vi.fn(), putCached: vi.fn() };
});

import { getCached, putCached, HISTORY_PRESETS, type HistoryPreset } from './history-cache';
import { fetchHistory, PRESET_CONFIG } from './history-fetch';

const getCachedMock = vi.mocked(getCached);
const putCachedMock = vi.mocked(putCached);

// Binance /api/v3/klines row: [openTime, o, h, l, c, v, closeTime, quoteVol, trades, ...]
type Row = [number, string, string, string, string, string, number, ...unknown[]];
const row = (openTime: number, o = '100', h = '110', l = '90', c = '105', v = '12.5'): Row =>
  [openTime, o, h, l, c, v, openTime + 59_999, '0', 42, '0', '0', '0'];

const okResponse = (rows: unknown): Response =>
  ({ ok: true, status: 200, json: async () => rows }) as unknown as Response;

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  getCachedMock.mockReset().mockResolvedValue(null);
  putCachedMock.mockReset().mockResolvedValue(undefined);
});
afterEach(() => vi.unstubAllGlobals());

// MACD(12,26,9) needs 34 candles before its first value (see CLAUDE.md).
const MACD_MIN_CANDLES = 34;
const BINANCE_KLINES_MAX_LIMIT = 1000;

// ---------------------------------------------------------------------------
// PRESET_CONFIG invariants
// ---------------------------------------------------------------------------
describe('PRESET_CONFIG', () => {
  it('has an entry for every history preset', () => {
    expect(Object.keys(PRESET_CONFIG).sort()).toEqual([...HISTORY_PRESETS].sort());
  });

  it.each(HISTORY_PRESETS)('%s fits in a single Binance request', (p) => {
    expect(PRESET_CONFIG[p].limit).toBeLessThanOrEqual(BINANCE_KLINES_MAX_LIMIT);
  });

  it.each(HISTORY_PRESETS)('%s fetches enough warm-up candles for MACD', (p) => {
    const { limit, displayCount } = PRESET_CONFIG[p];
    expect(limit - displayCount).toBeGreaterThanOrEqual(MACD_MIN_CANDLES);
  });

  it('uses the documented interval per preset', () => {
    const intervals = Object.fromEntries(HISTORY_PRESETS.map((p) => [p, PRESET_CONFIG[p].interval]));
    expect(intervals).toEqual({
      '1D': '5m', '3D': '5m', '1W': '1h', '1M': '4h', '6M': '1d', '1Y': '1d', '3Y': '1w', '5Y': '1w', 'ALL': '1M',
    });
  });

  it('uses the documented warm-up size per preset', () => {
    const warmup = Object.fromEntries(
      HISTORY_PRESETS.map((p) => [p, PRESET_CONFIG[p].limit - PRESET_CONFIG[p].displayCount]),
    );
    expect(warmup).toEqual({
      '1D': 200, '3D': 100, '1W': 200, '1M': 200, '6M': 200, '1Y': 200, '3Y': 100, '5Y': 100, 'ALL': 50,
    });
  });
});

// ---------------------------------------------------------------------------
// fetchHistory
// ---------------------------------------------------------------------------
describe('fetchHistory — cache', () => {
  it('returns cached candles without calling Binance', async () => {
    const cached: OHLCVCandle[] = [{ openTime: 1, closeTime: 2, open: 1, high: 1, low: 1, close: 1, baseVolume: 1 }];
    getCachedMock.mockResolvedValue(cached);
    expect(await fetchHistory('bitcoin', '1W')).toBe(cached);
    expect(getCachedMock).toHaveBeenCalledWith('bitcoin', '1W');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(putCachedMock).not.toHaveBeenCalled();
  });

  it('on a miss, fetches from Binance and stores the result', async () => {
    fetchMock.mockResolvedValue(okResponse([row(0), row(60_000)]));
    const result = await fetchHistory('bitcoin', '1W');
    expect(result).toHaveLength(2);
    expect(putCachedMock).toHaveBeenCalledWith('bitcoin', '1W', result);
  });

  it('does not cache an empty response from Binance', async () => {
    fetchMock.mockResolvedValue(okResponse([]));
    expect(await fetchHistory('bitcoin', '1W')).toEqual([]);
    expect(putCachedMock).not.toHaveBeenCalled();
  });

  it('does not cache a response whose rows were all invalid', async () => {
    fetchMock.mockResolvedValue(okResponse([row(0, 'bad'), row(60_000, '1', 'bad')]));
    expect(await fetchHistory('bitcoin', '1W')).toEqual([]);
    expect(putCachedMock).not.toHaveBeenCalled();
  });

  it('does not cache anything for an asset without a Binance symbol', async () => {
    await fetchHistory('not-a-coin', '1W');
    expect(putCachedMock).not.toHaveBeenCalled();
  });

  it('ignores an empty cached entry and refetches', async () => {
    getCachedMock.mockResolvedValue([]);
    fetchMock.mockResolvedValue(okResponse([row(0)]));
    const result = await fetchHistory('bitcoin', '1W');
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(result).toHaveLength(1);
    expect(putCachedMock).toHaveBeenCalledWith('bitcoin', '1W', result);
  });
});

describe('fetchHistory — request', () => {
  it.each(HISTORY_PRESETS)('requests the configured interval and limit for %s', async (p: HistoryPreset) => {
    fetchMock.mockResolvedValue(okResponse([]));
    await fetchHistory('bitcoin', p);
    const { interval, limit } = PRESET_CONFIG[p];
    expect(fetchMock).toHaveBeenCalledWith(
      `https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=${interval}&limit=${limit}`,
    );
  });

  it('uses the asset\'s mapped Binance symbol (polygon → POLUSDT)', async () => {
    fetchMock.mockResolvedValue(okResponse([]));
    await fetchHistory('polygon', '1D');
    expect(String(fetchMock.mock.calls[0][0])).toContain('symbol=POLUSDT&');
  });

  it('returns no candles and makes no request for an asset without a Binance symbol', async () => {
    expect(await fetchHistory('not-a-coin', '1D')).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('fetchHistory — parsing', () => {
  it('maps each row to an OHLCV candle', async () => {
    fetchMock.mockResolvedValue(okResponse([row(1_000, '1.5', '2.5', '0.5', '2', '300')]));
    expect(await fetchHistory('bitcoin', '1D')).toEqual([
      { openTime: 1_000, closeTime: 60_999, open: 1.5, high: 2.5, low: 0.5, close: 2, baseVolume: 300 },
    ]);
  });

  it('keeps the order Binance returns (oldest first)', async () => {
    fetchMock.mockResolvedValue(okResponse([row(0), row(60_000), row(120_000)]));
    const result = await fetchHistory('bitcoin', '1D');
    expect(result.map((c) => c.openTime)).toEqual([0, 60_000, 120_000]);
  });

  it.each([1, 2, 3, 4, 5])('drops a row whose field %i is not numeric, keeping the others', async (field) => {
    const bad = row(60_000);
    bad[field] = 'oops';
    fetchMock.mockResolvedValue(okResponse([row(0), bad, row(120_000)]));
    const result = await fetchHistory('bitcoin', '1D');
    expect(result.map((c) => c.openTime)).toEqual([0, 120_000]);
  });
});

describe('fetchHistory — errors', () => {
  it('throws on an HTTP error and caches nothing', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 429, json: async () => ({}) } as unknown as Response);
    await expect(fetchHistory('bitcoin', '1D')).rejects.toThrow('Binance klines BTCUSDT 5m: HTTP 429');
    expect(putCachedMock).not.toHaveBeenCalled();
  });

  it('propagates a network failure and caches nothing', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(fetchHistory('bitcoin', '1D')).rejects.toThrow('Failed to fetch');
    expect(putCachedMock).not.toHaveBeenCalled();
  });
});
