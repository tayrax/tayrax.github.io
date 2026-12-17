// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

// Diagnostic check for dead Binance pairs. Run on demand from the System view.
//
// Phase 1 (stream): open one combined miniTicker stream for every mapped asset
// and record which symbols tick within SYMBOL_CHECK_WINDOW_MS.
// Phase 2 (verify): for each silent symbol, ask REST exchangeInfo whether the
// pair exists and is trading, to tell a dead pair from a merely quiet one.

import { toBinanceSymbol } from './symbols';

export const SYMBOL_CHECK_WINDOW_MS = 15_000;

const STREAM_BASE = 'wss://stream.binance.com:9443/stream?streams=';
const EXCHANGE_INFO_URL = 'https://api.binance.com/api/v3/exchangeInfo?symbol=';

// Binance error code for "Invalid symbol".
const BINANCE_INVALID_SYMBOL = -1121;

export type SymbolStatus =
  | 'live'      // ticked during the stream window
  | 'quiet'     // no ticks, but REST says the pair is listed and TRADING
  | 'halted'    // listed but not TRADING (BREAK, HALT, …): delisted or suspended
  | 'unknown'   // Binance does not know this symbol
  | 'unmapped'  // no entry in BINANCE_SYMBOL
  | 'error';    // could not determine (network or unexpected response)

export type SymbolCheckResult = {
  asset: string;
  symbol: string | null;
  status: SymbolStatus;
  detail: string;
};

export type SymbolCheckProgress = {
  phase: 'streaming' | 'verifying';
  seen: number;
  total: number;
};

export type SocketHandlers = {
  onOpen: () => void;
  onMessage: (data: string) => void;
  onClose: () => void;
};

export type OpenSocket = (url: string, handlers: SocketHandlers) => { close: () => void };

export type FetchJson = (url: string, signal?: AbortSignal) => Promise<{ status: number; body: unknown }>;

export type SymbolCheckOptions = {
  assets: readonly string[];
  windowMs?: number;
  openSocket?: OpenSocket;
  fetchJson?: FetchJson;
  onProgress?: (p: SymbolCheckProgress) => void;
  signal?: AbortSignal;
};

export const openBrowserSocket: OpenSocket = (url, h) => {
  const ws = new WebSocket(url);
  ws.onopen = () => h.onOpen();
  ws.onmessage = (ev: MessageEvent) => {
    if (typeof ev.data === 'string') h.onMessage(ev.data);
  };
  ws.onclose = () => h.onClose();
  return {
    close: () => {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onclose = null;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close(1000, 'diagnostic complete');
      }
    },
  };
};

export const browserFetchJson: FetchJson = async (url, signal) => {
  const res = await fetch(url, { signal });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
};

export const buildMiniTickerUrl = (symbols: readonly string[]): string =>
  STREAM_BASE + symbols.map((s) => `${s.toLowerCase()}@miniTicker`).join('/');

// Extracts the upper-case symbol from a combined-stream miniTicker message.
export const parseTickerSymbol = (raw: string): string | null => {
  let msg: unknown;
  try {
    msg = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof msg !== 'object' || msg === null) return null;
  const data = (msg as { data?: unknown }).data;
  if (typeof data !== 'object' || data === null) return null;
  const s = (data as { s?: unknown }).s;
  return typeof s === 'string' ? s.toUpperCase() : null;
};

// Classifies a REST exchangeInfo response for a single symbol.
export const classifyExchangeInfo = (
  status: number,
  body: unknown,
): { status: SymbolStatus; detail: string } => {
  if (status === 400 && typeof body === 'object' && body !== null) {
    const code = (body as { code?: unknown }).code;
    if (code === BINANCE_INVALID_SYMBOL) {
      return { status: 'unknown', detail: 'not listed on Binance' };
    }
  }
  if (status === 200 && typeof body === 'object' && body !== null) {
    const symbols = (body as { symbols?: unknown }).symbols;
    if (Array.isArray(symbols) && symbols.length > 0) {
      const first: unknown = symbols[0];
      const st = typeof first === 'object' && first !== null
        ? (first as { status?: unknown }).status
        : undefined;
      if (st === 'TRADING') {
        return { status: 'quiet', detail: 'listed and trading, but no ticks in the test window' };
      }
      if (typeof st === 'string') {
        return { status: 'halted', detail: `listed but not trading (${st})` };
      }
    }
  }
  return { status: 'error', detail: `unexpected response (HTTP ${status})` };
};

type StreamOutcome = { opened: boolean; seen: Set<string> };

const streamPhase = (
  symbols: readonly string[],
  windowMs: number,
  openSocket: OpenSocket,
  onSeen: (count: number) => void,
  signal: AbortSignal | undefined,
): Promise<StreamOutcome> =>
  new Promise((resolve) => {
    const wanted = new Set(symbols);
    const seen = new Set<string>();
    let opened = false;
    let done = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let socket: { close: () => void } | null = null;

    const finish = (): void => {
      if (done) return;
      done = true;
      if (timer !== null) clearTimeout(timer);
      signal?.removeEventListener('abort', finish);
      socket?.close();
      resolve({ opened, seen });
    };

    socket = openSocket(buildMiniTickerUrl(symbols), {
      onOpen: () => {
        opened = true;
      },
      onMessage: (raw) => {
        const s = parseTickerSymbol(raw);
        if (s === null || !wanted.has(s) || seen.has(s)) return;
        seen.add(s);
        onSeen(seen.size);
        if (seen.size === wanted.size) finish();
      },
      onClose: finish,
    });

    if (done) {
      // Closed synchronously during open: make sure the socket is released.
      socket.close();
      return;
    }
    if (signal?.aborted) {
      finish();
      return;
    }
    timer = setTimeout(finish, windowMs);
    signal?.addEventListener('abort', finish);
  });

export const checkBinanceSymbols = async (opts: SymbolCheckOptions): Promise<SymbolCheckResult[]> => {
  const {
    assets,
    windowMs = SYMBOL_CHECK_WINDOW_MS,
    openSocket = openBrowserSocket,
    fetchJson = browserFetchJson,
    onProgress,
    signal,
  } = opts;

  const results = new Map<string, SymbolCheckResult>();
  const mapped: { asset: string; symbol: string }[] = [];
  for (const asset of assets) {
    const symbol = toBinanceSymbol(asset);
    if (symbol === null) {
      results.set(asset, { asset, symbol: null, status: 'unmapped', detail: 'no Binance symbol mapped' });
    } else {
      mapped.push({ asset, symbol });
    }
  }

  const symbols = [...new Set(mapped.map((m) => m.symbol))];
  const total = symbols.length;

  if (total > 0) {
    onProgress?.({ phase: 'streaming', seen: 0, total });
    const { opened, seen } = await streamPhase(
      symbols,
      windowMs,
      openSocket,
      (count) => onProgress?.({ phase: 'streaming', seen: count, total }),
      signal,
    );

    if (!opened) {
      // Connection problem, not a symbol problem: don't blame individual pairs.
      for (const { asset, symbol } of mapped) {
        results.set(asset, { asset, symbol, status: 'error', detail: 'stream connection failed' });
      }
    } else {
      const silent = symbols.filter((s) => !seen.has(s));
      const verdicts = new Map<string, { status: SymbolStatus; detail: string }>();
      if (silent.length > 0) onProgress?.({ phase: 'verifying', seen: seen.size, total });
      // Sequential on purpose: exchangeInfo has a high request weight.
      for (const s of silent) {
        if (signal?.aborted) break;
        try {
          const { status, body } = await fetchJson(EXCHANGE_INFO_URL + s, signal);
          verdicts.set(s, classifyExchangeInfo(status, body));
        } catch {
          verdicts.set(s, { status: 'error', detail: 'REST check failed (network error)' });
        }
      }
      for (const { asset, symbol } of mapped) {
        if (seen.has(symbol)) {
          results.set(asset, { asset, symbol, status: 'live', detail: 'receiving data' });
        } else {
          const v = verdicts.get(symbol) ?? { status: 'error' as const, detail: 'check cancelled' };
          results.set(asset, { asset, symbol, ...v });
        }
      }
    }
  }

  // Preserve the input order.
  return assets.flatMap((a) => {
    const r = results.get(a);
    return r ? [r] : [];
  });
};
