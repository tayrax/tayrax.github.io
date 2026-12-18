// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { get } from 'svelte/store';
import {
  closePaperPosition,
  markPaperActivity,
  paper,
  prunePaper,
  resetPaper,
  tradeProposals
} from './paper-store';
import { STORAGE_KEYS } from './config';
import { emptyPaperState } from './paper-trading';
import type { PriceState } from './prices';
import type { TradeProposal } from './proposals';

const NOW = 1_000_000_000;
const price: PriceState = { price: 1000, prevPrice: null, updatedAt: NOW, history: [] };
const buy: TradeProposal = {
  asset: 'bitcoin',
  interval: '1h',
  direction: 'buy',
  signal: 'rsiOversold',
  indicatorValue: 25,
  price: 1000,
  message: ''
};

const syncFromStorage = (): void => {
  window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.paper }));
};

describe('paper store', () => {
  beforeEach(() => {
    localStorage.clear();
    syncFromStorage();
  });

  it('opens, saves and reloads a position', async () => {
    expect(tradeProposals([buy], price, NOW)?.kind).toBe('opened');
    const before = get(paper);
    expect(before.positions['bitcoin:1h']).toBeDefined();
    vi.resetModules();
    const fresh = await import('./paper-store');
    expect(get(fresh.paper)).toEqual(before);
  });

  it('closes by hand and resets', () => {
    tradeProposals([buy], price, NOW);
    expect(closePaperPosition('bitcoin', '1h', price, NOW)?.kind).toBe('closed');
    expect(get(paper).trades).toHaveLength(1);
    resetPaper();
    expect(get(paper)).toEqual(emptyPaperState());
    syncFromStorage();
    expect(get(paper)).toEqual(emptyPaperState());
  });

  it('does not write when nothing changed', () => {
    markPaperActivity(['bitcoin'], NOW);
    localStorage.removeItem(STORAGE_KEYS.paper);
    markPaperActivity(['bitcoin'], NOW + 1000);
    expect(tradeProposals([], price, NOW)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.paper)).toBeNull();
  });

  it('prunes coins', () => {
    tradeProposals([buy], price, NOW);
    prunePaper(new Set(['bitcoin']));
    expect(get(paper)).toEqual(emptyPaperState());
  });

  it('picks up a position opened in another tab, so it is not opened twice', () => {
    tradeProposals([buy], price, NOW);
    const saved = localStorage.getItem(STORAGE_KEYS.paper) as string;
    resetPaper();
    localStorage.setItem(STORAGE_KEYS.paper, saved);
    syncFromStorage();
    expect(tradeProposals([buy], price, NOW)).toBeNull();
  });

  it('starts empty on corrupt data or an unknown version', () => {
    for (const raw of ['not-json{', JSON.stringify({ version: 9, state: { trades: [1] } })]) {
      localStorage.setItem(STORAGE_KEYS.paper, raw);
      syncFromStorage();
      expect(get(paper)).toEqual(emptyPaperState());
    }
  });
});
