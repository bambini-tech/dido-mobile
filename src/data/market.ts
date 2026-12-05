/* CoinGecko on-chain reads that are the app's own (not part of the mirrored
 * analysis pipeline): the trending feed and batched pool prices for the
 * watchlist. Same JSON as GeckoTerminal; the host is market(). */
import { GT } from '../engine';
import { GT_CHAIN, market } from './config';
import { getJson } from './http';
import type { Pair } from './pipeline';

const INCLUDE = 'include=base_token,quote_token,dex';

/** Trending pools on one chain, deepest-traded first, one pool per token. */
export async function trendingPools(chain: string): Promise<Pair[]> {
  const net = GT_CHAIN[chain];
  if (!net) return [];
  const pairs: Pair[] = GT.gtPairsFromPayload(await getJson(`${market()}/networks/${net}/trending_pools?${INCLUDE}&page=1`), chain, net);
  const seen = new Set<string>();
  return pairs
    .sort((a, b) => ((b.volume || {}).h24 || 0) - ((a.volume || {}).h24 || 0))
    .filter(p => {
      const k = ((p.baseToken || {}).address || '').toLowerCase();
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 12);
}

/** Current pool reads for many pools on one chain: one request per 30 pools. */
export async function poolsMulti(chain: string, pools: string[]): Promise<Pair[]> {
  const net = GT_CHAIN[chain];
  if (!net || !pools.length) return [];
  const out: Pair[] = [];
  for (let i = 0; i < pools.length; i += 30) {
    const batch = pools.slice(i, i + 30).map(encodeURIComponent).join(',');
    out.push(...GT.gtPairsFromPayload(await getJson(`${market()}/networks/${net}/pools/multi/${batch}?${INCLUDE}`), chain, net));
  }
  return out;
}
