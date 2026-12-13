/* EVM wallets over WalletConnect (src/trade/wc.ts), against a WalletConnect
 * provider played here, and the phone's Linking and AppState stood in for:
 *
 *   - DiDo's config is checked before anything starts (a bad project id or a
 *     plain-http RPC keeps EVM wallets off)
 *   - picking a wallet pairs through that wallet's own link; a wallet that is
 *     not installed says so
 *   - the person coming back without approving cancels the pairing
 *   - only the wallet that was picked owns the session; the network is
 *     switched only to one the wallet approved
 *   - a signature brings the wallet app up; a read goes to the network's RPC
 *   - the wallet ending the session is heard as a disconnect
 *   - through DiDo's own wallet layer (wallet.js, extracted unchanged), the
 *     wallets are found as EIP-6963 wallets and connect as on DiDo's page
 *
 *   node --test test/
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const ts = require('typescript');

const ADDR = '0x52908400098527886E0F7030069857D2E4169EE7';
const CFG = { project: '0123456789abcdef0123456789abcdef', chains: [{ id: 8453, name: 'Base', rpc: 'https://mainnet.base.org' }, { id: 1, name: 'Ethereum', rpc: null }, { id: 42161, name: 'Arbitrum', rpc: 'https://arb1.arbitrum.io/rpc' }] };
const META = { name: 'DiDo', description: 'test', url: 'https://dido.surf', icons: [] };
const tick = () => new Promise((r) => setTimeout(r, 0));

/* A WalletConnect provider, played: connect() shows a pairing link, the test approves or not. */
function fakeProvider() {
  const made = [];
  class UP {
    static async init(opts) { const u = new UP(opts); made.push(u); return u; }
    constructor(opts) { this.opts = opts; this.session = null; this.ev = new Map(); this.requests = []; this.aborted = 0; this.defaults = []; this.disconnects = 0; }
    on(e, fn) { if (!this.ev.has(e)) this.ev.set(e, []); this.ev.get(e).push(fn); }
    emit(e, x) { for (const fn of this.ev.get(e) || []) fn(x); }
    connect(o) {
      this.connectOpts = o;
      return new Promise((res, rej) => {
        this.approve = (chains = ['eip155:8453', 'eip155:1']) => {
          this.session = { namespaces: { eip155: { chains, accounts: chains.map((c) => `${c}:${ADDR}`) } }, peer: { metadata: { redirect: { native: 'peerwallet://' } } } };
          res(this.session);
        };
        this.deny = (m) => rej(new Error(m));
        queueMicrotask(() => this.emit('display_uri', 'wc:abc@2?relay-protocol=irn&symKey=00'));
      });
    }
    abortPairingAttempt() { this.aborted++; }
    async disconnect() { this.session = null; this.disconnects++; }
    setDefaultChain(c) { this.defaults.push(c); }
    async request(a, chain, expiry) { this.requests.push({ a, chain, expiry }); return a.method === 'eth_call' ? '0x12' : '0x' + 'ab'.repeat(65); }
  }
  return { UP, made };
}

/* The module, compiled as Metro would, with the phone stood in for. */
function load() {
  const src = readFileSync(new URL('../src/trade/wc.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  const phone = { opened: [], missing: new Set(), state: [] };
  const RN = {
    Linking: { openURL: async (u) => { if ([...phone.missing].some((p) => u.startsWith(p))) throw new Error('No Activity found'); phone.opened.push(u); } },
    AppState: { addEventListener: (_e, fn) => { phone.state.push(fn); return { remove() { phone.state = phone.state.filter((x) => x !== fn); } }; } },
  };
  const P = fakeProvider();
  const mods = { 'react-native': RN, '@walletconnect/react-native-compat': {}, '@walletconnect/universal-provider': { UniversalProvider: P.UP } };
  const module = { exports: {} };
  new Function('require', 'module', 'exports', js)((n) => { if (n in mods) return mods[n]; throw new Error(`unexpected import ${n}`); }, module, module.exports);
  return { M: module.exports, phone, P };
}
const byId = (M, w, id) => w.announcements.find((a) => a.info.uuid === `dido-wc-${id}`).provider;

test('DiDo\'s config is checked before EVM wallets start', () => {
  const { M } = load();
  assert.ok(M.wcConfigOf(CFG));
  assert.equal(M.wcConfigOf(null), null);
  assert.equal(M.wcConfigOf({ ...CFG, project: 'not-a-project' }), null);
  assert.equal(M.wcConfigOf({ ...CFG, chains: [] }), null);
  assert.equal(M.wcConfigOf({ ...CFG, chains: [{ id: 1, name: 'Ethereum', rpc: 'http://plain.example' }] }), null, 'a plain-http RPC is refused');
  assert.equal(M.wcConfigOf({ ...CFG, chains: [{ id: -1, name: 'x', rpc: null }] }), null);
  // every wallet app has a uuid wallet.js takes (no '#', not its own names)
  for (const a of M.EVM_APPS) assert.match(M.evmUuid(a), /^dido-wc-[a-z]+$/);
});

test('picking MetaMask pairs through MetaMask\'s own link and returns its account', async () => {
  const { M, phone, P } = load();
  const w = M.createWcWallets(M.wcConfigOf(CFG), META);
  const mm = byId(M, w, 'metamask');
  const asked = mm.request({ method: 'eth_requestAccounts' });
  await tick(); await tick();
  const up = P.made[0];
  assert.equal(up.opts.metadata.redirect.native, 'dido://w/wc');
  assert.equal(phone.opened[0], `metamask://wc?uri=${encodeURIComponent('wc:abc@2?relay-protocol=irn&symKey=00')}`);
  assert.deepEqual(up.connectOpts.optionalNamespaces.eip155.chains, ['eip155:8453', 'eip155:1', 'eip155:42161']);
  assert.ok(!up.connectOpts.optionalNamespaces.eip155.methods.includes('eth_sign'), 'no blind signing asked for');
  up.approve();
  assert.deepEqual(await asked, [ADDR.toLowerCase()]);
  assert.deepEqual(await mm.request({ method: 'eth_accounts' }), [ADDR.toLowerCase()]);
  assert.equal(await mm.request({ method: 'eth_chainId' }), '0x2105');
  // another wallet in the list does not see MetaMask's session
  assert.deepEqual(await byId(M, w, 'trust').request({ method: 'eth_accounts' }), []);
  await assert.rejects(byId(M, w, 'trust').request({ method: 'personal_sign', params: ['0x00', ADDR] }), (e) => e.code === 4100);
});

test('a wallet that is not installed says so', async () => {
  const { M, phone, P } = load();
  phone.missing.add('rainbow://');
  const w = M.createWcWallets(M.wcConfigOf(CFG), META);
  await assert.rejects(byId(M, w, 'rainbow').request({ method: 'eth_requestAccounts' }), (e) => e.code === 'no_wallet' && /Rainbow is not installed/.test(e.message));
  assert.equal(P.made[0].aborted, 1, 'the pairing attempt is dropped');
});

test('"Other EVM wallet" hands the plain pairing link to Android', async () => {
  const { M, phone, P } = load();
  const w = M.createWcWallets(M.wcConfigOf(CFG), META);
  const asked = byId(M, w, 'other').request({ method: 'eth_requestAccounts' });
  await tick(); await tick();
  assert.equal(phone.opened[0], 'wc:abc@2?relay-protocol=irn&symKey=00');
  P.made[0].approve();
  await asked;
});

test('coming back from the wallet without approving cancels the pairing', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { M, phone, P } = load();
  const w = M.createWcWallets(M.wcConfigOf(CFG), META);
  const asked = byId(M, w, 'metamask').request({ method: 'eth_requestAccounts' });
  for (let i = 0; i < 5; i++) await Promise.resolve();
  const settle = assert.rejects(asked, (e) => e.code === 4001 && /Cancelled/.test(e.message));
  for (const fn of phone.state) fn('background');
  for (const fn of phone.state) fn('active');
  t.mock.timers.tick(9000);
  await settle;
  assert.equal(P.made[0].aborted, 1);
});

test('the network switches only to one the wallet approved, and says so', async () => {
  const { M, P } = load();
  const w = M.createWcWallets(M.wcConfigOf(CFG), META);
  const mm = byId(M, w, 'metamask');
  const heard = [];
  mm.on('chainChanged', (c) => heard.push(c));
  const asked = mm.request({ method: 'eth_requestAccounts' });
  await tick(); await tick();
  P.made[0].approve(['eip155:8453', 'eip155:1']);
  await asked;
  await mm.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x1' }] });
  assert.equal(await mm.request({ method: 'eth_chainId' }), '0x1');
  assert.deepEqual(heard, ['0x1']);
  assert.equal(P.made[0].defaults.at(-1), 'eip155:1');
  await assert.rejects(mm.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0xa4b1' }] }), (e) => e.code === 4902);
});

test('a signature brings the wallet up; a read goes to the network', async () => {
  const { M, phone, P } = load();
  const w = M.createWcWallets(M.wcConfigOf(CFG), META);
  const mm = byId(M, w, 'metamask');
  const asked = mm.request({ method: 'eth_requestAccounts' });
  await tick(); await tick();
  P.made[0].approve();
  await asked;
  phone.opened.length = 0;
  assert.equal(await mm.request({ method: 'eth_call', params: [{ to: ADDR, data: '0x313ce567' }, 'latest'] }), '0x12');
  assert.equal(phone.opened.length, 0, 'a read opens nothing');
  await mm.request({ method: 'personal_sign', params: ['0x68656c6c6f', ADDR] });
  assert.deepEqual(phone.opened, ['metamask://']);
  const r = P.made[0].requests.at(-1);
  assert.equal(r.a.method, 'personal_sign');
  assert.equal(r.chain, 'eip155:8453');
});

test('the wallet ending the session is heard as a disconnect', async () => {
  const { M, P } = load();
  const w = M.createWcWallets(M.wcConfigOf(CFG), META);
  const mm = byId(M, w, 'metamask');
  const heard = [];
  mm.on('accountsChanged', (a) => heard.push(['accounts', a]));
  mm.on('disconnect', () => heard.push(['disconnect']));
  const asked = mm.request({ method: 'eth_requestAccounts' });
  await tick(); await tick();
  P.made[0].approve();
  await asked;
  P.made[0].session = null;
  P.made[0].emit('session_delete', {});
  assert.deepEqual(heard, [['accounts', []], ['disconnect']]);
  assert.deepEqual(await mm.request({ method: 'eth_accounts' }), []);
});

/* Through DiDo's wallet layer, extracted unchanged (skipped without npm run sync-engine). */
const GEN = new URL('../src/engine/trade.generated.js', import.meta.url);
const HAVE = existsSync(GEN);
test('DiDo\'s wallet layer finds the wallets and connects one', { skip: HAVE ? false : 'needs npm run sync-engine' }, async () => {
  const factory = require('../src/engine/trade.generated.js');
  const { M, P } = load();
  const w = M.createWcWallets(M.wcConfigOf(CFG), META);
  const map = new Map();
  const W = {
    addEventListener(t, fn) { if (!map.has(t)) map.set(t, new Set()); map.get(t).add(fn); },
    removeEventListener(t, fn) { map.get(t)?.delete(fn); },
    dispatchEvent(ev) { for (const fn of map.get(ev.type) || []) fn(ev); return true; },
  };
  const announce = () => { for (const a of w.announcements) W.dispatchEvent({ type: 'eip6963:announceProvider', detail: a }); };
  W.addEventListener('eip6963:requestProvider', announce);
  announce();
  const cfg = { enabled: true, chains: ['base'], backend: 'https://backend.test', chain_info: [] };
  const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  const H = Object.freeze({
    token: () => null, engine: () => null, livePrice: () => null, verdict: () => null, rereadIfOld: async () => null,
    chart: Object.freeze({ setEmphasis() {}, setLines() {}, setTrades() {} }), layout: Object.freeze({ addKeepOut() {}, removeKeepOut() {} }), keys: Object.freeze({ register: () => false }),
    toast() {}, config: () => cfg, ready: async () => {}, onChange: () => () => {}, esc: (s) => String(s), tradeFee: () => null, canOpenWallet: () => false, openWallet: () => false,
    portfolio: () => null, readPortfolio: () => null, openToken: () => false, txUrl: () => null, wallet() {}, traded() {}, records() {}, track() {},
  });
  const T = factory(H, undefined, W, undefined, mem(), mem(), fetch, { host: 'net.digitaldon.dido', origin: 'android://net.digitaldon.dido' }, globalThis.crypto);
  assert.equal(T.HOST_OK, true);
  const names = T.WALLET.list().evm.map((x) => x.name);
  for (const a of M.EVM_APPS) assert.ok(names.includes(a.name), `${a.name} is listed`);
  const going = T.WALLET.connectEvm('dido-wc-metamask');
  for (let i = 0; i < 20 && !P.made[0]?.approve; i++) await tick();
  P.made[0].approve();
  await going;
  const got = T.WALLET.of('evm');
  assert.ok(got);
  assert.equal(String(got.address).toLowerCase(), ADDR.toLowerCase());
  T.WALLET.disconnect('evm');
  assert.equal(T.WALLET.of('evm'), null);
});
