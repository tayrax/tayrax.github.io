// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { get } from 'svelte/store';
import {
  DEFAULT_ENABLED_ASSETS,
  DISABLED_ASSET_PRUNE_AFTER_MS,
  MANDATORY_ASSET,
  MAX_ENABLED_ASSETS,
  STORAGE_KEYS,
  type AssetId,
} from './config';

// The enabledAssets store reads localStorage once, at import time. Each test
// seeds storage, then imports a fresh copy of the module.
type Mod = typeof import('./enabled-assets');
const load = async (): Promise<Mod> => {
  vi.resetModules();
  return import('./enabled-assets');
};

const seedEnabled = (value: unknown): void =>
  localStorage.setItem(STORAGE_KEYS.enabledAssets, typeof value === 'string' ? value : JSON.stringify(value));
const seedDisabledAt = (value: unknown): void =>
  localStorage.setItem(STORAGE_KEYS.disabledAt, typeof value === 'string' ? value : JSON.stringify(value));

const storedEnabled = (): unknown => JSON.parse(localStorage.getItem(STORAGE_KEYS.enabledAssets) ?? 'null');
const storedDisabledAt = (): Record<string, number> =>
  JSON.parse(localStorage.getItem(STORAGE_KEYS.disabledAt) ?? '{}') as Record<string, number>;

const NOW = 1_800_000_000_000;

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// findUnsupportedAssets (pure)
// ---------------------------------------------------------------------------
describe('findUnsupportedAssets', () => {
  it('returns ids that are not in SUPPORTED_ASSETS', async () => {
    const { findUnsupportedAssets } = await load();
    expect(findUnsupportedAssets(['bitcoin', 'maker', 'ethereum', 'mantle'])).toEqual(
      new Set(['maker', 'mantle']),
    );
  });

  it('deduplicates repeated ids', async () => {
    const { findUnsupportedAssets } = await load();
    expect(findUnsupportedAssets(['toncoin', 'toncoin'])).toEqual(new Set(['toncoin']));
  });

  it('returns an empty set when every id is supported or the input is empty', async () => {
    const { findUnsupportedAssets } = await load();
    expect(findUnsupportedAssets(['bitcoin', 'polygon', 'fantom', 'eos']).size).toBe(0);
    expect(findUnsupportedAssets([]).size).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// loading the persisted selection
// ---------------------------------------------------------------------------
describe('enabledAssets — initial load', () => {
  it('uses DEFAULT_ENABLED_ASSETS on first load', async () => {
    const { enabledAssets } = await load();
    expect(get(enabledAssets)).toEqual(DEFAULT_ENABLED_ASSETS);
  });

  it('restores a persisted selection in order', async () => {
    seedEnabled(['bitcoin', 'solana', 'ethereum']);
    const { enabledAssets } = await load();
    expect(get(enabledAssets)).toEqual(['bitcoin', 'solana', 'ethereum']);
  });

  it('drops ids that are no longer supported (e.g. removed coins)', async () => {
    seedEnabled(['bitcoin', 'maker', 'cardano', 'toncoin']);
    const { enabledAssets } = await load();
    expect(get(enabledAssets)).toEqual(['bitcoin', 'cardano']);
  });

  it('puts the mandatory asset first when it is missing', async () => {
    seedEnabled(['ethereum', 'solana']);
    const { enabledAssets } = await load();
    expect(get(enabledAssets)).toEqual([MANDATORY_ASSET, 'ethereum', 'solana']);
  });

  it('falls back to just the mandatory asset when nothing stored is supported', async () => {
    seedEnabled(['maker', 'mantle']);
    const { enabledAssets } = await load();
    expect(get(enabledAssets)).toEqual([MANDATORY_ASSET]);
  });

  it.each([
    ['malformed JSON', '{not json'],
    ['a JSON object', '{"bitcoin":true}'],
    ['JSON null', 'null'],
    ['a JSON string', '"bitcoin"'],
  ])('falls back to the defaults when storage holds %s', async (_label, raw) => {
    seedEnabled(raw);
    const { enabledAssets } = await load();
    expect(get(enabledAssets)).toEqual(DEFAULT_ENABLED_ASSETS);
  });

  it('does not write to storage just by loading', async () => {
    const { enabledAssets } = await load();
    get(enabledAssets);
    expect(localStorage.getItem(STORAGE_KEYS.enabledAssets)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// toggleAsset
// ---------------------------------------------------------------------------
describe('toggleAsset', () => {
  it('enables a coin and persists the selection', async () => {
    const { enabledAssets, toggleAsset } = await load();
    toggleAsset('ethereum');
    expect(get(enabledAssets)).toEqual(['bitcoin', 'ethereum']);
    expect(storedEnabled()).toEqual(['bitcoin', 'ethereum']);
  });

  it('disables a coin, persists the selection and records when it was disabled', async () => {
    seedEnabled(['bitcoin', 'ethereum']);
    const { enabledAssets, toggleAsset } = await load();
    toggleAsset('ethereum');
    expect(get(enabledAssets)).toEqual(['bitcoin']);
    expect(storedEnabled()).toEqual(['bitcoin']);
    expect(storedDisabledAt()).toEqual({ ethereum: NOW });
  });

  it('clears the disabled timestamp when a coin is re-enabled', async () => {
    seedEnabled(['bitcoin']);
    seedDisabledAt({ ethereum: NOW - 1000, solana: NOW - 2000 });
    const { toggleAsset } = await load();
    toggleAsset('ethereum');
    expect(storedDisabledAt()).toEqual({ solana: NOW - 2000 });
  });

  it('never disables the mandatory asset', async () => {
    const { enabledAssets, toggleAsset } = await load();
    toggleAsset(MANDATORY_ASSET);
    expect(get(enabledAssets)).toEqual([MANDATORY_ASSET]);
    expect(localStorage.getItem(STORAGE_KEYS.enabledAssets)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.disabledAt)).toBeNull();
  });

  it(`refuses to enable more than MAX_ENABLED_ASSETS (${MAX_ENABLED_ASSETS}) coins`, async () => {
    const full: AssetId[] = ['bitcoin', 'ethereum', 'solana', 'cardano'];
    expect(full).toHaveLength(MAX_ENABLED_ASSETS);
    seedEnabled(full);
    seedDisabledAt({ xrp: NOW - 1000 });
    const { enabledAssets, toggleAsset } = await load();
    toggleAsset('xrp');
    expect(get(enabledAssets)).toEqual(full);
    expect(storedEnabled()).toEqual(full);
    // The rejected coin keeps its grace-period timestamp.
    expect(storedDisabledAt()).toEqual({ xrp: NOW - 1000 });
  });

  it('allows disabling a coin while at the cap, then enabling another', async () => {
    seedEnabled(['bitcoin', 'ethereum', 'solana', 'cardano']);
    const { enabledAssets, toggleAsset } = await load();
    toggleAsset('cardano');
    toggleAsset('xrp');
    expect(get(enabledAssets)).toEqual(['bitcoin', 'ethereum', 'solana', 'xrp']);
  });

  it('notifies subscribers on each change', async () => {
    const { enabledAssets, toggleAsset } = await load();
    const seen: AssetId[][] = [];
    const unsub = enabledAssets.subscribe((v) => seen.push(v));
    toggleAsset('ethereum');
    toggleAsset('ethereum');
    unsub();
    expect(seen).toEqual([['bitcoin'], ['bitcoin', 'ethereum'], ['bitcoin']]);
  });

  it('keeps the in-memory selection when localStorage writes fail', async () => {
    const { enabledAssets, toggleAsset } = await load();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    expect(() => toggleAsset('ethereum')).not.toThrow();
    expect(get(enabledAssets)).toEqual(['bitcoin', 'ethereum']);
  });

  it('recovers from a corrupt disabled-at map', async () => {
    seedEnabled(['bitcoin', 'ethereum']);
    seedDisabledAt('{not json');
    const { toggleAsset } = await load();
    toggleAsset('ethereum');
    expect(storedDisabledAt()).toEqual({ ethereum: NOW });
  });
});

// ---------------------------------------------------------------------------
// grace-period pruning
// ---------------------------------------------------------------------------
describe('getExpiredDisabledAssets', () => {
  it('returns nothing when no coin was ever disabled', async () => {
    const { getExpiredDisabledAssets } = await load();
    expect(getExpiredDisabledAssets().size).toBe(0);
  });

  it('returns coins disabled for longer than the grace period only', async () => {
    seedDisabledAt({
      ethereum: NOW - DISABLED_ASSET_PRUNE_AFTER_MS - 1, // expired
      solana: NOW - DISABLED_ASSET_PRUNE_AFTER_MS,       // exactly at the limit: kept
      cardano: NOW - 1000,                               // recent: kept
    });
    const { getExpiredDisabledAssets } = await load();
    expect(getExpiredDisabledAssets()).toEqual(new Set(['ethereum']));
  });

  it('never returns a coin that is currently enabled, however old its timestamp', async () => {
    seedEnabled(['bitcoin', 'ethereum']);
    seedDisabledAt({ ethereum: 0 });
    const { getExpiredDisabledAssets } = await load();
    expect(getExpiredDisabledAssets().size).toBe(0);
  });

  it('reads the current storage, not the selection at import time', async () => {
    const { getExpiredDisabledAssets, toggleAsset } = await load();
    toggleAsset('ethereum');
    toggleAsset('ethereum'); // disabled at NOW
    vi.setSystemTime(NOW + DISABLED_ASSET_PRUNE_AFTER_MS + 1);
    expect(getExpiredDisabledAssets()).toEqual(new Set(['ethereum']));
  });

  it('treats a corrupt disabled-at map as empty', async () => {
    seedDisabledAt('{not json');
    const { getExpiredDisabledAssets } = await load();
    expect(getExpiredDisabledAssets().size).toBe(0);
  });
});

describe('clearExpiredDisabledAt', () => {
  it('removes only the given coins from the disabled-at map', async () => {
    seedDisabledAt({ ethereum: 1, solana: 2, cardano: 3 });
    const { clearExpiredDisabledAt } = await load();
    clearExpiredDisabledAt(new Set<AssetId>(['ethereum', 'cardano']));
    expect(storedDisabledAt()).toEqual({ solana: 2 });
  });

  it('does not touch storage when given an empty set', async () => {
    const { clearExpiredDisabledAt } = await load();
    const spy = vi.spyOn(Storage.prototype, 'setItem');
    clearExpiredDisabledAt(new Set());
    expect(spy).not.toHaveBeenCalled();
  });

  it('supports the full startup flow: expire, prune, clear', async () => {
    seedEnabled(['bitcoin']);
    seedDisabledAt({ ethereum: NOW - DISABLED_ASSET_PRUNE_AFTER_MS - 1, solana: NOW - 1000 });
    const { getExpiredDisabledAssets, clearExpiredDisabledAt } = await load();
    const expired = getExpiredDisabledAssets();
    clearExpiredDisabledAt(expired);
    expect(storedDisabledAt()).toEqual({ solana: NOW - 1000 });
    expect(getExpiredDisabledAssets().size).toBe(0);
  });
});
