/* Pools a screen already holds (a search result, a trending row), so the
 * token screen paints at once instead of resolving again. Bounded: size cap
 * and a one-minute expiry. */
import type { Pair } from '../data/pipeline';

const TTL_MS = 60000, MAX = 64;
const held = new Map<string, { t: number; pair: Pair }>();
const keyOf = (chain: string, address: string) => chain.toLowerCase() + ':' + address.toLowerCase();

export function holdPair(pair: Pair) {
  const chain = (pair.chainId || '').toLowerCase();
  const address = (pair.baseToken || {}).address || '';
  if (!chain || !address) return;
  if (held.size >= MAX) held.delete(held.keys().next().value as string);
  held.set(keyOf(chain, address), { t: Date.now(), pair });
}

export function heldPair(chain: string, address: string): Pair | null {
  const hit = held.get(keyOf(chain, address));
  return hit && Date.now() - hit.t < TTL_MS ? hit.pair : null;
}
