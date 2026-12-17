// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { OHLCVCandle } from './candles';

// ---------------------------------------------------------------------------
// Minimal in-memory IndexedDB covering only what history-cache.ts uses:
// open (with upgrade), transaction().objectStore().get/put/delete, and
// objectStoreNames.contains / create / deleteObjectStore. Callbacks fire on a
// microtask, like real IDB requests fire asynchronously.
// ---------------------------------------------------------------------------
type Req<T> = {
  result: T | undefined;
  error: DOMException | null;
  onsuccess: (() => void) | null;
  onerror: (() => void) | null;
  onupgradeneeded?: ((e: { oldVersion: number }) => void) | null;
};

type FakeIDBOptions = {
  version?: number;                         // version already on disk (0 = no DB)
  stores?: Record<string, Record<string, unknown>>;
  failOpen?: boolean;
  failGet?: boolean;
};

const makeFakeIDB = (opts: FakeIDBOptions = {}) => {
  const state = {
    version: opts.version ?? 0,
    stores: new Map<string, Map<string, unknown>>(
      Object.entries(opts.stores ?? {}).map(([n, rows]) => [n, new Map(Object.entries(rows))]),
    ),
    opens: 0,
    upgrades: [] as number[],
  };

  const request = <T>(): Req<T> => ({ result: undefined, error: null, onsuccess: null, onerror: null });

  const resolveLater = <T>(req: Req<T>, run: () => T, fail = false): Req<T> => {
    queueMicrotask(() => {
      if (fail) {
        req.error = new DOMException('fake failure', 'UnknownError');
        req.onerror?.();
        return;
      }
      req.result = run();
      req.onsuccess?.();
    });
    return req;
  };

  const objectStore = (name: string) => {
    const rows = state.stores.get(name);
    if (!rows) throw new DOMException(`no store ${name}`, 'NotFoundError');
    return {
      get: (key: string) => resolveLater(request<unknown>(), () => structuredClone(rows.get(key)), opts.failGet),
      put: (value: unknown, key: string) => {
        rows.set(key, structuredClone(value));
        return resolveLater(request<string>(), () => key);
      },
      delete: (key: string) => {
        rows.delete(key);
        return resolveLater(request<undefined>(), () => undefined);
      },
    };
  };

  const db = {
    objectStoreNames: { contains: (n: string) => state.stores.has(n) },
    // Like real IDB: creating a store that already exists throws.
    createObjectStore: (n: string) => {
      if (state.stores.has(n)) throw new DOMException(`store ${n} exists`, 'ConstraintError');
      state.stores.set(n, new Map());
    },
    deleteObjectStore: (n: string) => {
      state.stores.delete(n);
    },
    transaction: (name: string, _mode: IDBTransactionMode) => {
      if (!state.stores.has(name)) throw new DOMException(`no store ${name}`, 'NotFoundError');
      return { objectStore: (n: string) => objectStore(n) };
    },
  };

  const factory = {
    open: (_name: string, version: number) => {
      state.opens += 1;
      const req: Req<typeof db> = { ...request<typeof db>(), onupgradeneeded: null };
      queueMicrotask(() => {
        if (opts.failOpen) {
          req.error = new DOMException('blocked', 'UnknownError');
          req.onerror?.();
          return;
        }
        req.result = db;
        if (version > state.version) {
          const oldVersion = state.version;
          state.upgrades.push(oldVersion);
          try {
            req.onupgradeneeded?.({ oldVersion });
          } catch (err) {
            // Like real IDB: an exception during upgrade aborts the open.
            req.result = undefined;
            req.error = err instanceof DOMException ? err : new DOMException(String(err), 'AbortError');
            req.onerror?.();
            return;
          }
          state.version = version;
        }
        req.onsuccess?.();
      });
      return req;
    },
  };

  return { factory, state };
};

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
type Mod = typeof import('./history-cache');

// history-cache keeps the opened DB in a module-level variable, so each test
// installs a fresh fake IDB and imports a fresh copy of the module.
const setup = async (opts: FakeIDBOptions = {}): Promise<{ mod: Mod; idb: ReturnType<typeof makeFakeIDB> }> => {
  const idb = makeFakeIDB(opts);
  vi.stubGlobal('indexedDB', idb.factory);
  vi.resetModules();
  const mod = await import('./history-cache');
  return { mod, idb };
};

const candle = (openTime: number, close = 100): OHLCVCandle => ({
  openTime, closeTime: openTime + 59_999, open: close, high: close + 1, low: close - 1, close, baseVolume: 10,
});

const NOW = 1_800_000_000_000;

beforeEach(() => {
  // Fake only Date: the fake IDB resolves on microtasks, which must keep running.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// presets and TTLs
// ---------------------------------------------------------------------------
describe('HISTORY_PRESETS / CACHE_TTL_MS', () => {
  it('defines a TTL for every preset', async () => {
    const { mod } = await setup();
    for (const p of mod.HISTORY_PRESETS) expect(mod.CACHE_TTL_MS[p]).toBeGreaterThan(0);
  });

  it('lists the presets in UI order', async () => {
    const { mod } = await setup();
    expect(mod.HISTORY_PRESETS).toEqual(['1D', '3D', '1W', '1M', '6M', '1Y', '3Y', '5Y', 'ALL']);
  });

  it('pins the TTL for each preset', async () => {
    const { mod } = await setup();
    const H = 60 * 60 * 1000;
    expect(mod.CACHE_TTL_MS['1D']).toBe(5 * 60 * 1000);
    expect(mod.CACHE_TTL_MS['3D']).toBe(5 * 60 * 1000);
    expect(mod.CACHE_TTL_MS['1W']).toBe(H);
    expect(mod.CACHE_TTL_MS['1M']).toBe(4 * H);
    expect(mod.CACHE_TTL_MS['6M']).toBe(24 * H);
    expect(mod.CACHE_TTL_MS['1Y']).toBe(24 * H);
    expect(mod.CACHE_TTL_MS['3Y']).toBe(24 * H);
    expect(mod.CACHE_TTL_MS['5Y']).toBe(24 * H);
    expect(mod.CACHE_TTL_MS['ALL']).toBe(48 * H);
  });
});

// ---------------------------------------------------------------------------
// get / put / clear
// ---------------------------------------------------------------------------
describe('getCached / putCached', () => {
  it('returns null on a cache miss', async () => {
    const { mod } = await setup();
    expect(await mod.getCached('bitcoin', '1D')).toBeNull();
  });

  it('round-trips candles for an asset and preset', async () => {
    const { mod } = await setup();
    const candles = [candle(0), candle(60_000, 101)];
    await mod.putCached('bitcoin', '1W', candles);
    expect(await mod.getCached('bitcoin', '1W')).toEqual(candles);
  });

  it('keys entries by asset and preset independently', async () => {
    const { mod } = await setup();
    await mod.putCached('bitcoin', '1W', [candle(1)]);
    await mod.putCached('bitcoin', '1M', [candle(2)]);
    await mod.putCached('ethereum', '1W', [candle(3)]);
    expect(await mod.getCached('bitcoin', '1W')).toEqual([candle(1)]);
    expect(await mod.getCached('bitcoin', '1M')).toEqual([candle(2)]);
    expect(await mod.getCached('ethereum', '1W')).toEqual([candle(3)]);
    expect(await mod.getCached('ethereum', '1M')).toBeNull();
  });

  it('stores entries under "asset:preset" with a fetchedAt timestamp', async () => {
    const { mod, idb } = await setup();
    await mod.putCached('solana', '6M', [candle(5)]);
    expect(idb.state.stores.get('candles')?.get('solana:6M')).toEqual({ candles: [candle(5)], fetchedAt: NOW });
  });

  it('overwrites an existing entry and refreshes its timestamp', async () => {
    const { mod } = await setup();
    await mod.putCached('bitcoin', '1D', [candle(1)]);
    vi.setSystemTime(NOW + 4 * 60 * 1000);
    await mod.putCached('bitcoin', '1D', [candle(2)]);
    vi.setSystemTime(NOW + 8 * 60 * 1000); // 8 min after first put, 4 min after second
    expect(await mod.getCached('bitcoin', '1D')).toEqual([candle(2)]);
  });
});

describe('getCached — TTL', () => {
  it('serves an entry up to and including its TTL', async () => {
    const { mod } = await setup();
    await mod.putCached('bitcoin', '1W', [candle(1)]);
    vi.setSystemTime(NOW + mod.CACHE_TTL_MS['1W']);
    expect(await mod.getCached('bitcoin', '1W')).toEqual([candle(1)]);
  });

  it('treats an entry older than its TTL as a miss', async () => {
    const { mod } = await setup();
    await mod.putCached('bitcoin', '1W', [candle(1)]);
    vi.setSystemTime(NOW + mod.CACHE_TTL_MS['1W'] + 1);
    expect(await mod.getCached('bitcoin', '1W')).toBeNull();
  });

  it('uses the TTL of the preset being read', async () => {
    const { mod } = await setup();
    await mod.putCached('bitcoin', '1D', [candle(1)]);   // 5 min TTL
    await mod.putCached('bitcoin', 'ALL', [candle(2)]);  // 48 h TTL
    vi.setSystemTime(NOW + 60 * 60 * 1000);              // +1 h
    expect(await mod.getCached('bitcoin', '1D')).toBeNull();
    expect(await mod.getCached('bitcoin', 'ALL')).toEqual([candle(2)]);
  });
});

describe('clearCached', () => {
  it('removes only the given asset and preset', async () => {
    const { mod } = await setup();
    await mod.putCached('bitcoin', '1D', [candle(1)]);
    await mod.putCached('bitcoin', '1W', [candle(2)]);
    await mod.clearCached('bitcoin', '1D');
    expect(await mod.getCached('bitcoin', '1D')).toBeNull();
    expect(await mod.getCached('bitcoin', '1W')).toEqual([candle(2)]);
  });

  it('is a no-op for an entry that does not exist', async () => {
    const { mod } = await setup();
    await expect(mod.clearCached('bitcoin', '1D')).resolves.toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// database lifecycle
// ---------------------------------------------------------------------------
describe('database lifecycle', () => {
  it('creates the candles store on first open', async () => {
    const { mod, idb } = await setup();
    await mod.getCached('bitcoin', '1D');
    expect(idb.state.upgrades).toEqual([0]);
    expect(idb.state.stores.has('candles')).toBe(true);
    expect(idb.state.version).toBe(2);
  });

  it('opens the database once and reuses the connection', async () => {
    const { mod, idb } = await setup();
    await mod.putCached('bitcoin', '1D', [candle(1)]);
    await mod.getCached('bitcoin', '1D');
    await mod.clearCached('bitcoin', '1D');
    expect(idb.state.opens).toBe(1);
  });

  it('drops data from an older schema version when upgrading', async () => {
    const { mod, idb } = await setup({
      version: 1,
      stores: { candles: { 'bitcoin:1D': { stale: 'v1 shape' } } },
    });
    expect(await mod.getCached('bitcoin', '1D')).toBeNull();
    expect(idb.state.upgrades).toEqual([1]);
    expect(idb.state.stores.get('candles')?.size).toBe(0);
  });

  it('keeps existing data when the schema is already current', async () => {
    const { mod, idb } = await setup({
      version: 2,
      stores: { candles: { 'bitcoin:1D': { candles: [candle(9)], fetchedAt: NOW } } },
    });
    expect(await mod.getCached('bitcoin', '1D')).toEqual([candle(9)]);
    expect(idb.state.upgrades).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// failure handling: the cache is optional, it must never throw
// ---------------------------------------------------------------------------
describe('failure handling', () => {
  it('treats an open failure as a miss and swallows write errors', async () => {
    const { mod } = await setup({ failOpen: true });
    expect(await mod.getCached('bitcoin', '1D')).toBeNull();
    await expect(mod.putCached('bitcoin', '1D', [candle(1)])).resolves.toBeUndefined();
    await expect(mod.clearCached('bitcoin', '1D')).resolves.toBeUndefined();
  });

  it('retries opening after a failed open', async () => {
    const { mod, idb } = await setup({ failOpen: true });
    await mod.getCached('bitcoin', '1D');
    await mod.getCached('bitcoin', '1D');
    expect(idb.state.opens).toBe(2);
  });

  it('treats a failed read as a miss', async () => {
    const { mod } = await setup({ failGet: true });
    await mod.putCached('bitcoin', '1D', [candle(1)]);
    expect(await mod.getCached('bitcoin', '1D')).toBeNull();
  });

  it('works when IndexedDB is unavailable', async () => {
    vi.stubGlobal('indexedDB', undefined);
    vi.resetModules();
    const mod = await import('./history-cache');
    expect(await mod.getCached('bitcoin', '1D')).toBeNull();
    await expect(mod.putCached('bitcoin', '1D', [candle(1)])).resolves.toBeUndefined();
  });
});
