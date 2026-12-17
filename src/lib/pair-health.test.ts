// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { describe, it, expect } from 'vitest';
import { isPairSilent } from './pair-health';
import { PAIR_SILENT_AFTER_MS } from './config';

const T = PAIR_SILENT_AFTER_MS;
const NOW = 1_800_000_000_000;

describe('isPairSilent', () => {
  it('is never silent while the feed is disconnected', () => {
    expect(isPairSilent({ feedOpenSince: null, lastUpdate: null, now: NOW })).toBe(false);
    expect(isPairSilent({ feedOpenSince: null, lastUpdate: NOW - 10 * T, now: NOW })).toBe(false);
  });

  it('is not silent until the feed has been open for the whole threshold', () => {
    expect(isPairSilent({ feedOpenSince: NOW - T + 1, lastUpdate: null, now: NOW })).toBe(false);
    expect(isPairSilent({ feedOpenSince: NOW - T, lastUpdate: null, now: NOW })).toBe(true);
  });

  it('is silent when the coin never received a price during the open period', () => {
    expect(isPairSilent({ feedOpenSince: NOW - 2 * T, lastUpdate: null, now: NOW })).toBe(true);
  });

  it('is silent when the last price (e.g. from a previous session) is older than the threshold', () => {
    expect(isPairSilent({ feedOpenSince: NOW - T, lastUpdate: NOW - 3 * 24 * 3600_000, now: NOW })).toBe(true);
  });

  it('is not silent when a price arrived within the threshold', () => {
    expect(isPairSilent({ feedOpenSince: NOW - 2 * T, lastUpdate: NOW - T + 1, now: NOW })).toBe(false);
    expect(isPairSilent({ feedOpenSince: NOW - 2 * T, lastUpdate: NOW, now: NOW })).toBe(false);
  });

  it('accepts a custom threshold', () => {
    expect(isPairSilent({ feedOpenSince: NOW - 1000, lastUpdate: null, now: NOW, thresholdMs: 1000 })).toBe(true);
    expect(isPairSilent({ feedOpenSince: NOW - 999, lastUpdate: null, now: NOW, thresholdMs: 1000 })).toBe(false);
  });
});
