/* Chains and hosts. Mirrors DiDo 0.102.0 (dido/src/dido.js, top of file):
 * the same chain set, GeckoTerminal network ids and address gates. */

export const DEXSCREENER = 'https://api.dexscreener.com/latest/dex';
export const GECKOTERMINAL = 'https://api.geckoterminal.com/api/v2';
export const JUPITER_CHARTS = 'https://datapi.jup.ag/v2/charts';
export const BOT_API = 'https://api.digitaldon.net';

/* CoinGecko's on-chain API answers the same JSON as GeckoTerminal, under
 * /onchain. With DiDo's backend relaying it (the key stays on the server),
 * every market read goes there; without it, GeckoTerminal keyless from the
 * phone's own IP. Set at build time through app.json extra.marketRelay. */
let marketBase = GECKOTERMINAL;
export function setMarketRelay(url: string | null | undefined) {
  marketBase = url && /^https:\/\//.test(url) ? url.replace(/\/+$/, '') : GECKOTERMINAL;
}
export const market = () => marketBase;
export const marketIsCoinGecko = () => marketBase !== GECKOTERMINAL;

export const SUPPORTED = new Set(['solana', 'ethereum', 'eth', 'base', 'bsc', 'robinhood', 'arbitrum', 'mantle', 'arc', 'quai', 'elysium']);
export const GT_CHAIN: Record<string, string> = {
  solana: 'solana', ethereum: 'eth', eth: 'eth', base: 'base', bsc: 'bsc', robinhood: 'robinhood',
  arbitrum: 'arbitrum', mantle: 'mantle', arc: 'arc', quai: 'quai-network', elysium: 'elysium',
};
/* Chains DexScreener does not index: GeckoTerminal is their pair source. */
export const GT_PAIRS = new Set(['quai']);
export const ADDR_GATE: Record<string, RegExp> = { quai: /^0x00[0-7]/i };
export const ICON_HOST: Record<string, string> = { quai: 'https://explorer.qu.ai' };

/* The chains the app offers in its chain row, Solana first. */
export const CHAIN_ROW = ['solana', 'ethereum', 'base', 'bsc', 'arbitrum', 'robinhood', 'mantle', 'arc'];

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
