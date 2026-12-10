/* Chains and hosts. Mirrors DiDo 0.102.0 (dido/src/dido.js, top of file):
 * the same chain set, GeckoTerminal network ids and address gates. */

export const DEXSCREENER = 'https://api.dexscreener.com/latest/dex';
export const GECKOTERMINAL = 'https://api.geckoterminal.com/api/v2';
export const JUPITER_CHARTS = 'https://datapi.jup.ag/v2/charts';
export const BOT_API = 'https://api.digitaldon.net';

/* CoinGecko is the app's market backbone. Its on-chain API answers the same
 * JSON as GeckoTerminal, under /onchain. DiDo's backend relays it on DiDo
 * Mobile's own Analyst plan (dido-backend 0.39.0, GET /v1/market/<path>; the
 * key stays on the server): when the backend says the relay is on
 * (/v1/features market.relay), every market read goes there. When the relay
 * is off, busy or past its day's share, the same read goes to GeckoTerminal
 * keyless from the phone's own IP (http.ts), so the app never goes dark.
 * app.json extra.marketRelay can pin a relay URL for a test build. */
let marketBase = GECKOTERMINAL;
let relayBase: string | null = null;
let relayOffUntil = 0;
/* What draws the relay's lists (Discover's CoinGecko tabs) hears when the relay turns on or off. */
export const marketBus = (() => {
  let v = 0;
  const fns = new Set<() => void>();
  return {
    get: () => v,
    subscribe(fn: () => void) { fns.add(fn); return () => { fns.delete(fn); }; },
    bump() { v++; for (const fn of fns) { try { fn(); } catch { /* a listener's problem */ } } },
  };
})();
export function setMarketRelay(url: string | null | undefined) {
  const was = relayBase;
  relayBase = url && /^https:\/\//.test(url) ? url.replace(/\/+$/, '') : null;
  marketBase = relayBase || GECKOTERMINAL;
  if (relayBase !== was) marketBus.bump();
}
export const market = () => (relayBase && Date.now() >= relayOffUntil ? relayBase : GECKOTERMINAL);
export const relay = () => relayBase;
/** The relay said it is off, out of today's share or its key is refused: keyless for a while. */
export function restRelay(ms: number) { relayOffUntil = Date.now() + ms; }
export const marketIsCoinGecko = () => market() !== GECKOTERMINAL;
/* CoinGecko's wallet reads (dido-backend 0.43.0, /v1/features market.wallets):
   only through the relay, never keyless (GeckoTerminal has no wallet data). */
let walletReads = false;
export function setMarketWallets(on: boolean) { walletReads = !!on; }
export const walletsOn = () => walletReads && !!relayBase && Date.now() >= relayOffUntil;
/** Sent to DiDo's backend so it knows the app (no Origin: a native client, dido-backend 0.38.0). */
export const APP_HEADER = { 'X-DiDo-Client': 'net.digitaldon.dido' };

/* BNB Chain is off in the app (decided 2026-12-09): DigitalDon's sources do not
   cover it well enough for the holder map and the holder reads, so a BSC token
   is never offered, opened or listed, and a wallet's BSC holdings are left out
   of its views. Back on only with those sources in place. */
export const OFF_CHAINS = new Set(['bsc', 'bnb', 'binance-smart-chain']);
export const chainOn = (chain: string | null | undefined) => !OFF_CHAINS.has(String(chain || '').toLowerCase());
export const SUPPORTED = new Set(['solana', 'ethereum', 'eth', 'base', 'robinhood', 'arbitrum', 'mantle', 'arc', 'quai', 'elysium']);
export const GT_CHAIN: Record<string, string> = {
  solana: 'solana', ethereum: 'eth', eth: 'eth', base: 'base', robinhood: 'robinhood',
  arbitrum: 'arbitrum', mantle: 'mantle', arc: 'arc', quai: 'quai-network', elysium: 'elysium',
};
/* Chains DexScreener does not index: GeckoTerminal is their pair source. */
export const GT_PAIRS = new Set(['quai']);
export const ADDR_GATE: Record<string, RegExp> = { quai: /^0x00[0-7]/i };
export const ICON_HOST: Record<string, string> = { quai: 'https://explorer.qu.ai' };

/* The chains the app offers in its chain row, Solana first. */
export const CHAIN_ROW = ['solana', 'ethereum', 'base', 'arbitrum', 'robinhood', 'mantle', 'arc'];

export const SEARCH_TIMEOUT_MS = 12000;
export const OHLCV_TIMEOUT_MS = 15000;
export const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);
export const RETRY_ATTEMPTS = 2;
export const RETRY_DELAY_MS = 900;
export const OHLCV_SPOT_MAX_RATIO = 25;
export const FRESH_CHART_MIN_BARS = 5;
export const OHLCV_PAGE = 1000;

export const TIMEFRAMES = {
  '5m': { path: 'minute', aggregate: 5, limit: OHLCV_PAGE, ms: 5 * 60000 },
  '15m': { path: 'minute', aggregate: 15, limit: OHLCV_PAGE, ms: 15 * 60000 },
  '1h': { path: 'hour', aggregate: 1, limit: 500, ms: 3600000 },
  '4h': { path: 'hour', aggregate: 4, limit: 300, ms: 4 * 3600000 },
  '1d': { path: 'day', aggregate: 1, limit: OHLCV_PAGE, ms: 86400000 },
} as const;
export type Timeframe = keyof typeof TIMEFRAMES;
