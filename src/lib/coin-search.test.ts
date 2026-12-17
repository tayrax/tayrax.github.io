// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { describe, it, expect } from 'vitest';
import { searchAssets, toTicker } from './coin-search';
import { SUPPORTED_ASSETS } from './config';

describe('toTicker', () => {
  it('strips the USDT quote from the Binance symbol', () => {
    expect(toTicker('bitcoin')).toBe('BTC');
    expect(toTicker('binance-coin')).toBe('BNB');
    expect(toTicker('render-token')).toBe('RENDER');
  });

  it('follows remapped pairs', () => {
    expect(toTicker('polygon')).toBe('POL');
    expect(toTicker('fantom')).toBe('S');
    expect(toTicker('eos')).toBe('A');
  });

  it('returns null for an asset without a Binance pair', () => {
    expect(toTicker('not-a-coin')).toBeNull();
  });

  it('has a ticker for every supported asset', () => {
    for (const a of SUPPORTED_ASSETS) expect(toTicker(a)).not.toBeNull();
  });
});

describe('searchAssets', () => {
  const all = SUPPORTED_ASSETS;

  it('returns nothing for an empty or blank query', () => {
    expect(searchAssets('', all)).toEqual([]);
    expect(searchAssets('   ', all)).toEqual([]);
  });

  it.each([
    ['BNB', 'binance-coin'],
    ['dot', 'polkadot'],
    ['AVAX', 'avalanche'],
    ['link', 'chainlink'],
    ['tia', 'celestia'],
    ['pol', 'polygon'],
  ])('finds a coin by its ticker: %s → %s', (q, asset) => {
    expect(searchAssets(q, all)[0]).toBe(asset);
  });

  it('still finds coins by their id', () => {
    expect(searchAssets('solana', all)[0]).toBe('solana');
    expect(searchAssets('coin', all)).toContain('binance-coin');
  });

  it('is case-insensitive and ignores surrounding spaces', () => {
    expect(searchAssets('  bNb ', all)[0]).toBe('binance-coin');
  });

  it('ranks exact matches before prefix matches before substring matches', () => {
    // 'eth': ticker ETH exactly → ethereum first, then 'ethereum-classic' (id prefix).
    const eth = searchAssets('eth', all);
    expect(eth[0]).toBe('ethereum');
    expect(eth).toContain('ethereum-classic');
    expect(eth.indexOf('ethereum')).toBeLessThan(eth.indexOf('ethereum-classic'));
  });

  it('puts an exact ticker match first even when other coins start with the same letters', () => {
    // 'S' is Sonic's (fantom) ticker; 'solana', 'sui', 'stellar'… start with s.
    expect(searchAssets('s', all)[0]).toBe('fantom');
  });

  it('keeps the candidates\' order within the same rank', () => {
    // All four are rank-1 matches for 'a' (cardano via its ticker ADA).
    expect(searchAssets('a', ['cardano', 'aave', 'aptos', 'arbitrum'] as const))
      .toEqual(['cardano', 'aave', 'aptos', 'arbitrum']);
    expect(searchAssets('a', ['arbitrum', 'aptos', 'aave', 'cardano'] as const))
      .toEqual(['arbitrum', 'aptos', 'aave', 'cardano']);
  });

  it('ranks a substring-only match after prefix matches', () => {
    // 'ar': arbitrum is an id/ticker prefix; cardano only contains 'ar'.
    expect(searchAssets('ar', ['cardano', 'arbitrum'] as const)).toEqual(['arbitrum', 'cardano']);
  });

  it('only searches the given candidates', () => {
    expect(searchAssets('btc', ['ethereum', 'solana'] as const)).toEqual([]);
  });

  it('does not match a ticker by substring (avoids noise like "a" matching every *A ticker)', () => {
    // 'ada' is Cardano's ticker; 'da' is inside 'ADA' but not a prefix of it
    // or of the id 'cardano'... except 'cardano' contains 'da' → rank 2.
    expect(searchAssets('da', ['cardano'] as const)).toEqual(['cardano']);
    // 'NB' is inside 'BNB' but not a prefix, and not in the id.
    expect(searchAssets('nb', ['binance-coin'] as const)).toEqual([]);
  });
});
