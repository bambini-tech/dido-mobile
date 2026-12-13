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
    wallet() {}, traded() {}, records() {}, track() {},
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

t('a sale pays out across Solana and EVM only with the backend\'s word and the other wallet beside (DiDo\'s flow, extracted unchanged)', async () => {
  const RH = { key: 'robinhood', name: 'Robinhood Chain', vm: 'evm', evm_chain_id: 4663, wallet_add: { chainName: 'Robinhood Chain' }, native: { symbol: 'ETH', decimals: 18 }, cash: { symbol: 'USDG', address: '0x5fc5360d0400a0fd4f2af552add042d716f1d168', decimals: 6 }, wrapped: { symbol: 'WETH', address: '0x0bd7d308f8e1639fab988df18a8011f41eacad73', decimals: 18 }, dexscreener: 'robinhood', slippage: { auto_base_bps: 100, auto_cap_bps: 300, max_bps: 2000 } };
  const cfg = { ...features, chains: ['solana', 'robinhood'], chain_info: [...features.chain_info, RH], hop_sell_from_solana: true };
  const { H, T } = load(cfg, fetch);
  assert.equal(typeof T.createFlow({ host: H, api: T.API, wallet: T.WALLET, verify: T.VERIFY }).payouts, 'function');
  const flow = T.createFlow({ host: H, api: T.API, wallet: T.WALLET, verify: T.VERIFY });
  await T.WALLET.connectSolana('Mobile Wallet');
  flow.open('sell');
  assert.deepEqual(flow.payouts(), [], 'no EVM wallet beside: nothing is offered to be paid to');
  flow.close();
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

/* The trade history and the position card (0.19.0): DiDo's history.js and
   position.js run here unchanged; the app only draws them. */
const ID = (n) => `00000000-0000-4000-8000-00000000000${n}`;
const row = (o) => Object.assign({
  id: ID(1), at: '2026-12-01T10:00:00Z', side: 'buy', status: 'filled', usd: '25.00', fee_usd: '0.25', fee_bps: 100, price_usd: '0.00002',
  token: { chain: 'solana', address: SOL_TOKEN, symbol: 'BONK', decimals: 5, base: '125000000', amount: '1250' },
  counter: { chain: 'solana', address: 'native', symbol: 'SOL', decimals: 9, base: '100000000', amount: '0.1' },
  cross_chain: false, providers: ['jupiter'], txs: [{ chain: 'solana', ref: '5'.repeat(88), status: 'confirmed' }],
}, o);

t('the history reads a page field by field: a row that does not read is left out and counted', () => {
  const { T } = load(features, fetch);
  const rows = T.HISTORY.rows({ trades: [row({}), row({ id: 'not-a-uuid' }), row({ id: ID(2), side: 'sell', usd: '10' })], next: ID(2) });
  assert.equal(rows.length, 2);
  assert.equal(rows.dropped, 1);
  assert.equal(T.HISTORY.next({ next: ID(2) }), ID(2));
  const tot = T.HISTORY.totals(rows);
  assert.deepEqual([tot.done, tot.buys, tot.sells, tot.bought, tot.sold], [2, 1, 1, 25, 10]);
});

t('the export: CSV cells are quoted and never a formula; JSON carries the wallet and every trade', () => {
  const { T } = load(features, fetch);
  const rows = T.HISTORY.rows({ trades: [row({ token: { chain: 'solana', address: SOL_TOKEN, symbol: null, decimals: 5, base: '1', amount: '1' } })] });
  const ctx = { symbol: () => '=HYPERLINK("x")', chainName: (k) => k, txUrl: () => null };
  const csv = T.HISTORY.csv(rows, ctx);
  assert.ok(csv.startsWith('﻿"date_utc"'));
  assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
  const j = JSON.parse(T.HISTORY.json(rows, ctx, 'WALLET', Date.parse('2026-12-02T00:00:00Z'), 0));
  assert.equal(j.wallet, 'WALLET');
  assert.equal(j.trades.length, 1);
  assert.equal(j.trades[0].paid.symbol, 'SOL');
});

t('the position card: PnL against DiDo\'s own average entry, "entry unknown" without records', () => {
  const { T } = load(features, fetch);
  const answer = { decimals: 5, wallet_base: '200000000', records: { held_base: '200000000', avg_entry_usd: '0.01', realised_usd: '1.5', fees_usd: '0.2', cost_usd: '20', fills: [] } };
  const v = T.positionView(answer, 0.02, null, 'st', T.JOURNAL, Date.now());
  assert.equal(v.holds, true);
  assert.equal(v.source, 'dido');
  assert.ok(Math.abs(v.value - 40) < 1e-9);
  assert.ok(Math.abs(v.pnl.usd - 20) < 1e-9 && Math.abs(v.pnl.pct - 1) < 1e-9);
  const bare = T.positionView({ decimals: 5, wallet_base: '200000000', records: null }, 0.00002, null, 'st', T.JOURNAL, Date.now());
  assert.equal(bare.pnl, null);
  assert.equal(bare.source, null);
});
