// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { PAIR_SILENT_AFTER_MS } from './config';

export type PairSilenceInput = {
  // When the price feed last became 'open' (reset on every reconnect), or
  // null while it is not connected.
  feedOpenSince: number | null;
  // When this asset last received a price, or null if never.
  lastUpdate: number | null;
  now: number;
  thresholdMs?: number;
};

// True when the feed has been continuously connected for the whole threshold
// and this asset still got no price in that time — a sign that its exchange
// pair is dead (delisted or renamed), not that the network is down.
export const isPairSilent = ({
  feedOpenSince,
  lastUpdate,
  now,
  thresholdMs = PAIR_SILENT_AFTER_MS,
}: PairSilenceInput): boolean => {
  if (feedOpenSince === null) return false;
  if (now - feedOpenSince < thresholdMs) return false;
  if (lastUpdate === null) return true;
  return now - lastUpdate >= thresholdMs;
};
