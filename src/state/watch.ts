/* The watchlist: tokens a person keeps, on the phone (AsyncStorage). It is
 * theirs and survives restarts; the home screen and (later) the home-screen
 * widget and alerts read it. Bounded: at most MAX rows. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

export type WatchRow = {
  chain: string;
  address: string;
  pool: string;
  symbol: string;
  name: string;
  image: string | null;
  added: number;
};

const KEY = 'dido.watch.v1';
const MAX = 50;
let rows: WatchRow[] = [];
let loaded = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());
const keyOf = (chain: string, address: string) => chain + ':' + address.toLowerCase();

export async function loadWatch() {
  if (loaded) return;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    rows = Array.isArray(parsed) ? parsed.slice(0, MAX) : [];
  } catch { rows = []; }
  loaded = true;
  emit();
}

async function save() {
  emit();
  try { await AsyncStorage.setItem(KEY, JSON.stringify(rows)); } catch { /* kept in memory until the next save */ }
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
