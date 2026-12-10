/* Phantom and Solflare by their app links (src/trade/deeplink.ts), against a
 * wallet played here by the protocol Phantom documents and its reference app
 * uses (NaCl box: x25519, box.before / box.after, a 24-byte nonce, base58 on
 * the wire). The module runs as the app runs it, with React Native's Linking
 * and AppState stood in for:
 *
 *   - connect: the app's key goes out, the wallet's answer is decrypted, the
 *     account and session come in
 *   - signTransaction: what was sent is what is signed, by the connected key;
 *     a wallet that changes the message, signs with another key, or answers
 *     with another number of signatures, is refused. The one change taken:
 *     nothing but the wallet's own guards (Phantom's Lighthouse), as DiDo's
 *     own test decides (VERIFY.guardedOnly), and only once it is handed in
 *   - signMessage: the signature must verify against the connected key
 *   - a "rejected" answer is a 4001; a wallet that is not installed says so
 *   - the person coming back without an answer cancels the request
 *
 *   node --test test/
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { randomFillSync } from 'node:crypto';
const require = createRequire(import.meta.url);
const ts = require('typescript');
const nacl = require('tweetnacl');
const bs58 = require('bs58').default || require('bs58');

/* ---- the module, compiled as Metro would, with the phone stood in for ---- */
function compile(rel, mods) {
  const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', js)((m) => mods[m] ?? require(m), module, module.exports);
  return module.exports;
}
const signed = compile('../src/trade/signed.ts', { tweetnacl: nacl });
function load() {
  const phone = { opened: [], urlFns: [], stateFns: [], fail: false };
  const RN = {
    Linking: {
      addEventListener: (_e, fn) => { phone.urlFns.push(fn); return { remove() {} }; },
      openURL: async (u) => { if (phone.fail) throw new Error('No Activity found'); phone.opened.push(u); },
    },
    AppState: { addEventListener: (_e, fn) => { phone.stateFns.push(fn); return { remove() {} }; } },
  };
  const mods = { 'react-native': RN, 'expo-crypto': { getRandomValues: (a) => randomFillSync(a) }, tweetnacl: nacl, bs58: require('bs58'), './signed': signed };
  return { M: compile('../src/trade/deeplink.ts', mods), phone };
}

const q = (url) => Object.fromEntries(url.split('?')[1].split('&').map(kv => kv.split('=').map(decodeURIComponent)));
const tick = () => new Promise(r => setTimeout(r, 0));

/* ---- the wallet's side ---- */
function walletFor(phone, M, keyParam) {
  const kp = nacl.box.keyPair();
  const owner = nacl.sign.keyPair();
  let shared = null;
  const answer = (url, params) => {
    const ret = q(url).redirect_link;
    const back = `${ret}?${Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
    for (const fn of phone.urlFns) fn({ url: back });
  };
  const seal = (obj) => {
    const nonce = nacl.randomBytes(24);
    return { nonce: bs58.encode(nonce), data: bs58.encode(nacl.box.after(Buffer.from(JSON.stringify(obj)), nonce, shared)) };
  };
  const read = (p) => JSON.parse(Buffer.from(nacl.box.open.after(bs58.decode(p.payload), bs58.decode(p.nonce), shared)).toString('utf8'));
  return {
    owner,
    connect(url) {
      const p = q(url);
      assert.equal(p.cluster, 'mainnet-beta');
      assert.equal(p.app_url, 'https://dido.surf');
      assert.match(p.redirect_link, /^dido:\/\/w\/(phantom|solflare)\/connect$/);
      shared = nacl.box.before(bs58.decode(p.dapp_encryption_public_key), kp.secretKey);
      answer(url, { [keyParam]: bs58.encode(kp.publicKey), ...seal({ public_key: bs58.encode(owner.publicKey), session: 'sess-1' }) });
    },
    read(url) { return read(q(url)); },
    reply(url, obj) { answer(url, seal(obj)); },
    reject(url) { answer(url, { errorCode: '4001', errorMessage: 'User rejected the request.' }); },
  };
}

/* a legacy transaction: one signature slot, then the message */
function tx(message) { return Uint8Array.from([1, ...new Uint8Array(64), ...message]); }
function signTx(t, key) {
  const msg = t.subarray(65);
  const out = Uint8Array.from(t);
  out.set(nacl.sign.detached(msg, key), 1);
  return out;
}
const MSG = Uint8Array.from({ length: 120 }, (_, i) => (i * 7) & 0xff);

async function connected(id = 'phantom') {
  const { M, phone } = load();
  const spec = M.DEEPLINK_WALLETS.find(w => w.id === id);
  const w = M.createDeeplinkWallet(spec);
  const wal = walletFor(phone, M, spec.keyParam);
  const p = w.features['standard:connect'].connect();
  await tick();
  wal.connect(phone.opened.at(-1));
  const r = await p;
  return { M, phone, w, wal, account: r.accounts[0], spec };
}

test('connect: the account and session come back through the encrypted answer', async () => {
  const { phone, account, wal } = await connected();
  assert.ok(phone.opened[0].startsWith('phantom://v1/connect?'));
  assert.equal(account.address, bs58.encode(wal.owner.publicKey));
  assert.deepEqual(account.chains, ['solana:mainnet']);
});

test('Solflare: its own link and its own key parameter', async () => {
  const { phone, account, wal } = await connected('solflare');
  assert.ok(phone.opened[0].startsWith('https://solflare.com/ul/v1/connect?'));
  assert.equal(account.address, bs58.encode(wal.owner.publicKey));
});

test('signTransaction: what was sent is what is signed, by the connected key', async () => {
  const { phone, w, wal, account } = await connected();
  const t = tx(MSG);
  const p = w.features['solana:signTransaction'].signTransaction({ account, transaction: t, chain: 'solana:mainnet' });
  await tick();
  const url = phone.opened.at(-1);
  assert.ok(url.startsWith('phantom://v1/signTransaction?'));
  const got = wal.read(url);
  assert.equal(got.session, 'sess-1');
  assert.deepEqual(bs58.decode(got.transaction), t);
  wal.reply(url, { transaction: bs58.encode(signTx(bs58.decode(got.transaction), wal.owner.secretKey)) });
  const [r] = await p;
  assert.ok(nacl.sign.detached.verify(MSG, r.signedTransaction.subarray(1, 65), wal.owner.publicKey));
});

test('signTransaction: a wallet that changed the transaction is refused', async () => {
  const { phone, w, wal, account } = await connected();
  const p = w.features['solana:signTransaction'].signTransaction({ account, transaction: tx(MSG) });
  await tick();
  const url = phone.opened.at(-1);
  const other = Uint8Array.from(MSG); other[50] ^= 1;
  wal.reply(url, { transaction: bs58.encode(signTx(tx(other), wal.owner.secretKey)) });
  await assert.rejects(p, /changed the transaction/);
});

test('signTransaction: an answer with another number of signatures is refused', async () => {
  const { phone, w, wal, account } = await connected();
  const p = w.features['solana:signTransaction'].signTransaction({ account, transaction: tx(MSG) });
  await tick();
  const url = phone.opened.at(-1);
  const two = Uint8Array.from([2, ...nacl.sign.detached(MSG, wal.owner.secretKey), ...new Uint8Array(64), ...MSG]);
  wal.reply(url, { transaction: bs58.encode(two) });
  await assert.rejects(p, /changed the transaction/);
});

test('signTransaction: an answer that is not a transaction is refused', async () => {
  const { phone, w, wal, account } = await connected();
  const p = w.features['solana:signTransaction'].signTransaction({ account, transaction: tx(MSG) });
  await tick();
  wal.reply(phone.opened.at(-1), { transaction: bs58.encode(Uint8Array.from([0])) });
  await assert.rejects(p, /not a transaction/);
});

/* ---- the wallet's own guards (user report 2026-12-09, dido 0.103.1) ----
   Phantom adds Lighthouse assertions to what it signs. The answer is taken
   when the change is nothing but guards, as DiDo's own test decides
   (VERIFY.guardedOnly, handed in by trade/index.ts); any other change is
   refused, and before the test is handed in no change is taken at all. */
const LIGHTHOUSE = bs58.decode('L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95');
const PROGRAM = new Uint8Array(32).fill(7);
const BLOCKHASH = new Uint8Array(32).fill(9);
/* a legacy message: the taker the only signer, the programs read-only, one byte per short length */
function legacy(taker, ixs, extra = []) {
  const keys = [taker, PROGRAM, ...extra];
  const out = [1, 0, keys.length - 1, keys.length, ...keys.flatMap(k => [...k]), ...BLOCKHASH, ixs.length];
  for (const ix of ixs) out.push(ix.p, ix.a.length, ...ix.a, ix.d.length, ...ix.d);
  return Uint8Array.from(out);
}
const GEN = new URL('../src/engine/trade.generated.js', import.meta.url);
const VERIFY = existsSync(GEN) ? (() => {
  const T = require('../src/engine/trade.generated.js')(Object.freeze({}), undefined, { addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } }, undefined,
    { getItem: () => null, setItem() {}, removeItem() {} }, { getItem: () => null, setItem() {}, removeItem() {} }, fetch, { origin: 'x' }, globalThis.crypto);
  return T.VERIFY;
})() : null;
const tg = VERIFY ? test : (name, ...rest) => test(name, { skip: 'needs npm run sync-engine' }, rest[rest.length - 1]);

tg("signTransaction: a wallet's own guards are taken, as DiDo's test decides; any other change is refused", async () => {
  const { phone, w, wal, account } = await connected();
  const taker = wal.owner.publicKey;
  const quoted = tx(legacy(taker, [{ p: 1, a: [0], d: [1, 2, 3] }]));
  const guarded = tx(legacy(taker, [{ p: 1, a: [0], d: [1, 2, 3] }, { p: 2, a: [], d: [9] }], [LIGHTHOUSE]));
  const changed = tx(legacy(taker, [{ p: 1, a: [0], d: [1, 2, 4] }, { p: 2, a: [], d: [9] }], [LIGHTHOUSE]));
  const ask = async (answer) => {
    const p = w.features['solana:signTransaction'].signTransaction({ account, transaction: quoted });
    await tick();
    wal.reply(phone.opened.at(-1), { transaction: bs58.encode(signTx(answer, wal.owner.secretKey)) });
    return p;
  };
  // before DiDo's test is handed in, no change is taken
  signed.setGuardCheck(null);
  await assert.rejects(ask(guarded), /changed the transaction/);
  signed.setGuardCheck(VERIFY.guardedOnly);
  try {
    const [r] = await ask(guarded);
    assert.deepEqual(r.signedTransaction.subarray(65), guarded.subarray(65));
    await assert.rejects(ask(changed), /changed the transaction/);   // guards and a changed trade: refused
  } finally { signed.setGuardCheck(null); }
});

test('signTransaction: a signature by another key is refused', async () => {
  const { phone, w, wal, account } = await connected();
  const p = w.features['solana:signTransaction'].signTransaction({ account, transaction: tx(MSG) });
  await tick();
  const url = phone.opened.at(-1);
  wal.reply(url, { transaction: bs58.encode(signTx(tx(MSG), nacl.sign.keyPair().secretKey)) });
  await assert.rejects(p, /did not sign with the connected account/);
});

test('signMessage: the signature must verify against the connected key', async () => {
  const { phone, w, wal, account } = await connected();
  const text = new TextEncoder().encode('Sign in to DiDo');
  const p = w.features['solana:signMessage'].signMessage({ account, message: text });
  await tick();
  const url = phone.opened.at(-1);
  const got = wal.read(url);
  assert.deepEqual(bs58.decode(got.message), text);
  wal.reply(url, { signature: bs58.encode(nacl.sign.detached(text, wal.owner.secretKey)) });
  const [r] = await p;
  assert.equal(r.signature.length, 64);

  const p2 = w.features['solana:signMessage'].signMessage({ account, message: text });
  await tick();
  wal.reply(phone.opened.at(-1), { signature: bs58.encode(nacl.sign.detached(text, nacl.sign.keyPair().secretKey)) });
  await assert.rejects(p2, /does not match the connected account/);
});

test('a rejected request is a 4001, as wallet.js reads it', async () => {
  const { M, phone } = load();
  const w = M.createDeeplinkWallet(M.DEEPLINK_WALLETS[0]);
  const wal = walletFor(phone, M, 'phantom_encryption_public_key');
  const p = w.features['standard:connect'].connect();
  await tick();
  wal.reject(phone.opened.at(-1));
  await assert.rejects(p, (e) => e.code === 4001 && /rejected/.test(e.message));
});

test('a wallet that is not installed says so', async () => {
  const { M, phone } = load();
  phone.fail = true;
  const w = M.createDeeplinkWallet(M.DEEPLINK_WALLETS[0]);
  await assert.rejects(w.features['standard:connect'].connect(), (e) => e.code === 'no_wallet' && /not installed on this phone/.test(e.message));
});

test('coming back to the app without an answer cancels the request', async () => {
  const { M, phone } = load();
  const w = M.createDeeplinkWallet(M.DEEPLINK_WALLETS[0]);
  const p = w.features['standard:connect'].connect();
  await tick();
  for (const fn of phone.stateFns) fn('background');
  for (const fn of phone.stateFns) fn('active');
  await assert.rejects(p, (e) => e.code === 4001);
});

test('only the link that answers the open request is taken', async () => {
  const { M } = load();
  assert.equal(M.takeReturn('dido://token/solana/abc'), false);
  assert.equal(M.takeReturn('dido://w/phantom/connect?errorCode=4001'), true);
});
