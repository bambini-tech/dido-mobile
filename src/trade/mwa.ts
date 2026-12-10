/* Mobile Wallet Adapter as a Wallet Standard wallet.
 *
 * DiDo's wallet layer (dido/src/trade/wallet.js, extracted unchanged) finds
 * Solana wallets through the Wallet Standard and signs through
 * `solana:signTransaction` and `solana:signMessage`. On the phone the wallet
 * is another app (the Seeker's Seed Vault, Phantom, Solflare, ...), reached
 * through Mobile Wallet Adapter: each feature below is one `transact()`
 * session, in which the wallet app shows its own prompt and the person
 * approves there. Nothing here holds a key.
 *
 * The bytes signed are exactly the bytes wallet.js passes in, after DiDo's
 * transaction check (verify.js) read them; nothing here builds or changes a
 * transaction. What the wallet hands back is checked before it is used
 * (./signed.ts): the message that was checked (or only the wallet's own
 * guards added, as DiDo's own test decides), signed by the connected key;
 * a message signature that verifies against it.
 *
 * The wallet's auth token (MWA's "this app may ask again") lives in memory
 * for this run of the app only, like DiDo's rule for the browser: the last
 * wallet's id may be remembered, never a session with it.
 */
import {
  transact,
  SolanaMobileWalletAdapterError,
  SolanaMobileWalletAdapterErrorCode,
  SolanaMobileWalletAdapterProtocolError,
  SolanaMobileWalletAdapterProtocolErrorCode,
} from '@solana-mobile/mobile-wallet-adapter-protocol';
import bs58 from 'bs58';
import { checkSignature, checkSignedTx, txParts } from './signed';

const CHAIN = 'solana:mainnet';
export const MWA_NAME = 'Mobile Wallet';
const IDENTITY = Object.freeze({ name: 'DiDo', uri: 'https://dido.surf', icon: 'favicon-256.png' });
/* A plain ink mark (a phone with a key), as a data: image: wallet.js takes
   only data: icons. */
const ICON = 'data:image/svg+xml;base64,' + btoa(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0c0d10"/>'
  + '<rect x="20" y="10" width="24" height="44" rx="5" fill="none" stroke="#ededec" stroke-width="3.5"/>'
  + '<circle cx="32" cy="30" r="5" fill="none" stroke="#ededec" stroke-width="3"/><path d="M32 35v9m0-4h4" stroke="#ededec" stroke-width="3" fill="none"/></svg>',
);

const b64 = {
  enc(bytes: Uint8Array) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
    return btoa(bin);
  },
  dec(s: string) {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  },
};

type StdAccount = Readonly<{ address: string; publicKey: Uint8Array; chains: readonly string[]; features: readonly string[]; label?: string }>;

/* What wallet.js reads as "the person said no" (code 4001, or /reject|cancel/),
   and the other failures in plain words. */
function walletError(e: any): Error {
  const code = e && e.code;
  const out = (message: string, c?: number) => Object.assign(new Error(message), c ? { code: c } : {});
  if (e instanceof SolanaMobileWalletAdapterProtocolError) {
    if (code === SolanaMobileWalletAdapterProtocolErrorCode.ERROR_AUTHORIZATION_FAILED || code === SolanaMobileWalletAdapterProtocolErrorCode.ERROR_NOT_SIGNED) return out('Cancelled in your wallet (rejected)', 4001);
    return out(`The wallet refused: ${String(e.message || code).slice(0, 120)}`);
  }
  if (e instanceof SolanaMobileWalletAdapterError) {
    if (code === SolanaMobileWalletAdapterErrorCode.ERROR_WALLET_NOT_FOUND) return Object.assign(out('No Solana wallet app on this phone. Install one that supports Mobile Wallet Adapter.'), { code: 'no_wallet' });
    if (code === SolanaMobileWalletAdapterErrorCode.ERROR_SESSION_CLOSED || code === SolanaMobileWalletAdapterErrorCode.ERROR_ASSOCIATION_CANCELLED) return out('Cancelled in your wallet (closed)', 4001);
    if (code === SolanaMobileWalletAdapterErrorCode.ERROR_SESSION_TIMEOUT) return out('The wallet did not answer in time');
  }
  return e instanceof Error ? e : new Error(String(e));
}

export function createMwaWallet() {
  let accounts: StdAccount[] = [];
  let authToken: string | null = null;
  const listeners = new Set<(p: { accounts?: readonly StdAccount[] }) => void>();
  const emit = () => { for (const fn of listeners) { try { fn({ accounts }); } catch { /* a listener's problem */ } } };

  const toAccount = (a: any): StdAccount => {
    const pub = b64.dec(String(a.address));
    if (pub.length !== 32) throw new Error('The wallet shared an address that is not a Solana key');
    return Object.freeze({
      address: bs58.encode(pub), publicKey: pub, chains: Object.freeze([CHAIN]),
      features: Object.freeze(['solana:signTransaction', 'solana:signMessage']),
      label: typeof a.label === 'string' ? a.label.slice(0, 40) : undefined,
    });
  };

  /* One session: authorize again with the token when there is one (no
     second prompt in most wallets), then `fn`. The account the wallet
     authorizes must still be the one connected. */
  async function session<T>(fn: (w: any, account: StdAccount) => Promise<T>, expect?: StdAccount): Promise<T> {
    try {
      return await transact(async (w: any) => {
        const r = await w.authorize({ identity: IDENTITY, chain: CHAIN, ...(authToken ? { auth_token: authToken } : {}) });
        authToken = r.auth_token;
        const list = (r.accounts || []).map(toAccount);
        if (!list.length) throw new Error('The wallet shared no Solana account');
        const pick = expect ? list.find((a: StdAccount) => a.address === expect.address) : list[0];
        if (!pick) {
          accounts = list; emit(); // wallet.js ends the session it held for the old account
          throw new Error('The wallet is on another account now');
        }
        if (!expect) { accounts = [pick]; emit(); }
        return fn(w, pick);
      });
    } catch (e) {
      /* The wallet no longer knows this app's token (revoked in the wallet,
         or expired): forgotten, so the next tap authorizes afresh instead of
         failing the same way until the app restarts. */
      if (e instanceof SolanaMobileWalletAdapterProtocolError && (e as any).code === SolanaMobileWalletAdapterProtocolErrorCode.ERROR_AUTHORIZATION_FAILED) authToken = null;
      throw walletError(e);
    }
  }

  const wallet = {
    version: '1.0.0' as const,
    name: MWA_NAME,
    icon: ICON,
    chains: Object.freeze([CHAIN]),
    get accounts() { return accounts; },
    features: Object.freeze({
      'standard:connect': Object.freeze({
        version: '1.0.0',
        async connect() { await session(async () => undefined); return { accounts }; },
      }),
      'standard:disconnect': Object.freeze({
        version: '1.0.0',
        async disconnect() {
          const t = authToken;
          authToken = null; accounts = []; emit();
          if (t) { try { await transact((w: any) => w.deauthorize({ auth_token: t })); } catch { /* the wallet forgets on its own */ } }
        },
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
          if (inputs.length !== 1) throw new Error('One transaction at a time');
          const { account, transaction, chain } = inputs[0];
          if (chain && chain !== CHAIN) throw new Error('Mainnet only');
          if (!(transaction instanceof Uint8Array) || !transaction.length) throw new Error('No transaction to sign');
          txParts(transaction);   // a transaction, before the wallet is asked
          const signed = await session(async (w, me) => {
            const r = await w.signTransactions({ payloads: [b64.enc(transaction)] });
            const p = r && r.signed_payloads && r.signed_payloads[0];
            if (typeof p !== 'string') throw new Error('The wallet returned no signed transaction');
            /* exactly what was checked (or only the wallet's guards added), signed by this account's key (./signed.ts) */
            return checkSignedTx(transaction, b64.dec(p), me.publicKey, me.address, 'The wallet');
          }, account);
          return [{ signedTransaction: signed }];
        },
      }),
      'solana:signMessage': Object.freeze({
        version: '1.0.0',
        async signMessage(...inputs: { account: StdAccount; message: Uint8Array }[]) {
          if (inputs.length !== 1) throw new Error('One message at a time');
          const { account, message } = inputs[0];
          const out = await session(async (w, me) => {
            const r = await w.signMessages({ addresses: [b64.enc(me.publicKey)], payloads: [b64.enc(message)] });
            const p = r && r.signed_payloads && r.signed_payloads[0];
            if (typeof p !== 'string') throw new Error('The wallet returned no signature');
            // MWA returns the message with the signature after it: the last 64 bytes.
            const bytes = b64.dec(p);
            if (bytes.length < 64) throw new Error('The wallet returned no signature');
            return checkSignature(message, bytes.slice(bytes.length - 64), me.publicKey, 'The wallet');
          }, account);
          return [{ signedMessage: message, signature: out }];
        },
      }),
    }),
  };
  return Object.freeze(wallet);
}
