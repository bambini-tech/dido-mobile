/* Opened lately (DiDo's `dido-recent:v1`): every token opened, newest
 * first, kept on the phone. Bounded: at most MAX. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { chainOn } from '../data/config';

export type RecentRow = { chain: string; address: string; symbol: string; name: string; image: string | null; at: number };
const KEY = 'dido.recent.v1';
const MAX = 24;
let rows: RecentRow[] = [];
let loaded: Promise<void> | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());
const keyOf = (c: string, a: string) => c + ':' + a.toLowerCase();

/** Loaded once; a token on a chain the app left out (data/config.ts OFF_CHAINS) is not listed. */
export function loadRecent() {
  if (!loaded) loaded = (async () => {
    try { const v = JSON.parse((await AsyncStorage.getItem(KEY)) || '[]'); rows = Array.isArray(v) ? v.filter((r: any) => r && chainOn(r.chain)).slice(0, MAX) : []; } catch { rows = []; }
    emit();
  })();
  return loaded;
}
export function opened(r: Omit<RecentRow, 'at'>) {
  const k = keyOf(r.chain, r.address);
  rows = [{ ...r, at: Date.now() }, ...rows.filter(x => keyOf(x.chain, x.address) !== k)].slice(0, MAX);
  emit();
  AsyncStorage.setItem(KEY, JSON.stringify(rows)).catch(() => {});
}
export function useRecent(): RecentRow[] {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => rows);
}
