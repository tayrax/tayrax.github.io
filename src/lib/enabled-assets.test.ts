// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { describe, it, expect } from 'vitest';
import { findUnsupportedAssets } from './enabled-assets';

describe('findUnsupportedAssets', () => {
  it('returns ids that are not in SUPPORTED_ASSETS', () => {
    expect(findUnsupportedAssets(['bitcoin', 'maker', 'ethereum', 'mantle'])).toEqual(
      new Set(['maker', 'mantle']),
    );
  });

  it('deduplicates repeated ids', () => {
    expect(findUnsupportedAssets(['toncoin', 'toncoin'])).toEqual(new Set(['toncoin']));
  });

  it('returns an empty set when every id is supported or the input is empty', () => {
    expect(findUnsupportedAssets(['bitcoin', 'polygon', 'fantom', 'eos']).size).toBe(0);
    expect(findUnsupportedAssets([]).size).toBe(0);
  });
});
