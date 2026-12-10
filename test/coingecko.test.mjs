/* CoinGecko in the app (0.17.0): the portfolio's merge of CoinGecko's wallet
 * read with the bot's scan (src/state/book.ts `merge`), and the Discover
 * lists' filtering (src/data/discover.ts `discoverPairs`). Both modules are
 * transpiled and run with their app imports stubbed.
 *
 *   node --test test/
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const ts = require('typescript');

function load(rel, stubs) {
  const src = readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const module = { exports: {} };
  const req = (id) => { if (!(id in stubs)) throw new Error(`no stub for ${id}`); return stubs[id]; };
  new Function('module', 'exports', 'require', js)(module, module.exports, req);
  return module.exports;
}

const OFF = new Set(['bsc']);
const config = {
  BOT_API: 'https://bot.example', chainOn: (c) => !OFF.has(String(c || '').toLowerCase()),
  CHAIN_ROW: ['solana', 'ethereum', 'base', 'arbitrum', 'robinhood', 'mantle', 'arc'],
  GT_CHAIN: { solana: 'solana', ethereum: 'eth', eth: 'eth', base: 'base', robinhood: 'robinhood', arbitrum: 'arbitrum', mantle: 'mantle', arc: 'arc', bsc: 'bsc' },
  market: () => 'https://relay.example', marketIsCoinGecko: () => true,
};
const tokKey = (chain, address) => `${chain.toLowerCase()}:${address.toLowerCase()}`;

const book = load('src/state/book.ts', {
  '@react-native-async-storage/async-storage': { default: { getItem: async () => null, setItem: async () => {} } },
  react: { useSyncExternalStore: () => null },
  '../data/config': config,
  '../data/cgwallet': { cgWallet: async () => null, tokKey },
});

const bot = {
  chains: [
    { chain: 'base', chain_label: 'BASE', holdings: [{ address: '0xAAA', symbol: 'AAA', name: 'A', usd: 1000, amount: '10', price_usd: 100, logo: 'https://img.example/a.png', pnl: { pct: 5, unrealized_usd: 50 } }],
      pnl: { unrealized_usd: 50, basis_usd: 950 } },
    { chain: 'mantle', chain_label: 'MNT', holdings: [{ address: '0xMMM', symbol: 'MMM', name: 'M', usd: 500, amount: '5', price_usd: 100, logo: null, pnl: { pct: -10, unrealized_usd: -50 } }],
      pnl: { unrealized_usd: -50, basis_usd: 550 } },
  ],
};
const cg = {
  at: 1000, partial: false, chains: ['ethereum', 'base', 'arbitrum', 'robinhood', 'arc'], realized: 120, unrealized: 200,
  rows: [
    { chain: 'base', address: '0xaaa', native: false, symbol: 'AAA', name: 'A', usd: 1100, amount: 10, px: 110, ch24: 3.5, reserve: 900000 },
    { chain: 'base', address: '', native: true, symbol: 'ETH', name: 'Ether', usd: 300, amount: 0.1, px: 3000, ch24: 1, reserve: null },
    { chain: 'base', address: '0xspam', native: false, symbol: 'CLAIM', name: 'Claim', usd: 5000, amount: 1, px: 5000, ch24: 0, reserve: 40 },
    { chain: 'bsc', address: '0xbbb', native: false, symbol: 'BBB', name: 'B', usd: 50, amount: 1, px: 50, ch24: 0, reserve: 90000 },
  ],
  pnl: { 'base:0xaaa': { realized: 120, unrealized: 200, avgBuy: 80, avgSell: null, buys: 2, sells: 1, buyUsd: 1000, sellUsd: 300 } },
};

test('merge: CoinGecko alone draws, with its PnL and 24h change; BNB Chain stays out', () => {
  const s = book.merge(null, cg, 500);
  assert.ok(s);
  assert.equal(s.src.cg, true);
  assert.equal(s.src.bot, false);
  assert.ok(!s.rows.some(r => r.chain === 'bsc'));
  const a = s.rows.find(r => r.symbol === 'AAA');
  assert.equal(a.ch24, 3.5);
  assert.equal(a.realized, 120);
  assert.ok(Math.abs(a.pl - 37.5) < 1e-9, 'pct from the average buy price');
  assert.equal(s.realized, 120);
  assert.equal(s.pnl.usd, 200);
});

test('merge: a thin-pool token only CoinGecko lists is treated as sent unasked and left out of the total', () => {
  const s = book.merge(null, cg, 500);
  const spam = s.rows.find(r => r.symbol === 'CLAIM');
  assert.equal(spam.unasked, true);
  assert.equal(spam.trusted, false);
  assert.equal(s.total, 1100 + 300);
});

test('merge: the bot fills in its logos and the chains CoinGecko does not read', () => {
  const raw = { ok: true, ...bot };
  const s = book.merge(raw, cg, 500);
  assert.equal(s.src.bot, true);
  const m = s.rows.find(r => r.chain === 'mantle');
  assert.ok(m, 'the bot\'s Mantle holding is kept');
  assert.equal(m.usd, 500);
  assert.ok(s.chains.some(c => c.chain === 'mantle' && c.label === 'MNT'));
  // CoinGecko's unrealized on its chains plus the bot's on Mantle, against what was paid on both
  assert.equal(s.pnl.usd, 200 - 50);
  assert.equal(s.pnl.basis, 80 * 10 + 550);
  assert.equal(s.total, 1100 + 300 + 500);
  const a = s.rows.filter(r => r.chain === 'base' && r.address.toLowerCase() === '0xaaa');
  assert.equal(a.length, 1, 'one row per token, never two');
  assert.equal(a[0].img, 'https://img.example/a.png', 'the bot\'s logo on CoinGecko\'s row');
  assert.equal(a[0].usd, 1100, 'CoinGecko\'s value');
});

test('merge: the open PnL counts the holdings on screen only, never a sold-out token\'s leftover', () => {
  const sold = { ...cg, unrealized: -1753, pnl: { ...cg.pnl, 'base:0xgone': { realized: 900, unrealized: -1953, avgBuy: 1, avgSell: 2, buys: 1, sells: 3, buyUsd: 100, sellUsd: 1000 } } };
  const s = book.merge(null, sold, 500);
  assert.equal(s.pnl.usd, 200, 'only AAA, the one held with a cost');
  assert.equal(s.pnl.basis, 800);
  const none = book.merge(null, { ...cg, pnl: {} }, 500);
  assert.equal(none.pnl, null, 'no held token with a cost: no open PnL figure');
});

test('merge: without CoinGecko the bot\'s scan is drawn as before', () => {
  assert.equal(book.merge(null, null, 0), null);
});

/* the Discover lists */
const GT = {
  gtPairFromPool(pool, included, chain) {
    const ref = pool.relationships.base_token.data.id;
    const t = (included[ref] || {}).attributes || {};
    return { chainId: chain, pairAddress: pool.attributes.address, baseToken: { address: t.address, symbol: t.symbol }, priceChange: { h24: 1 } };
  },
};
const disc = load('src/data/discover.ts', { '../engine': { GT }, './config': config, './http': { getJson: async () => ({}) }, './market': { poolsMulti: async () => [] } });

function payload(rows) {
  return {
    data: rows.map(([net, sym, addr], i) => ({
      id: `${net}_pool${i}`, attributes: { address: `pool${i}` },
      relationships: { network: { data: { id: net } }, base_token: { data: { id: `${net}_${addr}` } } },
    })),
    included: rows.map(([net, sym, addr]) => ({ id: `${net}_${addr}`, attributes: { address: addr, symbol: sym } })),
  };
}

test('discover: the app\'s chains only, one pool per token, network ids mapped to chain keys', () => {
  const p = disc.discoverPairs(payload([['eth', 'PEPE', '0x1'], ['bsc', 'CAKE', '0x2'], ['eth', 'PEPE', '0x1'], ['solana', 'BONK', 'Dez'], ['polygon_pos', 'X', '0x3']]), 'trending');
  assert.deepEqual(p.map(x => `${x.chainId}:${x.baseToken.symbol}`), ['ethereum:PEPE', 'solana:BONK']);
});

test('discover: "new" leaves out majors and stables paired in a new pool', () => {
  const p = disc.discoverPairs(payload([['eth', 'WETH', '0xw'], ['base', 'USDC', '0xu'], ['base', 'cbBTC', '0xc'], ['base', 'FRESH', '0xf']]), 'new');
  assert.deepEqual(p.map(x => x.baseToken.symbol), ['FRESH']);
  const t = disc.discoverPairs(payload([['eth', 'WETH', '0xw']]), 'trending');
  assert.equal(t.length, 1, 'only "new" filters majors');
});

test('discover: the relay-only lists hide when the market is keyless', () => {
  assert.deepEqual(disc.discoverTabs().map(t => t.kind), ['trending', 'gainers', 'new', 'searched']);
  const keyless = load('src/data/discover.ts', { '../engine': { GT }, './config': { ...config, marketIsCoinGecko: () => false }, './http': { getJson: async () => ({}) }, './market': { poolsMulti: async () => [] } });
  assert.deepEqual(keyless.discoverTabs().map(t => t.kind), ['trending']);
});

/* CoinGecko's token info (src/data/cginfo.ts) */
const info = load('src/data/cginfo.ts', { './config': config, './http': { getJson: async () => ({}) } });

test('token info: EVM booleans and Solana yes/no read the same way; a missing logo is none', () => {
  const evm = info.cgInfoOf({ data: { attributes: { image_url: 'https://coin-images.coingecko.com/x.png', is_honeypot: false, mint_authority: null, freeze_authority: null, gt_score: 77.3, gt_verified: true, holders: { count: 69774 } } } });
  assert.deepEqual(evm, { image: 'https://coin-images.coingecko.com/x.png', honeypot: false, mint: null, freeze: null, score: 77.3, verified: true, holders: 69774 });
  const sol = info.cgInfoOf({ data: { attributes: { image_url: 'missing.png', is_honeypot: 'unknown', mint_authority: 'no', freeze_authority: 'yes', gt_score: '58.9' } } });
  assert.equal(sol.image, null);
  assert.equal(sol.honeypot, null, 'unknown is not an answer');
  assert.equal(sol.mint, false);
  assert.equal(sol.freeze, true);
  assert.equal(sol.score, 58.9);
  assert.equal(info.cgInfoOf({}), null);
  assert.equal(info.cgInfoOf({ data: { attributes: { gt_score: 140 } } }).score, null, 'a score off the 0-100 scale is dropped');
});
