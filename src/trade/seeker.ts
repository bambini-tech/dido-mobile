/* Seeker Connect as a Wallet Standard wallet: the Seeker's own wallet (Seed
 * Vault), one tap away.
 *
 * Seeker Connect (@solana-mobile/seeker-connect-react-native, Solana
 * Mobile's SDK) is a layer over Mobile Wallet Adapter that goes straight to
 * the wallet a Solana Mobile certified phone ships with, instead of the
 * generic MWA chooser. On a phone where it answers `certified` (a Seeker),
 * the app offers it first, as "Connect with Seeker"; on any other phone it
 * is never registered, and Phantom, Solflare and plain MWA stay the way in
 * (./deeplink.ts, ./mwa.ts, ui/WalletChooser.tsx).
 *
 * DiDo's wallet layer (wallet.js, extracted unchanged) finds it through the
 * Wallet Standard like any other wallet and signs through
 * `solana:signTransaction` and `solana:signMessage`. Nothing here holds a
 * key or builds a transaction: the bytes signed are the bytes wallet.js
 * passes in after DiDo's transaction check, and what the wallet hands back
 * is checked again (./signed.ts) before it is used, as for every wallet.
 *
 * The session: Seeker Connect keeps the wallet's authorization on the phone
 * (its own storage), so after the first approval a tap on "Connect with
 * Seeker" reconnects without another Seed Vault prompt, also after a
 * restart. It is still a tap: nothing connects by itself when the app opens
 * (DiDo's rule, "every connection is the user's click"). Disconnect forgets
 * it on the phone. Decided 2026-12-13 by the owner: the seamless Seeker
 * route on a Seeker, the best route for each other phone.
 */
import { SeekerConnect, SeekerConnectError } from '@solana-mobile/seeker-connect-react-native';
import bs58 from 'bs58';
import { checkSignature, checkSignedTx, txParts } from './signed';

const CHAIN = 'solana:mainnet';
export const SEEKER_NAME = 'Seeker';
/* MWA wants an absolute https identity: the Seeker's wallet has been seen
   ending the session for a custom scheme (the SDK's own README). */
const IDENTITY = Object.freeze({ name: 'DiDo', uri: 'https://dido.surf', icon: 'favicon-256.png' });
/* An ink mark (the phone with a key, as for Mobile Wallet), as a data: image: wallet.js takes only data: icons. */
const ICON = 'data:image/svg+xml;base64,' + btoa(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0c0d10"/>'
  + '<rect x="20" y="10" width="24" height="44" rx="5" fill="none" stroke="#ededec" stroke-width="3.5"/>'
  + '<circle cx="32" cy="30" r="5" fill="none" stroke="#ededec" stroke-width="3"/><path d="M32 35v9m0-4h4" stroke="#ededec" stroke-width="3" fill="none"/></svg>',
);

type StdAccount = Readonly<{ address: string; publicKey: Uint8Array; chains: readonly string[]; features: readonly string[]; label?: string }>;
/** The part of the SDK this wallet uses (a stand-in in the tests). */
export type SeekerSdk = Pick<typeof SeekerConnect, 'configure' | 'walletAvailability' | 'restore' | 'connect' | 'signMessages' | 'signTransactions' | 'disconnect'>;

/* What wallet.js reads as "the person said no" (code 4001), and the other failures in plain words. */
function walletError(e: any): Error {
  const out = (message: string, c?: number | string) => Object.assign(new Error(message), c != null ? { code: c } : {});
  const code = e && typeof e.code === 'string' ? e.code : '';
  if (e instanceof SeekerConnectError || code) {
    if (code === 'authorization-declined' || code === 'request-declined' || code === 'cancelled') return out('Cancelled in your wallet (rejected)', 4001);
    if (code === 'session-closed') return out('Cancelled in your wallet (closed)', 4001);
    if (code === 'no-wallet-found') return out('No Solana wallet app on this phone. Install one that supports Mobile Wallet Adapter.', 'no_wallet');
    if (code === 'association-failed') return out('The Seeker wallet did not answer in time');
    if (code === 'no-activity') return out('DiDo was not in front: open it and try again');
  }
  return e instanceof Error ? e : new Error(String(e));
}

/** The account as wallet.js reads it, from the SDK's: the address must be the key it names. */
function toAccount(a: any): StdAccount {
  const pub = a && a.publicKey instanceof Uint8Array ? a.publicKey : null;
  if (!pub || pub.length !== 32 || bs58.encode(pub) !== String(a.address)) throw new Error('The wallet shared an address that is not a Solana key');
  return Object.freeze({
    address: bs58.encode(pub), publicKey: pub, chains: Object.freeze([CHAIN]),
    features: Object.freeze(['solana:signTransaction', 'solana:signMessage']),
    label: typeof a.label === 'string' ? a.label.slice(0, 40) : undefined,
  });
}

/** Whether this phone's own wallet is a Solana Mobile certified one (a
 *  Seeker's Seed Vault): `certified`, else `other` or `none`. Asked once,
 *  without launching anything; any failure reads as "not a Seeker". */
let availability: Promise<'certified' | 'other' | 'none'> | null = null;
export function seekerAvailability(sdk: SeekerSdk = SeekerConnect): Promise<'certified' | 'other' | 'none'> {
  if (!availability) {
    availability = (async () => {
      try {
        await sdk.configure({ identity: IDENTITY, chain: CHAIN });
        const a = await sdk.walletAvailability();
        return a === 'certified' || a === 'other' ? a : 'none';
      } catch { return 'none' as const; }
    })();
  }
  return availability;
}
/** For the tests: ask again. */
export function resetSeekerAvailability() { availability = null; }

export function createSeekerWallet(sdk: SeekerSdk = SeekerConnect) {
  let accounts: StdAccount[] = [];
  const listeners = new Set<(p: { accounts?: readonly StdAccount[] }) => void>();
  const emit = () => { for (const fn of listeners) { try { fn({ accounts }); } catch { /* a listener's problem */ } } };

  /* Before every signature: the authorization the SDK holds must still name
     the account that connected (wallet.js ends the session on a switch). */
  async function still(expect: StdAccount): Promise<StdAccount> {
    const auth = await sdk.restore();
    const list = auth && Array.isArray(auth.accounts) ? auth.accounts.map(toAccount) : [];
    const me = list.find(a => a.address === expect.address);
    if (!me) {
      accounts = list; emit();
      throw new Error(list.length ? 'The wallet is on another account now' : 'Not connected to the Seeker wallet any more: connect again');
    }
    return me;
  }

  const wallet = {
    version: '1.0.0' as const,
    name: SEEKER_NAME,
    icon: ICON,
    chains: Object.freeze([CHAIN]),
    get accounts() { return accounts; },
    features: Object.freeze({
      'standard:connect': Object.freeze({
        version: '1.0.0',
        async connect() {
          try {
            await seekerAvailability(sdk); // configured
            // The cached authorization when there is one (no prompt), else the wallet's approval.
            const auth = await sdk.connect();
            const list = (auth && Array.isArray(auth.accounts) ? auth.accounts : []).map(toAccount);
            if (!list.length) throw new Error('The wallet shared no Solana account');
            accounts = [list[0]]; emit();
            return { accounts };
          } catch (e) { throw walletError(e); }
        },
      }),
      'standard:disconnect': Object.freeze({
        version: '1.0.0',
        async disconnect() {
          accounts = []; emit();
          try { await sdk.disconnect(); } catch { /* forgotten on the next connect's own check */ }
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
          try {
            const me = await still(account);
            const out = await sdk.signTransactions([transaction]);
            const signed = out && out[0];
            if (!(signed instanceof Uint8Array)) throw new Error('The wallet returned no signed transaction');
            /* exactly what was checked (or only the wallet's guards added), signed by this account's key (./signed.ts) */
            return [{ signedTransaction: checkSignedTx(transaction, signed, me.publicKey, me.address, 'The wallet') }];
          } catch (e) { throw walletError(e); }
        },
      }),
      'solana:signMessage': Object.freeze({
        version: '1.0.0',
        async signMessage(...inputs: { account: StdAccount; message: Uint8Array }[]) {
          if (inputs.length !== 1) throw new Error('One message at a time');
          const { account, message } = inputs[0];
          try {
            const me = await still(account);
            const out = await sdk.signMessages([me.address], [message]);
            const bytes = out && out[0];
            // MWA returns the message with the signature after it: the last 64 bytes.
            if (!(bytes instanceof Uint8Array) || bytes.length < 64) throw new Error('The wallet returned no signature');
            return [{ signedMessage: message, signature: checkSignature(message, bytes.slice(bytes.length - 64), me.publicKey, 'The wallet') }];
          } catch (e) { throw walletError(e); }
        },
      }),
    }),
  };
  return Object.freeze(wallet);
}
