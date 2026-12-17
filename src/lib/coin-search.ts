// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { toBinanceSymbol } from './symbols';

const QUOTE = 'USDT';

// The coin's ticker as traded on Binance (e.g. 'binance-coin' → 'BNB'), or
// null when the asset has no Binance pair.
export const toTicker = (asset: string): string | null => {
  const symbol = toBinanceSymbol(asset);
  if (symbol === null) return null;
  return symbol.endsWith(QUOTE) ? symbol.slice(0, -QUOTE.length) : symbol;
};

// Filters `candidates` by a free-text query matching either the asset id or
// its ticker, case-insensitively. Results are ranked:
//   0 — exact ticker or exact id ('bnb', 'solana')
//   1 — ticker or id starts with the query ('bn', 'sol')
//   2 — id contains the query elsewhere ('coin' → 'binance-coin')
// Within a rank the candidates keep their original order.
export const searchAssets = <T extends string>(query: string, candidates: readonly T[]): T[] => {
  const q = query.trim().toLowerCase();
  if (q === '') return [];
  const ranked: { asset: T; rank: number; index: number }[] = [];
  candidates.forEach((asset, index) => {
    const id = asset.toLowerCase();
    const ticker = toTicker(asset)?.toLowerCase() ?? '';
    let rank: number;
    if (id === q || ticker === q) rank = 0;
    else if (id.startsWith(q) || (ticker !== '' && ticker.startsWith(q))) rank = 1;
    else if (id.includes(q)) rank = 2;
    else return;
    ranked.push({ asset, rank, index });
  });
  ranked.sort((a, b) => a.rank - b.rank || a.index - b.index);
  return ranked.map((r) => r.asset);
};
