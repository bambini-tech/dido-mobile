/* CoinGecko's wallet data, the app's first read of a wallet (decided
 * 2026-12-09 by the owner: CoinGecko's Analyst plan is the app's data
 * backbone, and its on-chain wallet endpoints are part of it).
 *
 * Read through DiDo's backend (dido-backend 0.43.0, /v1/market/wallets/...),
 * which holds the key, shares one answer per URL between phones and keeps the
 * plan's budget. Never keyless: GeckoTerminal has no wallet data, so with the
 * relay off this answers null and the bot's scan is the whole read, as before.
 *
 * What it adds to a wallet, beside the bot's scan (state/book.ts merges the
 * two, and nothing the bot shows is dropped):
 *   - holdings with their value and 24 h change, in one call per VM, so the
 *     card fills in seconds;
 *   - PnL per token, realized and unrealized, with the average buy price;
 *   - a wallet's own trades in one token (the holder map's wallet sheet).
 * The bot still reads every wallet: Mantle, Quai and Elysium (CoinGecko does
 * not cover them), tokens sent unasked, NFTs, names and logos come from it. */
import { APP_HEADER, relay, walletsOn } from './config';

/** The app's chains CoinGecko's wallet endpoints cover, with their network ids. */
export const CG_WALLET_NET: Record<string, string> = {
  solana: 'solana', ethereum: 'eth', base: 'base', arbitrum: 'arbitrum', robinhood: 'robinhood', arc: 'arc',
};
const NET_CHAIN: Record<string, string> = Object.fromEntries(Object.entries(CG_WALLET_NET).map(([c, n]) => [n, c]));
const EVM_NETS = Object.entries(CG_WALLET_NET).filter(([c]) => c !== 'solana').map(([, n]) => n);
export const cgCovers = (chain: string | null | undefined) => !!chain && Object.prototype.hasOwnProperty.call(CG_WALLET_NET, chain.toLowerCase());

/** One key per token on a chain (Solana's case kept apart only by its spelling, which is enough). */
export const tokKey = (chain: string, address: string) => `${chain.toLowerCase()}:${address.toLowerCase()}`;

export type CgRow = {
  chain: string; address: string; native: boolean; symbol: string; name: string;
  usd: number; amount: number | null; px: number | null; ch24: number | null; reserve: number | null;
};
export type CgPnl = {
  realized: number | null; unrealized: number | null; avgBuy: number | null; avgSell: number | null;
  buys: number; sells: number; buyUsd: number | null; sellUsd: number | null;
};
export type CgWallet = {
  at: number;
  rows: CgRow[];
  /** per token, by tokKey */
  pnl: Record<string, CgPnl>;
  realized: number | null; unrealized: number | null;
  /** the app chains this read covers (its VMs answered) */
  chains: string[];
  /** a part did not answer (one VM's holdings or PnL) */
  partial: boolean;
};
export type CgTrade = { at: number; side: 'buy' | 'sell'; amount: number | null; usd: number | null; px: number | null; tx: string };

const num = (v: any): number | null => { const n = typeof v === 'number' ? v : typeof v === 'string' && v !== '' ? Number(v) : NaN; return isFinite(n) ? n : null; };
const str = (v: any, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
const PAGES = 5;      // up to 500 holdings worth a dollar or more per VM
const TIMEOUT = 20000;

async function get(path: string): Promise<any> {
  const base = relay();
  if (!base) throw new Error('no relay');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    const res = await fetch(`${base}/${path}`, { signal: ctrl.signal, headers: { Accept: 'application/json', ...APP_HEADER } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally { clearTimeout(t); }
}

async function balances(addr: string, nets: string[]): Promise<CgRow[]> {
  const out: CgRow[] = [];
  for (let page = 1; page <= PAGES; page++) {
    const j = await get(`wallets/${encodeURIComponent(addr)}/balances?networks=${nets.join(',')}&value_usd_min=1&per_page=100&page=${page}`);
    const a = j && j.data && j.data.attributes;
    const list: any[] = a && Array.isArray(a.balances) ? a.balances : [];
    for (const b of list) {
      const chain = NET_CHAIN[String(b && b.network)];
      if (!chain) continue;
      const native = b.token_type === 'native';
      const decimals = num(b.decimals);
      const amount = num(b.balance) ?? (num(b.balance_raw) != null && decimals != null ? num(b.balance_raw)! / 10 ** decimals : null);
      const usd = num(b.value_usd);
      if (usd == null || usd < 1) continue;
      out.push({ chain, address: native ? '' : str(b.address, 64), native, symbol: str(b.symbol, 24) || '?', name: str(b.name, 60),
        usd, amount, px: num(b.price_usd), ch24: num(b.h24_price_change_percentage), reserve: num(b.total_reserve_in_usd) });
    }
    const total = a ? num(a.total_holdings) : null;
    if (list.length < 100 || total == null || page * 100 >= total) break;
  }
  return out;
}

async function pnl(addr: string, nets: string[]) {
  const j = await get(`wallets/${encodeURIComponent(addr)}/pnl?networks=${nets.join(',')}&per_page=300`);
  const a = j && j.data && j.data.attributes;
  const by: Record<string, CgPnl> = {};
  for (const t of a && Array.isArray(a.token_stats) ? a.token_stats : []) {
    const chain = NET_CHAIN[String(t && t.network)];
    if (!chain || typeof t.address !== 'string') continue;
    by[tokKey(chain, t.address)] = {
      realized: num(t.realized_pnl_usd), unrealized: num(t.unrealized_pnl_usd),
      avgBuy: num(t.average_buy_price_usd), avgSell: num(t.average_sell_price_usd),
      buys: num(t.total_buy_count) || 0, sells: num(t.total_sell_count) || 0,
      buyUsd: num(t.total_buy_usd), sellUsd: num(t.total_sell_usd),
    };
  }
  return { by, realized: a ? num(a.total_realized_pnl_usd) : null, unrealized: a ? num(a.total_unrealized_pnl_usd) : null };
}

/** A wallet's holdings and PnL from CoinGecko, one VM per address given (an
 *  EVM address on every EVM chain it covers, a Solana one on Solana). Null
 *  when CoinGecko is not on for wallets or no holdings answered. */
export async function cgWallet(w: { evm?: string | null; sol?: string | null }): Promise<CgWallet | null> {
  if (!walletsOn() || (!w.evm && !w.sol)) return null;
  const vms: { addr: string; nets: string[] }[] = [];
  if (w.evm) vms.push({ addr: w.evm, nets: EVM_NETS });
  if (w.sol) vms.push({ addr: w.sol, nets: ['solana'] });
  const parts = await Promise.all(vms.map(async (v) => {
    const [b, p] = await Promise.allSettled([balances(v.addr, v.nets), pnl(v.addr, v.nets)]);
    return { v, b: b.status === 'fulfilled' ? b.value : null, p: p.status === 'fulfilled' ? p.value : null };
  }));
  const ok = parts.filter(x => x.b);
  if (!ok.length) return null;
  const out: CgWallet = { at: Date.now(), rows: [], pnl: {}, realized: null, unrealized: null, chains: [], partial: ok.length < parts.length || parts.some(x => !x.p) };
  for (const x of parts) {
    if (x.b) { out.rows.push(...x.b); out.chains.push(...x.v.nets.map(n => NET_CHAIN[n]!)); }
    if (x.p) {
      Object.assign(out.pnl, x.p.by);
      if (x.p.realized != null) out.realized = (out.realized || 0) + x.p.realized;
      if (x.p.unrealized != null) out.unrealized = (out.unrealized || 0) + x.p.unrealized;
    }
  }
  out.rows.sort((a, b) => b.usd - a.usd);
  return out;
}

/** A wallet's latest trades in one token on one chain (newest first), or null. */
export async function cgTrades(chain: string, wallet: string, token: string): Promise<CgTrade[] | null> {
  const net = CG_WALLET_NET[(chain || '').toLowerCase()];
  if (!walletsOn() || !net || !wallet || !token) return null;
  try {
    const j = await get(`networks/${net}/wallets/${encodeURIComponent(wallet)}/trades?token=${encodeURIComponent(token)}&per_page=25`);
    const t = token.toLowerCase();
    return (Array.isArray(j && j.data) ? j.data : []).map((d: any) => {
      const a = (d && d.attributes) || {};
      const buy = a.kind === 'buy' || (a.kind !== 'sell' && String(a.to_token_address || '').toLowerCase() === t);
      return {
        at: Date.parse(a.block_timestamp) || 0, side: buy ? 'buy' : 'sell',
        amount: num(buy ? a.to_token_amount : a.from_token_amount), usd: num(a.volume_in_usd),
        px: num(buy ? a.price_to_in_usd : a.price_from_in_usd), tx: str(a.tx_hash, 100),
      } as CgTrade;
    }).filter((x: CgTrade) => x.at > 0).sort((x: CgTrade, y: CgTrade) => y.at - x.at);
  } catch { return null; }
}
