/* The trade modules, once they started (null until then, or when the
 * contract does not hold: no trading, fail closed), and the connected wallet. */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { startTrade, walletBus, toastBus, type Trade } from './index';

export function useTrade(): Trade | null {
  const [t, setT] = useState<Trade | null>(null);
  useEffect(() => { let alive = true; startTrade().then(x => { if (alive) setT(x); }).catch(() => {}); return () => { alive = false; }; }, []);
  return t;
}
export function useWallet() {
  return useSyncExternalStore(walletBus.subscribe, walletBus.get);
}
export function useToast() {
  return useSyncExternalStore(toastBus.subscribe, toastBus.get);
}
