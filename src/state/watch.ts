/* The watchlist: tokens a person keeps, on the phone (AsyncStorage). It is
 * theirs and survives restarts; the home screen and (later) the home-screen
 * widget and alerts read it. Bounded: at most MAX rows. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { chainOn } from '../data/config';

export type WatchRow = {
  chain: string;
  address: string;
  pool: string;
  symbol: string;
  name: string;
  image: string | null;
  added: number;
  /** The engine's last read of it (score, plans, price), for its verdict (DiDo's WATCH `last`). */
  last?: import('../data/board').Last | null;
};

const KEY = 'dido.watch.v1';
const MAX = 50;
let rows: WatchRow[] = [];
/* Rows on a chain the app has switched off (data/config.ts OFF_CHAINS): kept on the phone, not shown, back when the chain is. */
let off: WatchRow[] = [];
let loaded = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());
const keyOf = (chain: string, address: string) => chain + ':' + address.toLowerCase();

export async function loadWatch() {
  if (loaded) return;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    const all: WatchRow[] = Array.isArray(parsed) ? parsed.slice(0, MAX) : [];
    rows = all.filter(r => r && chainOn(r.chain));
    off = all.filter(r => r && !chainOn(r.chain));
  } catch { rows = []; off = []; }
  loaded = true;
  emit();
}

async function save() {
  emit();
  try { await AsyncStorage.setItem(KEY, JSON.stringify([...rows, ...off].slice(0, MAX))); } catch { /* kept in memory until the next save */ }
}

export function isWatched(chain: string, address: string) {
  const k = keyOf(chain, address);
  return rows.some(r => keyOf(r.chain, r.address) === k);
}

export async function toggleWatch(row: Omit<WatchRow, 'added'>): Promise<boolean> {
  const k = keyOf(row.chain, row.address);
  if (rows.some(r => keyOf(r.chain, r.address) === k)) {
    rows = rows.filter(r => keyOf(r.chain, r.address) !== k);
    await save();
    return false;
  }
  rows = [{ ...row, added: Date.now() }, ...rows].slice(0, MAX);
  await save();
  return true;
}

export function useWatch(): WatchRow[] {
  return useSyncExternalStore(
    (f) => { subs.add(f); return () => { subs.delete(f); }; },
    () => rows,
  );
}

/** The token screen read a watched token: keep the read, so its verdict can be shown without opening it. */
export async function absorb(chain: string, address: string, last: import('../data/board').Last) {
  const k = keyOf(chain, address);
  const i = rows.findIndex(r => keyOf(r.chain, r.address) === k);
  if (i < 0) return;
  rows = rows.map((r, n) => (n === i ? { ...r, last } : r));
  await save();
}
