/* EVM wallets on the phone, through WalletConnect.
 *
 * DiDo's web page reaches EVM wallets through the browser (EIP-6963) and,
 * for a phone wallet, WalletConnect with its own modal. A native app has
 * neither a browser wallet nor a place for that modal, so the app does what
 * phone apps do: it pairs with the wallet app over WalletConnect's relay and
 * opens that app by its own link (MetaMask, Trust Wallet, Rainbow, Coinbase
 * Wallet, OKX Wallet by name; "Other wallet" hands the pairing link to
 * Android, which offers every WalletConnect wallet installed).
 *
 * Each wallet is announced to DiDo's wallet layer (wallet.js, extracted
 * unchanged) as an EIP-6963 wallet with an EIP-1193 provider, so every
 * check there and in verify.js runs as on DiDo's page: the account is read
 * before each signature, the network is checked before each transaction,
 * and every signature is the wallet's own prompt.
 *
 * One WalletConnect session at a time (wallet.js keeps one EVM wallet). A
 * session the SDK kept from an earlier run is ended, never reused: every
 * connection is this person's pick and their wallet app's approval, as on
 * DiDo's page. Reads (eth_call) go to each network's RPC, never to the
 * wallet. No key of any wallet is ever held here: WalletConnect's own
 * pairing keys live in the SDK's storage on this phone, as in a browser.
 */
import '@walletconnect/react-native-compat';
import { UniversalProvider } from '@walletconnect/universal-provider';
import { AppState, Linking } from 'react-native';

/** DiDo's WalletConnect settings, as DiDo's server gives them (`/api/config`'s `walletconnect`). */
export type WcConfig = Readonly<{ project: string; chains: readonly Readonly<{ id: number; name: string; rpc: string | null }>[] }>;

/** The project id and the networks, checked the way wallet.js checks them; null keeps EVM wallets off. */
export function wcConfigOf(c: any): WcConfig | null {
  const chainOk = (x: any) => x && Number.isSafeInteger(x.id) && x.id > 0 && typeof x.name === 'string' && x.name.length <= 60
    && (x.rpc === null || (typeof x.rpc === 'string' && /^https:\/\/[a-z0-9.-]+(\/[\w./-]*)?$/i.test(x.rpc)));
  if (!c || typeof c.project !== 'string' || !/^[0-9a-f]{32}$/.test(c.project) || !Array.isArray(c.chains) || !c.chains.length || c.chains.length > 24 || !c.chains.every(chainOk)) return null;
  return Object.freeze({ project: c.project, chains: Object.freeze(c.chains.map((x: any) => Object.freeze({ id: x.id, name: x.name, rpc: x.rpc }))) });
}

/* The wallet apps by name: their package (for the Play Store), their own
   scheme (to bring them up for a signature) and their pairing link, as each
   one documents it in WalletConnect's registry. */
export type EvmApp = Readonly<{ id: string; name: string; rdns: string; pkg: string | null; open: string | null; pair: (uri: string) => string }>;
const enc = encodeURIComponent;
export const EVM_APPS: readonly EvmApp[] = Object.freeze([
  { id: 'metamask', name: 'MetaMask', rdns: 'io.metamask', pkg: 'io.metamask', open: 'metamask://', pair: (u: string) => `metamask://wc?uri=${enc(u)}` },
  { id: 'trust', name: 'Trust Wallet', rdns: 'com.trustwallet.app', pkg: 'com.wallet.crypto.trustapp', open: 'trust://', pair: (u: string) => `trust://wc?uri=${enc(u)}` },
  { id: 'rainbow', name: 'Rainbow', rdns: 'me.rainbow', pkg: 'me.rainbow', open: 'rainbow://', pair: (u: string) => `rainbow://wc?uri=${enc(u)}` },
  { id: 'coinbase', name: 'Coinbase Wallet', rdns: 'com.coinbase.wallet', pkg: 'org.toshi', open: 'cbwallet://', pair: (u: string) => `cbwallet://wc?uri=${enc(u)}` },
  { id: 'okx', name: 'OKX Wallet', rdns: 'com.okex.wallet', pkg: 'com.okinc.okex.gp', open: 'okex://main', pair: (u: string) => `okex://main/wc?uri=${enc(u)}` },
  // Any other: the plain pairing link (`wc:`), which Android offers to every wallet app that takes it.
  { id: 'other', name: 'Other EVM wallet', rdns: '', pkg: null, open: null, pair: (u: string) => u },
].map(a => Object.freeze(a)));

/** The id wallet.js knows each one by (EIP-6963's uuid). */
export const evmUuid = (app: EvmApp) => `dido-wc-${app.id}`;

const ASKING = new Set(['personal_sign', 'eth_sendTransaction', 'eth_signTypedData_v4']);

/* A peer wallet's own link back, as it announces it: an app scheme only. */
const NOT_A_WALLET = /^(?:dido|intent|file|content|javascript|data|blob|about|http|https|tel|sms|smsto|mailto|market|geo|ftp|ws|wss|android-app|chrome|vnd\.[a-z0-9.+-]*):/i;
const walletScheme = (link: string) => /^[a-z][a-z0-9+.-]*:\S*$/i.test(link) && link.length <= 512 && !NOT_A_WALLET.test(link);
const METHODS = ['eth_sendTransaction', 'personal_sign', 'eth_signTypedData_v4'];
const EVENTS = ['accountsChanged', 'chainChanged'];
const PAIR_MS = 5 * 60 * 1000;      // a person reading their wallet's screen
const ANSWER_MS = 5 * 60 * 1000;
const BACK_MS = 9000;               // back in the app with no approval: the answer can trail the return by seconds
const RETURN = 'dido://w/wc';       // the wallet's way back (app/+native-intent.tsx keeps it off the router)

const err = (message: string, code?: number | string) => Object.assign(new Error(message), code != null ? { code } : {});
const hex = (n: number) => '0x' + n.toString(16);

type Listener = (x: any) => void;
type Shared = {
  up: any;
  owner: string | null;               // the app whose session it is
  chainId: number;
  pairing: { app: EvmApp; reject: (e: Error) => void } | null;
};

/** The EIP-6963 announcements: one provider per wallet app, all on one shared WalletConnect connection. */
export function createWcWallets(cfg: WcConfig, meta: { name: string; description: string; url: string; icons: string[] }) {
  const chains = cfg.chains.map(c => c.id);
  const rpcOf = (id: number) => {
    const c = cfg.chains.find(x => x.id === id);
    return (c && c.rpc) || `https://rpc.walletconnect.org/v1/?chainId=eip155:${id}&projectId=${cfg.project}`;
  };
  const rpcMap: Record<string, string> = {};
  for (const id of chains) rpcMap[String(id)] = rpcOf(id);
  const listeners = new Map<string, Map<string, Set<Listener>>>(); // app id → event → listeners
  const emit = (appId: string | null, ev: string, x: any) => {
    if (!appId) return;
    for (const fn of [...(listeners.get(appId)?.get(ev) || [])]) { try { fn(x); } catch { /* a listener's problem */ } }
  };
  let shared: Promise<Shared> | null = null;

  const accountsOf = (s: Shared): string[] => {
    const ns = s.up.session && s.up.session.namespaces && s.up.session.namespaces.eip155;
    const list: string[] = ns && Array.isArray(ns.accounts) ? ns.accounts : [];
    const out: string[] = [];
    for (const a of list) { const addr = String(a).split(':')[2]; if (addr && /^0x[0-9a-fA-F]{40}$/.test(addr) && !out.includes(addr.toLowerCase())) out.push(addr.toLowerCase()); }
    return out;
  };
  const approvedChains = (s: Shared): number[] => {
    const ns = s.up.session && s.up.session.namespaces && s.up.session.namespaces.eip155;
    const set = new Set<number>();
    for (const c of (ns && Array.isArray(ns.chains) ? ns.chains : [])) { const n = Number(String(c).split(':')[1]); if (Number.isSafeInteger(n)) set.add(n); }
    for (const a of (ns && Array.isArray(ns.accounts) ? ns.accounts : [])) { const n = Number(String(a).split(':')[1]); if (Number.isSafeInteger(n)) set.add(n); }
    return [...set];
  };

  function start(): Promise<Shared> {
    if (!shared) {
      shared = (async () => {
        const up = await UniversalProvider.init({
          projectId: cfg.project,
          metadata: Object.assign({}, meta, { redirect: { native: RETURN } }),
          logger: 'silent',
        } as any);
        const s: Shared = { up, owner: null, chainId: chains[0], pairing: null };
        // A session kept from an earlier run is ended, never reused.
        if (up.session) { try { await up.disconnect(); } catch { /* it expires anyway */ } }
        up.on('display_uri', (uri: string) => {
          const p = s.pairing;
          if (!p) return;
          Linking.openURL(p.app.pair(uri)).catch(() => {
            p.reject(Object.assign(err(`${p.app.name} is not installed on this phone.`), { code: 'no_wallet', wallet: p.app.id }));
          });
        });
        const ended = () => {
          const was = s.owner;
          s.owner = null;
          emit(was, 'accountsChanged', []);
          emit(was, 'disconnect', { code: 4900, message: 'The wallet ended the session' });
        };
        up.on('session_delete', ended);
        up.on('session_expire', ended);
        up.on('session_event', (e: any) => {
          const ev = e && e.params && e.params.event;
          if (ev && ev.name === 'accountsChanged') emit(s.owner, 'accountsChanged', accountsOf(s));
        });
        up.on('session_update', () => emit(s.owner, 'accountsChanged', accountsOf(s)));
        return s;
      })();
      shared.catch(() => { shared = null; }); // a failed start is tried again on the next pick
    }
    return shared;
  }

  /** Pair with `app`: its link opens, the person approves there and comes back. */
  async function pair(app: EvmApp): Promise<string[]> {
    const s = await start();
    if (s.up.session && s.owner === app.id) return accountsOf(s);
    if (s.up.session) { const was = s.owner; s.owner = null; try { await s.up.disconnect(); } catch { /* gone */ } emit(was, 'accountsChanged', []); }
    if (s.pairing) s.pairing.reject(err('Another wallet was chosen', 4001));
    const attempt = new Promise<string[]>((resolve, reject) => {
      let away = false, backTimer: any = null, done = false;
      const finish = (fn: () => void) => { if (done) return; done = true; clearTimeout(timer); clearTimeout(backTimer); sub.remove(); if (s.pairing && s.pairing.app === app) s.pairing = null; fn(); };
      const fail = (e: Error) => finish(() => { try { s.up.abortPairingAttempt(); } catch { /* none */ } reject(e); });
      const timer = setTimeout(() => fail(err('The wallet did not answer in time')), PAIR_MS);
      const sub = AppState.addEventListener('change', (st) => {
        if (st !== 'active') { away = true; return; }
        if (!away) return;
        clearTimeout(backTimer);
        backTimer = setTimeout(() => fail(err('Cancelled in your wallet (closed)', 4001)), BACK_MS);
      });
      s.pairing = { app, reject: fail };
      s.up.connect({
        optionalNamespaces: { eip155: { methods: METHODS, chains: chains.map(c => `eip155:${c}`), events: EVENTS, rpcMap } },
      }).then(() => finish(() => {
        s.owner = app.id;
        const ok = approvedChains(s);
        s.chainId = ok.includes(s.chainId) ? s.chainId : ok[0] || chains[0];
        try { s.up.setDefaultChain(`eip155:${s.chainId}`, rpcOf(s.chainId)); } catch { /* the first approved one stands */ }
        resolve(accountsOf(s));
      }), (e: any) => fail(/reject|denied|cancel/i.test(String((e && e.message) || '')) ? err('Cancelled in your wallet (rejected)', 4001) : err(String((e && e.message) || 'The wallet did not connect').slice(0, 160))));
    });
    return attempt;
  }

  /** Bring the wallet app up for a signature it is being asked for. A wallet
      the app does not list names its own link back: only an app's own scheme
      or an https link is opened, never this app's, an intent, a file, a
      phone number or a web page in the clear. */
  function bringUp(s: Shared, app: EvmApp) {
    const peer = s.up.session && s.up.session.peer && s.up.session.peer.metadata;
    const native = app.open || (peer && peer.redirect && typeof peer.redirect.native === 'string' ? peer.redirect.native : null);
    const universal = peer && peer.redirect && typeof peer.redirect.universal === 'string' ? peer.redirect.universal : null;
    const link = native && walletScheme(native) ? native : universal && /^https:\/\/[^\s]+$/i.test(universal) ? universal : null;
    if (link) Linking.openURL(link).catch(() => {});
  }

  function provider(app: EvmApp) {
    const own = () => { let m = listeners.get(app.id); if (!m) { m = new Map(); listeners.set(app.id, m); } return m; };
    return Object.freeze({
      async request(args: { method: string; params?: any }) {
        const method = String(args && args.method);
        const params = args && args.params;
        if (method === 'eth_requestAccounts') return pair(app);
        const s = await start();
        const mine = !!s.up.session && s.owner === app.id;
        if (method === 'eth_accounts') return mine ? accountsOf(s) : [];
        if (method === 'eth_chainId') return hex(s.chainId);
        if (!mine) throw err('The wallet is not connected', 4100);
        if (method === 'wallet_switchEthereumChain' || method === 'wallet_addEthereumChain') {
          const want = parseInt(String(params && params[0] && params[0].chainId), 16);
          if (!approvedChains(s).includes(want)) throw err('Your wallet did not approve this network for DiDo. Disconnect and connect again to add it.', 4902);
          if (s.chainId !== want) {
            s.chainId = want;
            try { s.up.setDefaultChain(`eip155:${want}`, rpcOf(want)); } catch { /* the request names its chain anyway */ }
            emit(app.id, 'chainChanged', hex(want));
          }
          return null;
        }
        const chain = `eip155:${s.chainId}`;
        if (!ASKING.has(method)) return s.up.request({ method, params }, chain); // a read: the network's RPC
        const answer = s.up.request({ method, params }, chain, Math.floor(ANSWER_MS / 1000));
        bringUp(s, app);
        return answer;
      },
      on(ev: string, fn: Listener) { const m = own(); if (!m.has(ev)) m.set(ev, new Set()); m.get(ev)!.add(fn); },
      removeListener(ev: string, fn: Listener) { own().get(ev)?.delete(fn); },
    });
  }

  /** End the session (on the wallet's side too; best effort, it expires anyway). */
  async function end() {
    if (!shared) return;
    try { const s = await shared; const was = s.owner; s.owner = null; if (s.up.session) await s.up.disconnect(); emit(was, 'accountsChanged', []); } catch { /* gone */ }
  }

  const announcements = EVM_APPS.map(app => Object.freeze({
    info: Object.freeze({ uuid: evmUuid(app), name: app.name, icon: '', rdns: app.rdns }),
    provider: provider(app),
  }));
  return Object.freeze({ announcements, start, end });
}
