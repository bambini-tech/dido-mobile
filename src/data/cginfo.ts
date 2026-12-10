/* CoinGecko's facts about one token (its on-chain token info), for what
 * DigitalDon's own reads leave open (decided 2026-12-10, from the app's UI
 * audit): the official logo when the pair carries none, the honeypot check
 * where the bot's security read has no answer (most EVM tokens), mint and
 * freeze authority on Solana, and CoinGecko's trust score. DigitalDon's own
 * answers always come first; CoinGecko's fill only a gap, and say so.
 *
 * Keyless too (GeckoTerminal answers the same path). One read per token per
 * session, at most 64 kept. */
import { GT_CHAIN, market } from './config';
import { getJson } from './http';

export type CgInfo = {
  image: string | null;
  /** true: a honeypot; false: sells go through; null: not known */
  honeypot: boolean | null;
  /** true: can still mint / freeze; false: renounced; null: not known (always null off Solana) */
  mint: boolean | null; freeze: boolean | null;
  score: number | null; verified: boolean; holders: number | null;
};

const yesNo = (v: any): boolean | null => (v === true || v === 'yes' ? true : v === false || v === 'no' ? false : null);
const num = (v: any) => { const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? +v : NaN; return Number.isFinite(n) ? n : null; };

/** The info payload as the app uses it (exported for the tests). */
export function cgInfoOf(j: any): CgInfo | null {
  const a = j && j.data && j.data.attributes;
  if (!a || typeof a !== 'object') return null;
  const img = typeof a.image_url === 'string' && /^https:\/\//.test(a.image_url) && !a.image_url.includes('missing') ? a.image_url : null;
  const score = num(a.gt_score);
  return {
    image: img,
    honeypot: yesNo(a.is_honeypot),
    mint: yesNo(a.mint_authority), freeze: yesNo(a.freeze_authority),
    score: score != null && score >= 0 && score <= 100 ? score : null,
    verified: a.gt_verified === true,
    holders: num(a.holders && a.holders.count),
  };
}

const memo = new Map<string, Promise<CgInfo | null>>();

export function cgTokenInfo(chain: string, address: string): Promise<CgInfo | null> {
  const net = GT_CHAIN[(chain || '').toLowerCase()];
  if (!net || !address) return Promise.resolve(null);
  const k = `${net}:${address.toLowerCase()}`;
  let p = memo.get(k);
  if (!p) {
    p = getJson(`${market()}/networks/${net}/tokens/${encodeURIComponent(address)}/info`).then(cgInfoOf, () => null);
    memo.set(k, p);
    p.then((v) => { if (!v) memo.delete(k); });   // a miss is asked again next time
    if (memo.size > 64) memo.delete(memo.keys().next().value as string);
  }
  return p;
}
