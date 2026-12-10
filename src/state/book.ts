/* The portfolio (DiDo's wallet card on the home, dido/src/dido.js `book`):
 * the wallets a person follows on this phone, at most one EVM address and
 * one Solana address, read together as one portfolio, and the last read of
 * them. The numbers are the bot's wallet scan, exactly as DiDo and the
 * analyzer read them: the portfolio, the cross-chain merge, the dust floor,
 * the spam filter and the cost basis are all worked out there, never here.
 *
 * Kept on the phone (AsyncStorage) before it is shown, so a restart shows
 * the last read at once and reads again. The Solana wallet connected with
 * the Seeker's wallet (Mobile Wallet Adapter) joins the book by itself, as
 * the connected wallet joins DiDo's card. Tokens sent to a wallet unasked
 * are hidden until trusted, per wallet, as DiDo's UNASKED does. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { BOT_API, chainOn } from '../data/config';
import { cgWallet, tokKey, type CgPnl, type CgWallet } from '../data/cgwallet';

export const EVM_RE = /^0x[0-9a-fA-F]{40}$/;
export const SOL_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export type Row = {
  chain: string; address: string; native: boolean; symbol: string; name: string;
  usd: number; amount: number | null; px: number | null; img: string | null;
  pl: number | null; plUsd: number | null; unasked: boolean; trusted: boolean;
  /** CoinGecko's: the 24 h price change and the PnL already taken on it (null: not read there) */
  ch24: number | null; realized: number | null;
};
export type Scan = {
  at: number; total: number; pnl: { usd: number; pct: number | null; basis: number; n: number; of: number } | null;
  pnlPending: boolean; chains: { chain: string; label: string; total: number }[]; rows: Row[];
  dust: number; dustUsd: number; nfts: number; failed: string[]; notes: string[]; name: string | null;
  /** PnL already taken (CoinGecko's), across the chains it read */
  realized: number | null;
  /** where the read came from: CoinGecko's wallet data, DigitalDon's own scan, or both */
  src: { cg: boolean; bot: boolean };
  /** CoinGecko's PnL per token (tokKey) */
  pnlBy: Record<string, CgPnl>;
};
type Book = { evm: string | null; sol: string | null; scan: Scan | null; raw: any; cg: CgWallet | null; busy: boolean; err: string };

const KEY = 'dido.book.v1', TRUST = 'dido.trusted.v1';
const MAX_TRUST = 100;
let book: Book = { evm: null, sol: null, scan: null, raw: null, cg: null, busy: false, err: '' };
let trusted = new Set<string>();
let loaded: Promise<void> | null = null;
let run = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());
const set = (p: Partial<Book>) => { book = { ...book, ...p }; emit(); };
const save = () => AsyncStorage.setItem(KEY, JSON.stringify({ evm: book.evm, sol: book.sol, raw: book.raw, cg: book.cg, at: book.scan ? book.scan.at : 0 })).catch(() => {});
const tkey = tokKey;
const okCg = (c: any): CgWallet | null => (c && typeof c === 'object' && Array.isArray(c.rows) && Array.isArray(c.chains) && c.pnl && typeof c.pnl === 'object' ? c : null);

export function loadBook() {
  if (!loaded) {
    loaded = (async () => {
      try {
        const [v, t] = await Promise.all([AsyncStorage.getItem(KEY), AsyncStorage.getItem(TRUST)]);
        const tl = t ? JSON.parse(t) : [];
        trusted = new Set(Array.isArray(tl) ? tl.filter((x: any) => typeof x === 'string').slice(-MAX_TRUST) : []);
        const b = v ? JSON.parse(v) : null;
        if (b && typeof b === 'object') {
          const evm = EVM_RE.test(b.evm || '') ? b.evm : null, sol = SOL_RE.test(b.sol || '') ? b.sol : null;
          const cg = okCg(b.cg);
          set({ evm, sol, raw: b.raw || null, cg, scan: merge(b.raw || null, cg, b.at || 0) });
        }
      } catch { /* a broken copy is read again from the wallet */ }
    })();
  }
  return loaded;
}

export const bookState = () => book;
export function useBook(): Book {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => book);
}

/** Follow a wallet: an EVM or a Solana address, beside the other kind. */
export async function addWallet(a: string) {
  await loadBook();
  const v = a.trim();
  if (EVM_RE.test(v)) { if (book.evm && book.evm.toLowerCase() === v.toLowerCase()) return true; set({ evm: v, scan: null, raw: null, cg: null, err: '' }); }
  else if (SOL_RE.test(v)) { if (book.sol === v) return true; set({ sol: v, scan: null, raw: null, cg: null, err: '' }); }
  else return false;
  save();
  readBook(true);
  return true;
}
/** The connected wallets join the book, both kinds at once (an EVM wallet
 *  and the Solana one beside it), with one read for the pair. A connected
 *  wallet takes its kind's place, as DiDo's connected wallet does on its card. */
export async function joinWallets(list: (string | null | undefined)[]) {
  await loadBook();
  const patch: Partial<Book> = {};
  for (const raw of list) {
    const v = (raw || '').trim();
    if (EVM_RE.test(v) && !(book.evm && book.evm.toLowerCase() === v.toLowerCase())) patch.evm = v;
    else if (SOL_RE.test(v) && book.sol !== v) patch.sol = v;
  }
  if (!('evm' in patch) && !('sol' in patch)) return;
  set({ ...patch, scan: null, raw: null, cg: null, err: '' });
  save();
  readBook(true);
}
export async function forget(kind: 'evm' | 'sol') {
  await loadBook();
  run++;
  set(kind === 'evm' ? { evm: null, scan: null, raw: null, cg: null, err: '', busy: false } : { sol: null, scan: null, raw: null, cg: null, err: '', busy: false });
  save();
  if (book.evm || book.sol) readBook(true);
}

export function setTrust(r: Row, on: boolean) {
  const k = tkey(r.chain, r.address);
  if (on) trusted.add(k); else trusted.delete(k);
  AsyncStorage.setItem(TRUST, JSON.stringify([...trusted].slice(-MAX_TRUST))).catch(() => {});
  if (book.raw || book.cg) set({ scan: merge(book.raw, book.cg, book.scan ? book.scan.at : Date.now()) });
}

const num = (v: any) => (typeof v === 'number' && isFinite(v) ? v : null);
const str = (v: any, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
const IMG_OK = /^(https:\/\/|data:image\/png;base64,)/;

/* A scan as the bot sent it -> what the screen draws: every chain's own list
   (so a chain's filter never shows thinner than it is), natives included,
   the bot's dust floor (under a dollar), unasked tokens flagged. */
/* The wallet's PnL without a chain the app leaves out: the bot's roll-up is
   the sum of each chain's own, so it is summed again from the chains shown. */
function rollup(d: any): any {
  const all = d.pnl && typeof d.pnl === 'object' && num(d.pnl.unrealized_usd) != null ? d.pnl : null;
  const chains: any[] = Array.isArray(d.chains) ? d.chains : [];
  if (!all || !chains.some((c: any) => c && !chainOn(c.chain))) return all;
  const kept = chains.filter((c: any) => c && chainOn(c.chain));
  const covered = kept.map((c: any) => c.pnl).filter((x: any) => x && typeof x === 'object' && num(x.unrealized_usd) != null && num(x.basis_usd) != null);
  if (!covered.length) return null;
  const basis = covered.reduce((t: number, x: any) => t + num(x.basis_usd)!, 0);
  const unrealized = covered.reduce((t: number, x: any) => t + num(x.unrealized_usd)!, 0);
  return {
    basis_usd: basis, unrealized_usd: unrealized, pct: basis > 0 ? unrealized / basis * 100 : null,
    positions: covered.reduce((t: number, x: any) => t + (num(x.positions) || 0), 0),
    positions_total: kept.reduce((t: number, c: any) => t + (Array.isArray(c.holdings) ? c.holdings.length : 0), 0),
  };
}

function trim(d: any, at: number): Scan {
  const rows: Row[] = [];
  const chains: Scan['chains'] = [];
  const coinLogo = new Map<string, string>((Array.isArray(d.holdings) ? d.holdings : []).filter((h: any) => h && h.native === true && typeof h.logo === 'string').map((h: any) => [h.chain, h.logo]));
  for (const c of Array.isArray(d.chains) ? d.chains : []) {
    if (!c || typeof c.chain !== 'string' || !chainOn(c.chain)) continue; // BNB Chain is off in the app (data/config.ts)
    let total = 0;
    const push = (h: any, native: boolean) => {
      const usd = num(h.usd);
      if (usd == null || usd < 1) return;
      const address = native ? '' : str(h.address, 64);
      const unasked = !native && h.arrived === 'unasked';
      const tr = unasked && trusted.has(tkey(c.chain, address));
      if (!unasked || tr) total += usd;
      const p = h.pnl && typeof h.pnl === 'object' ? h.pnl : null;
      const logo = typeof h.logo === 'string' && IMG_OK.test(h.logo) ? h.logo : native ? coinLogo.get(c.chain) || null : null;
      rows.push({ chain: c.chain, address, native, symbol: str(h.symbol, 24) || '?', name: str(h.name, 60), usd, amount: num(Number(h.amount)), px: num(h.price_usd),
        img: logo, pl: p ? num(p.pct) : null, plUsd: p ? num(p.unrealized_usd) : null, unasked, trusted: tr, ch24: null, realized: null });
    };
    if (c.native && num(c.native.amount)! > 0) push({ ...c.native, symbol: c.native_symbol, name: c.native_symbol }, true);
    for (const h of Array.isArray(c.holdings) ? c.holdings : []) if (h) push(h, false);
    if (total > 0) chains.push({ chain: c.chain, label: str(c.chain_label, 12) || c.chain.toUpperCase(), total });
  }
  rows.sort((a, b) => b.usd - a.usd);
  chains.sort((a, b) => b.total - a.total);
  const p = rollup(d);
  return {
    at, total: chains.reduce((t, c) => t + c.total, 0),
    pnl: p ? { usd: p.unrealized_usd, pct: num(p.pct), basis: num(p.basis_usd) || 0, n: num(p.positions) || 0, of: num(p.positions_total) || 0 } : null,
    pnlPending: !!d.pnl_pending, chains, rows,
    dust: num(d.dust) || 0, dustUsd: num(d.dust_usd) || 0, nfts: num(d.nft_count) || 0,
    failed: (Array.isArray(d.failed_chains) ? d.failed_chains : []).map((x: any) => str(typeof x === 'string' ? x : x && x.chain, 24)).filter((x: string) => !!x && chainOn(x)),
    notes: (Array.isArray(d.notes) ? d.notes : []).filter((x: any) => typeof x === 'string').slice(0, 4).map((x: string) => x.slice(0, 200)),
    name: str(d.ens || d.name, 60) || null,
    realized: null, src: { cg: false, bot: true }, pnlBy: {},
  };
}

const LABEL: Record<string, string> = { solana: 'SOL', ethereum: 'ETH', base: 'BASE', arbitrum: 'ARB', robinhood: 'RH', arc: 'ARC', mantle: 'MNT', quai: 'QUAI', elysium: 'ELY' };
const THIN_POOL_USD = 2000;
const rowKey = (r: { chain: string; address: string; native: boolean }) => (r.native ? `${r.chain.toLowerCase()}:native` : tkey(r.chain, r.address));

/* The wallet as the screen draws it: CoinGecko's read and the bot's together
   (decided 2026-12-09: CoinGecko first, and nothing the bot shows is lost).
   - Holdings: CoinGecko's on every chain it reads (value, price, 24 h change,
     PnL from its average buy price), each one taking the bot's logo and its
     "sent unasked" flag when the bot has the same token. The bot's rows
     CoinGecko did not list stay: Mantle, Quai and Elysium, and any token it
     could not price.
   - PnL: CoinGecko's unrealized on its chains plus the bot's on the others,
     against what was paid; CoinGecko's realized beside it.
   - Dust, NFTs, the wallet's name and the chains not read: the bot's.
   Either read alone draws as it is; neither: null. */
export function merge(raw: any | null, cg: CgWallet | null, at: number): Scan | null {
  const bot = raw ? trim(raw, at) : null;
  if (!cg) return bot;
  const botBy = new Map<string, Row>();
  for (const r of bot ? bot.rows : []) botBy.set(rowKey(r), r);
  const rows: Row[] = [];
  const used = new Set<string>();
  // open PnL and what was paid, on the holdings on screen only: CoinGecko's
  // wallet total also counts tokens under the dollar floor (a sold-out
  // position's dust), which would read as a loss on nothing held
  let basis = 0, open = 0, openN = 0;
  for (const c of cg.rows) {
    if (!chainOn(c.chain)) continue;
    const k = rowKey(c);
    if (used.has(k)) continue;
    used.add(k);
    const b = botBy.get(k) || null;
    const thin = !b && !c.native && c.reserve != null && c.reserve < THIN_POOL_USD;
    const p = c.native ? null : cg.pnl[tkey(c.chain, c.address)] || null;
    const pct = p && p.avgBuy != null && p.avgBuy > 0 && c.px != null ? (c.px / p.avgBuy - 1) * 100 : null;
    const unasked = b ? b.unasked : thin, isTrusted = b ? b.trusted : thin && trusted.has(tkey(c.chain, c.address));
    if (pct != null && c.amount != null && (!unasked || isTrusted)) {
      basis += p!.avgBuy! * c.amount;
      open += p!.unrealized != null ? p!.unrealized : (c.px! - p!.avgBuy!) * c.amount;
      openN++;
    }
    rows.push({
      chain: c.chain, address: c.address, native: c.native, symbol: c.symbol !== '?' ? c.symbol : b ? b.symbol : '?', name: c.name || (b ? b.name : ''),
      usd: c.usd, amount: c.amount, px: c.px, img: b ? b.img : null,
      pl: pct != null ? pct : b ? b.pl : null, plUsd: p && p.unrealized != null ? p.unrealized : b ? b.plUsd : null,
      // a token only CoinGecko lists, in a pool too thin to sell into, counts as
      // sent unasked (hidden until trusted) unless the bot's spam read lists it
      unasked, trusted: isTrusted, ch24: c.ch24, realized: p ? p.realized : null,
    });
  }
  for (const r of bot ? bot.rows : []) if (!used.has(rowKey(r))) { used.add(rowKey(r)); rows.push(r); }
  rows.sort((a, b) => b.usd - a.usd);
  const totals = new Map<string, number>();
  for (const r of rows) if (!r.unasked || r.trusted) totals.set(r.chain, (totals.get(r.chain) || 0) + r.usd);
  const botLabel = new Map((bot ? bot.chains : []).map(c => [c.chain, c.label]));
  const chains = [...totals].filter(([, t]) => t > 0).map(([chain, total]) => ({ chain, label: botLabel.get(chain) || LABEL[chain] || chain.toUpperCase(), total }))
    .sort((a, b) => b.total - a.total);
  // the bot's PnL on the chains CoinGecko does not read, added to CoinGecko's
  const covered = new Set(cg.chains);
  const other = (raw && Array.isArray(raw.chains) ? raw.chains : [])
    .filter((c: any) => c && chainOn(c.chain) && !covered.has(c.chain) && c.pnl && num(c.pnl.unrealized_usd) != null && num(c.pnl.basis_usd) != null);
  let pnl = bot ? bot.pnl : null;
  if (openN > 0) {
    const usdv = open + other.reduce((t: number, c: any) => t + num(c.pnl.unrealized_usd)!, 0);
    const paid = basis + other.reduce((t: number, c: any) => t + num(c.pnl.basis_usd)!, 0);
    const shown = rows.filter(r => !r.unasked || r.trusted);
    pnl = { usd: usdv, pct: paid > 0 ? usdv / paid * 100 : null, basis: paid, n: shown.filter(r => r.pl != null).length, of: shown.length };
  }
  return {
    at: Math.max(at, cg.at), total: chains.reduce((t, c) => t + c.total, 0), pnl,
    pnlPending: cg.unrealized == null && !!(bot && bot.pnlPending), chains, rows,
    dust: bot ? bot.dust : 0, dustUsd: bot ? bot.dustUsd : 0, nfts: bot ? bot.nfts : 0,
    failed: bot ? bot.failed : [],
    notes: (bot ? bot.notes : []).concat(cg.partial ? ['Part of CoinGecko\'s read did not answer; DigitalDon\'s own scan covers the rest.'] : []),
    name: bot ? bot.name : null,
    realized: cg.realized, src: { cg: true, bot: !!bot }, pnlBy: cg.pnl,
  };
}

async function getScan(url: string) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000);   // a busy wallet is ~30 rate-gated reads on the server
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    let j: any = null;
    try { j = await res.json(); } catch { /* not JSON */ }
    return { status: res.status, j };
  } finally { clearTimeout(timer); }
}

/** Read the book's wallets again (`fresh`: skip the server's own short copy). */
export async function readBook(fresh = false) {
  await loadBook();
  const a = book.evm || book.sol, s2 = book.evm && book.sol ? book.sol : null;
  if (!a) return;
  const me = ++run, t0 = Date.now();
  set({ busy: true, err: '' });
  const q = `address=${encodeURIComponent(a)}${s2 ? `&sol=${encodeURIComponent(s2)}` : ''}`;
  // the bot did not answer but CoinGecko just did: say only what is missing
  const botErr = (msg: string) => (book.cg && book.cg.at >= t0 ? 'DigitalDon\'s own scan did not answer just now: Mantle, Quai and Elysium, and the spam flags, are from its last read.' : msg);
  // CoinGecko's read beside the bot's: whichever answers first draws, the other joins it
  cgWallet({ evm: book.evm, sol: book.sol }).then((cg) => {
    if (me !== run || !cg) return;
    set({ cg, scan: merge(book.raw, cg, book.scan ? book.scan.at : Date.now()) });
    save();
  }).catch(() => {});
  try {
    const { status, j } = await getScan(`${BOT_API}/api/wallet-scan?${q}&defer=1${fresh ? '&fresh=1' : ''}`);
    if (me !== run) return;
    if (!j || j.ok !== true || !j.data) {
      set({ busy: false, err: botErr((j && j.error === 'rate_limited') || status === 429 ? 'Too many wallet reads from here in the last minute. The last read stays.'
        : (j && typeof j.detail === 'string' && j.detail) || 'The wallet could not be read right now. The last read stays.') });
      return;
    }
    set({ busy: false, raw: j.data, scan: merge(j.data, book.cg, Date.now()) });
    save();
    if (j.data.pnl_pending) basis(q, me);
  } catch {
    if (me === run) set({ busy: false, err: botErr('The wallet read did not answer. Try again in a moment; the last read stays.') });
  }
}
/* The cost basis behind a deferred read: the bot hands it over when it is
   booked. Not there or late: the holdings stay, without the PnL. */
async function basis(q: string, me: number) {
  let r: any = null;
  try {
    r = await getScan(`${BOT_API}/api/wallet-scan/pnl?${q}`);
    if (r.j && r.j.error === 'not_pending') r = await getScan(`${BOT_API}/api/wallet-scan?${q}`);
  } catch { r = null; }
  if (me !== run) return;
  const j = r && r.j;
  if (j && j.ok === true && j.data) { set({ raw: j.data, scan: merge(j.data, book.cg, book.scan ? book.scan.at : Date.now()) }); save(); }
  else if (book.scan) set({ scan: { ...book.scan, pnlPending: false, notes: book.scan.notes.concat('The cost basis could not be read just now.') } });
}

/** One wallet read on its own: a wallet opened from the holder map, as
 *  DiDo's map opens its wallet pane. The same read as the book's (holdings on
 *  every chain, value, then the cost basis when the bot has booked it), but
 *  never saved and never added to the person's own portfolio. `on` gets each
 *  step; `alive` says whether the screen still wants it. */
/** `token`: the token a wallet was opened from (its holder map). The scan
 * prices it first, so a wallet of thousands of tokens still shows it. */
export async function readWallet(a: string, fresh: boolean, on: (p: { scan: Scan | null; busy: boolean; err: string }) => void, alive: () => boolean, token?: string) {
  const v = a.trim();
  if (!EVM_RE.test(v) && !SOL_RE.test(v)) { on({ scan: null, busy: false, err: 'That is not a wallet address DiDo can read.' }); return; }
  await loadBook();   // the person's trusted tokens apply here too
  const t = (token || '').trim();
  const q = `address=${encodeURIComponent(v)}${EVM_RE.test(t) || SOL_RE.test(t) ? `&token=${encodeURIComponent(t)}` : ''}`;
  on({ scan: null, busy: true, err: '' });
  let raw: any = null, cg: CgWallet | null = null, done = false, at = Date.now();
  const draw = (err = '') => { const scan = merge(raw, cg, at); on({ scan, busy: !done, err: scan ? '' : err }); return scan; };
  // CoinGecko's read beside the bot's, as the portfolio's
  cgWallet(EVM_RE.test(v) ? { evm: v } : { sol: v }).then((c) => { if (alive() && c) { cg = c; draw(); } }).catch(() => {});
  try {
    const { status, j } = await getScan(`${BOT_API}/api/wallet-scan?${q}&defer=1${fresh ? '&fresh=1' : ''}`);
    if (!alive()) return;
    if (!j || j.ok !== true || !j.data) {
      done = true;
      const err = (j && j.error === 'rate_limited') || status === 429 ? 'Too many wallet reads from here in the last minute. Try again in a moment.'
        : (j && typeof j.detail === 'string' && j.detail) || 'The wallet could not be read right now.';
      if (!draw(err)) on({ scan: null, busy: false, err });
      return;
    }
    raw = j.data; at = Date.now();
    if (!j.data.pnl_pending) { done = true; draw(); return; }
    draw();
    let r: any = null;
    try {
      r = await getScan(`${BOT_API}/api/wallet-scan/pnl?${q}`);
      if (r.j && r.j.error === 'not_pending') r = await getScan(`${BOT_API}/api/wallet-scan?${q}`);
    } catch { r = null; }
    if (!alive()) return;
    const k = r && r.j;
    done = true;
    if (k && k.ok === true && k.data) { raw = k.data; draw(); }
    else { const s0 = merge(raw, cg, at); if (s0) on({ scan: { ...s0, pnlPending: false, notes: s0.notes.concat('The cost basis could not be read just now.') }, busy: false, err: '' }); }
  } catch {
    done = true;
    if (alive() && !draw('The wallet read did not answer. Try again in a moment.')) on({ scan: null, busy: false, err: 'The wallet read did not answer. Try again in a moment.' });
  }
}
