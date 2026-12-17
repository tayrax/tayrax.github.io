// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import type { AssetId } from './config';

// Browse categories for the CoinSelector. Hand-maintained (no market-data API):
// every coin in SUPPORTED_ASSETS has exactly one category, enforced by the
// Record<AssetId, …> type below.
export const CATEGORIES = ['layer1', 'layer2', 'defi', 'infra', 'gaming', 'meme', 'stablecoin'] as const;

export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABEL: Record<Category, string> = {
  layer1: 'Layer 1',
  layer2: 'Layer 2',
  defi: 'DeFi',
  infra: 'Infra / AI',
  gaming: 'Gaming',
  meme: 'Meme',
  stablecoin: 'Stablecoin',
};

export const ASSET_CATEGORY: Record<AssetId, Category> = {
  'bitcoin': 'layer1',
  'ethereum': 'layer1',
  'binance-coin': 'layer1',
  'solana': 'layer1',
  'xrp': 'layer1',
  'dogecoin': 'meme',
  'tron': 'layer1',
  'cardano': 'layer1',
  'avalanche': 'layer1',
  'shiba-inu': 'meme',
  'chainlink': 'infra',
  'polkadot': 'layer1',
  'bitcoin-cash': 'layer1',
  'litecoin': 'layer1',
  'near-protocol': 'layer1',
  'uniswap': 'defi',
  'stellar': 'layer1',
  'cosmos': 'layer1',
  'internet-computer': 'infra',
  'ethereum-classic': 'layer1',
  'filecoin': 'infra',
  'hedera-hashgraph': 'layer1',
  'aptos': 'layer1',
  'sui': 'layer1',
  'arbitrum': 'layer2',
  'vechain': 'layer1',
  'optimism': 'layer2',
  'injective': 'layer1',
  'polygon': 'layer2',
  'algorand': 'layer1',
  'theta': 'infra',
  'aave': 'defi',
  'the-graph': 'infra',
  'flow': 'layer1',
  'immutable-x': 'layer2',
  'decentraland': 'gaming',
  'lido-dao': 'defi',
  'sei-network': 'layer1',
  'celestia': 'infra',
  'stacks': 'layer2',
  'render-token': 'infra',
  'fetch-ai': 'infra',
  'fantom': 'layer1',
  'eos': 'layer1',
  'sandbox': 'gaming',
  'gala': 'gaming',
  'worldcoin': 'infra',
  'usd-coin': 'stablecoin',
};

// Stablecoins are tracked for de-peg monitoring only. Their price is nearly
// flat, so indicator-driven trade proposals on them would be noise.
export const isStablecoin = (asset: string): boolean =>
  (ASSET_CATEGORY as Record<string, Category | undefined>)[asset] === 'stablecoin';

// The candidates that belong to `category`, in their original order.
export const assetsInCategory = (category: Category, candidates: readonly AssetId[]): AssetId[] =>
  candidates.filter((asset) => ASSET_CATEGORY[asset] === category);
