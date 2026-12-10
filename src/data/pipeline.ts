/* The token pipeline: a query becomes pools, a pool becomes candles, the
 * candles become the engine's read.
 *
 * MIRROR of DiDo 0.102.0 (dido/src/dido.js: findPairs, findPinned,
 * dropPriceOutliers, bestPerChain, the cross-pool repricing, the candle
 * fetches and their fallbacks, runPair's engine call), itself a mirror of the
 * Web Analyzer. Same sources, same order, same guards, so a token scores the
 * same here as on every DigitalDon surface. A pipeline change in DigitalDon is
 * made here too. The only difference is the market host: CoinGecko's on-chain
 * API through DiDo's backend when configured (identical JSON), GeckoTerminal
 * keyless otherwise. */
import { DD, GT, type Frame } from '../engine';
import {
  ADDR_GATE, DEXSCREENER, FRESH_CHART_MIN_BARS, GT_CHAIN, GT_PAIRS, ICON_HOST, JUPITER_CHARTS,
  OHLCV_PAGE, OHLCV_SPOT_MAX_RATIO, OHLCV_TIMEOUT_MS, SUPPORTED, TIMEFRAMES, type Timeframe, market,
} from './config';
import { HttpError, getJson, getJsonOnce } from './http';

export type Pair = any;
export type Info = any;
export type Result = any;

/* ---------- GeckoTerminal pairs (chains DexScreener does not index) ---------- */
const GT_INCLUDE = 'include=base_token,quote_token,dex';
const gtChainsFor = (addr: string) => [...GT_PAIRS].filter(c => ADDR_GATE[c] ? ADDR_GATE[c].test(addr) : /^0x[0-9a-fA-F]{40}$/.test(addr));
const gtImage = (url: any) => (!url || typeof url !== 'string' ? null : url.split('/').pop()!.includes('missing') ? null : url);

async function gtTokenPairs(chain: string, token: string): Promise<Pair[]> {
  const net = GT_CHAIN[chain];
  return GT.gtPairsFromPayload(await getJson(`${market()}/networks/${net}/tokens/${encodeURIComponent(token)}/pools?${GT_INCLUDE}&page=1`), chain, net, token);
}
async function gtPoolPair(chain: string, pool: string): Promise<Pair | null> {
  const net = GT_CHAIN[chain];
  try {
    return GT.gtPairsFromPayload(await getJson(`${market()}/networks/${net}/pools/${encodeURIComponent(pool)}?${GT_INCLUDE}`), chain, net)[0] || null;
  } catch (e: any) {
    if (e && e.status === 404) return null;
    throw e;
  }
}
async function gtSearch(chain: string, query: string): Promise<Pair[]> {
  const net = GT_CHAIN[chain];
  return GT.gtPairsFromPayload(await getJson(`${market()}/search/pools?query=${encodeURIComponent(query)}&network=${net}&${GT_INCLUDE}`), chain, net);
}
async function gtAddressPairs(addr: string): Promise<Pair[]> {
  const out: Pair[] = [];
  for (const chain of gtChainsFor(addr)) {
    let pairs: Pair[] = [];
    try { pairs = await gtTokenPairs(chain, addr); } catch (e: any) { if (!(e && e.status === 404)) throw e; }
    if (!pairs.length) { const p = await gtPoolPair(chain, addr); if (p) pairs = [p]; }
    out.push(...pairs);
  }
  return out;
}
/* Logo and links for a gecko-chain token. Presentation only. */
async function gtEnrich(pair: Pair): Promise<Pair> {
  const chain = (pair.chainId || '').toLowerCase();
  if (!GT_PAIRS.has(chain)) return pair;
  const token = (pair.baseToken || {}).address;
  const info = Object.assign({ socials: [], websites: [] }, pair.info || {});
  const [gt, ex] = await Promise.all([
    getJsonOnce(`${market()}/networks/${GT_CHAIN[chain]}/tokens/${encodeURIComponent(token)}/info`, 5000).catch(() => null),
    ICON_HOST[chain] ? getJsonOnce(`${ICON_HOST[chain]}/api/v2/tokens/${encodeURIComponent(token)}`, 5000).catch(() => null) : null,
  ]);
  const ga = ((gt || {}).data || {}).attributes || {};
  const handle = typeof ga.twitter_handle === 'string' ? ga.twitter_handle.trim().replace(/^@/, '') : '';
  if (/^[A-Za-z0-9_]{1,30}$/.test(handle)) info.socials = [{ type: 'twitter', url: `https://x.com/${handle}` }];
  if (Array.isArray(ga.websites)) info.websites = ga.websites.filter((u: any) => typeof u === 'string').map((url: string) => ({ url }));
  const icon = ex && typeof ex.icon_url === 'string' && ex.icon_url
    ? (ex.icon_url.startsWith('/') ? ICON_HOST[chain] + ex.icon_url : ex.icon_url) : null;
  info.imageUrl = info.imageUrl || gtImage(ga.image_url) || icon || null;
  return Object.assign({}, pair, { info });
}

/* ---------- token resolution ---------- */
const PRICE_OUTLIER_X = 5;
export function dropPriceOutliers(pairs: Pair[]): Pair[] {
  const groups = new Map<string, Pair[]>();
  for (const p of pairs || []) {
    if (!(+p.priceUsd > 0)) continue;
    const key = (p.chainId || '').toLowerCase() + ':' + ((p.baseToken || {}).address || '').toLowerCase();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(p);
  }
  const drop = new Set<Pair>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const ranked = group.slice().sort((a, b) => +a.priceUsd - +b.priceUsd);
    const w = ranked.map(p => { const h = (p.txns || {}).h24 || {}; return Math.max(Math.trunc((+h.buys || 0) + (+h.sells || 0)), 1); });
    const half = w.reduce((s, x) => s + x, 0) / 2;
    let acc = 0, ref = 0;
    for (let i = 0; i < ranked.length; i++) { acc += w[i]; if (acc >= half) { ref = +ranked[i].priceUsd; break; } }
    for (const p of ranked) if (+p.priceUsd > ref * PRICE_OUTLIER_X || +p.priceUsd * PRICE_OUTLIER_X < ref) drop.add(p);
  }
  return drop.size ? (pairs || []).filter(p => !drop.has(p)) : (pairs || []);
}
const depthOf = (p: Pair) => DD.poolSideUsd(p);
export function bestPerChain(pairs: Pair[]): Pair[] {
  const byChain: Record<string, Pair> = {};
  for (const p of dropPriceOutliers(pairs)) {
    const chain = (p.chainId || '').toLowerCase();
    if (!SUPPORTED.has(chain)) continue;
    const liq = depthOf(p);
    const curLiq = byChain[chain] ? depthOf(byChain[chain]) : -1;
    if (liq > curLiq) byChain[chain] = p;
  }
  return Object.values(byChain).sort((a, b) => depthOf(b) - depthOf(a));
}
const pricesToken = (p: Pair, addr: string) => ((p.baseToken || {}).address || '').toLowerCase() === addr.toLowerCase();

const THIN_POOL_USD = 1000, CROSS_MIN_TXNS = 20, CROSS_TXN_RATIO = 3, QUOTE_TTL_MS = 60000;
const quotePrices = new Map<string, { t: number; px: number | null }>();
const liqOf = (p: Pair) => +(((p && p.liquidity) || {}).usd || 0);
const txns24 = (p: Pair) => { const h = ((p && p.txns) || {}).h24 || {}; return (+h.buys || 0) + (+h.sells || 0); };
const quoteOf = (p: Pair) => ((p.quoteToken || {}).address || '');
async function quoteUsdPrice(chain: string, quote: string): Promise<number | null> {
  const key = chain + ':' + quote, hit = quotePrices.get(key);
  if (hit && Date.now() - hit.t < QUOTE_TTL_MS) return hit.px;
  let pairs: Pair[];
  try { pairs = (await getJson(`${DEXSCREENER}/tokens/${encodeURIComponent(quote)}`)).pairs || []; }
  catch { return null; }
  let best: Pair = null;
  for (const p of pairs) {
    if ((p.chainId || '').toLowerCase() !== chain || !pricesToken(p, quote)) continue;
    if (!(+p.priceUsd > 0) || liqOf(p) < THIN_POOL_USD) continue;
    if (!best || liqOf(p) > liqOf(best)) best = p;
  }
  if (quotePrices.size > 64) quotePrices.clear();
  quotePrices.set(key, { t: Date.now(), px: best ? +best.priceUsd : null });
  return best ? +best.priceUsd : null;
}
function repriceCrossSync(pairs: Pair[], token: string, want: [string, string][] | null, maxAge: number): Pair[] {
  const byChain = new Map<string, Pair[]>();
  for (const p of pairs) {
    const c = (p.chainId || '').toLowerCase();
    if (!byChain.has(c)) byChain.set(c, []);
    byChain.get(c)!.push(p);
  }
  const out: Pair[] = [];
  for (const [chain, group] of byChain) {
    const priced = group.filter(p => +p.priceUsd > 0);
    const best = priced.reduce((a: Pair, p: Pair) => (!a || liqOf(p) > liqOf(a) ? p : a), null);
    if (best && liqOf(best) >= THIN_POOL_USD) { out.push(...group); continue; }
    const cross = group.filter(p => !(+p.priceUsd > 0) && +p.priceNative > 0 &&
      quoteOf(p) && quoteOf(p).toLowerCase() !== token.toLowerCase());
    const cand = cross.reduce((a: Pair, p: Pair) => (!a || txns24(p) > txns24(a) ? p : a), null);
    const floor = Math.max(CROSS_MIN_TXNS, CROSS_TXN_RATIO * (best ? txns24(best) : 0));
    if (!cand || txns24(cand) < floor) { out.push(...group); continue; }
    const hit = quotePrices.get(chain + ':' + quoteOf(cand));
    if (!hit || Date.now() - hit.t > maxAge) { if (want) want.push([chain, quoteOf(cand)]); }
    if (!hit || !hit.px) { out.push(...group); continue; }
    const price = +cand.priceNative * hit.px;
    const synth: Pair = Object.assign({}, cand, { priceUsd: String(price) });
    const old = best ? +best.priceUsd : 0;
    if (old > 0) for (const k of ['marketCap', 'fdv']) if (+best[k] > 0) synth[k] = +best[k] / old * price;
    synth._pricedVia = { symbol: (cand.quoteToken || {}).symbol || '?', address: quoteOf(cand), priceUsd: hit.px };
    out.push(...group.filter(p => p !== cand && !priced.includes(p)), synth);
  }
  return out;
}
async function repriceCrossPairs(pairs: Pair[], token: string): Promise<Pair[]> {
  const want: [string, string][] = [];
  repriceCrossSync(pairs, token, want, QUOTE_TTL_MS);
  if (want.length) await Promise.all(want.map(([c, q]) => quoteUsdPrice(c, q)));
  return repriceCrossSync(pairs, token, null, Infinity);
}

export const looksLikeAddress = (q: string) => /^0x[a-fA-F0-9]{40}$/.test(q) || /^[A-Za-z0-9]{25,}$/.test(q);

/** A typed query (name, ticker or address) -> at most 3 pools, deepest first, one per chain. */
export async function findPairs(query: string): Promise<Pair[]> {
  const q = query.trim();
  if (looksLikeAddress(q)) {
    try {
      const data = await getJson(`${DEXSCREENER}/tokens/${encodeURIComponent(q)}`);
      const pairs = data.pairs || [];
      if (pairs.length) return bestPerChain(await repriceCrossPairs(pairs.filter((p: Pair) => pricesToken(p, q)), q));
    } catch { /* fall through */ }
    if (/^0x/.test(q) && gtChainsFor(q).length) {
      const gt = await gtAddressPairs(q);
      if (gt.length) return bestPerChain(gt);
    }
  }
  let gtFailed: any = null;
  const [ds, ...gts] = await Promise.all([
    getJson(`${DEXSCREENER}/search?q=${encodeURIComponent(q)}`),
    ...[...GT_PAIRS].map(c => gtSearch(c, q).catch(e => { gtFailed = e; return []; })),
  ]);
  const found = bestPerChain([...(ds.pairs || []), ...gts.flat()]).slice(0, 3);
  if (!found.length && gtFailed) throw gtFailed;
  return found;
}

/** A known token (watchlist row, scanned QR, link): resolve by address, prefer its chain. */
export async function findPinned(chain: string | null, address: string): Promise<Pair[]> {
  if (chain && GT_PAIRS.has(chain)) {
    const gt = await gtAddressPairs(address);
    return gt.length ? [bestPerChain(gt)[0]] : [];
  }
  const data = await getJson(`${DEXSCREENER}/tokens/${encodeURIComponent(address)}`);
  const pairs = bestPerChain(await repriceCrossPairs((data.pairs || []).filter((p: Pair) => pricesToken(p, address)), address));
  if (!pairs.length) return [];
  if (chain) {
    const onChain = pairs.filter(p => (p.chainId || '').toLowerCase() === chain);
    if (onChain.length) return onChain;
  }
  return [pairs[0]];
}

/* ---------- candles ---------- */
type OhlcvSrc = { gt?: string; jup?: { mint: string; interval: string } };
const ohlcvSrc = new WeakMap<Frame, OhlcvSrc>();
const noteSrc = (df: Frame | null, src: OhlcvSrc) => { if (df) ohlcvSrc.set(df, src); return df; };

function parseOhlcv(json: any): Frame | null {
  const list = (((json || {}).data || {}).attributes || {}).ohlcv_list || [];
  if (!list.length) return null;
  const rows = list.slice().sort((a: number[], b: number[]) => a[0] - b[0]);
  return {
    t: rows.map((r: any[]) => r[0] * 1000),
    o: rows.map((r: any[]) => +r[1]), h: rows.map((r: any[]) => +r[2]),
    l: rows.map((r: any[]) => +r[3]), c: rows.map((r: any[]) => +r[4]), v: rows.map((r: any[]) => +r[5]),
  };
}
function ohlcvToken(pair: Pair) {
  const addr = ((pair.baseToken || {}).address || '').trim();
  if (!addr) return 'base';
  return addr.startsWith('0x') ? addr.toLowerCase() : addr;
}
function candlesMatchSpot(df: Frame | null, pair: Pair) {
  if (!df || !df.c || !df.c.length) return true;
  const last = +df.c[df.c.length - 1], spot = +pair.priceUsd || 0;
  if (!(last > 0) || !(spot > 0)) return true;
  const ratio = last / spot;
  return ratio >= 1 / OHLCV_SPOT_MAX_RATIO && ratio <= OHLCV_SPOT_MAX_RATIO;
}
async function fetchOhlcvUrl(url: string, pair: Pair) {
  let df: Frame | null;
  try {
    df = parseOhlcv(await getJson(url, OHLCV_TIMEOUT_MS));
  } catch (e: any) {
    return { df: null, answered: false, missing: !!(e && e.status === 404) };
  }
  return { df: candlesMatchSpot(df, pair) ? noteSrc(df, { gt: url }) : null, answered: true, missing: false };
}
const gtNetwork = (pair: Pair) => GT_CHAIN[(pair.chainId || '').toLowerCase()] || (pair.chainId || '').toLowerCase();

const ALT_POOL_MAX = 2;
const altPoolCache = new Map<string, Pair[]>();
async function altPoolPairs(pair: Pair): Promise<Pair[]> {
  const token = ((pair.baseToken || {}).address || '').trim();
  const chain = (pair.chainId || '').toLowerCase();
  if (!token || !chain) return [];
  const key = chain + ':' + token.toLowerCase();
  if (!altPoolCache.has(key)) {
    let pairs: Pair[] = [];
    try {
      if (GT_PAIRS.has(chain)) pairs = await gtTokenPairs(chain, token);
      else pairs = ((await getJson(`${DEXSCREENER}/tokens/${encodeURIComponent(token)}`)) || {}).pairs || [];
    } catch { pairs = []; }
    if (altPoolCache.size > 64) altPoolCache.clear();
    altPoolCache.set(key, dropPriceOutliers(pairs
      .filter(p => (p.chainId || '').toLowerCase() === chain)
      .filter(p => (((p.baseToken || {}).address || '').toLowerCase() === token.toLowerCase())))
      .sort((a, b) => depthOf(b) - depthOf(a)));
  }
  const pinned = (pair.pairAddress || '').toLowerCase();
  return altPoolCache.get(key)!
    .filter(p => { const a = (p.pairAddress || '').toLowerCase(); return a && a !== pinned; })
    .filter(p => !pair._pricedVia || liqOf(p) >= THIN_POOL_USD)
    .slice(0, ALT_POOL_MAX);
}
async function fetchOhlcvFromAltPool(pair: Pair, suffix: string): Promise<Frame | null> {
  for (const alt of await altPoolPairs(pair)) {
    const url = `${market()}/networks/${gtNetwork(alt)}/pools/${encodeURIComponent(alt.pairAddress || '')}${suffix}`;
    const { df, answered, missing } = await fetchOhlcvUrl(url + encodeURIComponent(ohlcvToken(alt)), pair);
    if (df) return df;
    if (!answered && !missing) break;
  }
  return null;
}
/* A candle read, and whether its source answered at all: no answer (the
   network, a rate limit, an outage) is not "no candles", and the screen says
   which (0.18.1). */
type Got = { df: Frame | null; reached: boolean };
async function fetchOhlcvWithFallback(base: string, pair: Pair, suffix: string): Promise<Got> {
  const token = ohlcvToken(pair);
  let { df, answered, missing } = await fetchOhlcvUrl(base + encodeURIComponent(token), pair);
  if (df) return { df, reached: true };
  if (answered && token !== 'base') {
    df = (await fetchOhlcvUrl(base + 'base', pair)).df;
    if (df) return { df, reached: true };
  }
  if (answered || missing) return { df: await fetchOhlcvFromAltPool(pair, suffix), reached: true };
  return { df: null, reached: false };
}
const poolPath = (pair: Pair) => `${market()}/networks/${gtNetwork(pair)}/pools/${encodeURIComponent(pair.pairAddress || '')}`;
/** CoinGecko's candles, else Jupiter's for a Solana token; reached when either answered. */
async function candles(pair: Pair, suffix: string, jup: () => Promise<Frame | null>): Promise<Got> {
  const g = await fetchOhlcvWithFallback(poolPath(pair) + suffix, pair, suffix);
  if (g.df) return g;
  const j = await jup();
  return j ? { df: j, reached: true } : g;
}

const JUP_INTERVAL: Record<string, string> = {
  'minute:1': '1_MINUTE', 'minute:5': '5_MINUTE', 'minute:15': '15_MINUTE',
  'hour:1': '1_HOUR', 'hour:4': '4_HOUR', 'day:1': '1_DAY',
};
function parseJupiterCandles(json: any): Frame | null {
  const ok = (x: number) => Number.isFinite(x) && x > 0;
  const rows = (((json || {}).candles) || [])
    .map((r: any) => r && ({ t: +r.time, o: +r.open, h: +r.high, l: +r.low, c: +r.close, v: +r.volume }))
    .filter((r: any) => r && Number.isFinite(r.t) && ok(r.o) && ok(r.h) && ok(r.l) && ok(r.c))
    .sort((a: any, b: any) => a.t - b.t);
  if (!rows.length) return null;
  return {
    t: rows.map((r: any) => r.t * 1000),
    o: rows.map((r: any) => r.o), h: rows.map((r: any) => r.h),
    l: rows.map((r: any) => r.l), c: rows.map((r: any) => r.c),
    v: rows.map((r: any) => (Number.isFinite(r.v) && r.v >= 0 ? r.v : 0)),
  };
}
async function fetchJupiterCandles(pair: Pair, timeframe: string, aggregate: number, limit: number): Promise<Frame | null> {
  if ((pair.chainId || '').toLowerCase() !== 'solana') return null;
  const interval = JUP_INTERVAL[`${timeframe}:${aggregate}`];
  const mint = ((pair.baseToken || {}).address || '').trim();
  if (!interval || !mint) return null;
  const n = Math.max(1, Math.min(limit | 0, 1000));
  const url = `${JUPITER_CHARTS}/${encodeURIComponent(mint)}?interval=${interval}&to=${Date.now()}&candles=${n}&type=price&quote=usd`;
  let df: Frame | null;
  try { df = parseJupiterCandles(await getJson(url, OHLCV_TIMEOUT_MS)); }
  catch { return null; }
  return candlesMatchSpot(df, pair) ? noteSrc(df, { jup: { mint, interval } }) : null;
}

function fetchOhlcv(pair: Pair, aggregate: number, limit: number): Promise<Got> {
  return candles(pair, `/ohlcv/hour?aggregate=${aggregate}&limit=${limit}&currency=usd&token=`, () => fetchJupiterCandles(pair, 'hour', aggregate, limit));
}
async function fetchOhlcvMinute(pair: Pair, limit: number): Promise<Frame | null> {
  return (await candles(pair, `/ohlcv/minute?aggregate=1&limit=${limit}&currency=usd&token=`, () => fetchJupiterCandles(pair, 'minute', 1, limit))).df;
}
/** Chart-only candles: never reach the engine. Throws when no source answered (an outage, never "no candles"). */
export async function fetchChartOhlcv(pair: Pair, tf: Timeframe): Promise<Frame | null> {
  const cfg = TIMEFRAMES[tf];
  const g = await candles(pair, `/ohlcv/${cfg.path}?aggregate=${cfg.aggregate}&limit=${cfg.limit}&currency=usd&token=`, () => fetchJupiterCandles(pair, cfg.path, cfg.aggregate, cfg.limit));
  if (!g.df && !g.reached) throw new HttpError('the chart data did not answer');
  return g.df;
}
/** One page of candles older than `beforeMs`, from the source that served `df`. */
export async function fetchOlderOhlcv(df: Frame, beforeMs: number): Promise<Frame | null> {
  const src = ohlcvSrc.get(df);
  if (!src) return null;
  if (src.gt) {
    const [path, qs] = src.gt.split('?');
    const params = new URLSearchParams(qs);
    params.set('limit', String(OHLCV_PAGE));
    params.set('before_timestamp', String(Math.floor(beforeMs / 1000)));
    return noteSrc(parseOhlcv(await getJson(`${path}?${params.toString()}`, OHLCV_TIMEOUT_MS)), src);
  }
  if (src.jup) {
    return noteSrc(parseJupiterCandles(await getJson(`${JUPITER_CHARTS}/${encodeURIComponent(src.jup.mint)}` +
      `?interval=${src.jup.interval}&to=${beforeMs - 1}&candles=${OHLCV_PAGE}&type=price&quote=usd`, OHLCV_TIMEOUT_MS)), src);
  }
  return null;
}

/* ---------- the run ---------- */
export type Read = {
  pair: Pair;
  info: Info;
  res: Result | null;
  df1: Frame | null;
  df4: Frame | null;
  df1m: Frame | null;
  note: string | null;
  /** the candles' sources did not answer (an outage, a rate limit): read again, nothing is wrong with the token */
  retry?: boolean;
};

/** The token's info, right away (before any candle), for a first paint. */
export async function infoFor(pair: Pair): Promise<{ pair: Pair; info: Info }> {
  if (GT_PAIRS.has((pair.chainId || '').toLowerCase())) pair = await gtEnrich(pair);
  const info = DD.tokenInfo(pair);
  if (pair._pricedVia) info.priced_via = pair._pricedVia;   // token-quoted pool, outside the engine
  info.image_url = ((pair && pair.info) || {}).imageUrl || null; // presentation, outside DD.tokenInfo
  return { pair, info };
}

/** DiDo's runPair, without the page: candles, the fresh-launch fork, the engine. */
export async function analyzePair(pair: Pair, info: Info): Promise<Read> {
  const TA_MIN_BARS = DD.MIN_ANALYSIS_BARS;
  const [g1, g4] = await Promise.all([fetchOhlcv(pair, 1, 500), fetchOhlcv(pair, 4, 300)]);
  const df1 = g1.df, df4 = g4.df;
  if (!df1 || DD.dfLen(df1) < TA_MIN_BARS) {
    const bars1 = df1 ? DD.dfLen(df1) : 0;
    const bars4 = df4 ? DD.dfLen(df4) : 0;
    const thinHistory = (bars1 > 0 && bars1 < TA_MIN_BARS) || (bars4 > 0 && bars4 < TA_MIN_BARS);
    const fresh = DD.isFreshLaunch(info);
    if (fresh || thinHistory) {
      const df1m = await fetchOhlcvMinute(pair, 300);
      const bars = df1m ? DD.dfLen(df1m) : 0;
      return { pair, info, res: null, df1, df4, df1m: bars >= FRESH_CHART_MIN_BARS ? df1m : null,
        note: fresh ? 'fresh launch · no zones until the pool has a few hours of candles'
                    : 'thin history · no zones until the pool has traded for a few hours' };
    }
    // DiDo's note for a token with too few candles; never for candles that did not come at all
    if (!df1 && !df4 && !g1.reached && !g4.reached) return { pair, info, res: null, df1: null, df4: null, df1m: null, note: 'the chart data did not answer just now', retry: true };
    return { pair, info, res: null, df1: null, df4: null, df1m: null, note: 'not enough chart history to draw yet' };
  }
  const res = DD.analyze(df1, df4, info.vol_mcap_ratio, info.age_days, info.buys_24h, info.sells_24h,
    { chain: info.chain, address: info.address, asset_class: info.asset_class });
  return { pair, info, res, df1, df4, df1m: null, note: null };
}
