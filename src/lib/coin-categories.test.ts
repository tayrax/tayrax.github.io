// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { describe, it, expect } from 'vitest';
import { SUPPORTED_ASSETS } from './config';
import { ASSET_CATEGORY, CATEGORIES, CATEGORY_LABEL, assetsInCategory, isStablecoin } from './coin-categories';

describe('ASSET_CATEGORY', () => {
  it('assigns a known category to every supported asset', () => {
    for (const asset of SUPPORTED_ASSETS) {
      expect(CATEGORIES).toContain(ASSET_CATEGORY[asset]);
    }
  });

  it('has no entries for unsupported assets', () => {
    const supported: readonly string[] = SUPPORTED_ASSETS;
    for (const id of Object.keys(ASSET_CATEGORY)) expect(supported).toContain(id);
  });

  it('leaves no category empty', () => {
    for (const c of CATEGORIES) {
      expect(assetsInCategory(c, SUPPORTED_ASSETS).length).toBeGreaterThan(0);
    }
  });

  it('has a label for every category', () => {
    for (const c of CATEGORIES) expect(CATEGORY_LABEL[c]).toBeTruthy();
  });
});

describe('assetsInCategory', () => {
  it('returns only candidates in the category, keeping their order', () => {
    expect(assetsInCategory('meme', ['ethereum', 'shiba-inu', 'solana', 'dogecoin'])).toEqual([
      'shiba-inu',
      'dogecoin',
    ]);
  });

  it('returns an empty list when no candidate matches', () => {
    expect(assetsInCategory('gaming', ['bitcoin', 'ethereum'])).toEqual([]);
  });
});

describe('isStablecoin', () => {
  it('is true only for stablecoin-category assets', () => {
    expect(isStablecoin('usd-coin')).toBe(true);
    expect(isStablecoin('bitcoin')).toBe(false);
    expect(isStablecoin('not-a-coin')).toBe(false);
  });
});
