/* Mobile Wallet Adapter (src/trade/mwa.ts), against a wallet played here
 * through a stand-in for the protocol's `transact` (the Seeker's Seed Vault,
 * Phantom or Solflare would answer the same calls):
 *
 *   - signTransaction: the answer must carry the message sent, signed by the
 *     authorized account's key; another key, another number of signatures
 *     or a changed message is refused, unless the change is nothing but the
 *     wallet's own guards, as DiDo's own test decides
 *   - signMessage: the signature (the last 64 bytes MWA returns) must verify
 *     against the account's key
 *   - a token the wallet no longer knows is forgotten, so the next tap
 *     authorizes afresh (0.18.1)
 *
 *   node --test test/
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const ts = require('typescript');
const nacl = require('tweetnacl');
const bs58 = require('bs58').default || require('bs58');

function compile(rel, mods) {
  const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', js)((m) => mods[m] ?? require(m), module, module.exports);
  return module.exports;
}

class ProtocolError extends Error { constructor(code, message) { super(message); this.code = code; } }
class AdapterError extends Error { constructor(code, message) { super(message); this.code = code; } }
const PCODE = { ERROR_AUTHORIZATION_FAILED: -1, ERROR_INVALID_PAYLOADS: -2, ERROR_NOT_SIGNED: -3 };
const ACODE = { ERROR_WALLET_NOT_FOUND: 'ERROR_WALLET_NOT_FOUND', ERROR_SESSION_CLOSED: 'ERROR_SESSION_CLOSED', ERROR_ASSOCIATION_CANCELLED: 'ERROR_ASSOCIATION_CANCELLED', ERROR_SESSION_TIMEOUT: 'ERROR_SESSION_TIMEOUT' };
const b64 = (u8) => Buffer.from(u8).toString('base64');

/* the wallet app: one account, its key; `sign` decides what it hands back */
function walletApp() {
  const owner = nacl.sign.keyPair();
  const seen = { authorize: [] };
  const app = {
    owner, seen,
    staleToken: false,
    sign: (t) => { const out = Uint8Array.from(t); out.set(nacl.sign.detached(t.subarray(65), owner.secretKey), 1); return out; },
    signMsg: (m) => Uint8Array.from([...m, ...nacl.sign.detached(m, owner.secretKey)]),
  };
  const w = {
    async authorize(p) {
      seen.authorize.push(p);
      if (p.auth_token && app.staleToken) throw new ProtocolError(PCODE.ERROR_AUTHORIZATION_FAILED, 'auth token not valid');
      return { auth_token: 'tok-' + seen.authorize.length, accounts: [{ address: b64(owner.publicKey), label: 'Main' }] };
    },
    async signTransactions({ payloads }) { return { signed_payloads: payloads.map((p) => b64(app.sign(Uint8Array.from(Buffer.from(p, 'base64'))))) }; },
    async signMessages({ payloads }) { return { signed_payloads: payloads.map((p) => b64(app.signMsg(Uint8Array.from(Buffer.from(p, 'base64'))))) }; },
  };
  app.protocol = {
    transact: async (fn) => fn(w),
    SolanaMobileWalletAdapterError: AdapterError, SolanaMobileWalletAdapterErrorCode: ACODE,
    SolanaMobileWalletAdapterProtocolError: ProtocolError, SolanaMobileWalletAdapterProtocolErrorCode: PCODE,
  };
  return app;
}

const signed = compile('../src/trade/signed.ts', { tweetnacl: nacl });
function connectedTo(app) {
  const M = compile('../src/trade/mwa.ts', { '@solana-mobile/mobile-wallet-adapter-protocol': app.protocol, bs58: require('bs58'), './signed': signed });
  return M.createMwaWallet();
}
const MSG = Uint8Array.from({ length: 90 }, (_, i) => (i * 11) & 0xff);
const tx = (m) => Uint8Array.from([1, ...new Uint8Array(64), ...m]);

test('signTransaction: signed by the authorized account comes back', async () => {
  const app = walletApp();
  const w = connectedTo(app);
  const { accounts: [account] } = await w.features['standard:connect'].connect();
  assert.equal(account.address, bs58.encode(app.owner.publicKey));
  const [r] = await w.features['solana:signTransaction'].signTransaction({ account, transaction: tx(MSG), chain: 'solana:mainnet' });
  assert.ok(nacl.sign.detached.verify(MSG, r.signedTransaction.subarray(1, 65), app.owner.publicKey));
});

test('signTransaction: a signature by another key is refused, nothing handed on', async () => {
  const app = walletApp();
  const w = connectedTo(app);
  const { accounts: [account] } = await w.features['standard:connect'].connect();
  const other = nacl.sign.keyPair();
  app.sign = (t) => { const out = Uint8Array.from(t); out.set(nacl.sign.detached(t.subarray(65), other.secretKey), 1); return out; };
  await assert.rejects(w.features['solana:signTransaction'].signTransaction({ account, transaction: tx(MSG) }), /did not sign with the connected account/);
  app.sign = (t) => t;   // handed back unsigned
  await assert.rejects(w.features['solana:signTransaction'].signTransaction({ account, transaction: tx(MSG) }), /did not sign with the connected account/);
});

test('signTransaction: another number of signatures is refused', async () => {
  const app = walletApp();
  const w = connectedTo(app);
  const { accounts: [account] } = await w.features['standard:connect'].connect();
  app.sign = (t) => Uint8Array.from([2, ...nacl.sign.detached(t.subarray(65), app.owner.secretKey), ...new Uint8Array(64), ...t.subarray(65)]);
  await assert.rejects(w.features['solana:signTransaction'].signTransaction({ account, transaction: tx(MSG) }), /changed the transaction/);
});

test('signTransaction: a changed message is refused, even signed by the account', async () => {
  const app = walletApp();
  const w = connectedTo(app);
  const { accounts: [account] } = await w.features['standard:connect'].connect();
  const other = Uint8Array.from([...MSG, 1, 2, 3]);
  app.sign = () => { const t = tx(other); t.set(nacl.sign.detached(other, app.owner.secretKey), 1); return t; };
  signed.setGuardCheck(() => false);   // DiDo's test says: not guards
  try {
    await assert.rejects(w.features['solana:signTransaction'].signTransaction({ account, transaction: tx(MSG) }), /changed the transaction/);
  } finally { signed.setGuardCheck(null); }
});

test("signTransaction: a change DiDo's test calls the wallet's guards is taken, with the quoted transaction and the taker", async () => {
  const app = walletApp();
  const w = connectedTo(app);
  const { accounts: [account] } = await w.features['standard:connect'].connect();
  const guarded = Uint8Array.from([...MSG, 9]);
  app.sign = () => { const t = tx(guarded); t.set(nacl.sign.detached(guarded, app.owner.secretKey), 1); return t; };
  const asked = [];
  signed.setGuardCheck((q, s, taker) => { asked.push({ q, s, taker }); return true; });
  try {
    const [r] = await w.features['solana:signTransaction'].signTransaction({ account, transaction: tx(MSG) });
    assert.deepEqual(r.signedTransaction.subarray(65), guarded);
    assert.equal(asked.length, 1);
    assert.deepEqual(asked[0].q.subarray(65), MSG);
    assert.equal(asked[0].taker, account.address);
  } finally { signed.setGuardCheck(null); }
});

test('signMessage: the last 64 bytes must be the account\'s signature', async () => {
  const app = walletApp();
  const w = connectedTo(app);
  const { accounts: [account] } = await w.features['standard:connect'].connect();
  const text = new TextEncoder().encode('Sign in to DiDo');
  const [r] = await w.features['solana:signMessage'].signMessage({ account, message: text });
  assert.ok(nacl.sign.detached.verify(text, r.signature, app.owner.publicKey));
  app.signMsg = (m) => Uint8Array.from([...m, ...nacl.sign.detached(m, nacl.sign.keyPair().secretKey)]);
  await assert.rejects(w.features['solana:signMessage'].signMessage({ account, message: text }), /does not match the connected account/);
});

test('a token the wallet no longer knows is forgotten: the next tap authorizes afresh', async () => {
  const app = walletApp();
  const w = connectedTo(app);
  const { accounts: [account] } = await w.features['standard:connect'].connect();
  app.staleToken = true;   // revoked in the wallet, or expired
  await assert.rejects(w.features['solana:signMessage'].signMessage({ account, message: MSG }), (e) => e.code === 4001);
  assert.ok(app.seen.authorize.at(-1).auth_token, 'the first try still sent the old token');
  const [r] = await w.features['solana:signMessage'].signMessage({ account, message: MSG });
  assert.equal(app.seen.authorize.at(-1).auth_token, undefined, 'the next one asks without it');
  assert.equal(r.signature.length, 64);
});
