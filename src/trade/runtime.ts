/* The browser globals DiDo's trade modules read, provided on the phone.
 *
 * The modules (dido/src/trade/, extracted into src/engine/trade.generated.js)
 * are DOM-free and take their globals as arguments, the way DiDo's own tests
 * run them. Each stand-in here does what the browser's does, nothing more:
 *
 *   window         an event target: the Wallet Standard and EIP-6963
 *                  announcements (src/trade/mwa.ts registers on it)
 *   localStorage   kept in AsyncStorage, read into memory once at start so
 *                  the modules' synchronous reads work
 *   crypto.subtle  SHA-256 only (verify.js), from @noble/hashes
 *   location       the app's own identity, never DiDo's web origin
 *   fetch          the phone's fetch; calls to DiDo's backend say which app
 *                  they are from (X-DiDo-Client), with no Origin header
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { sha256 } from '@noble/hashes/sha2.js';

/** The Android package id, declared to dido-backend as a native client (NATIVE_CLIENTS). */
export const APP_ID = 'net.digitaldon.dido';
export const LOCATION = Object.freeze({ host: APP_ID, origin: `android://${APP_ID}` });

/* ---- language features Hermes may lack ---- */
const AS = AbortSignal as any;
if (typeof AS.timeout !== 'function') {
  AS.timeout = (ms: number) => {
    const c = new AbortController();
    setTimeout(() => {
      const e = new Error('The operation timed out.');
      e.name = 'TimeoutError';
      c.abort(e);
    }, ms);
    return c.signal;
  };
}
const G = globalThis as any;
if (typeof G.TextDecoder === 'undefined') {
  /* UTF-8 only, invalid bytes as U+FFFD (the browser's default, non-fatal). */
  G.TextDecoder = class {
    decode(input?: ArrayBufferView | ArrayBuffer) {
      if (!input) return '';
      const b = input instanceof Uint8Array ? input
        : ArrayBuffer.isView(input) ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength) : new Uint8Array(input);
      let out = '';
      for (let i = 0; i < b.length;) {
        const c = b[i];
        const n = c < 0x80 ? 0 : c >= 0xc2 && c < 0xe0 ? 1 : c >= 0xe0 && c < 0xf0 ? 2 : c >= 0xf0 && c < 0xf5 ? 3 : -1;
        if (n === 0) { out += String.fromCharCode(c); i++; continue; }
        if (n < 0) { out += '�'; i++; continue; }
        let cp = c & (0x3f >> n), ok = true;
        for (let k = 1; k <= n; k++) {
          const x = b[i + k];
          if (x === undefined || (x & 0xc0) !== 0x80) { ok = false; break; }
          cp = (cp << 6) | (x & 0x3f);
        }
        if (!ok || (n === 2 && cp < 0x800) || (n === 3 && (cp < 0x10000 || cp > 0x10ffff)) || (cp >= 0xd800 && cp <= 0xdfff)) { out += '�'; i++; continue; }
        out += String.fromCodePoint(cp);
        i += n + 1;
      }
      return out;
    }
  };
}

/* ---- window: an event target ---- */
type Listener = (ev: any) => void;
function eventTarget() {
  const map = new Map<string, Set<Listener>>();
  return {
    addEventListener(type: string, fn: Listener) { if (!map.has(type)) map.set(type, new Set()); map.get(type)!.add(fn); },
    removeEventListener(type: string, fn: Listener) { map.get(type)?.delete(fn); },
    dispatchEvent(ev: { type: string }) {
      for (const fn of [...(map.get(ev.type) || [])]) { try { fn(ev); } catch { /* a listener's problem */ } }
      return true;
    },
  };
}
export const WINDOW = eventTarget();
if (typeof G.CustomEvent === 'undefined') {
  G.CustomEvent = class { type: string; detail: any; constructor(type: string, init?: { detail?: any }) { this.type = type; this.detail = init && init.detail; } };
}
if (typeof G.Event === 'undefined') {
  G.Event = class { type: string; constructor(type: string) { this.type = type; } };
}

/* ---- localStorage, kept in AsyncStorage ----
   Every key the modules write goes under one prefix. The sign-in session
   (`dido-session:v1`) is a bearer token for DiDo's own records, kept 7 days
   as DiDo's page keeps it in the browser; no key or secret of any wallet is
   ever written (the modules never hold one). */
const PREFIX = 'dido.ls.';
const cache = new Map<string, string>();
let loaded: Promise<void> | null = null;
export function loadStorage(): Promise<void> {
  if (!loaded) {
    loaded = (async () => {
      try {
        const keys = (await AsyncStorage.getAllKeys()).filter(k => k.startsWith(PREFIX));
        for (const [k, v] of await AsyncStorage.multiGet(keys)) if (v != null) cache.set(k.slice(PREFIX.length), v);
      } catch { /* starts empty: the modules work with storage blocked */ }
    })();
  }
  return loaded;
}
export const STORAGE = Object.freeze({
  getItem: (k: string) => (cache.has(String(k)) ? cache.get(String(k))! : null),
  setItem(k: string, v: string) {
    cache.set(String(k), String(v));
    AsyncStorage.setItem(PREFIX + k, String(v)).catch(() => {});
  },
  removeItem(k: string) {
    cache.delete(String(k));
    AsyncStorage.removeItem(PREFIX + k).catch(() => {});
  },
});
/* sessionStorage: this run of the app only. */
const session = new Map<string, string>();
export const SESSION = Object.freeze({
  getItem: (k: string) => (session.has(String(k)) ? session.get(String(k))! : null),
  setItem: (k: string, v: string) => { session.set(String(k), String(v)); },
  removeItem: (k: string) => { session.delete(String(k)); },
});

/* ---- crypto.subtle: SHA-256 ---- */
export const CRYPTO = Object.freeze({
  subtle: Object.freeze({
    async digest(alg: string | { name: string }, data: ArrayBuffer | ArrayBufferView) {
      const name = typeof alg === 'string' ? alg : alg && alg.name;
      if (String(name).toUpperCase() !== 'SHA-256') throw new Error(`digest ${name} is not available`);
      const bytes = data instanceof Uint8Array ? data
        : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
      const h = sha256(bytes);
      return h.buffer.slice(h.byteOffset, h.byteOffset + h.byteLength);
    },
  }),
});

/* ---- fetch: the backend learns which app is asking ---- */
let backendBase = '';
export function setBackend(url: string) { backendBase = url.replace(/\/+$/, ''); }
export function appFetch(input: string, init?: RequestInit): Promise<Response> {
  const url = String(input);
  if (backendBase && (url === backendBase || url.startsWith(backendBase + '/'))) {
    const headers = Object.assign({}, (init && init.headers) || {}, { 'X-DiDo-Client': APP_ID });
    return fetch(url, Object.assign({}, init, { headers }));
  }
  return fetch(url, init);
}
