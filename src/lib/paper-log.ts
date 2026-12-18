// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

// Action-log entries for simulated trades.

import { logAction, type LogEntry } from './logs';
import type { PaperEvent, PaperExitReason } from './paper-trading';

export const REASON_LABEL: Record<PaperExitReason, string> = {
  rsiOversold: 'RSI oversold',
  rsiOverbought: 'RSI overbought',
  macdBullish: 'MACD bullish crossover',
  macdBearish: 'MACD bearish crossover',
  bbBreakBelow: 'below lower Bollinger Band',
  bbBreakAbove: 'above upper Bollinger Band',
  manual: 'closed by hand'
};

export const formatPrice = (n: number): string =>
  n >= 100 ? n.toFixed(2) : n >= 1 ? n.toFixed(4) : n.toPrecision(4);

export const formatPnl = (n: number): string => `${n < 0 ? '−' : '+'}${Math.abs(n).toFixed(2)}`;

export const paperLogEntry = (event: PaperEvent): Omit<LogEntry, 'id' | 'ts'> => {
  if (event.kind === 'opened') {
    const { asset, interval, signal, entryPrice, size } = event.position;
    return {
      kind: 'paperOpened',
      asset,
      message: `simulated buy of ${size} USDT at $${formatPrice(entryPrice)} — ${REASON_LABEL[signal]}`,
      data: { interval, direction: 'buy', signal, price: entryPrice }
    };
  }
  const { asset, interval, exitReason, exitPrice, pnl } = event.trade;
  return {
    kind: 'paperClosed',
    asset,
    message: `simulated sell at $${formatPrice(exitPrice)}, result ${formatPnl(pnl)} USDT — ${REASON_LABEL[exitReason]}`,
    data: { interval, direction: 'sell', signal: exitReason, price: exitPrice, pnl }
  };
};

export const logPaperEvent = (event: PaperEvent | null): void => {
  if (event) logAction(paperLogEntry(event));
};
