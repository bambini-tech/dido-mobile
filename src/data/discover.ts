/* Discovery from CoinGecko's on-chain data (decided 2026-12-09): the home's
 * Discover lists, read across every chain the app offers at once, beside the
 * bot's board (which stays: its picks are DigitalDon's own).
 *
 *  - trending: the pools trending across networks right now (keyless too);
 *  - gainers:  the day's biggest movers that hold real liquidity and trade,
 *              a day old at least, honeypots and low trust scores left out;
 *  - new:      pools of the last three days with the most volume, the same
 *              checks, majors and stables left out (a new WETH pool is not
 *              a new token);
 *  - searched: what people search for on CoinGecko right now.
 *
 * Gainers, new and searched need the Analyst plan (the relay); without it the
 * home shows trending only. One read per list per 90 s in the app; the relay
 * caches each URL for every phone besides. */
import { GT } from '../engine';
import { CHAIN_ROW, GT_CHAIN, chainOn, market, marketIsCoinGecko } from './config';
import { getJson } from './http';
import { poolsMulti } from './market';
import type { Pair } from './pipeline';

export type DiscoverKind = 'trending' | 'gainers' | 'new' | 'searched';
export const DISCOVER_TABS: { kind: DiscoverKind; label: string; relayOnly: boolean }[] = [
  { kind: 'trending', label: 'Trending', relayOnly: false },
  { kind: 'gainers', label: 'Gainers', relayOnly: true },
  { kind: 'new', label: 'New', relayOnly: true },
  { kind: 'searched', label: 'Searched', relayOnly: true },
];
export const discoverTabs = () => DISCOVER_TABS.filter(t => !t.relayOnly || marketIsCoinGecko());

const NETS = () => [...new Set(CHAIN_ROW.filter(c => chainOn(c)).map(c => GT_CHAIN[c]).filter(Boolean))];
const NET_CHAIN: Record<string, string> = {};
for (const [chain, net] of Object.entries(GT_CHAIN)) if (chain !== 'eth' && !NET_CHAIN[net]) NET_CHAIN[net] = chain;

/* a new pool of these is not a new token */
const MAJOR = /^(?:w?eth|weth\.e|[rc]?eth|w?steth|cbeth|ezeth|weeth|w?btc|cbbtc|tbtc|w?sol|jitosol|msol|usd[a-z0-9.]*|[a-z]*usd[a-z0-9]?|dai|frax|pyusd|eurc|crv|aero|uni|link|arb|mnt|wmnt)$/i;

const INCLUDE = 'include=base_token,quote_token,dex';
const PATH: Record<DiscoverKind, () => string> = {
  trending: () => `networks/trending_pools?${INCLUDE}&duration=6h&page=1`,
  gainers: () => `pools/megafilter?networks=${NETS().join(',')}&sort=h24_price_change_percentage_desc&reserve_in_usd_min=50000&h24_volume_usd_min=100000&tx_count_24h_min=300&pool_created_hour_min=24&checks=no_honeypot,good_gt_score&${INCLUDE}&page=1`,
  new: () => `pools/megafilter?networks=${NETS().join(',')}&sort=h24_volume_usd_desc&pool_created_hour_max=72&reserve_in_usd_min=20000&tx_count_24h_min=300&checks=no_honeypot,good_gt_score&${INCLUDE}&page=1`,
  searched: () => `pools/trending_search?${INCLUDE}`,
};

/** The pools of a list payload across networks: one pool per token, on the app's chains only. */
export function discoverPairs(payload: any, kind: DiscoverKind): Pair[] {
  const included: Record<string, any> = {};
  for (const i of (payload && payload.included) || []) if (i && typeof i === 'object' && i.id) included[i.id] = i;
  const out: Pair[] = [];
  const seen = new Set<string>();
  for (const pool of (payload && Array.isArray(payload.data) ? payload.data : [])) {
    const net = String((((pool && pool.relationships) || {}).network || {}).data?.id || String((pool && pool.id) || '').split('_')[0] || '');
    const chain = NET_CHAIN[net];
    if (!chain || !chainOn(chain) || !CHAIN_ROW.includes(chain)) continue;
    const p: Pair | null = GT.gtPairFromPool(pool, included, chain, net);
    if (!p || !p.baseToken || !p.baseToken.address) continue;
    if (kind === 'new' && MAJOR.test(String(p.baseToken.symbol || ''))) continue;
    const k = `${chain}:${String(p.baseToken.address).toLowerCase()}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(p);
  }
  return out.slice(0, 12);
}

/* Trending search answers pools without their price or change: one batched
   pool read per chain fills them in (a list of ten is one or two reads). */
async function priced(rows: Pair[]): Promise<Pair[]> {
  const byChain = new Map<string, string[]>();
  for (const p of rows) byChain.set(p.chainId, [...(byChain.get(p.chainId) || []), p.pairAddress]);
  const full = new Map<string, Pair>();
  await Promise.all([...byChain].map(async ([chain, pools]) => {
    try { for (const p of await poolsMulti(chain, pools)) full.set(`${chain}:${String(p.pairAddress).toLowerCase()}`, p); } catch { /* keep the list as it came */ }
  }));
  return rows.map(p => full.get(`${p.chainId}:${String(p.pairAddress).toLowerCase()}`) || p);
}

const TTL = 90000;
const memo = new Map<string, { at: number; rows: Pair[] }>();

/** One Discover list, from memory when it is younger than 90 s. */
export async function readDiscover(kind: DiscoverKind, fresh = false): Promise<Pair[]> {
  const url = `${market()}/${PATH[kind]()}`;
  const hit = memo.get(url);
  if (!fresh && hit && Date.now() - hit.at < TTL) return hit.rows;
  let rows = discoverPairs(await getJson(url), kind);
  if (kind === 'searched') rows = await priced(rows);
  memo.set(url, { at: Date.now(), rows });
  if (memo.size > 16) memo.delete(memo.keys().next().value as string);
  return rows;
}
