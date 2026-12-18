// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { evaluateProposals, resetCooldowns } from './proposals';
import { STORAGE_KEYS } from './config';
import type { IndicatorValues } from './indicators';
import type { PriceState } from './prices';

const makeIndicators = (overrides: Partial<IndicatorValues> = {}): IndicatorValues => ({
  sma20: null,
  sma50: null,
  ema12: null,
  ema26: null,
  rsi14: null,
  macd: null,
  macdCross: null,
  bb20: null,
  ...overrides
});

const makePrice = (price: number): PriceState => ({
  price,
  prevPrice: null,
  updatedAt: NOW,
  history: []
});

const NOW = 1_000_000;

describe('evaluateProposals', () => {
  beforeEach(() => resetCooldowns());

  it('returns empty array when no price', () => {
    const ind = makeIndicators({ rsi14: 20 });
    expect(evaluateProposals('bitcoin', '1m', ind, undefined, NOW)).toEqual([]);
  });

  it('never proposes trades on a stablecoin', () => {
    const ind = makeIndicators({ rsi14: 20 });
    expect(evaluateProposals('bitcoin', '1m', ind, makePrice(50000), NOW)).toHaveLength(1);
    expect(evaluateProposals('usd-coin', '1m', ind, makePrice(0.98), NOW)).toEqual([]);
  });

  it('returns empty array when all indicators are null', () => {
    expect(evaluateProposals('bitcoin', '1m', makeIndicators(), makePrice(50000), NOW)).toEqual([]);
  });

  it('emits rsiOversold buy when RSI < 30', () => {
    const ind = makeIndicators({ rsi14: 25 });
    const result = evaluateProposals('bitcoin', '1m', ind, makePrice(50000), NOW);
    expect(result).toHaveLength(1);
    expect(result[0].signal).toBe('rsiOversold');
    expect(result[0].direction).toBe('buy');
    expect(result[0].indicatorValue).toBe(25);
  });

  it('does not emit rsiOversold when RSI === 30', () => {
    const ind = makeIndicators({ rsi14: 30 });
    expect(evaluateProposals('bitcoin', '1m', ind, makePrice(50000), NOW)).toEqual([]);
  });

  it('emits rsiOverbought sell when RSI > 70', () => {
    const ind = makeIndicators({ rsi14: 75 });
    const result = evaluateProposals('bitcoin', '1m', ind, makePrice(50000), NOW);
    expect(result).toHaveLength(1);
    expect(result[0].signal).toBe('rsiOverbought');
    expect(result[0].direction).toBe('sell');
  });

  it('emits macdBullish buy on a bullish crossover', () => {
    const ind = makeIndicators({ macd: { macd: 1, signal: 0.5, histogram: 0.5 }, macdCross: { direction: 'bullish', at: NOW } });
    const result = evaluateProposals('bitcoin', '1m', ind, makePrice(50000), NOW);
    expect(result).toHaveLength(1);
    expect(result[0].signal).toBe('macdBullish');
    expect(result[0].direction).toBe('buy');
  });

  it('emits macdBearish sell on a bearish crossover', () => {
    const ind = makeIndicators({ macd: { macd: -1, signal: -0.5, histogram: -0.5 }, macdCross: { direction: 'bearish', at: NOW } });
    const result = evaluateProposals('bitcoin', '1m', ind, makePrice(50000), NOW);
    expect(result).toHaveLength(1);
    expect(result[0].signal).toBe('macdBearish');
    expect(result[0].direction).toBe('sell');
  });

  it('does not emit MACD proposals without a crossover', () => {
    for (const histogram of [0.5, -0.5]) {
      const ind = makeIndicators({ macd: { macd: 1, signal: 1 - histogram, histogram } });
      expect(evaluateProposals('bitcoin', '1m', ind, makePrice(50000), NOW)).toEqual([]);
    }
  });

  it('emits one MACD proposal per crossover, even after the cooldown expires', () => {
    const macd = { macd: 1, signal: 0.5, histogram: 0.5 };
    const price = makePrice(50000);
    const later = NOW + 31 * 60 * 1000;
    const cross = makeIndicators({ macd, macdCross: { direction: 'bullish', at: NOW } });
    expect(evaluateProposals('bitcoin', '1d', cross, price, NOW)).toHaveLength(1);
    expect(evaluateProposals('bitcoin', '1d', cross, price, later)).toEqual([]);
    const newer = makeIndicators({ macd, macdCross: { direction: 'bullish', at: later } });
    expect(evaluateProposals('bitcoin', '1d', newer, price, later)).toHaveLength(1);
  });

  it('emits bbBreakBelow buy when price < BB lower', () => {
    const ind = makeIndicators({ bb20: { upper: 55000, middle: 50000, lower: 45000 } });
    const result = evaluateProposals('bitcoin', '1m', ind, makePrice(44000), NOW);
    expect(result).toHaveLength(1);
    expect(result[0].signal).toBe('bbBreakBelow');
    expect(result[0].direction).toBe('buy');
  });

  it('emits bbBreakAbove sell when price > BB upper', () => {
    const ind = makeIndicators({ bb20: { upper: 55000, middle: 50000, lower: 45000 } });
    const result = evaluateProposals('bitcoin', '1m', ind, makePrice(56000), NOW);
    expect(result).toHaveLength(1);
    expect(result[0].signal).toBe('bbBreakAbove');
    expect(result[0].direction).toBe('sell');
  });

  it('can emit multiple proposals at once', () => {
    const ind = makeIndicators({
      rsi14: 25,
      macd: { macd: 1, signal: 0.5, histogram: 0.5 },
      macdCross: { direction: 'bullish', at: NOW }
    });
    const result = evaluateProposals('bitcoin', '1m', ind, makePrice(50000), NOW);
    expect(result).toHaveLength(2);
  });

  it('suppresses repeat within cooldown window', () => {
    const ind = makeIndicators({ rsi14: 25 });
    const price = makePrice(50000);
    const first = evaluateProposals('bitcoin', '1m', ind, price, NOW);
    expect(first).toHaveLength(1);
    const second = evaluateProposals('bitcoin', '1m', ind, price, NOW + 1000);
    expect(second).toHaveLength(0);
  });

  it('fires again after cooldown expires', () => {
    const ind = makeIndicators({ rsi14: 25 });
    const price = makePrice(50000);
    evaluateProposals('bitcoin', '1m', ind, price, NOW);
    const after = evaluateProposals('bitcoin', '1m', ind, price, NOW + 31 * 60 * 1000);
    expect(after).toHaveLength(1);
  });

  it('cooldown is per asset — different asset fires independently', () => {
    const ind = makeIndicators({ rsi14: 25 });
    evaluateProposals('bitcoin', '1m', ind, makePrice(50000), NOW);
    const result = evaluateProposals('ethereum', '1m', ind, makePrice(2000), NOW + 1000);
    expect(result).toHaveLength(1);
    expect(result[0].asset).toBe('ethereum');
  });

  it('cooldown is per signal — different signal fires independently', () => {
    const ind = makeIndicators({
      rsi14: 25,
      macd: { macd: 1, signal: 0.5, histogram: 0.5 },
      macdCross: { direction: 'bullish', at: NOW }
    });
    const price = makePrice(50000);
    // First call fires both
    evaluateProposals('bitcoin', '1m', ind, price, NOW);
    // Both are now on cooldown — neither fires
    const second = evaluateProposals('bitcoin', '1m', ind, price, NOW + 1000);
    expect(second).toHaveLength(0);
  });

  it('proposal includes asset, price, and message', () => {
    const ind = makeIndicators({ rsi14: 25 });
    const result = evaluateProposals('bitcoin', '1m', ind, makePrice(50000), NOW);
    expect(result[0].asset).toBe('bitcoin');
    expect(result[0].price).toBe(50000);
    expect(typeof result[0].message).toBe('string');
    expect(result[0].message.length).toBeGreaterThan(0);
  });
});

describe('saved cooldowns', () => {
  const ind = makeIndicators({ rsi14: 25 });
  const price = makePrice(50000);
  const reload = async (): Promise<typeof import('./proposals')> => {
    vi.resetModules();
    return import('./proposals');
  };

  beforeEach(() => resetCooldowns());

  it('keeps the cooldown after a reload, until it expires', async () => {
    evaluateProposals('bitcoin', '1m', ind, price, NOW);
    const fresh = await reload();
    expect(fresh.evaluateProposals('bitcoin', '1m', ind, price, NOW + 1000)).toEqual([]);
    expect(fresh.evaluateProposals('ethereum', '1m', ind, price, NOW + 1000)).toHaveLength(1);
    expect(fresh.evaluateProposals('bitcoin', '1m', ind, price, NOW + 31 * 60 * 1000)).toHaveLength(1);
  });

  it('does not repeat a MACD crossover after a reload, however long it lasts', async () => {
    const cross = makeIndicators({
      macd: { macd: 1, signal: 0.5, histogram: 0.5 },
      macdCross: { direction: 'bullish', at: NOW }
    });
    evaluateProposals('bitcoin', '1d', cross, price, NOW);
    const fresh = await reload();
    expect(fresh.evaluateProposals('bitcoin', '1d', cross, price, NOW + 20 * 60 * 60 * 1000)).toEqual([]);
  });

  it('follows proposals made in another tab', () => {
    localStorage.setItem(
      STORAGE_KEYS.proposalCooldowns,
      JSON.stringify({ version: 1, lastFired: { 'bitcoin:1m:rsiOversold': NOW } })
    );
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.proposalCooldowns }));
    expect(evaluateProposals('bitcoin', '1m', ind, price, NOW + 1000)).toEqual([]);
  });

  it('ignores saved times in the future, corrupt data and unknown versions', async () => {
    const now = Date.now();
    const lastFired = { 'bitcoin:1m:rsiOversold': now + 60 * 60 * 1000 };
    for (const raw of [
      JSON.stringify({ version: 1, lastFired }),
      JSON.stringify({ version: 9, lastFired: { 'bitcoin:1m:rsiOversold': now } }),
      'not-json{'
    ]) {
      localStorage.setItem(STORAGE_KEYS.proposalCooldowns, raw);
      const fresh = await reload();
      expect(fresh.evaluateProposals('bitcoin', '1m', ind, price, now)).toHaveLength(1);
    }
  });
});
