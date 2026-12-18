// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

// Persisted, cross-tab synced store around the rules in paper-trading.ts.

import { get, writable, type Readable } from 'svelte/store';
import { STORAGE_KEYS, type CandleInterval } from './config';
import {
  applyProposals,
  closeManually,
  emptyPaperState,
  recordActivity,
  removeAssets,
  type PaperEvent,
  type PaperResult,
  type PaperState
} from './paper-trading';
import type { PriceState } from './prices';
import type { TradeProposal } from './proposals';

type StoredPayload = { version: 1; state: PaperState };

const load = (): PaperState => {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.paper);
    if (!raw) return emptyPaperState();
    const parsed = JSON.parse(raw) as StoredPayload;
    if (parsed?.version !== 1 || !parsed.state) return emptyPaperState();
    return { ...emptyPaperState(), ...parsed.state };
  } catch {
    return emptyPaperState();
  }
};

const store = writable<PaperState>(load());

export const paper: Readable<PaperState> = { subscribe: store.subscribe };

// Saved right away rather than debounced, so other tabs see a trade before they
// evaluate the same signal.
const save = (next: PaperState): void => {
  if (next === get(store)) return;
  store.set(next);
  const payload: StoredPayload = { version: 1, state: next };
  try {
    localStorage.setItem(STORAGE_KEYS.paper, JSON.stringify(payload));
  } catch {
    // quota or unavailable — ignore
  }
};

const commit = ({ state, event }: PaperResult): PaperEvent | null => {
  save(state);
  return event;
};

// Returns what happened, so the caller can record it with logAction.
export const tradeProposals = (
  proposals: readonly TradeProposal[],
  price: PriceState | undefined,
  now: number
): PaperEvent | null => commit(applyProposals(get(store), proposals, price, now));

export const closePaperPosition = (
  asset: string,
  interval: CandleInterval,
  price: PriceState | undefined,
  now: number
): PaperEvent | null => commit(closeManually(get(store), asset, interval, price, now));

export const markPaperActivity = (assets: readonly string[], now: number): void =>
  save(recordActivity(get(store), assets, now));

export const prunePaper = (toRemove: ReadonlySet<string>): void => {
  if (toRemove.size > 0) save(removeAssets(get(store), toRemove));
};

export const resetPaper = (): void => save(emptyPaperState());

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e: StorageEvent) => {
    if (e.key === STORAGE_KEYS.paper) store.set(load());
  });
}
