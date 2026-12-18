// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import type { IndicatorValues } from './indicators';
import type { PriceState } from './prices';
import { PROPOSAL_COOLDOWN_MS, STORAGE_KEYS, type CandleInterval } from './config';
import { isStablecoin } from './coin-categories';

export type TradeDirection = 'buy' | 'sell';

export type TradeSignal =
  | 'rsiOversold'
  | 'rsiOverbought'
  | 'macdBullish'
  | 'macdBearish'
  | 'bbBreakBelow'
  | 'bbBreakAbove';

export type TradeProposal = {
  asset: string;
  interval: CandleInterval;
  direction: TradeDirection;
  signal: TradeSignal;
  indicatorValue: number;
  price: number;
  message: string;
};

type StoredCooldowns = { version: 1; lastFired: Record<string, number> };

const loadCooldowns = (): Map<string, number> => {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.proposalCooldowns);
    if (!raw) return new Map();
    const parsed = JSON.parse(raw) as StoredCooldowns;
    if (parsed?.version !== 1 || !parsed.lastFired) return new Map();
    // A time in the future (the clock was moved back) would silence the signal until then
    const now = Date.now();
    return new Map(Object.entries(parsed.lastFired).filter(([, at]) => at <= now));
  } catch {
    return new Map();
  }
};

const persistCooldowns = (): void => {
  const payload: StoredCooldowns = { version: 1, lastFired: Object.fromEntries(lastFired) };
  try {
    localStorage.setItem(STORAGE_KEYS.proposalCooldowns, JSON.stringify(payload));
  } catch {
    // quota or unavailable — ignore
  }
};

// When each asset+interval+signal last fired. Saved, so a reload doesn't repeat
// proposals, and shared with other open tabs.
let lastFired = loadCooldowns();

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e: StorageEvent) => {
    if (e.key === STORAGE_KEYS.proposalCooldowns) lastFired = loadCooldowns();
  });
}

const cooldownKey = (asset: string, interval: CandleInterval, signal: TradeSignal): string =>
  `${asset}:${interval}:${signal}`;

const onCooldown = (asset: string, interval: CandleInterval, signal: TradeSignal, now: number): boolean => {
  const last = lastFired.get(cooldownKey(asset, interval, signal));
  return last !== undefined && now - last < PROPOSAL_COOLDOWN_MS;
};

export const resetCooldowns = (): void => {
  lastFired.clear();
  persistCooldowns();
};

const fmt = (n: number): string =>
  n >= 100 ? n.toFixed(2) : n >= 1 ? n.toFixed(4) : n.toPrecision(4);

export const evaluateProposals = (
  asset: string,
  interval: CandleInterval,
  indicators: IndicatorValues,
  price: PriceState | undefined,
  now: number
): TradeProposal[] => {
  if (!price || isStablecoin(asset)) return [];
  const results: TradeProposal[] = [];
  const p = price.price;

  const emit = (
    signal: TradeSignal,
    direction: TradeDirection,
    indicatorValue: number,
    message: string
  ): void => {
    if (onCooldown(asset, interval, signal, now)) return;
    lastFired.set(cooldownKey(asset, interval, signal), now);
    results.push({ asset, interval, direction, signal, indicatorValue, price: p, message });
  };

  if (indicators.rsi14 !== null && indicators.rsi14 < 30) {
    emit('rsiOversold', 'buy', indicators.rsi14,
      `RSI(14) ${indicators.rsi14.toFixed(1)} — oversold, consider buying (price $${fmt(p)})`);
  }

  if (indicators.rsi14 !== null && indicators.rsi14 > 70) {
    emit('rsiOverbought', 'sell', indicators.rsi14,
      `RSI(14) ${indicators.rsi14.toFixed(1)} — overbought, consider selling (price $${fmt(p)})`);
  }

  const { macd, macdCross } = indicators;
  if (macd !== null && macdCross !== null) {
    const bullish = macdCross.direction === 'bullish';
    const signal: TradeSignal = bullish ? 'macdBullish' : 'macdBearish';
    // The crossing stays on the latest candle until the next one closes, which can
    // outlast the cooldown on long intervals: propose once for it.
    const last = lastFired.get(cooldownKey(asset, interval, signal));
    if (last === undefined || last < macdCross.at) {
      emit(signal, bullish ? 'buy' : 'sell', macd.histogram,
        `MACD ${macdCross.direction} crossover (histogram ${macd.histogram.toFixed(4)}, price $${fmt(p)})`);
    }
  }

  if (indicators.bb20 !== null && p < indicators.bb20.lower) {
    emit('bbBreakBelow', 'buy', indicators.bb20.lower,
      `broke below lower Bollinger Band ($${fmt(indicators.bb20.lower)}), consider buying (price $${fmt(p)})`);
  }

  if (indicators.bb20 !== null && p > indicators.bb20.upper) {
    emit('bbBreakAbove', 'sell', indicators.bb20.upper,
      `broke above upper Bollinger Band ($${fmt(indicators.bb20.upper)}), consider selling (price $${fmt(p)})`);
  }

  if (results.length > 0) persistCooldowns();
  return results;
};
