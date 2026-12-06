/* JSON over HTTP with DiDo's retry policy (dido/src/dido.js getJson):
 * two tries per URL on a network error or 429/5xx, a short pause between.
 * A GeckoTerminal / CoinGecko 429 cools the lane for everyone in the app. */
import { APP_HEADER, GECKOTERMINAL, RETRY_ATTEMPTS, RETRY_DELAY_MS, RETRY_STATUS, SEARCH_TIMEOUT_MS, market, relay, restRelay } from './config';

export class HttpError extends Error {
  status?: number;
  code?: string;
  constructor(msg: string, status?: number, code?: string) { super(msg); this.status = status; this.code = code; }
}

let marketCoolUntil = 0;
const isRelay = (url: string) => { const r = relay(); return !!r && url.startsWith(r + '/'); };
const isKeyless = (url: string) => url.startsWith(GECKOTERMINAL);

async function once(url: string, timeoutMs: number): Promise<any> {
  if (isKeyless(url) && Date.now() < marketCoolUntil) throw new HttpError('market lane cooling down', 429);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json', ...(isRelay(url) ? APP_HEADER : {}) } });
    if (!res.ok) {
      if (res.status === 429 && isKeyless(url)) marketCoolUntil = Date.now() + 20000;
      let code: string | undefined;
      if (isRelay(url)) { try { code = (await res.json()).error; } catch { /* no envelope */ } }
      throw new HttpError(`HTTP ${res.status}${code ? ` ${code}` : ''}`, res.status, code);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/* A read on the relay that the relay cannot serve (off, busy, past its day's
   share, its key refused, unreachable) is read keyless instead, the same
   path on GeckoTerminal. A 404 is an answer (no such pool), never retried. */
export async function getJsonOnce(url: string, timeoutMs = SEARCH_TIMEOUT_MS): Promise<any> {
  if (!isRelay(url)) return once(url, timeoutMs);
  try {
    return await once(url, timeoutMs);
  } catch (e: any) {
    if (e && e.status === 404) throw e;
    if (e && (e.code === 'feature_disabled' || e.code === 'market_budget' || e.code === 'market_key_refused' || e.code === 'native_only')) restRelay(10 * 60000);
    else if (e && e.status === 429) restRelay(60000);
    return once(GECKOTERMINAL + url.slice(relay()!.length), timeoutMs);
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
