/* The trade modules, once they started (null until then, or when the
 * contract does not hold: no trading, fail closed), and the connected wallet. */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { startTrade, featuresBus, walletBus, toastBus, type Trade } from './index';

export function useTrade(): Trade | null {
  const [t, setT] = useState<Trade | null>(null);
  useEffect(() => { let alive = true; startTrade().then(x => { if (alive) setT(x); }).catch(() => {}); return () => { alive = false; }; }, []);
  useSyncExternalStore(featuresBus.subscribe, featuresBus.get);   // the backend's answer came late: draw again (Buy and Sell, the relay's lists)
  return t;
}
export function useWallet() {
  return useSyncExternalStore(walletBus.subscribe, walletBus.get);
}
export function useToast() {
  return useSyncExternalStore(toastBus.subscribe, toastBus.get);
}

/** The position on the token on screen: DiDo's position state (read, sign-in,
 *  messages) and the card's figures at the live price, drawn again on every
 *  change of either (null until trading started). */
export function usePosition(trade: Trade | null) {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!trade) return;
    const off = trade.position.subscribe(() => bump(n => n + 1));
    return () => { off(); };
  }, [trade]);
  if (!trade) return { state: null as any, view: null as any };
  return { state: trade.position.state, view: trade.positionView() };
}
