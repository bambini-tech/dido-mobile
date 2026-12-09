/* The holder map: DigitalDon's one implementation (webapp/index.html
 * HOLDERMAP blocks), extracted at build time into a page of its own
 * (tools/sync-engine.mjs) and drawn in a WebView. The app reads the holders
 * the way DiDo does (dido/src/dido.js runHolders): the bot's holder API,
 * stage=base (top holders, seconds) then stage=full (clusters), a stale
 * cluster answer shown at once and refreshed, one more ask before calling a
 * cluster scan timed out. The reads run natively and the answers are handed to
 * the page, which never touches the network. A failure says what failed. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Modal, StyleSheet, Text, View } from 'react-native';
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

/* The page's host: it mounts the map from what the app hands it, keeps the
   bubbles where they are when the clusters arrive (the block's snapshot and
   seed hooks, as DiDo does), and reports its own errors back. */
const DRIVER = `(function () {
  var stage = document.getElementById('stage'), loader = null, inited = false, mounted = false, last = null;
  var post = function (m) { try { window.ReactNativeWebView.postMessage(JSON.stringify(m)); } catch (e) {} };
  /* a held finger moves the map, never selects its text (Android's Copy / Web search bar) */
  try { var ns = document.createElement('style'); ns.textContent = 'html,body,#stage,#stage *{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}'; document.head.appendChild(ns); } catch (e) {}
  window.onerror = function (msg, src, line) { post({ t: 'error', msg: String(msg) + (line ? ' @' + line : '') }); };
  function note(text) { stage.innerHTML = '<p class="mono" style="padding:24px;text-align:center;line-height:1.6">' + String(text).replace(/[&<>]/g, '') + '</p>'; }
  /* the group pills read "A · 11.3%": the block writes "cluster A", the pill keeps the letter */
  var watched = null;
  function shorten(root) {
    var ns = root.querySelectorAll('.hm-idx .n');
    for (var i = 0; i < ns.length; i++) {
      var t = ns[i].firstChild;
      if (t && t.nodeType === 3 && /^cluster /.test(t.nodeValue)) t.nodeValue = t.nodeValue.replace(/^cluster /, '');
    }
  }
  function pills() {
    var idx = stage.querySelector('#holderIndex');
    if (!idx) return;
    shorten(idx);
    if (watched === idx || !window.MutationObserver) return;
    watched = idx;
    new MutationObserver(function () { shorten(idx); }).observe(idx, { childList: true, subtree: true });
  }
  function mount(data, info) {
    var api = window.HM.api(), snap = mounted && api && api.snapshot ? api.snapshot() : null;
    var canvas = stage.querySelector('#holderMapCanvas');
    if (!canvas) return;
    /* "scan wallet" on a bubble, as on dido.surf: the app opens its wallet
       screen. Offered for the addresses the wallet scan reads (EVM, Solana),
       as DiDo's walletOk does. */
    var hooks = {
      walletOk: function (a) { return /^0x[0-9a-fA-F]{40}$/.test(a || '') || /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a || ''); },
      onWallet: function (a) { post({ t: 'wallet', addr: String(a || '') }); }
    };
    if (snap) { hooks.seed = snap.seed; hooks.view = snap.view; }
    window.HM.initHolderMap(canvas, data, info, hooks);
    mounted = true;
    var btn = stage.querySelector('#holderFullscreen'); if (btn) btn.hidden = true;
    var a = window.HM.api(); if (a && a.setFullscreen) a.setFullscreen(true);
    pills();
    post({ t: 'mounted', full: !data.pending });
  }
  window.DIDO_MAP = { feed: function (st) {
    try {
      if (!window.HM) return post({ t: 'error', msg: 'the holder map did not load' });
      if (!inited) {
        stage.innerHTML = window.HM.holderSectionShellHtml(true);
        var l = stage.querySelector('#holderLoader');
        loader = l ? window.HM.holderLoader(l) : null;
        if (loader && loader.phase) loader.phase('base');
        inited = true;
      }
      var owners = st.base && st.base.top_owners ? st.base.top_owners.length : 0;
      if (st.state === 'failed' && !mounted && !owners) { if (loader && loader.stop) loader.stop(); return note(st.note || 'no holder map for this token.'); }
      var data = st.full ? st.full : (owners ? Object.assign({}, st.base, { pending: true, clusters: [], links: [] }) : null);
      if (!data) { if (st.base && loader && loader.phase) loader.phase('cluster'); return; }
      var kind = st.full ? 'full:' + (st.full.age_s || 0) : 'first';
      if (kind === last) return;
      last = kind;
      if (mounted || !loader || !loader.finish) mount(data, st.info);
      else loader.finish(function () { mount(data, st.info); });
    } catch (e) { post({ t: 'error', msg: String(e && e.message || e) }); }
  } };
  /* "Show on map" in the sheet's holder list: the camera flies to the wallet,
     framed with its group and wires, and lights them (the block's
     focusWallet, webapp 2.13.0); an older block opens its card instead. */
  window.DIDO_MAP.focus = function (addr) {
    try {
      var a = window.HM && window.HM.api();
      if (!a) return;
      if (a.focusWallet) a.focusWallet(addr);
      else if (a.openMenu) a.openMenu(addr);
    } catch (e) { post({ t: 'error', msg: String(e && e.message || e) }); }
  };
  post({ t: 'ready' });
})(); true;`;

/* The host can hold the page's frames while the map is covered (the token
   page's sheet raised over it, the full-screen chart or map over it), so
   the hidden map takes no frame from the chart. Set before the page loads,
   it wraps the browser's requestAnimationFrame: while held, a frame asked for
   waits in a queue and runs when the map shows again. The block itself is
   untouched; the map carries on exactly where it stopped. */
const HOLD = `(function () {
  var raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window);
  var held = false, q = {}, n = 0;
  window.requestAnimationFrame = function (cb) {
    if (!held) return raf(cb);
    n += 1; var id = -n; q[id] = cb; return id;
  };
  window.cancelAnimationFrame = function (id) { if (id < 0) delete q[id]; else caf(id); };
  window.DIDO_HOLD = function (on) {
    held = !!on;
    if (held) return;
    var w = q; q = {};
    Object.keys(w).forEach(function (k) { raf(w[k]); });
  };
})(); true;`;

export type MapCmd = { focus: (addr: string) => void };

function MapView({ info, holders, interactive, onError, onWallet, cmd, still = false }: { info: any; holders: Holders; interactive: boolean; onError: (m: string) => void; onWallet: (a: string) => void; cmd?: React.MutableRefObject<MapCmd | null>; still?: boolean }) {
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
        {holders && <MapView info={info} holders={holders} interactive onError={setErr} onWallet={scan} cmd={cmd} still={still || open} />}
      </View>
      <Modal visible={open} animationType="fade" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <View style={{ flex: 1, backgroundColor: theme.bg }}>
          <Water />
          <View style={{ flex: 1, paddingTop: insets.top + 56, paddingBottom: insets.bottom }}>
            {open && holders && <MapView info={info} holders={holders} interactive onError={setErr} onWallet={scan} />}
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
});
