/* A fatal error never closes the app in silence. React's own errors stop at
 * the screens' boundaries (ui/Safe.tsx); this catches the rest: an error in
 * an event handler, a timer or an animation worklet, which React Native would
 * otherwise turn into a crash. The error's own words are shown on screen and
 * kept on the phone, so a screenshot is the report, even after a restart. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

export type Crash = { msg: string; stack: string; fatal: boolean; at: number; earlier?: boolean };
const KEY = 'dido.crash.v1';
let cur: Crash | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());

export function installCrashCatcher() {
  const EU = (globalThis as any).ErrorUtils;
  if (!EU || !EU.setGlobalHandler || (globalThis as any).__didoCrash) return;
  (globalThis as any).__didoCrash = true;
  const prev = EU.getGlobalHandler && EU.getGlobalHandler();
  EU.setGlobalHandler((e: any, fatal?: boolean) => {
    try {
      cur = {
        msg: String((e && e.message) || e || 'unknown error').slice(0, 600),
        stack: String((e && e.stack) || '').split('\n').slice(0, 8).join('\n').slice(0, 1600),
        fatal: !!fatal, at: Date.now(),
      };
      AsyncStorage.setItem(KEY, JSON.stringify(cur)).catch(() => {});
      emit();
    } catch {
      if (prev) prev(e, fatal);   // the catcher itself failed: let React Native report it
    }
  });
  // the last one, if the app closed before it could be shown
  AsyncStorage.getItem(KEY).then((v) => {
    if (cur || !v) return;
    try { const c = JSON.parse(v); if (c && c.msg && Date.now() - c.at < 7 * 86400e3) { cur = { ...c, earlier: true }; emit(); } } catch {}
  }).catch(() => {});
}

export function clearCrash() {
  cur = null; emit();
  AsyncStorage.removeItem(KEY).catch(() => {});
}

export function useCrash(): Crash | null {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => cur);
}
