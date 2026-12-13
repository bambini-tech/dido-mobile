/* Seeker Connect (src/trade/seeker.ts), against the Seeker's wallet played
 * here through a stand-in for the SDK:
 *
 *   - the phone's answer decides: only `certified` (a Seeker) offers it;
 *     a failure reads as "not a Seeker", never as an error on any phone
 *   - connect takes the account the SDK's authorization names, its address
 *     the key it carries
 *   - signTransaction / signMessage: the same checks as every wallet
 *     (./signed.ts): signed by the connected key, the message unchanged
 *   - before a signature, the held authorization must still name the
 *     account that connected; the wallet's "no" is wallet.js's 4001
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
class SeekerConnectError extends Error { constructor(code, message) { super(message); this.code = code; } }
const signed = compile('../src/trade/signed.ts', { tweetnacl: nacl });
const M = compile('../src/trade/seeker.ts', {
  '@solana-mobile/seeker-connect-react-native': { SeekerConnect: {}, SeekerConnectError },
  bs58: require('bs58'), './signed': signed,
});

/* the Seeker's wallet: one account, its key; the SDK's calls as the package types them */
function seekerSdk(availability = 'certified') {
  const owner = nacl.sign.keyPair();
  const acct = () => ({ address: bs58.encode(owner.publicKey), publicKey: Uint8Array.from(owner.publicKey), label: 'Seed Vault' });
  const app = {
    owner, held: null, configured: null, declined: false,
    sign: (t) => { const out = Uint8Array.from(t); out.set(nacl.sign.detached(t.subarray(65), owner.secretKey), 1); return out; },
  };
  app.sdk = {
    async configure(c) { app.configured = c; },
    async walletAvailability() { if (availability instanceof Error) throw availability; return availability; },
    async restore() { return app.held; },
    async connect() {
      if (app.declined) throw new SeekerConnectError('authorization-declined', 'declined');
      app.held = app.held || { accounts: [acct()], authToken: 't', chain: 'solana:mainnet', capabilities: { supportedTransactionVersions: ['legacy', 0], features: [], supportsSignAndSendTransactions: true } };
      return app.held;
    },
    async signTransactions(p) { return p.map((t) => app.sign(t)); },
    async signMessages(addresses, p) { return p.map((m) => Uint8Array.from([...m, ...nacl.sign.detached(m, owner.secretKey)])); },
    async disconnect() { app.held = null; },
  };
  return app;
}
const MSG = Uint8Array.from({ length: 90 }, (_, i) => (i * 7) & 0xff);
const tx = (m) => Uint8Array.from([1, ...new Uint8Array(64), ...m]);

test('only a certified wallet makes it a Seeker; a failure is "none", configured with an https identity', async () => {
  for (const [said, want] of [['certified', 'certified'], ['other', 'other'], ['none', 'none'], [new Error('no module'), 'none']]) {
    M.resetSeekerAvailability();
    const app = seekerSdk(said);
    assert.equal(await M.seekerAvailability(app.sdk), want);
    if (!(said instanceof Error)) assert.match(app.configured.identity.uri, /^https:\/\//);
  }
  M.resetSeekerAvailability();
});

test('connect: the authorized account, then a transaction signed by its key comes back', async () => {
  const app = seekerSdk();
  const w = M.createSeekerWallet(app.sdk);
  const { accounts: [account] } = await w.features['standard:connect'].connect();
  assert.equal(account.address, bs58.encode(app.owner.publicKey));
  const [r] = await w.features['solana:signTransaction'].signTransaction({ account, transaction: tx(MSG), chain: 'solana:mainnet' });
  assert.ok(nacl.sign.detached.verify(MSG, r.signedTransaction.subarray(1, 65), app.owner.publicKey));
  M.resetSeekerAvailability();
});

test('signTransaction: another key or a changed message is refused', async () => {
  const app = seekerSdk();
  const w = M.createSeekerWallet(app.sdk);
  const { accounts: [account] } = await w.features['standard:connect'].connect();
  const other = nacl.sign.keyPair();
  app.sign = (t) => { const out = Uint8Array.from(t); out.set(nacl.sign.detached(t.subarray(65), other.secretKey), 1); return out; };
  await assert.rejects(w.features['solana:signTransaction'].signTransaction({ account, transaction: tx(MSG) }), /did not sign with the connected account/);
  const changed = Uint8Array.from([...MSG, 9]);
  app.sign = () => { const t = tx(changed); t.set(nacl.sign.detached(changed, app.owner.secretKey), 1); return t; };
  signed.setGuardCheck(() => false);
  try {
    await assert.rejects(w.features['solana:signTransaction'].signTransaction({ account, transaction: tx(MSG) }), /changed the transaction/);
  } finally { signed.setGuardCheck(null); }
  M.resetSeekerAvailability();
});

test('signMessage: the signature verifies against the account', async () => {
  const app = seekerSdk();
  const w = M.createSeekerWallet(app.sdk);
  const { accounts: [account] } = await w.features['standard:connect'].connect();
  const [r] = await w.features['solana:signMessage'].signMessage({ account, message: MSG });
  assert.ok(nacl.sign.detached.verify(MSG, r.signature, app.owner.publicKey));
  M.resetSeekerAvailability();
});

test('a signature after the authorization was forgotten, or for another account, is refused before the wallet is asked', async () => {
  const app = seekerSdk();
  const w = M.createSeekerWallet(app.sdk);
  const { accounts: [account] } = await w.features['standard:connect'].connect();
  let asked = 0;
  const sign = app.sdk.signTransactions;
  app.sdk.signTransactions = async (p) => { asked++; return sign(p); };
  app.held = null;   // forgotten (disconnected elsewhere)
  await assert.rejects(w.features['solana:signTransaction'].signTransaction({ account, transaction: tx(MSG) }), /connect again/);
  const someone = nacl.sign.keyPair();
  app.held = { accounts: [{ address: bs58.encode(someone.publicKey), publicKey: someone.publicKey }] };
  await assert.rejects(w.features['solana:signTransaction'].signTransaction({ account, transaction: tx(MSG) }), /another account/);
  assert.equal(asked, 0);
  M.resetSeekerAvailability();
});

test('the wallet saying no is a cancel (4001); disconnect forgets the authorization', async () => {
  const app = seekerSdk();
  app.declined = true;
  const w = M.createSeekerWallet(app.sdk);
  await assert.rejects(w.features['standard:connect'].connect(), (e) => e.code === 4001);
  app.declined = false;
  await w.features['standard:connect'].connect();
  assert.ok(app.held);
  await w.features['standard:disconnect'].disconnect();
  assert.equal(app.held, null);
  assert.equal(w.accounts.length, 0);
  M.resetSeekerAvailability();
});

test('an address that is not the key it carries is refused', async () => {
  const app = seekerSdk();
  const other = nacl.sign.keyPair();
  app.held = { accounts: [{ address: bs58.encode(other.publicKey), publicKey: app.owner.publicKey }] };
  const w = M.createSeekerWallet(app.sdk);
  await assert.rejects(w.features['standard:connect'].connect(), /not a Solana key/);
  M.resetSeekerAvailability();
});
