/* The home's reads from DigitalDon's bot, the same documents DiDo's home
 * reads (dido/src/dido.js HOME): the entry board (`GET /api/board`, every
 * token the bot read this round, the picks lit) and what the groups called
 * most in 24 h (`GET /api/most-scanned`). Both are the bot's cached
 * documents: a phone reading them costs the bot no market request.
 *
 * And the watchlist's verdict rule, `signal`. KEEP IN SYNC with `signal` in
 * dido/src/dido.js WATCH (itself kept in sync with the Web Analyzer's WL
 * module): below 55 the score does not support a buy; inside the zone (or
 * within 2% under its floor) is a buy; above is a wait; further under means
 * the support the zone was drawn on broke. */
import { BOT_API, SUPPORTED } from './config';
import { getJsonOnce } from './http';

export type BoardRow = {
  chain: string; address: string; symbol?: string; name?: string; img?: string;
  liq?: number; liq_total?: number; quote?: string; mcap?: number; price_at_read?: number;
  score?: number; lane?: 'day' | 'weeks'; entry?: [number, number]; target?: number[]; upside_pct?: number;
  top10_pct?: number; top10_est?: boolean; support?: boolean; groups?: any;
  via?: string; heat?: number; chg_1h?: number; vol_x?: number;
  /** the plans the board read, [low, high, sell] per lane */
  plans?: { st?: number[]; lt?: number[] };
};
export type LetGo = { chain: string; address: string; symbol?: string; liq?: number; stage?: string; reason?: string; measured?: any };
export type Board = {
  read_at: number; next_at: number; counts: Record<string, number>;
  board: BoardRow[]; near: BoardRow[]; support: BoardRow[]; hot: BoardRow[]; let_go: LetGo[];
};
export type Called = { chain: string; address: string; symbol?: string; name?: string; groups?: number; last_at?: number; first_price_usd?: number };

const chainOf = (c: string) => (c === 'eth' ? 'ethereum' : String(c || '').toLowerCase());
const ok = (r: { chain: string; address: string }) => !!r && !!r.address && SUPPORTED.has(chainOf(r.chain));
const list = <T extends { chain: string; address: string }>(v: any): T[] =>
  (Array.isArray(v) ? v : []).filter(ok).map((r: T) => Object.assign({}, r, { chain: chainOf(r.chain) }));

export async function readBoard(): Promise<Board> {
  const j = await getJsonOnce(`${BOT_API}/api/board`, 8000);
  const d = j && j.ok === true && j.data;
  if (!d) throw new Error((j && j.error) || 'the board did not answer');
  return {
    read_at: d.read_at, next_at: d.next_at, counts: d.counts || {},
    board: list(d.board), near: list(d.near), support: list(d.support), hot: list(d.hot), let_go: list(d.let_go),
  };
}
export async function readCalled(): Promise<Called[]> {
  const j = await getJsonOnce(`${BOT_API}/api/most-scanned`, 8000);
  const d = j && j.ok === true && j.data;
  if (!d) throw new Error((j && j.error) || 'the groups board did not answer');
  return list<Called>(d.tokens);
}

/* ---- the verdict ---- */
export type Plan = { lo: number; hi: number; tp: number };
export type Last = { score: number; price: number | null; st: Plan | null; lt: Plan | null; native?: boolean };
export type Signal = { k: 'go' | 'wait' | 'under' | 'none'; word: string; why: string; profit?: number };
const pctAbs = (v: number) => `${Math.abs(v * 100).toFixed(Math.abs(v * 100) < 10 ? 1 : 0)}%`;
const pct = (v: number) => (v == null || !isFinite(v)) ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${pctAbs(v)}`;
export function signal(last: Last | null, px: number | null, h: 'st' | 'lt'): Signal {
  const L = last;
  if (!L) return { k: 'none', word: 'not read yet', why: 'open it to read it' };
  const p = L[h], price = px != null ? px : L.price;
  if (L.score < 55) return { k: 'none', word: 'not a buy', why: 'score under 55' };
  if (!p) return { k: 'none', word: 'no setup', why: L.native ? 'no plan for our own token' : `no ${h === 'st' ? 'short-term' : 'long-term'} plan` };
  if (!price) return { k: 'none', word: 'no price', why: 'price unavailable' };
  if (price >= p.tp) return { k: 'wait', word: 'past the sell level', why: '' };
  const profit = p.tp / price - 1;
  if (price > p.hi) return { k: 'wait', word: 'wait for a dip', why: `${pctAbs(price / p.hi - 1)} above zone`, profit };
  if (price < p.lo * 0.98) return { k: 'under', word: 'plan needs a reread', why: `${pctAbs(1 - price / p.lo)} under zone` };
  return { k: 'go', word: 'in the buy zone', why: `${pct(profit)} to sell level`, profit };
}
/** A board row read as a watchlist item (DiDo's boardSignal). */
export function boardSignal(r: BoardRow, px: number | null): Signal {
  const h = r.lane === 'day' ? 'st' : 'lt';
  if (!r.entry || !r.target) return { k: 'none', word: 'no setup', why: '' };
  const sig = signal({ score: r.support ? 55 : (r.score || 0), price: r.price_at_read || null, [h]: { lo: r.entry[0], hi: r.entry[1], tp: r.target[0] } } as any, px, h);
  if (!r.support) return sig;
  const weak = `score ${r.score} · weaker trend`;
  if (sig.k === 'go') return Object.assign({}, sig, { word: 'at support', why: weak });
  if (sig.k === 'wait' && sig.word === 'wait for a dip') return Object.assign({}, sig, { word: 'near support', why: `${sig.why} · score ${r.score}` });
  return sig;
}

/* ---- live prices for what the home shows: one DexScreener read per chain, 30 tokens at most ----
   Each quote keeps the 1 h change (where the field's map places a pick
   across) and the pool it was priced on (what a card reads its 24 h
   sparkline from, through the pipeline's candle reads). */
export type Quote = { px: number; chg: number | null; h1: number | null; img: string | null; pair: any };
export async function quotes(rows: { chain: string; address: string }[]): Promise<Map<string, Quote>> {
  const by = new Map<string, string[]>();
  for (const r of rows) { const a = by.get(r.chain) || []; if (a.length < 30 && !a.includes(r.address)) a.push(r.address); by.set(r.chain, a); }
  const out = new Map<string, Quote>();
  await Promise.all([...by].map(async ([chain, addrs]) => {
    try {
      const pairs = await getJsonOnce(`https://api.dexscreener.com/tokens/v1/${encodeURIComponent(chain)}/${addrs.map(encodeURIComponent).join(',')}`, 8000);
      // the deepest pool per token prices it
      const best = new Map<string, any>();
      for (const p of Array.isArray(pairs) ? pairs : []) {
        const a = String((p.baseToken || {}).address || '').toLowerCase();
        if (!a || !(+p.priceUsd > 0)) continue;
        const o = best.get(a);
        if (!o || ((p.liquidity || {}).usd || 0) > ((o.liquidity || {}).usd || 0)) best.set(a, p);
      }
      for (const [a, p] of best) {
        const pc = p.priceChange || {};
        out.set(`${chain}:${a}`, { px: +p.priceUsd, chg: pc.h24 ?? null, h1: Number.isFinite(+pc.h1) && pc.h1 != null ? +pc.h1 : null, img: (p.info || {}).imageUrl || null, pair: p });
      }
    } catch { /* the last prices stay */ }
  }));
  return out;
}
export const keyOf = (chain: string, address: string) => `${chainOf(chain)}:${String(address || '').toLowerCase()}`;
