// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, fireEvent } from '@testing-library/svelte';
import { get } from 'svelte/store';
import CoinSelector from './CoinSelector.svelte';
import { enabledAssets, toggleAsset } from '../lib/enabled-assets';
import { MANDATORY_ASSET } from '../lib/config';

// Reset enabled assets to default (bitcoin only) before each test
beforeEach(() => {
  const current = get(enabledAssets);
  for (const asset of current) {
    if (asset !== MANDATORY_ASSET) toggleAsset(asset);
  }
});

afterEach(() => {
  const current = get(enabledAssets);
  for (const asset of current) {
    if (asset !== MANDATORY_ASSET) toggleAsset(asset);
  }
});

// ---------------------------------------------------------------------------
// chips — enabled coins
// ---------------------------------------------------------------------------
describe('CoinSelector — chips', () => {
  it('always shows the mandatory asset chip', () => {
    const { getByText } = render(CoinSelector);
    expect(getByText(MANDATORY_ASSET, { exact: false })).toBeInTheDocument();
  });

  it('mandatory chip has no remove button', () => {
    const { container } = render(CoinSelector);
    const locked = container.querySelector('.chip.locked');
    expect(locked).toBeInTheDocument();
    expect(locked!.tagName).not.toBe('BUTTON');
  });

  it('shows a removable chip for each non-mandatory enabled coin', () => {
    toggleAsset('ethereum');
    const { getAllByRole } = render(CoinSelector);
    const chips = getAllByRole('button').filter((b) =>
      b.classList.contains('chip')
    );
    expect(chips).toHaveLength(1);
    expect(chips[0]).toHaveTextContent('ethereum');
  });

  it('clicking a removable chip disables that coin', () => {
    toggleAsset('ethereum');
    const { getByRole } = render(CoinSelector);
    const chip = getByRole('button', { name: /ethereum/i });
    fireEvent.click(chip);
    expect(get(enabledAssets)).not.toContain('ethereum');
  });
});

// Coin ids of the current suggestions (each button shows "<id> <TICKER>").
const suggestionIds = (container: HTMLElement): string[] =>
  Array.from(container.querySelectorAll('.suggestions li button')).map(
    (b) => (b.firstChild?.textContent ?? '').trim(),
  );

// ---------------------------------------------------------------------------
// search — suggestions
// ---------------------------------------------------------------------------
describe('CoinSelector — search', () => {
  it('shows no suggestions when the input is empty', () => {
    const { container } = render(CoinSelector);
    expect(container.querySelector('.suggestions')).not.toBeInTheDocument();
  });

  it('shows matching not-yet-enabled coins as the user types', async () => {
    const { container } = render(CoinSelector);
    const input = container.querySelector('input') as HTMLInputElement;
    await fireEvent.input(input, { target: { value: 'sol' } });
    const labels = suggestionIds(container);
    expect(labels.length).toBeGreaterThan(0);
    expect(labels).toContain('solana');
  });

  it('does not suggest the mandatory asset', async () => {
    const { container } = render(CoinSelector);
    const input = container.querySelector('input') as HTMLInputElement;
    await fireEvent.input(input, { target: { value: 'bit' } });
    const labels = suggestionIds(container);
    expect(labels).not.toContain(MANDATORY_ASSET);
  });

  it('does not suggest already-enabled coins', async () => {
    toggleAsset('ethereum');
    const { container } = render(CoinSelector);
    const input = container.querySelector('input') as HTMLInputElement;
    await fireEvent.input(input, { target: { value: 'eth' } });
    const labels = suggestionIds(container);
    expect(labels).not.toContain('ethereum');
  });

  it('clicking a suggestion enables the coin and clears the input', async () => {
    const { container } = render(CoinSelector);
    const input = container.querySelector('input') as HTMLInputElement;
    await fireEvent.input(input, { target: { value: 'sol' } });
    const btn = container.querySelector('.suggestions li button') as HTMLButtonElement;
    await fireEvent.click(btn);
    expect(get(enabledAssets)).toContain('solana');
    expect(input.value).toBe('');
  });

  it('pressing Enter enables the top suggestion and clears the input', async () => {
    const { container } = render(CoinSelector);
    const input = container.querySelector('input') as HTMLInputElement;
    await fireEvent.input(input, { target: { value: 'sol' } });
    await fireEvent.keyDown(input, { key: 'Enter' });
    expect(get(enabledAssets)).toContain('solana');
    expect(input.value).toBe('');
  });

  it('pressing Enter does nothing when there are no suggestions', async () => {
    const before = get(enabledAssets).length;
    const { container } = render(CoinSelector);
    const input = container.querySelector('input') as HTMLInputElement;
    await fireEvent.keyDown(input, { key: 'Enter' });
    expect(get(enabledAssets).length).toBe(before);
  });

  it('finds a coin by its ticker', async () => {
    const { container } = render(CoinSelector);
    const input = container.querySelector('input') as HTMLInputElement;
    await fireEvent.input(input, { target: { value: 'BNB' } });
    expect(suggestionIds(container)[0]).toBe('binance-coin');
  });

  it('shows the ticker next to each suggestion', async () => {
    const { container } = render(CoinSelector);
    const input = container.querySelector('input') as HTMLInputElement;
    await fireEvent.input(input, { target: { value: 'dot' } });
    const first = container.querySelector('.suggestions li button') as HTMLButtonElement;
    expect(first).toHaveTextContent('polkadot DOT');
    expect(first.querySelector('.ticker')).toHaveTextContent('DOT');
  });

  it('pressing Enter after typing a ticker enables that coin', async () => {
    const { container } = render(CoinSelector);
    const input = container.querySelector('input') as HTMLInputElement;
    await fireEvent.input(input, { target: { value: 'avax' } });
    await fireEvent.keyDown(input, { key: 'Enter' });
    expect(get(enabledAssets)).toContain('avalanche');
  });
});

// ---------------------------------------------------------------------------
// categories — browse
// ---------------------------------------------------------------------------
describe('CoinSelector — categories', () => {
  const categoryButton = (container: HTMLElement, label: string): HTMLButtonElement => {
    const btn = Array.from(container.querySelectorAll<HTMLButtonElement>('.categories button')).find(
      (b) => b.textContent?.trim() === label,
    );
    if (!btn) throw new Error(`no category button "${label}"`);
    return btn;
  };

  it('lists the whole category when a chip is clicked with an empty query', async () => {
    const { container } = render(CoinSelector);
    await fireEvent.click(categoryButton(container, 'Meme'));
    expect(suggestionIds(container)).toEqual(['dogecoin', 'shiba-inu']);
    expect(categoryButton(container, 'Meme')).toHaveAttribute('aria-pressed', 'true');
  });

  it('clicking the active chip again turns the filter off', async () => {
    const { container } = render(CoinSelector);
    await fireEvent.click(categoryButton(container, 'Meme'));
    await fireEvent.click(categoryButton(container, 'Meme'));
    expect(container.querySelector('.suggestions')).not.toBeInTheDocument();
    expect(categoryButton(container, 'Meme')).toHaveAttribute('aria-pressed', 'false');
  });

  it('typing narrows the search to the selected category', async () => {
    const { container } = render(CoinSelector);
    const input = container.querySelector('input') as HTMLInputElement;
    await fireEvent.input(input, { target: { value: 'coin' } });
    expect(suggestionIds(container)).toContain('binance-coin');
    await fireEvent.click(categoryButton(container, 'Meme'));
    expect(suggestionIds(container)).toEqual(['dogecoin']);
  });

  it('does not list enabled coins under a category', async () => {
    toggleAsset('dogecoin');
    const { container } = render(CoinSelector);
    await fireEvent.click(categoryButton(container, 'Meme'));
    expect(suggestionIds(container)).toEqual(['shiba-inu']);
  });

  it('says so when every coin in the category is already enabled', async () => {
    toggleAsset('dogecoin');
    toggleAsset('shiba-inu');
    const { container, getByText } = render(CoinSelector);
    await fireEvent.click(categoryButton(container, 'Meme'));
    expect(container.querySelector('.suggestions')).not.toBeInTheDocument();
    expect(getByText(/All Meme coins are already enabled/)).toBeInTheDocument();
  });
});
