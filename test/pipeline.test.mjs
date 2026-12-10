/* The token pipeline's candle reads (src/data/pipeline.ts, 0.18.1): a market
 * that does not answer (the network, a rate limit, an outage) is not a token
 * with too little history. The read says so and asks to be read again, and a
 * chart timeframe that did not come throws instead of reading as "no
 * candles". The module runs with its market reads stood in for; the engine is
 * the real one (npm run sync-engine).
 *
 *   node --test test/
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const ts = require('typescript');

const GEN = new URL('../src/engine/engine.generated.js', import.meta.url);
const HAVE = existsSync(GEN) && existsSync(new URL('../src/engine/gtpairs.generated.js', import.meta.url));
const t = HAVE ? test : (name, ...rest) => test(name, { skip: 'needs npm run sync-engine' }, rest[rest.length - 1]);

class HttpError extends Error { constructor(msg, status) { super(msg); this.status = status; } }

function pipeline(getJson) {
  const src = readFileSync(new URL('../src/data/pipeline.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  const config = {
    ADDR_GATE: { quai: /^0x00[0-7]/i }, DEXSCREENER: 'https://dex.example', FRESH_CHART_MIN_BARS: 5, GT_CHAIN: { base: 'base', solana: 'solana' }, GT_PAIRS: new Set(['quai']),
    ICON_HOST: {}, JUPITER_CHARTS: 'https://jup.example', OHLCV_PAGE: 1000, OHLCV_SPOT_MAX_RATIO: 25, OHLCV_TIMEOUT_MS: 1000,
    SUPPORTED: new Set(['base', 'solana']), TIMEFRAMES: { '1d': { path: 'day', aggregate: 1, limit: 1000, ms: 86400000 } }, market: () => 'https://market.example',
  };
  const mods = {
    '../engine': { DD: require('../src/engine/engine.generated.js'), GT: require('../src/engine/gtpairs.generated.js') },
    './config': config,
    './http': { HttpError, getJson, getJsonOnce: getJson },
  };
  const module = { exports: {} };
  new Function('require', 'module', 'exports', js)((m) => { if (!(m in mods)) throw new Error(`no stub for ${m}`); return mods[m]; }, module, module.exports);
  return module.exports;
}

const pair = { chainId: 'base', pairAddress: '0x' + 'ab'.repeat(20), baseToken: { address: '0x' + 'cd'.repeat(20), symbol: 'TKN' }, quoteToken: { symbol: 'WETH' }, priceUsd: '1.5' };
const info = { chain: 'base', address: pair.baseToken.address, age_days: 200, price_usd: 1.5 };

t('no answer from the market: "did not answer", read again, never "not enough history"', async () => {
  const P = pipeline(async () => { throw new HttpError('HTTP 429', 429); });
  const r = await P.analyzePair(pair, info);
  assert.equal(r.res, null);
  assert.equal(r.retry, true);
  assert.match(r.note, /did not answer/);
});

t('the market answered with no candles: the thin-history note, no retry', async () => {
  const P = pipeline(async (url) => (String(url).includes('/ohlcv/') ? { data: { attributes: { ohlcv_list: [] } } } : { pairs: [] }));
  const r = await P.analyzePair(pair, info);
  assert.equal(r.res, null);
  assert.ok(!r.retry);
  assert.match(r.note, /not enough chart history/);
});

t('a chart timeframe that did not come throws; one that answered empty is null', async () => {
  const down = pipeline(async () => { throw new HttpError('HTTP 503', 503); });
  await assert.rejects(down.fetchChartOhlcv(pair, '1d'), /did not answer/);
  const empty = pipeline(async (url) => (String(url).includes('/ohlcv/') ? { data: { attributes: { ohlcv_list: [] } } } : { pairs: [] }));
  assert.equal(await empty.fetchChartOhlcv(pair, '1d'), null);
});

t('a pool address is a path segment, never a path', async () => {
  const urls = [];
  const P = pipeline(async (url) => { urls.push(new URL(String(url))); throw new HttpError('HTTP 404', 404); });
  await P.fetchChartOhlcv({ ...pair, pairAddress: '../../simple/price?x=' }, '1d').catch(() => null);
  const market = urls.filter((u) => u.host === 'market.example');
  assert.ok(market.length > 0, 'the market was asked');
  for (const u of market) {
    // the pool stays one segment under /pools/, and nothing of it reaches the query
    assert.match(u.pathname, /^\/networks\/[^/]+\/pools\/[^/]+\/ohlcv\//, u.href);
    assert.ok(!u.pathname.includes('/../') && !u.searchParams.has('x'), u.href);
  }
});
