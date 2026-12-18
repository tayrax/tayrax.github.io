// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

// Paper trading rules: pure functions over PaperState, no storage and no clock.
// Persistence lives in paper-store.ts.

import {
  PAPER_ACTIVITY_INTERVAL_MS,
  PAPER_FEE_RATE,
  PAPER_GAP_MIN_MS,
  PAPER_PRICE_MAX_AGE_MS,
  PAPER_SLIPPAGE_RATE,
  PAPER_TRADE_SIZE,
  PAPER_TRADES_MAX,
  type CandleInterval
} from './config';
import type { PriceMap, PriceState } from './prices';
import type { TradeProposal, TradeSignal } from './proposals';

// Amounts are in USDT. Entry and exit prices already include slippage.
export type PaperPosition = {
  asset: string;
  interval: CandleInterval;
  signal: TradeSignal;
  openedAt: number;
  entryPrice: number;
  quantity: number;
  size: number;
  entryFee: number;
  gapMs: number; // time the coin wasn't being watched while this was open
};

export type PaperExitReason = TradeSignal | 'manual';

export type PaperTrade = PaperPosition & {
  closedAt: number;
  exitPrice: number;
  exitFee: number;
  exitReason: PaperExitReason;
  pnl: number;
};

// Running totals per asset+interval, kept apart from the trade list so they
// survive its trimming. The start values anchor the buy-and-hold comparison.
export type PaperBook = {
  asset: string;
  interval: CandleInterval;
  startedAt: number;
  startPrice: number; // first entry price, slippage included
  closed: number;
  wins: number;
  realizedPnl: number;
  gapMs: number;
};

export type PaperState = {
  positions: Record<string, PaperPosition>;
  trades: PaperTrade[]; // newest first
  books: Record<string, PaperBook>;
  lastSeenAt: Record<string, number>; // per asset
};

export type PaperEvent =
  | { kind: 'opened'; position: PaperPosition }
  | { kind: 'closed'; trade: PaperTrade };

export type PaperResult = { state: PaperState; event: PaperEvent | null };

export type PaperSummary = PaperBook & {
  unrealizedPnl: number; // 0 when there is no open position
  totalPnl: number;
  holdPnl: number; // same size and costs, bought at the first entry and held
};

export const emptyPaperState = (): PaperState => ({
  positions: {},
  trades: [],
  books: {},
  lastSeenAt: {}
});

export const paperKey = (asset: string, interval: CandleInterval): string => `${asset}:${interval}`;

const isFresh = (price: PriceState | undefined, now: number): price is PriceState =>
  price !== undefined && price.price > 0 && now - price.updatedAt <= PAPER_PRICE_MAX_AGE_MS;

// Result of selling `quantity` at the market price, net of costs on both sides.
const settle = (
  quantity: number,
  size: number,
  entryFee: number,
  price: number
): { exitPrice: number; exitFee: number; pnl: number } => {
  const exitPrice = price * (1 - PAPER_SLIPPAGE_RATE);
  const proceeds = quantity * exitPrice;
  const exitFee = proceeds * PAPER_FEE_RATE;
  return { exitPrice, exitFee, pnl: proceeds - exitFee - size - entryFee };
};

const open = (state: PaperState, proposal: TradeProposal, price: number, now: number): PaperResult => {
  const { asset, interval, signal } = proposal;
  const key = paperKey(asset, interval);
  const entryPrice = price * (1 + PAPER_SLIPPAGE_RATE);
  const position: PaperPosition = {
    asset,
    interval,
    signal,
    openedAt: now,
    entryPrice,
    quantity: PAPER_TRADE_SIZE / entryPrice,
    size: PAPER_TRADE_SIZE,
    entryFee: PAPER_TRADE_SIZE * PAPER_FEE_RATE,
    gapMs: 0
  };
  const book: PaperBook = state.books[key] ?? {
    asset,
    interval,
    startedAt: now,
    startPrice: entryPrice,
    closed: 0,
    wins: 0,
    realizedPnl: 0,
    gapMs: 0
  };
  return {
    state: {
      ...state,
      positions: { ...state.positions, [key]: position },
      books: { ...state.books, [key]: book }
    },
    event: { kind: 'opened', position }
  };
};

const close = (
  state: PaperState,
  key: string,
  price: number,
  exitReason: PaperExitReason,
  now: number
): PaperResult => {
  const { [key]: position, ...positions } = state.positions;
  const trade: PaperTrade = {
    ...position,
    ...settle(position.quantity, position.size, position.entryFee, price),
    closedAt: now,
    exitReason
  };
  const book = state.books[key];
  return {
    state: {
      ...state,
      positions,
      trades: [trade, ...state.trades].slice(0, PAPER_TRADES_MAX),
      books: {
        ...state.books,
        [key]: {
          ...book,
          closed: book.closed + 1,
          wins: book.wins + (trade.pnl > 0 ? 1 : 0),
          realizedPnl: book.realizedPnl + trade.pnl
        }
      }
    },
    event: { kind: 'closed', trade }
  };
};

// Applies the proposals of one evaluateProposals() call, so all of them share an
// asset and interval. At most one action per call: a sell closes the open position;
// a buy opens one only if there is none and no sell contradicts it.
export const applyProposals = (
  state: PaperState,
  proposals: readonly TradeProposal[],
  price: PriceState | undefined,
  now: number
): PaperResult => {
  const unchanged: PaperResult = { state, event: null };
  if (proposals.length === 0 || !isFresh(price, now)) return unchanged;
  const key = paperKey(proposals[0].asset, proposals[0].interval);
  const sell = proposals.find((p) => p.direction === 'sell');
  if (key in state.positions) {
    return sell ? close(state, key, price.price, sell.signal, now) : unchanged;
  }
  const buy = proposals.find((p) => p.direction === 'buy');
  return buy && !sell ? open(state, buy, price.price, now) : unchanged;
};

// Closes a position by hand. Does nothing without a fresh price to close at.
export const closeManually = (
  state: PaperState,
  asset: string,
  interval: CandleInterval,
  price: PriceState | undefined,
  now: number
): PaperResult => {
  const key = paperKey(asset, interval);
  if (!(key in state.positions) || !isFresh(price, now)) return { state, event: null };
  return close(state, key, price.price, 'manual', now);
};

// Notes that `assets` are being watched right now. A long silence since the last
// note (app closed, offline, coin disabled) is added as a gap to everything the
// coin has running. Returns the same object when there is nothing to update.
export const recordActivity = (
  state: PaperState,
  assets: readonly string[],
  now: number
): PaperState => {
  const gaps = new Map<string, number>();
  const seen: Record<string, number> = {};
  for (const asset of assets) {
    const last = state.lastSeenAt[asset];
    const elapsed = last === undefined ? 0 : now - last;
    if (last !== undefined && elapsed >= 0 && elapsed < PAPER_ACTIVITY_INTERVAL_MS) continue;
    seen[asset] = now;
    if (elapsed >= PAPER_GAP_MIN_MS) gaps.set(asset, elapsed);
  }
  if (Object.keys(seen).length === 0) return state;

  const addGaps = <T extends { asset: string; gapMs: number }>(items: Record<string, T>): Record<string, T> =>
    Object.fromEntries(
      Object.entries(items).map(([key, item]) => [
        key,
        { ...item, gapMs: item.gapMs + (gaps.get(item.asset) ?? 0) }
      ])
    );
  return {
    ...state,
    positions: addGaps(state.positions),
    books: addGaps(state.books),
    lastSeenAt: { ...state.lastSeenAt, ...seen }
  };
};

// One row per asset+interval that has ever traded. A coin without a known price is
// left out, because neither its open position nor the comparison can be valued.
export const summarize = (state: PaperState, prices: PriceMap): PaperSummary[] =>
  Object.entries(state.books).flatMap(([key, book]) => {
    const price = prices[book.asset]?.price;
    if (price === undefined) return [];
    const position = state.positions[key];
    const unrealizedPnl = position
      ? settle(position.quantity, position.size, position.entryFee, price).pnl
      : 0;
    const holdPnl = settle(
      PAPER_TRADE_SIZE / book.startPrice,
      PAPER_TRADE_SIZE,
      PAPER_TRADE_SIZE * PAPER_FEE_RATE,
      price
    ).pnl;
    return [{ ...book, unrealizedPnl, totalPnl: book.realizedPnl + unrealizedPnl, holdPnl }];
  });

// Drops everything about the given coins (those no longer supported).
export const removeAssets = (state: PaperState, toRemove: ReadonlySet<string>): PaperState => {
  const keep = <T extends { asset: string }>(items: Record<string, T>): Record<string, T> =>
    Object.fromEntries(Object.entries(items).filter(([, item]) => !toRemove.has(item.asset)));
  return {
    positions: keep(state.positions),
    trades: state.trades.filter((t) => !toRemove.has(t.asset)),
    books: keep(state.books),
    lastSeenAt: Object.fromEntries(
      Object.entries(state.lastSeenAt).filter(([asset]) => !toRemove.has(asset))
    )
  };
};
