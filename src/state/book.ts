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

export const EVM_RE = /^0x[0-9a-fA-F]{40}$/;
export const SOL_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export type Row = {
  chain: string; address: string; native: boolean; symbol: string; name: string;
  usd: number; amount: number | null; px: number | null; img: string | null;
  pl: number | null; plUsd: number | null; unasked: boolean; trusted: boolean;
};
export type Scan = {
  at: number; total: number; pnl: { usd: number; pct: number | null; basis: number; n: number; of: number } | null;
  pnlPending: boolean; chains: { chain: string; label: string; total: number }[]; rows: Row[];
  dust: number; dustUsd: number; nfts: number; failed: string[]; notes: string[]; name: string | null;
};
type Book = { evm: string | null; sol: string | null; scan: Scan | null; raw: any; busy: boolean; err: string };

const KEY = 'dido.book.v1', TRUST = 'dido.trusted.v1';
const MAX_TRUST = 100;
let book: Book = { evm: null, sol: null, scan: null, raw: null, busy: false, err: '' };
let trusted = new Set<string>();
let loaded: Promise<void> | null = null;
let run = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());
const set = (p: Partial<Book>) => { book = { ...book, ...p }; emit(); };
const save = () => AsyncStorage.setItem(KEY, JSON.stringify({ evm: book.evm, sol: book.sol, raw: book.raw, at: book.scan ? book.scan.at : 0 })).catch(() => {});
const tkey = (chain: string, address: string) => `${chain.toLowerCase()}:${address.toLowerCase()}`;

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
          set({ evm, sol, raw: b.raw || null, scan: b.raw ? trim(b.raw, b.at || 0) : null });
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
  if (EVM_RE.test(v)) { if (book.evm && book.evm.toLowerCase() === v.toLowerCase()) return true; set({ evm: v, scan: null, raw: null, err: '' }); }
  else if (SOL_RE.test(v)) { if (book.sol === v) return true; set({ sol: v, scan: null, raw: null, err: '' }); }
  else return false;
  save();
  readBook(true);
  return true;
}
export async function forget(kind: 'evm' | 'sol') {
  await loadBook();
  run++;
  set(kind === 'evm' ? { evm: null, scan: null, raw: null, err: '', busy: false } : { sol: null, scan: null, raw: null, err: '', busy: false });
  save();
  if (book.evm || book.sol) readBook(true);
}

export function setTrust(r: Row, on: boolean) {
  const k = tkey(r.chain, r.address);
  if (on) trusted.add(k); else trusted.delete(k);
  AsyncStorage.setItem(TRUST, JSON.stringify([...trusted].slice(-MAX_TRUST))).catch(() => {});
  if (book.raw) set({ scan: trim(book.raw, book.scan ? book.scan.at : Date.now()) });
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
        img: logo, pl: p ? num(p.pct) : null, plUsd: p ? num(p.unrealized_usd) : null, unasked, trusted: tr });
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
  const me = ++run;
  set({ busy: true, err: '' });
  const q = `address=${encodeURIComponent(a)}${s2 ? `&sol=${encodeURIComponent(s2)}` : ''}`;
  try {
    const { status, j } = await getScan(`${BOT_API}/api/wallet-scan?${q}&defer=1${fresh ? '&fresh=1' : ''}`);
    if (me !== run) return;
    if (!j || j.ok !== true || !j.data) {
      set({ busy: false, err: (j && j.error === 'rate_limited') || status === 429 ? 'Too many wallet reads from here in the last minute. The last read stays.'
        : (j && typeof j.detail === 'string' && j.detail) || 'The wallet could not be read right now. The last read stays.' });
      return;
    }
    set({ busy: false, raw: j.data, scan: trim(j.data, Date.now()) });
    save();
    if (j.data.pnl_pending) basis(q, me);
  } catch {
    if (me === run) set({ busy: false, err: 'The wallet read did not answer. Try again in a moment; the last read stays.' });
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
  if (j && j.ok === true && j.data) { set({ raw: j.data, scan: trim(j.data, book.scan ? book.scan.at : Date.now()) }); save(); }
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
  let scan: Scan | null = null;
  try {
    const { status, j } = await getScan(`${BOT_API}/api/wallet-scan?${q}&defer=1${fresh ? '&fresh=1' : ''}`);
    if (!alive()) return;
    if (!j || j.ok !== true || !j.data) {
      on({ scan: null, busy: false, err: (j && j.error === 'rate_limited') || status === 429 ? 'Too many wallet reads from here in the last minute. Try again in a moment.'
        : (j && typeof j.detail === 'string' && j.detail) || 'The wallet could not be read right now.' });
      return;
    }
    scan = trim(j.data, Date.now());
    on({ scan, busy: false, err: '' });
    if (!j.data.pnl_pending) return;
    let r: any = null;
    try {
      r = await getScan(`${BOT_API}/api/wallet-scan/pnl?${q}`);
      if (r.j && r.j.error === 'not_pending') r = await getScan(`${BOT_API}/api/wallet-scan?${q}`);
    } catch { r = null; }
    if (!alive()) return;
    const k = r && r.j;
    if (k && k.ok === true && k.data) on({ scan: trim(k.data, scan.at), busy: false, err: '' });
    else on({ scan: { ...scan, pnlPending: false, notes: scan.notes.concat('The cost basis could not be read just now.') }, busy: false, err: '' });
  } catch {
    if (alive()) on({ scan, busy: false, err: scan ? '' : 'The wallet read did not answer. Try again in a moment.' });
  }
}
