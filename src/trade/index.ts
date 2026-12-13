/* DiDo's trading on the phone.
 *
 * DiDo's trade modules (dido/src/trade/: the trade state machine, the
 * transaction check, the backend client, the wallet layer, sign-in) are
 * extracted from DigitalDon at build time into src/engine/trade.generated.js
 * and run here unchanged. This file is the other side of their contract:
 * the one frozen HOST (dido/src/trade/host.js lists its members; anything
 * missing or a HOST that is not frozen switches trading off, fail closed),
 * the browser globals they read (./runtime), and Mobile Wallet Adapter as
 * their Solana wallet (./mwa).
 *
 * Nothing here computes a level, a price to sign or a transaction: the HOST
 * reports what the token screen already shows, and every byte a wallet is
 * asked to sign has passed DiDo's check (verify.js) first.
 */
import { setMarketRelay, setMarketWallets } from '../data/config';
import { router } from 'expo-router';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { DD, META } from '../engine';
import { analyzePair, type Read } from '../data/pipeline';
import { toggleWatch, isWatched } from '../state/watch';
import { APP_ID, LOCATION, WINDOW, STORAGE, SESSION, CRYPTO, appFetch, loadStorage, setBackend } from './runtime';
import { createMwaWallet, MWA_NAME } from './mwa';
import { createSeekerWallet, seekerAvailability, SEEKER_NAME } from './seeker';
import { setGuardCheck } from './signed';
import { createDeeplinkWallet, DEEPLINK_WALLETS } from './deeplink';
import { createWcWallets, wcConfigOf, EVM_APPS, evmUuid, type WcConfig } from './wc';

/** DiDo's backend (dido-backend). The app declares itself to it as a native client (X-DiDo-Client). */
export const BACKEND = 'https://dido-backend.up.railway.app';
/** DiDo's web page: its public config names the WalletConnect project (an id, not a key) and the EVM networks. */
const DIDO_WEB = 'https://dido.surf';

/* WalletConnect's settings, read from DiDo's public config at start (null: it
   names none, EVM wallets stay off; undefined: no answer, asked again later). */
async function readWcConfig(): Promise<WcConfig | null | undefined> {
  for (let i = 0; i < 2; i++) {
    try {
      const res = await fetch(`${DIDO_WEB}/api/config`, { headers: { Accept: 'application/json' }, signal: (AbortSignal as any).timeout(10000) });
      const j = await res.json();
      return wcConfigOf(j && j.ok === true ? j.walletconnect : null);
    } catch { /* once more, then later */ }
  }
  return undefined;
}
const EXPLORER: Record<string, string> = { ethereum: 'https://eth.blockscout.com', base: 'https://base.blockscout.com', robinhood: 'https://robinhoodchain.blockscout.com', arbitrum: 'https://arbitrum.blockscout.com', arc: 'https://explorer.arc.io', mantle: 'https://mantlescan.xyz', solana: 'https://solscan.io' };

/* ---- the token on screen (the token screen tells) ---- */
type Current = { read: Read; at: number; price: number | null } | null;
let current: Current = null;
let owner: Read | null = null;   // the screen's own read that put the token there (a later re-read keeps it)
const hostListeners = new Set<() => void>();
const hostChanged = () => { for (const fn of hostListeners) { try { fn(); } catch { /* a listener's problem */ } } };

/** The token screen: this is the token on screen now (null when it closes). */
export function setTokenOnScreen(read: Read | null) {
  owner = read;
  const same = current && read && current.read.pair.pairAddress === read.pair.pairAddress;
  current = read && read.res ? { read, at: Date.now(), price: same ? current!.price : null } : null;
  if (!same) chartBus.reset();
  hostChanged();
}
/** A token screen going out of sight (another opened over it, or closed): its token leaves, only if it is still the one on screen. */
export function leaveTokenOnScreen(read: Read | null) {
  if (read && owner === read) setTokenOnScreen(null);
}
/** The chart's last price, when it has a fresher one than the pair's. */
export function setLivePrice(p: number | null) { if (current && p && isFinite(p) && p > 0) current.price = p; }

/* ---- what the trade code asks of the chart and the screen ---- */
type Line = { price: number; label: string };
type Fill = { t: number; side: 'buy' | 'sell'; price: number; usd: number };
export const chartBus = (() => {
  let s = { emphasis: null as 'st' | 'lt' | null, lines: [] as Line[], trades: [] as Fill[] };
  const fns = new Set<() => void>();
  const emit = () => { for (const fn of fns) fn(); };
  return {
    get: () => s,
    subscribe(fn: () => void) { fns.add(fn); return () => { fns.delete(fn); }; },
    set(o: Partial<typeof s>) { s = Object.assign({}, s, o); emit(); },
    reset() { s = { emphasis: null, lines: [], trades: [] }; emit(); },
  };
})();
export const toastBus = (() => {
  let text: string | null = null, timer: any = null;
  const fns = new Set<() => void>();
  const emit = () => { for (const fn of fns) fn(); };
  return {
    get: () => text,
    subscribe(fn: () => void) { fns.add(fn); return () => { fns.delete(fn); }; },
    show(t: string) { text = String(t == null ? '' : t).slice(0, 160); emit(); clearTimeout(timer); timer = setTimeout(() => { text = null; emit(); }, 4000); },
  };
})();

/* ---- trading's features, from DiDo's backend ---- */
let config: any = Object.freeze({});
let resolveReady!: () => void;
const ready = new Promise<void>(r => { resolveReady = r; });
/* Screens draw again when a late answer arrives (trading on, the relay on, the EVM wallets). */
export const featuresBus = (() => {
  let v = 0;
  const fns = new Set<() => void>();
  return {
    get: () => v,
    subscribe(fn: () => void) { fns.add(fn); return () => { fns.delete(fn); }; },
    bump() { v++; for (const fn of fns) { try { fn(); } catch { /* a listener's problem */ } } },
  };
})();
/** True once DiDo's backend answered (whatever it said); false: no answer, asked again later. */
async function readFeatures(): Promise<boolean> {
  for (let i = 0; i < 2; i++) {
    try {
      const res = await appFetch(`${BACKEND}/v1/features`, { headers: { Accept: 'application/json' }, signal: (AbortSignal as any).timeout(10000) });
      const j = await res.json();
      if (!(j && j.ok === true && j.data)) continue;
      const t = j.data.trading;
      // CoinGecko, the app's market backbone, through DiDo's backend when it says the relay is on
      if (j.data.market && j.data.market.relay === true) setMarketRelay(`${BACKEND}/v1/market`);
      // and its wallet data (holdings, PnL, a wallet's trades), when the backend serves it
      setMarketWallets(!!(j.data.market && j.data.market.relay === true && j.data.market.wallets === true));
      // Fails closed: no answer, no trading (as DiDo's server does).
      if (t && typeof t === 'object') config = Object.freeze(Object.assign({}, t, { backend: BACKEND }));
      return true;
    } catch { /* once more, then later */ }
  }
  return false;
}
/* A start without the network (or with the backend or dido.surf away) is not
   the whole run: what did not answer is asked for again when the phone is
   back online, when the app comes back to the front, and a few times on a
   timer, until it answers. Then trading, the CoinGecko relay and the EVM
   wallets turn on without a restart. */
const unanswered = new Set<() => Promise<boolean>>();
const askingNow = new Set<() => Promise<boolean>>();
let listening = false;
function askAgain() {
  for (const ask of unanswered) {
    if (askingNow.has(ask)) continue;
    askingNow.add(ask);
    ask().then((ok) => { if (ok) unanswered.delete(ask); })
      .catch(() => { /* asked again on the next occasion */ })
      .finally(() => { askingNow.delete(ask); });
  }
}
function askAgainLater(ask: () => Promise<boolean>) {
  unanswered.add(ask);
  if (listening) return;
  listening = true;
  AppState.addEventListener('change', (s) => { if (s === 'active') askAgain(); });
  NetInfo.addEventListener((n) => { if (n.isConnected && n.isInternetReachable !== false) askAgain(); });
  [15000, 60000, 180000].forEach((ms) => setTimeout(askAgain, ms));
}

const esc = (s: unknown) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as any)[c]);

function engineView() {
  if (!current || !current.read.res) return null;
  const r = current.read.res;
  const plan = (h: 'st' | 'lt') => {
    const lo = h === 'st' ? r.stEntryLow : r.ltEntryLow, hi = h === 'st' ? r.stEntryHigh : r.ltEntryHigh;
    const tp = h === 'st' ? r.stTpLow : r.ltTpLow;
    return lo != null && hi != null && tp != null ? Object.freeze({ lo, hi, tp }) : null;
  };
  return Object.freeze({ score: r.score, st: plan('st'), lt: plan('lt'), native: !!r.native, engine_version: META.engine_version, at: current.at });
}
let rereading: Promise<any> | null = null;
async function rereadIfOld(ms: number) {
  if (!current) return null;
  if (Date.now() - current.at < ms) return engineView();
  if (rereading) return rereading;
  const was = current;
  rereading = (async () => {
    try {
      const r = await analyzePair(was.read.pair, was.read.info);
      if (current !== was || !r.res) return engineView();
      current = { read: r, at: Date.now(), price: null };
      hostChanged();
    } catch { /* the last read stands */ }
    return engineView();
  })().finally(() => { rereading = null; });
  return rereading;
}

/* The connected wallet, for the screens (the wallet chip). */
export const walletBus = (() => {
  let w: { kind: string; address: string; sol?: string | null } | null = null;
  const fns = new Set<() => void>();
  return {
    get: () => w,
    subscribe(fn: () => void) { fns.add(fn); return () => { fns.delete(fn); }; },
    set(v: typeof w) { w = v; for (const fn of fns) fn(); },
  };
})();

const HOST = Object.freeze({
  token() {
    if (!current) return null;
    const p = current.read.pair, b = p.baseToken || {};
    return Object.freeze({
      chain: p.chainId, address: b.address, symbol: b.symbol, name: b.name,
      pair: Object.freeze({ address: p.pairAddress || null, quote_symbol: (p.quoteToken || {}).symbol || null }),
    });
  },
  engine: engineView,
  livePrice() {
    const p = current ? (current.price || Number(current.read.pair.priceUsd)) : null;
    return typeof p === 'number' && isFinite(p) && p > 0 ? p : null;
  },
  // DiDo's watchlist verdict: the app's watchlist keeps no verdict yet, so none is stamped.
  verdict: () => null,
  rereadIfOld,
  chart: Object.freeze({
    setEmphasis(h: any) { chartBus.set({ emphasis: h === 'st' || h === 'lt' ? h : null }); },
    setLines(lines: any) {
      chartBus.set({ lines: (Array.isArray(lines) ? lines : []).filter(l => l && typeof l.price === 'number' && isFinite(l.price) && l.price > 0).slice(0, 4)
        .map(l => ({ price: l.price, label: String(l.label == null ? '' : l.label).slice(0, 24) })) });
    },
    setTrades(list: any) {
      chartBus.set({ trades: (Array.isArray(list) ? list : []).filter(f => f && (f.side === 'buy' || f.side === 'sell') && isFinite(f.t) && f.price > 0 && f.usd > 0)
        .slice(-500).map(f => ({ t: +f.t, side: f.side, price: +f.price, usd: +f.usd })).sort((a, b) => a.t - b.t) });
    },
  }),
  // The sheet is a native view: nothing to keep the chart's labels out of, and no keyboard shortcuts.
  layout: Object.freeze({ addKeepOut() {}, removeKeepOut() {} }),
  keys: Object.freeze({ register: () => false }),
  toast: (t: string) => toastBus.show(t),
  config: () => config,
  ready: () => ready,
  onChange(fn: () => void) { if (typeof fn === 'function') hostListeners.add(fn); return () => { hostListeners.delete(fn); }; },
  esc,
  tradeFee: () => null,
  // The wallet view (portfolio) comes in a later phase: the trade code reads it as "not known".
  canOpenWallet: () => false,
  openWallet: () => false,
  portfolio: () => null,
  readPortfolio: () => null,
  openToken(chain: string, address: string) {
    if (typeof address !== 'string' || !address || address.length > 64 || !EXPLORER[chain]) return false;
    router.push({ pathname: '/token/[chain]/[address]', params: { chain, address } });
    return true;
  },
  txUrl(chain: string, ref: string) {
    const r = String(ref || '');
    if (!EXPLORER[chain] || !(/^0x[0-9a-fA-F]{64}$/.test(r) || (chain === 'solana' && /^[1-9A-HJ-NP-Za-km-z]{43,90}$/.test(r)))) return null;
    return `${EXPLORER[chain]}/tx/${r}`;
  },
  wallet(info: any) { walletBus.set(info && typeof info === 'object' ? { kind: info.kind, address: String(info.address || ''), sol: info.sol ? String(info.sol) : null } : null); },
  traded(t: any) {
    // A buy puts the token on the watchlist (a sale leaves it there), as on DiDo.
    if (t && t.side === 'buy' && current) {
      const p = current.read.pair;
      if (!isWatched(p.chainId, p.baseToken.address)) {
        toggleWatch({ chain: p.chainId, address: p.baseToken.address, pool: p.pairAddress, symbol: p.baseToken.symbol, name: p.baseToken.name, image: (p.info || {}).imageUrl || null } as any);
      }
    }
  },
  records() {},
  // DiDo's usage count of trading steps (dido 0.104+): the app counts nothing, so nothing leaves the phone.
  track() {},
});

/* ---- the modules, once ---- */
export type Trade = {
  API: any; WALLET: any; VERIFY: any; JOURNAL: any; SETTINGS: any; TERMS: any;
  /** DiDo's trade history (history.js): the rows checked field by field, the totals, the CSV and JSON files */
  HISTORY: any;
  flow: any; position: any; enabled: () => boolean; mwaName: string;
  /** The position card's figures for the token on screen (DiDo's positionView at the live price), or null */
  positionView: () => any;
  /** The network a chain key names, as DiDo pins it (name, vm), or null */
  chainOf: (key: string) => any;
  /** The token on screen (chain, address, symbol) and its live price, as the trade code reads them */
  token: () => { chain: string; address: string; symbol: string } | null;
  livePrice: () => number | null;
  /** Phantom and Solflare by their own app links (any Android phone), then Mobile Wallet Adapter */
  solanaWallets: readonly { name: string; pkg: string | null; via: 'seeker' | 'link' | 'mwa' }[];
  /** This phone's own wallet is Solana Mobile certified (a Seeker): Seeker Connect leads */
  seeker: boolean;
  /** EVM wallet apps over WalletConnect (empty while DiDo's WalletConnect is off) */
  evmWallets: () => readonly { name: string; pkg: string | null; uuid: string }[];
  /** Disconnect a wallet of one kind (ends a WalletConnect session on the wallet's side too) */
  disconnect: (kind: 'evm' | 'solana') => void;
  txUrl: (chain: string, ref: string) => string | null; toast: (t: string) => void;
  /** the backend's trading config (chains, the cross-chain switches, the hop cap) */
  config: () => any;
};
let started: Promise<Trade | null> | null = null;
export function startTrade(): Promise<Trade | null> {
  if (started) return started;
  started = (async () => {
    await loadStorage();
    setBackend(BACKEND);
    const mwa = createMwaWallet();
    const linked = DEEPLINK_WALLETS.map(createDeeplinkWallet);
    /* On a Solana Mobile certified phone (a Seeker), Seeker Connect: its own
       wallet, one tap (./seeker.ts). Asked without launching anything, and
       never waited on for long: no answer reads as "not a Seeker". */
    const seeker = (await Promise.race([seekerAvailability(), new Promise<'none'>(r => setTimeout(() => r('none'), 1500))])) === 'certified';
    const own = seeker ? [createSeekerWallet()] : [];
    // wallet.js announces itself ready on load; the phone's wallets answer.
    WINDOW.addEventListener('wallet-standard:app-ready', (ev: any) => {
      for (const w of [...own, ...linked, mwa]) { try { ev.detail.register(w); } catch { /* none */ } }
    });
    /* EVM wallets: announced once DiDo's config names the WalletConnect
       project (wallet.js hears an announcement at any time). */
    let wc: ReturnType<typeof createWcWallets> | null = null;
    const setUpWc = (cfg: WcConfig | null | undefined) => {
      if (!cfg || wc) return;
      wc = createWcWallets(cfg, { name: 'DiDo', description: 'The DigitalDon terminal', url: DIDO_WEB, icons: [`${DIDO_WEB}/favicon-256.png`] });
      const announce = () => { for (const d of wc!.announcements) WINDOW.dispatchEvent(new (globalThis as any).CustomEvent('eip6963:announceProvider', { detail: d })); };
      WINDOW.addEventListener('eip6963:requestProvider', announce);
      announce();
      wc.start().catch(() => { /* tried again on the first pick */ });
    };
    const wcReady = readWcConfig().then((cfg) => { setUpWc(cfg); return cfg !== undefined; });
    const factory = require('../engine/trade.generated.js');
    // WalletConnect (EVM) is a later phase: its loader refuses, and it is never offered (WALLET.walletConnect is not called).
    const noModule = async () => { throw new Error('WalletConnect is not in this build'); };
    const T = factory(HOST, undefined, WINDOW, undefined, STORAGE, SESSION, appFetch, LOCATION, CRYPTO, noModule);
    if (!T.HOST_OK) return null; // the contract does not hold: no trading (fail closed)
    // DiDo's own test for a wallet's guards (Phantom's Lighthouse): the one change the wallets' answers may carry (./signed.ts)
    setGuardCheck(T.VERIFY && typeof T.VERIFY.guardedOnly === 'function' ? T.VERIFY.guardedOnly : null);
    const store = (key: string) => Object.freeze({
      get() { try { return JSON.parse(STORAGE.getItem(key) || 'null'); } catch { return null; } },
      set(o: unknown) { try { STORAGE.setItem(key, JSON.stringify(o)); } catch { /* fine */ } },
    });
    const termsStore = store('dido-terms:v1');
    const terms = Object.freeze({
      accepted() { const t = termsStore.get(); return !!(t && t.v === T.TERMS.version); },
      accept() { termsStore.set({ v: T.TERMS.version, at: new Date().toISOString() }); },
    });
    // The chart's lines are the order's (flow) and the entry's (position), drawn together, as on DiDo.
    const lines = { order: [] as Line[], entry: [] as Line[] };
    const flowHost = Object.freeze(Object.assign({}, HOST, {
      // A fill: the position is read again now and twice more while the chain catches up (DiDo's sheet does the same).
      traded: (t: any) => { HOST.traded(t); if (position) position.readAfterFill(); },
      chart: Object.freeze({ setEmphasis: HOST.chart.setEmphasis, setTrades: HOST.chart.setTrades, setLines: (l: any) => { lines.order = Array.isArray(l) ? l : []; HOST.chart.setLines(lines.entry.concat(lines.order)); } }),
    }));
    let position: any = null;
    const flow = T.createFlow({ host: flowHost, api: T.API, wallet: T.WALLET, verify: T.VERIFY, memory: store('dido-tradebar:v1'), terms,
      signIn: (kind: string) => position.signIn(kind) });
    position = T.createPosition({ host: HOST, api: T.API, wallet: T.WALLET, verify: T.VERIFY, journal: T.JOURNAL, origin: LOCATION });
    const enabled = () => !!(config && config.backend && config.enabled);
    let told: string | null = null;
    const pinned = (key: string) => {
      const c = config, info = c && Array.isArray(c.chain_info) ? c.chain_info.find((x: any) => x && x.key === key) : null;
      return info ? T.VERIFY.pinChain(info) : null;
    };
    /* The wallet the token on screen trades with is the active one, when it is
       connected (DiDo's sheet.js followToken): its position is the one read.
       With no token, the EVM one, as on DiDo's home. */
    const followToken = () => {
      const t = HOST.token();
      if (!t) { T.WALLET.use('evm'); return; }
      const ch = pinned(t.chain);
      if (ch) T.WALLET.use(ch.vm === 'svm' ? 'solana' : 'evm');
    };
    T.WALLET.onChange(() => {
      followToken();
      flow.walletChanged();
      position.changed();
      const e = T.WALLET.of('evm'), so = T.WALLET.of('solana');
      const w = e || so, sol = e && so ? so.address : null;
      const key = w ? `${w.address}|${sol || ''}` : null;
      if (key !== told) { told = key; HOST.wallet(w ? Object.assign({ kind: w.kind, address: w.address }, sol ? { sol } : {}) : null); }
    });
    HOST.onChange(() => {
      const st = flow.state, t = HOST.token();
      // A new token closes a sheet that was for another one (never mid-signature).
      if (st.token && (!t || t.address !== st.token.address || t.chain !== st.token.chain)) flow.close();
      followToken();
      if (enabled()) position.changed();
    });
    const [featuresOk, wcOk] = await Promise.all([readFeatures(), wcReady]);
    if (!featuresOk) askAgainLater(async () => {
      if (!(await readFeatures())) return false;
      featuresBus.bump();
      if (enabled()) position.read();
      return true;
    });
    if (!wcOk) askAgainLater(async () => {
      const cfg = await readWcConfig();
      if (cfg === undefined) return false;
      setUpWc(cfg);
      featuresBus.bump();
      return true;
    });
    resolveReady();
    if (enabled()) position.read();
    return Object.freeze({ API: T.API, WALLET: T.WALLET, VERIFY: T.VERIFY, JOURNAL: T.JOURNAL, SETTINGS: T.SETTINGS, TERMS: T.TERMS, HISTORY: T.HISTORY, flow, position, enabled, mwaName: MWA_NAME,
      positionView: () => position.view(HOST.livePrice(), HOST.engine(), flow.state && flow.state.horizon === 'lt' ? 'lt' : 'st'),
      chainOf: pinned,
      token: HOST.token, livePrice: HOST.livePrice,
      solanaWallets: Object.freeze([...(seeker ? [{ name: SEEKER_NAME, pkg: null, via: 'seeker' as const }] : []), ...DEEPLINK_WALLETS.map(w => ({ name: w.name, pkg: w.pkg, via: 'link' as const })), { name: MWA_NAME, pkg: null, via: 'mwa' as const }]),
      seeker,
      evmWallets: () => (wc ? EVM_APPS.map(a => ({ name: a.name, pkg: a.pkg, uuid: evmUuid(a) })) : []),
      disconnect: (kind: 'evm' | 'solana') => { T.WALLET.disconnect(kind); if (kind === 'evm' && wc) wc.end(); },
      txUrl: HOST.txUrl, toast: HOST.toast, config: () => config });
  })();
  return started;
}

/** Whether DiDo trades the token's chain (the backend's list). */
export function tradesChain(chain: string): boolean {
  return !!(config && config.enabled && Array.isArray(config.chains) && config.chains.includes(chain));
}
export { APP_ID, DD };
