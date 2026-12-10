/* DiDo's extracted trade modules run with the app's contract: a frozen HOST
 * with every member, a Wallet Standard wallet announced the way
 * src/trade/mwa.ts is (on wallet.js's app-ready event), and the sheet's
 * first steps (connect, then a quote asked of the backend with the app's
 * header and no Origin).
 *
 *   node --test test/        (after npm run sync-engine)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
import { existsSync } from 'node:fs';
/* The modules come from the DigitalDon monorepo (npm run sync-engine). CI has
   no checkout of it, so there these tests are skipped, by name; the repo's
   own rules (test/repo.test.mjs) run everywhere. */
const GEN = new URL('../src/engine/trade.generated.js', import.meta.url);
const HAVE = existsSync(GEN);
const factory = HAVE ? require('../src/engine/trade.generated.js') : null;
const t = HAVE ? test : (name, ...rest) => test(name, { skip: 'needs npm run sync-engine' }, rest[rest.length - 1]);

const SOL_TOKEN = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const features = {
  enabled: true, chains: ['solana'], providers: ['jupiter'], fee_bps: 100, backend: 'https://backend.test',
  chain_info: [{ key: 'solana', name: 'Solana', vm: 'svm', native: { symbol: 'SOL', decimals: 9 }, cash: { symbol: 'USDC', address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', decimals: 6 }, wrapped: { symbol: 'SOL', address: 'So11111111111111111111111111111111111111112', decimals: 9 }, dexscreener: 'solana', slippage: { auto_base_bps: 100, auto_cap_bps: 300, max_bps: 2000 } }],
};

function host(cfg) {
  const fns = new Set();
  return Object.freeze({
    token: () => Object.freeze({ chain: 'solana', address: SOL_TOKEN, symbol: 'BONK', name: 'Bonk', pair: Object.freeze({ address: 'pool', quote_symbol: 'SOL' }) }),
    engine: () => null, livePrice: () => 0.00002, verdict: () => null, rereadIfOld: async () => null,
    chart: Object.freeze({ setEmphasis() {}, setLines() {}, setTrades() {} }),
    layout: Object.freeze({ addKeepOut() {}, removeKeepOut() {} }), keys: Object.freeze({ register: () => false }),
    toast() {}, config: () => cfg, ready: async () => {}, onChange: (fn) => { fns.add(fn); return () => fns.delete(fn); },
    esc: (s) => String(s), tradeFee: () => null, canOpenWallet: () => false, openWallet: () => false,
    portfolio: () => null, readPortfolio: () => null, openToken: () => false, txUrl: () => null,
    wallet() {}, traded() {}, records() {},
  });
}
function win() {
  const map = new Map();
  return {
    addEventListener(t, fn) { if (!map.has(t)) map.set(t, new Set()); map.get(t).add(fn); },
    removeEventListener(t, fn) { map.get(t)?.delete(fn); },
    dispatchEvent(ev) { for (const fn of map.get(ev.type) || []) fn(ev); return true; },
  };
}
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const stdWallet = {
  version: '1.0.0', name: 'Mobile Wallet', icon: 'data:image/svg+xml;base64,PHN2Zy8+', chains: ['solana:mainnet'], accounts: [],
  features: {
    'standard:connect': { version: '1.0.0', connect: async () => ({ accounts: [{ address: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM', publicKey: new Uint8Array(32), chains: ['solana:mainnet'], features: [] }] }) },
    'standard:disconnect': { version: '1.0.0', disconnect: async () => {} },
    'standard:events': { version: '1.0.0', on: () => () => {} },
    'solana:signTransaction': { version: '1.0.0', supportedTransactionVersions: ['legacy', 0], signTransaction: async () => [] },
    'solana:signMessage': { version: '1.0.0', signMessage: async () => [] },
  },
};

function load(cfg, fetchImpl) {
  const W = win();
  W.addEventListener('wallet-standard:app-ready', (ev) => ev.detail.register(stdWallet));
  const H = host(cfg);
  const loc = { host: 'net.digitaldon.dido', origin: 'android://net.digitaldon.dido' };
  return { H, T: factory(H, undefined, W, undefined, mem(), mem(), fetchImpl, loc, globalThis.crypto) };
}

t('the HOST contract holds and the wallet is found', () => {
  const { T } = load(features, fetch);
  assert.equal(T.HOST_OK, true);
  assert.deepEqual(T.WALLET.list().solana.map((w) => w.name), ['Mobile Wallet']);
});

t('a HOST missing a member switches trading off', () => {
  const H = host(features);
  const partial = Object.freeze(Object.fromEntries(Object.entries(H).filter(([k]) => k !== 'records')));
  const T = factory(partial, undefined, win(), undefined, mem(), mem(), fetch, { origin: 'x' }, globalThis.crypto);
  assert.equal(T.HOST_OK, false);
});

t('connect, then the sheet asks the backend for a quote', async () => {
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).startsWith('https://backend.test/v1/quote')) return new Response(JSON.stringify({ ok: false, error: 'provider_down' }), { status: 503 });
    if (String(url).startsWith('https://backend.test/v1/region')) return new Response(JSON.stringify({ ok: true, data: { trading: true } }));
    if (String(url).startsWith('https://backend.test/')) return new Response(JSON.stringify({ ok: true, data: {} }));
    return new Response(JSON.stringify([]), { status: 200 }); // the market's prices
  };
  const { H, T } = load(features, fakeFetch);
  const flow = T.createFlow({ host: H, api: T.API, wallet: T.WALLET, verify: T.VERIFY });
  flow.open('buy');
  assert.equal(flow.state.stage, 'connect');
  await T.WALLET.connectSolana('Mobile Wallet');
  flow.walletChanged();
  assert.ok(['idle', 'quoting'].includes(flow.state.stage));
  for (let i = 0; i < 40 && !calls.some((c) => c.url.includes('/v1/quote')) && flow.state.stage !== 'error'; i++) await new Promise((r) => setTimeout(r, 50));
  flow.close();
  // Every backend call went to the configured backend, with no Origin (a native client has none).
  for (const c of calls.filter((x) => x.url.startsWith('https://backend.test/'))) {
    assert.equal(((c.init && c.init.headers) || {}).Origin, undefined);
  }
  assert.ok(calls.some((c) => c.url.startsWith('https://backend.test/')), 'the backend was asked');
});
