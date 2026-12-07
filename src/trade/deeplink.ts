/* Phantom and Solflare by their own app links, on any Android phone.
 *
 * Owner, 2026-12-07, on a Samsung: "when i click 'connect wallet' it just
 * opens my phantom app on my phone but no connection is made ... we need to
 * be easy to use and connect with all kinds of phones, not only solana
 * seeker phones". Mobile Wallet Adapter (./mwa.ts) stays the way to the
 * Seeker's Seed Vault and to any other MWA wallet; Phantom and Solflare are
 * reached the way they document for native apps (docs.phantom.com,
 * "Phantom deeplinks"; Solflare's are the same protocol): the app opens a
 * link into the wallet, the person approves there, and the wallet opens a
 * `dido://w/...` link back into the app with the answer.
 *
 * Each wallet is a Wallet Standard wallet, as on DiDo's page: DiDo's wallet
 * layer (wallet.js, extracted unchanged) finds it, and DiDo's transaction
 * check (verify.js) reads every transaction before the wallet is asked.
 * The answer is checked again here before it is used: a signed transaction
 * must carry exactly the message that was sent, signed by the connected
 * key, and a message signature must verify against that key. A wallet that
 * changed anything is refused, and nothing is sent.
 *
 * The channel to the wallet is encrypted as the wallets require (NaCl box:
 * x25519 key exchange, a fresh 24-byte nonce for every message), with a
 * new key pair for every connection. The key pair and the wallet's session
 * live in memory for this run of the app only, like DiDo's rule for the
 * browser: no key and no session of any wallet is ever written down.
 */
import nacl from 'tweetnacl';
import bs58 from 'bs58';
import { AppState, Linking } from 'react-native';
import { getRandomValues } from 'expo-crypto';

/* NaCl's randomness: the phone's own secure generator, never Math.random. */
nacl.setPRNG((x: Uint8Array, n: number) => { x.set(getRandomValues(new Uint8Array(n))); });

const CHAIN = 'solana:mainnet';
const APP_URL = 'https://dido.surf';
const RETURN = 'dido://w/';            // the links back into the app (app/+native-intent.tsx keeps them off the router)
const ANSWER_MS = 5 * 60 * 1000;       // a person reading their wallet's screen
const BACK_MS = 2500;                  // back in the app with no answer: they closed the wallet

type Spec = { id: 'phantom' | 'solflare'; name: string; base: string; keyParam: string; pkg: string; icon: string };
/* Phantom by its own scheme: on Android it opens the app whether or not the
   phone verified Phantom's web links, and fails at once when Phantom is not
   installed. Solflare by its documented link. */
export const DEEPLINK_WALLETS: readonly Spec[] = Object.freeze([
  { id: 'phantom', name: 'Phantom', base: 'phantom://v1/', keyParam: 'phantom_encryption_public_key', pkg: 'app.phantom', icon: mark('#ab9ff2') },
  { id: 'solflare', name: 'Solflare', base: 'https://solflare.com/ul/v1/', keyParam: 'solflare_encryption_public_key', pkg: 'com.solflare.mobile', icon: mark('#fc7227') },
]);

/* wallet.js takes only data: icons; the app draws its own chooser with the wallets' names. */
function mark(fill: string) {
  return 'data:image/svg+xml;base64,' + btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${fill}"/></svg>`);
}

type StdAccount = Readonly<{ address: string; publicKey: Uint8Array; chains: readonly string[]; features: readonly string[] }>;
const err = (message: string, code?: number | string) => Object.assign(new Error(message), code != null ? { code } : {});

/* ---- query strings, by hand (React Native's URL and URLSearchParams are partial) ---- */
type Params = Map<string, string>;
function readQuery(url: string): Params {
  const out: Params = new Map();
  const q = url.split('#')[0].split('?')[1] || '';
  for (const kv of q.split('&')) {
    if (!kv) continue;
    const i = kv.indexOf('=');
    const k = i < 0 ? kv : kv.slice(0, i), v = i < 0 ? '' : kv.slice(i + 1);
    try { out.set(decodeURIComponent(k.replace(/\+/g, ' ')), decodeURIComponent(v.replace(/\+/g, ' '))); } catch { /* a broken pair is skipped */ }
  }
  return out;
}
const query = (o: Record<string, string>) => Object.keys(o).map(k => `${encodeURIComponent(k)}=${encodeURIComponent(o[k])}`).join('&');

/* ---- the one request in flight, answered by the link back ---- */
type Pending = { key: string; resolve: (p: Params) => void; reject: (e: Error) => void; timer: any; away: boolean; backTimer: any };
let pending: Pending | null = null;
function settle(fn: (p: Pending) => void) {
  const p = pending;
  if (!p) return;
  pending = null;
  clearTimeout(p.timer); clearTimeout(p.backTimer);
  fn(p);
}
/** A link back from a wallet (`dido://w/<wallet>/<method>?...`). True when it was one. */
export function takeReturn(url: string): boolean {
  if (typeof url !== 'string' || !url.startsWith(RETURN)) return false;
  const params = readQuery(url);
  const key = url.slice(RETURN.length).split('?')[0].split('#')[0];
  settle((p) => {
    if (p.key !== key) { p.reject(err('The wallet answered another request')); return; }
    const code = params.get('errorCode');
    if (code) {
      const msg = (params.get('errorMessage') || '').slice(0, 160);
      p.reject(code === '4001' ? err('Cancelled in your wallet (rejected)', 4001) : err(`The wallet refused${msg ? `: ${msg}` : ''} (${code.slice(0, 8)})`));
      return;
    }
    p.resolve(params);
  });
  return true;
}
let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  Linking.addEventListener('url', ({ url }) => { takeReturn(url); });
  /* Back in the app without an answer: the person closed the wallet. A
     little grace first, since the link back can arrive just after. */
  AppState.addEventListener('change', (s) => {
    const p = pending;
    if (!p) return;
    if (s !== 'active') { p.away = true; return; }
    if (!p.away) return;
    clearTimeout(p.backTimer);
    p.backTimer = setTimeout(() => { if (pending === p) settle(q => q.reject(err('Cancelled in your wallet (closed)', 4001))); }, BACK_MS);
  });
}

async function ask(spec: Spec, method: string, params: Record<string, string>): Promise<Params> {
  listen();
  if (pending) settle(p => p.reject(err('Another wallet request was started')));
  const key = `${spec.id}/${method}`;
  const q = query({ ...params, redirect_link: RETURN + key });
  const answer = new Promise<Params>((resolve, reject) => {
    pending = { key, resolve, reject, away: false, backTimer: null,
      timer: setTimeout(() => settle(p => p.reject(err('The wallet did not answer in time'))), ANSWER_MS) };
  });
  try {
    await Linking.openURL(`${spec.base}${method}?${q}`);
  } catch {
    settle(p => p.reject(Object.assign(err(`${spec.name} is not installed on this phone.`), { code: 'no_wallet', wallet: spec.id })));
  }
  return answer;
}

/* ---- a Solana transaction's parts, read without a Solana library ---- */
function shortvec(b: Uint8Array, at: number): [number, number] {
  let len = 0, size = 0;
  for (;;) {
    if (at + size >= b.length) throw err('Not a transaction');
    const x = b[at + size];
    len |= (x & 0x7f) << (7 * size);
    size++;
    if (!(x & 0x80)) break;
    if (size > 3) throw err('Not a transaction');
  }
  return [len, size];
}
function parts(tx: Uint8Array) {
  const [n, size] = shortvec(tx, 0);
  const start = size + n * 64;
  if (n < 1 || start >= tx.length) throw err('Not a transaction');
  const sigs: Uint8Array[] = [];
  for (let i = 0; i < n; i++) sigs.push(tx.subarray(size + i * 64, size + (i + 1) * 64));
  return { sigs, message: tx.subarray(start) };
}
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

export function createDeeplinkWallet(spec: Spec) {
  let accounts: StdAccount[] = [];
  let link: { secret: Uint8Array; pub: Uint8Array; shared: Uint8Array; session: string } | null = null;
  const listeners = new Set<(p: { accounts?: readonly StdAccount[] }) => void>();
  const emit = () => { for (const fn of listeners) { try { fn({ accounts }); } catch { /* a listener's problem */ } } };

  const open = (p: Params) => {
    if (!link) throw err('Not connected');
    const data = p.get('data'), nonce = p.get('nonce');
    if (!data || !nonce) throw err('The wallet sent an empty answer');
    const plain = nacl.box.open.after(bs58.decode(data), bs58.decode(nonce), link.shared);
    if (!plain) throw err('The wallet\'s answer could not be read');
    return JSON.parse(new TextDecoder().decode(plain));
  };
  const seal = (payload: object) => {
    if (!link) throw err(`Connect ${spec.name} first`);
    const nonce = nacl.randomBytes(24);
    const box = nacl.box.after(new TextEncoder().encode(JSON.stringify(payload)), nonce, link.shared);
    return { dapp_encryption_public_key: bs58.encode(link.pub), nonce: bs58.encode(nonce), payload: bs58.encode(box) };
  };
  const mine = (account: StdAccount) => {
    if (!link || !accounts.length || accounts[0].address !== account.address) throw err(`${spec.name} is not connected with that account`);
    return accounts[0];
  };
  const drop = () => { link = null; accounts = []; emit(); };

  const wallet = {
    version: '1.0.0' as const,
    name: spec.name,
    icon: spec.icon,
    chains: Object.freeze([CHAIN]),
    get accounts() { return accounts; },
    features: Object.freeze({
      'standard:connect': Object.freeze({
        version: '1.0.0',
        async connect() {
          const kp = nacl.box.keyPair();
          const p = await ask(spec, 'connect', { app_url: APP_URL, dapp_encryption_public_key: bs58.encode(kp.publicKey), cluster: 'mainnet-beta' });
          const theirs = p.get(spec.keyParam);
          if (!theirs) throw err('The wallet sent no key');
          link = { secret: kp.secretKey, pub: kp.publicKey, shared: nacl.box.before(bs58.decode(theirs), kp.secretKey), session: '' };
          let d: any;
          try { d = open(p); } catch (e) { link = null; throw e; }
          const pub = bs58.decode(String(d && d.public_key || ''));
          if (pub.length !== 32 || typeof d.session !== 'string' || !d.session) { link = null; throw err('The wallet shared no Solana account'); }
          link.session = d.session;
          accounts = [Object.freeze({ address: bs58.encode(pub), publicKey: pub, chains: Object.freeze([CHAIN]), features: Object.freeze(['solana:signTransaction', 'solana:signMessage']) })];
          emit();
          return { accounts };
        },
      }),
      'standard:disconnect': Object.freeze({
        version: '1.0.0',
        /* Forgotten here at once. The wallet keeps its own list of connected
           apps (Phantom: Settings > Connected apps); opening it only to say
           goodbye would take the person out of the app for nothing. */
        async disconnect() { drop(); },
      }),
      'standard:events': Object.freeze({
        version: '1.0.0',
        on(event: string, fn: (p: any) => void) {
          if (event !== 'change') return () => {};
          listeners.add(fn);
          return () => { listeners.delete(fn); };
        },
      }),
      'solana:signTransaction': Object.freeze({
        version: '1.0.0',
        supportedTransactionVersions: Object.freeze(['legacy', 0]),
        async signTransaction(...inputs: { account: StdAccount; transaction: Uint8Array; chain?: string }[]) {
          if (inputs.length !== 1) throw err('One transaction at a time');
          const { account, transaction, chain } = inputs[0];
          if (chain && chain !== CHAIN) throw err('Mainnet only');
          if (!(transaction instanceof Uint8Array) || !transaction.length) throw err('No transaction to sign');
          const me = mine(account);
          const sent = parts(transaction);
          const d = open(await ask(spec, 'signTransaction', seal({ transaction: bs58.encode(transaction), session: link!.session })));
          const signed = bs58.decode(String(d && d.transaction || ''));
          const got = parts(signed);
          /* exactly what was checked, signed by this account's key */
          if (!same(got.message, sent.message) || got.sigs.length !== sent.sigs.length) throw err(`${spec.name} changed the transaction. Nothing was sent.`);
          if (!got.sigs.some(s => nacl.sign.detached.verify(got.message, s, me.publicKey))) throw err(`${spec.name} did not sign with the connected account. Nothing was sent.`);
          return [{ signedTransaction: signed }];
        },
      }),
      'solana:signMessage': Object.freeze({
        version: '1.0.0',
        async signMessage(...inputs: { account: StdAccount; message: Uint8Array }[]) {
          if (inputs.length !== 1) throw err('One message at a time');
          const { account, message } = inputs[0];
          const me = mine(account);
          const d = open(await ask(spec, 'signMessage', seal({ message: bs58.encode(message), session: link!.session, display: 'utf8' })));
          const sig = bs58.decode(String(d && d.signature || ''));
          if (sig.length !== 64 || !nacl.sign.detached.verify(message, sig, me.publicKey)) throw err(`${spec.name} returned a signature that does not match the connected account`);
          return [{ signedMessage: message, signature: sig }];
        },
      }),
    }),
  };
  return Object.freeze(wallet);
}
