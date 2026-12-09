/* The holder map: DigitalDon's one implementation (webapp/index.html
 * HOLDERMAP blocks), extracted at build time into a page of its own
 * (tools/sync-engine.mjs) and drawn in a WebView. The app reads the holders
 * the way DiDo does (dido/src/dido.js runHolders): the bot's holder API,
 * stage=base (top holders, seconds) then stage=full (clusters), a stale
 * cluster answer shown at once and refreshed, one more ask before calling a
 * cluster scan timed out. The reads run natively and the answers are handed to
 * the page, which never touches the network. A failure says what failed. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated as Fade, Linking, Modal, StyleSheet, Text, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { WalletSheet, type WalletAsk } from './WalletPane';
import { BOT_API } from '../data/config';
import { EVM_RE, SOL_RE } from '../state/book';
import { FullButton, WIN } from './Window';
import { Water } from './Water';
import { theme } from './theme';
import { TokenLogo } from './bits';
import { Glass } from './glass';
import { DRIVER, HOLD } from './mapDriver';

const PAGE = require('../engine/holdermap.generated.js') as string;
const BASE_MS = 60000, FULL_MS = 120000;   // DiDo's HOLDER_BASE_TIMEOUT_MS / HOLDER_FULL_TIMEOUT_MS
const ERRORS: Record<string, string> = {   // DiDo's HOLDER_ERRORS
  invalid_token: 'the token address could not be validated.',
  unsupported_chain: 'no holder map for this chain yet.',
  token_not_found: 'could not resolve this token right now.',
  rate_limited: 'too many requests — give it a minute and try again.',
  not_configured: 'holder intelligence is temporarily unavailable on the server.',
  feature_disabled: 'holder intelligence is not live right now.',
  internal: 'the holder engine hit an unexpected error. try again in a minute.',
};

export type Holders = { base: any | null; full: any | null; state: 'base' | 'full' | 'stale' | 'done' | 'failed'; note: string | null; ageS?: number };

async function readJson(url: string, ms: number): Promise<any> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    try { return await res.json(); } catch { throw new Error(`HTTP ${res.status}, not JSON`); }
  } finally { clearTimeout(t); }
}

/** The two reads, as DiDo makes them. */
export function useHolders(info: any | null): Holders | null {
  const [h, setH] = useState<Holders | null>(null);
  const key = info ? `${info.chain}:${info.address}` : '';
  useEffect(() => {
    if (!info) { setH(null); return; }
    let alive = true;
    const set = (v: Holders) => { if (alive) setH(v); };
    (async () => {
      const qs = `token=${encodeURIComponent(info.address)}${info.pair_address ? `&pair=${encodeURIComponent(info.pair_address)}` : ''}`;
      const base = `${BOT_API}/api/holder-intel?${qs}`;
      set({ base: null, full: null, state: 'base', note: null });
      let b: any;
      try { b = await readJson(`${base}&stage=base`, BASE_MS); }
      catch (e: any) { return set({ base: null, full: null, state: 'failed', note: `could not reach the holder intelligence service (${e && e.name === 'AbortError' ? 'timed out' : (e && e.message) || 'network'}).` }); }
      if (!b || b.ok !== true || !b.data) return set({ base: null, full: null, state: 'failed', note: ERRORS[b && b.error] || `holder data not available right now${b && b.error ? ` (${b.error})` : ''}.` });
      let cur: Holders = { base: b.data, full: null, state: 'full', note: null };
      set(cur);
      const fetchFull = async (stale: boolean) => {
        const url = `${base}&stage=full${stale ? '&stale=1' : ''}`;
        try { try { return await readJson(url, FULL_MS); } catch { if (!alive) return null; return await readJson(url, FULL_MS); } }
        catch { return null; }
      };
      const okFull = (j: any) => !!(j && j.ok === true && j.data);
      let f = await fetchFull(true);
      if (!alive) return;
      if (okFull(f) && f.data.stale) {
        cur = { ...cur, full: f.data, state: 'stale', ageS: f.data.age_s };
        set(cur);
        f = await fetchFull(false);
        if (!alive) return;
      }
      if (!okFull(f)) {
        const why = !f ? 'cluster mapping timed out' : (ERRORS[f.error] || 'cluster mapping failed');
        return set({ ...cur, state: 'failed', note: why });
      }
      set({ base: cur.base, full: f.data, state: 'done', note: null });
    })();
    return () => { alive = false; };
  }, [key]);
  return h;
}

export type MapCmd = { focus: (addr: string) => void };

function MapView({ info, holders, interactive, onError, onWallet, onDrawn, cmd, still = false }: { info: any; holders: Holders; interactive: boolean; onError: (m: string) => void; onWallet: (a: string) => void;
  /** the page drew a map: with its groups (full) or only the top holders */
  onDrawn?: (full: boolean) => void; cmd?: React.MutableRefObject<MapCmd | null>; still?: boolean }) {
  const ref = useRef<any>(null);
  const [ready, setReady] = useState(false);
  const feed = useMemo(() => JSON.stringify({ ...holders, info }), [holders, info]);
  useEffect(() => {
    if (ready) ref.current?.injectJavaScript(`window.DIDO_MAP && window.DIDO_MAP.feed(${feed}); true;`);
  }, [ready, feed]);
  useEffect(() => {
    if (ready) ref.current?.injectJavaScript(`window.DIDO_HOLD && window.DIDO_HOLD(${still ? 'true' : 'false'}); true;`);
  }, [ready, still]);
  useEffect(() => {
    if (!cmd) return;
    cmd.current = { focus: (addr: string) => {
      if (EVM_RE.test(addr) || SOL_RE.test(addr)) ref.current?.injectJavaScript(`window.DIDO_MAP && window.DIDO_MAP.focus && window.DIDO_MAP.focus(${JSON.stringify(addr)}); true;`);
    } };
    return () => { cmd.current = null; };
  }, [cmd]);
  const onMessage = (e: WebViewMessageEvent) => {
    let m: any; try { m = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (m.t === 'ready') setReady(true);
    else if (m.t === 'wallet' && typeof m.addr === 'string' && (EVM_RE.test(m.addr) || SOL_RE.test(m.addr))) onWallet(m.addr);
    else if (m.t === 'mounted') onDrawn?.(m.full === true);
    else if (m.t === 'error') onError(String(m.msg || 'the holder map failed'));
  };
  return (
    <WebView
      ref={ref}
      source={{ html: PAGE, baseUrl: 'https://dido.surf/' }}
      injectedJavaScriptBeforeContentLoaded={HOLD}
      injectedJavaScript={DRIVER}
      onMessage={onMessage}
      originWhitelist={['https://dido.surf', 'about:blank']}
      onShouldStartLoadWithRequest={(r: { url: string }) => {
        if (r.url === 'about:blank' || r.url.startsWith('https://dido.surf/')) return true;
        if (/^https:\/\//.test(r.url)) Linking.openURL(r.url).catch(() => {});
        return false;
      }}
      javaScriptEnabled
      domStorageEnabled={false}
      setSupportMultipleWindows={false}
      scrollEnabled={false}
      overScrollMode="never"
      style={{ flex: 1, backgroundColor: 'transparent' }}
      containerStyle={{ backgroundColor: 'transparent' }}
      pointerEvents={interactive ? 'auto' : 'none'}
      onError={(ev: any) => onError(`the map page failed: ${ev.nativeEvent.description}`)}
      onRenderProcessGone={() => onError('the map page stopped; open it again')}
    />
  );
}

function stateLine(h: Holders) {
  if (h.state === 'base') return 'reading holders';
  if (h.state === 'full') return 'mapping clusters';
  if (h.state === 'stale') return `clusters from ${Math.max(1, Math.round((h.ageS || 0) / 60))} min ago · refreshing`;
  if (h.state === 'failed') return h.note || 'holder map failed';
  return null;
}

export const pc = (v: any) => (typeof v === 'number' && isFinite(v) ? `${v >= 10 ? Math.round(v) : v.toFixed(1)}%` : '–');

/** The three facts under the map, in plain words. */
export function holderFacts(holders: Holders | null): [string, string][] {
  const d = holders && (holders.full || holders.base);
  if (!d) return [];
  return [
    ['top 10 wallets hold', pc(d.top10_pct)],
    ['largest wallet', pc(d.largest_wallet_pct)],
    ['held in groups', d.clustered_pct != null ? pc(d.clustered_pct) : holders!.full ? '0%' : '…'],
  ];
}

/* While the holders are read and their connections traced, the map says so
   over itself (decided 2026-12-09): the first bubbles draw in seconds, the
   groups and the links between wallets come up to two minutes later, and
   bubbles standing apart must never read as "these wallets are not
   connected" while that is still being worked out. The bubbles stay visible
   under a veil; the card says what is done, what is coming, and for how
   long it has been at it. It lifts when the groups are in, or when tracing
   them failed (the line above the map then says why). */
export function MapLoading({ holders, drawn }: { holders: Holders | null;
  /** the page has drawn the groups: the app holding them is not enough, the page mounts them after its own animation */
  drawn: boolean }) {
  const busy = !!holders && (holders.state === 'base' || holders.state === 'full' || (!!holders.full && !drawn));
  /* React Native's own Animated, not a Reanimated layout animation: over the
     map's WebView on Android an `entering` fade left the veil at opacity 0,
     so the bubbles showed bare while the groups were still being traced
     (seen on the phone, 0.16.0's first build). It stays mounted through its
     fade-out. */
  const fade = useRef(new Fade.Value(0)).current;
  const [shown, setShown] = useState(busy);
  useEffect(() => {
    if (busy) setShown(true);
    const a = Fade.timing(fade, { toValue: busy ? 1 : 0, duration: busy ? 180 : 320, useNativeDriver: true });
    a.start(({ finished }) => { if (finished && !busy) setShown(false); });
    return () => a.stop();
  }, [busy, fade]);
  const [since, setSince] = useState(0);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!busy) return;
    const t0 = Date.now();
    setSince(t0); setNow(t0);
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [busy]);
  if (!busy && !shown) {
    // tracing failed after the bubbles were drawn: they stand apart because nothing was traced, not because nothing links them
    if (holders && holders.state === 'failed' && holders.base) return (
      <View pointerEvents="none" style={s.loadFail}>
        <Glass solid radius={14} style={s.loadFailCard}>
          <Text style={s.loadFailTxt} numberOfLines={2}>Wallet connections could not be traced ({holders.note || 'try again later'}): no groups are shown, which does not mean there are none.</Text>
        </Glass>
      </View>
    );
    return null;
  }
  const tracing = holders!.state !== 'base';
  const secs = Math.max(0, Math.round((now - since) / 1000));
  const n = holders!.base && Array.isArray(holders!.base.top_owners) ? holders!.base.top_owners.length : 0;
  const steps: [string, 'done' | 'now' | 'next'][] = [
    [n ? `Top holders read · ${n} wallets` : 'Top holders', tracing ? 'done' : 'now'],
    ['Connections between wallets', tracing ? 'now' : 'next'],
    ['Groups drawn on the map', 'next'],
  ];
  return (
    <Fade.View pointerEvents={busy ? 'auto' : 'none'} style={[s.loadVeil, { opacity: fade }]} accessibilityLiveRegion="polite"
      accessibilityLabel={tracing ? 'Tracing connections between wallets' : 'Reading the holders'}>
      <Glass solid radius={20} style={s.loadCard}>
        <View style={s.loadHead}>
          <ActivityIndicator color={theme.ink} />
          <Text style={s.loadTitle} numberOfLines={1}>{tracing ? 'Tracing wallet connections' : 'Reading the holders'}</Text>
          <Text style={s.loadTime}>{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</Text>
        </View>
        {steps.map(([t, k]) => (
          <View key={t} style={s.loadStep}>
            <Text style={[s.loadMark, k === 'next' && s.loadDim]}>{k === 'done' ? '✓' : k === 'now' ? '●' : '○'}</Text>
            <Text style={[s.loadStepTxt, k === 'now' && s.loadNow, k === 'next' && s.loadDim]} numberOfLines={1}>{t}</Text>
          </View>
        ))}
        <Text style={s.loadNote}>{tracing
          ? 'The bubbles are the top wallets. Which of them belong together is still being worked out: groups and links draw in when it is done, usually within a minute or two.'
          : 'The top wallets first, then how they connect.'}</Text>
      </Glass>
    </Fade.View>
  );
}

/* The map as the token page's ground (decided 2026-12-07, concept "map
   ground + sheet"): DigitalDon's one implementation, live, filling the screen
   between the token's band and the sheet. A drag moves the map, a pinch zooms
   it, a bubble opens its wallet's card with "scan wallet". Its window's
   full-screen button (ui/Window.tsx) opens the same map over the whole
   screen, without the sheet. */
export function MapGround({ info, holders, token, cmd, still = false }: { info: any; holders: Holders | null; token?: { chain: string; address: string; symbol?: string }; cmd?: React.MutableRefObject<MapCmd | null>;
  /** the page covers the map (its sheet raised, the full-screen chart open): hold its frames */
  still?: boolean }) {
  const [open, setOpen] = useState(false);
  /* a wallet scanned from the map opens as a sheet over the page, the map
     (full screen or not) left as it was under it: closing the sheet comes
     back to the same view, ready for the next wallet (0.11.0) */
  const [wal, setWal] = useState<WalletAsk | null>(null);
  const scan = (addr: string) => {
    Haptics.selectionAsync().catch(() => {});
    setWal({ address: addr, chain: token?.chain || '', token: token?.address || '', sym: token?.symbol || '' });
  };
  const [err, setErr] = useState<string | null>(null);
  const [drawn, setDrawn] = useState(false);       // the page's map has its groups
  const [drawnFull, setDrawnFull] = useState(false); // the full-screen one's
  useEffect(() => { if (!open) setDrawnFull(false); }, [open]);
  const insets = useSafeAreaInsets();
  if (!info) return null;
  const line = err || (holders ? stateLine(holders) : 'no holder map for this chain yet');
  return (
    <View style={s.ground}>
      <View style={s.head}>
        <Text style={s.title}>WHO HOLDS IT</Text>
        {line ? <Text style={s.state} numberOfLines={1}>{line}</Text> : <View style={{ flex: 1 }} />}
      </View>
      {holders && <FullButton onPress={() => setOpen(true)} />}
      <View style={{ flex: 1 }}>
        {holders && <MapView info={info} holders={holders} interactive onError={setErr} onWallet={scan} onDrawn={setDrawn} cmd={cmd} still={still || open} />}
        {!err && <MapLoading holders={holders} drawn={drawn} />}
      </View>
      <Modal visible={open} animationType="fade" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <View style={{ flex: 1, backgroundColor: theme.bg }}>
          <Water />
          <View style={{ flex: 1, paddingTop: insets.top + 56, paddingBottom: insets.bottom }}>
            {open && holders && <MapView info={info} holders={holders} interactive onError={setErr} onWallet={scan} onDrawn={setDrawnFull} />}
            {open && !err && <MapLoading holders={holders} drawn={drawnFull} />}
          </View>
          <FullButton open top={insets.top + WIN.inset} onPress={() => setOpen(false)} />
          <View style={[s.bar, { top: insets.top + WIN.inset, height: WIN.btn, right: WIN.btn + WIN.inset * 2 }]}>
            <View style={s.barTok}>
              <TokenLogo uri={info.image_url || null} symbol={String(info.symbol || '?')} size={26} theme={theme} />
              <Text style={s.barTitle} numberOfLines={1}>${info.symbol} · holders</Text>
            </View>
            {!!line && <Text style={s.state} numberOfLines={1}>{line}</Text>}
          </View>
          {open && <WalletSheet w={wal} onClose={() => setWal(null)} />}
        </View>
      </Modal>
      {!open && <WalletSheet w={wal} onClose={() => setWal(null)} />}
    </View>
  );
}

const s = StyleSheet.create({
  ground: { flex: 1 },
  // the title row is centred on the full-screen button (ui/Window.tsx)
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: WIN.btn + WIN.inset + 8, marginTop: WIN.inset, height: WIN.btn, gap: 10 },
  title: { color: theme.mute, fontFamily: theme.mono, fontSize: 10, letterSpacing: 1.4 },
  state: { color: theme.faint, fontFamily: theme.mono, fontSize: 10, flexShrink: 1, flex: 1, textAlign: 'right' },
  bar: { position: 'absolute', left: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  barTok: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1, minWidth: 0 },
  barTitle: { color: theme.ink, fontSize: 15, fontWeight: '700', flexShrink: 1 },
  /* the loading screen over the map while its groups are traced */
  loadVeil: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 5, backgroundColor: 'rgba(12,13,16,0.62)', alignItems: 'center', justifyContent: 'center', padding: 22 },
  loadCard: { width: '100%', maxWidth: 380, padding: 18, gap: 10 },
  loadHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 2 },
  loadTitle: { color: theme.ink, fontSize: 15.5, fontWeight: '700', flex: 1 },
  loadTime: { color: theme.mute, fontFamily: theme.mono, fontSize: 11, flexShrink: 0 },
  loadStep: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  loadMark: { color: theme.ink, fontFamily: theme.mono, fontSize: 11, width: 14, textAlign: 'center' },
  loadStepTxt: { color: theme.mute, fontSize: 13, flex: 1 },
  loadNow: { color: theme.ink, fontWeight: '600' },
  loadDim: { color: theme.faint },
  loadNote: { color: theme.mute, fontSize: 12, lineHeight: 17, marginTop: 4 },
  loadFail: { position: 'absolute', zIndex: 5, left: 14, right: 14, bottom: 14, alignItems: 'center' },
  loadFailCard: { paddingHorizontal: 14, paddingVertical: 10, maxWidth: 420 },
  loadFailTxt: { color: theme.ink, fontSize: 12, lineHeight: 17 },
});
