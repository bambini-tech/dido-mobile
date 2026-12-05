/* JSON over HTTP with DiDo's retry policy (dido/src/dido.js getJson):
 * two tries per URL on a network error or 429/5xx, a short pause between.
 * A GeckoTerminal / CoinGecko 429 cools the lane for everyone in the app. */
import { RETRY_ATTEMPTS, RETRY_DELAY_MS, RETRY_STATUS, SEARCH_TIMEOUT_MS, market } from './config';

export class HttpError extends Error {
  status?: number;
  constructor(msg: string, status?: number) { super(msg); this.status = status; }
}

let marketCoolUntil = 0;
const isMarket = (url: string) => url.startsWith(market()) || url.includes('geckoterminal.com');

export async function getJsonOnce(url: string, timeoutMs = SEARCH_TIMEOUT_MS): Promise<any> {
  if (isMarket(url) && Date.now() < marketCoolUntil) throw new HttpError('market lane cooling down', 429);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) {
      if (res.status === 429 && isMarket(url)) marketCoolUntil = Date.now() + 20000;
      throw new HttpError(`HTTP ${res.status}`, res.status);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function getJson(url: string, timeoutMs = SEARCH_TIMEOUT_MS): Promise<any> {
  let lastErr: any;
  for (let attempt = 0; attempt < RETRY_ATTEMPTS; attempt++) {
    try {
      return await getJsonOnce(url, timeoutMs);
    } catch (e: any) {
      lastErr = e;
      const retryable = e.status == null || RETRY_STATUS.has(e.status);
      if (!retryable || attempt === RETRY_ATTEMPTS - 1) throw e;
      await new Promise(r => setTimeout(r, RETRY_DELAY_MS * (attempt + 1)));
    }
  }
  throw lastErr;
}
