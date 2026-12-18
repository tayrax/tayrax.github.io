// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import type { CandleInterval } from './config';
import type { OHLCVCandle } from './candles';

export const INTERVAL_MS: Record<CandleInterval, number> = {
  '1m': 60_000,
  '15m': 15 * 60_000,
  '1h': 60 * 60_000,
  '4h': 4 * 60 * 60_000,
  '1d': 24 * 60 * 60_000
};

// Time allowed for a just-closed candle to arrive.
const ARRIVAL_GRACE_MS = 60_000;
// Candles that matter most to the signals (macdCross needs 35), and how many may be
// missing among them: a short reconnect shouldn't silence a whole interval.
const LOOKBACK = 35;
const MAX_MISSING = 3;

// True when `candles` (oldest first, closed only) reach the latest closed candle
// without a significant hole. False for a previous session's candles until the
// backfill fills in what is missing.
export const candlesAreCurrent = (
  candles: readonly OHLCVCandle[],
  interval: CandleInterval,
  now: number
): boolean => {
  if (candles.length === 0) return false;
  const step = INTERVAL_MS[interval];
  const last = candles[candles.length - 1];
  if (now - last.closeTime > step + ARRIVAL_GRACE_MS) return false;
  const recent = candles.slice(-LOOKBACK);
  const expected = Math.round((last.openTime - recent[0].openTime) / step) + 1;
  return expected - recent.length <= MAX_MISSING;
};
