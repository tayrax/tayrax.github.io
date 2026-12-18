// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { describe, it, expect } from 'vitest';
import { candlesAreCurrent, INTERVAL_MS } from './candle-freshness';
import type { OHLCVCandle } from './candles';

const STEP = INTERVAL_MS['1h'];
const candle = (i: number): OHLCVCandle => ({
  openTime: i * STEP,
  closeTime: (i + 1) * STEP - 1,
  open: 1, high: 1, low: 1, close: 1, baseVolume: 1
});
const range = (from: number, to: number): OHLCVCandle[] =>
  Array.from({ length: to - from }, (_, i) => candle(from + i));

describe('candlesAreCurrent', () => {
  it('accepts a full series until the next candle is overdue', () => {
    const candles = range(0, 50); // the last one closes at 50h
    expect(candlesAreCurrent(candles, '1h', 50 * STEP)).toBe(true);
    expect(candlesAreCurrent(candles, '1h', 51 * STEP + 30_000)).toBe(true);
    expect(candlesAreCurrent(candles, '1h', 51 * STEP + 60_000)).toBe(false);
  });

  it('rejects an empty series', () => {
    expect(candlesAreCurrent([], '1h', 0)).toBe(false);
  });

  it('rejects old candles followed by a single live one', () => {
    expect(candlesAreCurrent([...range(0, 40), candle(49)], '1h', 50 * STEP)).toBe(false);
  });

  it('tolerates 3 missing candles but not 4', () => {
    expect(candlesAreCurrent([...range(0, 40), ...range(43, 50)], '1h', 50 * STEP)).toBe(true);
    expect(candlesAreCurrent([...range(0, 40), ...range(44, 50)], '1h', 50 * STEP)).toBe(false);
  });

  it('ignores holes older than the last 35 candles', () => {
    expect(candlesAreCurrent([...range(0, 5), ...range(15, 50)], '1h', 50 * STEP)).toBe(true);
  });
});
