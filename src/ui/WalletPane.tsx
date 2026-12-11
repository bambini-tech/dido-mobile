/* A wallet opened from the holder map ("scan wallet" on a bubble's card, as on
 * dido.surf, where the map opens DiDo's wallet pane).
 *
 * Since 0.11.0 it opens as a sheet over the page it was opened from
 * (decided 2026-12-08): the token page, or the full-screen map, stays as it
 * was under it, so closing the sheet (a drag down on its head, its ✕, a tap
 * above it, Android's back) lands where the person started, map position and
 * open tab included, ready for the next wallet. The head is dido.surf's: the
 * address and what it is to this token, nothing to read before the numbers.
 *
 * Everything the wallet holds on every chain, its value and open PnL, the
 * token the map was drawn for first (the scan prices that token before any
 * other, so a wallet of thousands of tokens still shows it). The bot's wallet
 * scan, read only: nothing is saved, the person's own portfolio is left as it
 * was. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { EVM_RE, SOL_RE, readWallet, type Scan } from '../state/book';
import { openToken, tapFeel } from './field';
import { Glass, Label, Pill } from './glass';
import { Book, Holding, HoldingOpen, PL, usd } from './WalletBook';
import { DataByCoinGecko } from './partners';
import { cgCovers, cgTrades, tokKey, type CgPnl, type CgTrade } from '../data/cgwallet';
import { DD } from '../engine';
import { CloseButton, WIN } from './Window';
import { theme } from './theme';

/** the wallet asked for, and the token whose map it came from */
export type WalletAsk = { address: string; chain?: string; token?: string; sym?: string };

/** The wallet's read: the scan, its progress, and a read again. */
export function useWalletRead(w: WalletAsk | null) {
  const address = (w?.address || '').trim(), token = (w?.token || '').trim();
  const ok = EVM_RE.test(address) || SOL_RE.test(address);
  const [scan, setScan] = useState<Scan | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = useRef(0);
  const read = useCallback((fresh: boolean) => {
    if (!ok) return;
    const me = ++run.current;
    readWallet(address, fresh, (u) => { setBusy(u.busy); setErr(u.err); if (u.scan) setScan(u.scan); }, () => me === run.current, token);
  }, [address, token, ok]);
  useEffect(() => { setScan(null); setErr(''); read(false); return () => { run.current++; }; }, [read]);
  return { ok, scan, busy, err, read };
}

/** The head, as dido.surf's pane: what this wallet is to the token, its address (a tap shares it), read again. */
export function WalletHead({ w, busy, ok, onRead }: { w: WalletAsk; busy: boolean; ok: boolean; onRead: () => void }) {
  const sym = (w.sym || '').replace(/^\$/, '').slice(0, 24);
  /* the address one tap from the clipboard: the chip says so for a moment */
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  const copy = () => {
    Clipboard.setStringAsync(w.address)
      .then(() => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); setCopied(true); })
      .catch(() => {});
  };
  return (
    <View style={st.head}>
      {/* the actions sit on the label's line, level with the close button, so
          the address keeps the whole width below */}
      <View style={st.headTop}>
        <Text style={[st.kick, { flex: 1 }]} numberOfLines={1}>{sym ? `WALLET · $${sym.toUpperCase()} HOLDER` : 'WALLET'}</Text>
        <Pressable onPress={copy} hitSlop={8} accessibilityRole="button" accessibilityLabel={copied ? 'Address copied' : 'Copy the address'}
          style={({ pressed }) => [st.addrCopy, copied && st.addrCopyDone, { opacity: pressed ? 0.7 : 1 }]}>
          <Text numberOfLines={1} style={[st.addrCopyTxt, copied && st.addrCopyTxtDone]}>{copied ? '✓ COPIED' : 'COPY'}</Text>
        </Pressable>
        {ok && <Pill small label={busy ? 'Reading…' : '↻'} disabled={busy} onPress={() => { tapFeel(); onRead(); }} />}
      </View>
      {/* a tap on the address copies it too; a long press shares it */}
      <Pressable onPress={copy} onLongPress={() => { tapFeel(); Share.share({ message: w.address }).catch(() => {}); }}
        accessibilityRole="button" accessibilityLabel="Copy the address" accessibilityHint="Long press to share it">
        <Text style={st.addr} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{w.address}</Text>
      </Pressable>
    </View>
  );
}

/** The body: the token it came from first, then the whole book. */
export function WalletBody({ w, scan, busy, err, ok, read }: { w: WalletAsk } & ReturnType<typeof useWalletRead>) {
  const [chain, setChain] = useState<string | null>(null);
  const [showUnasked, setShowUnasked] = useState(false);
  const tAddr = (w.token || '').toLowerCase(), tChain = (w.chain || '').toLowerCase();
  const sym = (w.sym || '').replace(/^\$/, '').slice(0, 24);
  // the token the map was drawn for, when this wallet still holds it
  const held = useMemo(() => {
    if (!scan || !tAddr) return null;
    const same = scan.rows.filter(r => r.address.toLowerCase() === tAddr);
    return same.find(r => r.chain.toLowerCase() === tChain) || same[0] || null;
  }, [scan, tAddr, tChain]);
  if (!ok) return <Text style={st.lead}>That is not a wallet address DiDo can read.</Text>;
  const pnl = scan && tAddr && tChain ? scan.pnlBy[tokKey(tChain, tAddr)] || null : null;
  return (
    <>
      {!scan && (
        <Glass radius={22} style={st.wait}>
          {busy ? <ActivityIndicator color={theme.ink} /> : null}
          <Text style={st.waitHead}>{busy ? 'Reading every chain' : err || 'Not read yet.'}</Text>
          {busy ? <Text style={st.small}>a busy wallet takes up to a minute</Text> : <Pill small label="Read again" onPress={() => read(true)} />}
        </Glass>
      )}
      {scan && held && (
        <View style={{ gap: 6 }}>
          <Label>{`$${held.symbol.replace(/^\$/, '')} IN THIS WALLET`}</Label>
          <Glass radius={22} style={{ paddingVertical: 4 }}><Holding r={held} total={scan.total} last /></Glass>
        </View>
      )}
      {scan && !held && !pnl && !!tAddr && !busy && <Text style={st.small}>{sym ? `No $${sym} in this read.` : 'Not holding this token in this read.'}</Text>}
      {!!tAddr && cgCovers(tChain) && <InToken w={w} pnl={pnl} holds={!!held} />}
      {scan && <Book s={scan} chain={chain} setChain={setChain} busy={busy} err={err} showUnasked={showUnasked} setShowUnasked={setShowUnasked} theirs />}
    </>
  );
}

const agoShort = (t: number) => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`; };
const amtShort = (v: number) => (v >= 1e9 ? `${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : v >= 1 ? v.toFixed(2) : v.toPrecision(3));

/* What this wallet did in the token the map was drawn for: its PnL there,
   taken and open, what it paid on average, and its latest trades in it
   (CoinGecko's wallet data, decided 2026-12-09). Shown also when it holds
   none of it any more: a wallet that sold out is the story. Buys and sells
   take the trades pane's mint and coral on their side words only. */
function InToken({ w, pnl, holds }: { w: WalletAsk; pnl: CgPnl | null; holds: boolean }) {
  const [trades, setTrades] = useState<CgTrade[] | null>(null);
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    let live = true;
    setBusy(true); setTrades(null);
    cgTrades(w.chain || '', w.address, w.token || '').then((t) => { if (live) { setTrades(t); setBusy(false); } }, () => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [w.chain, w.address, w.token]);
  const sym = (w.sym || '').replace(/^\$/, '').slice(0, 24).toUpperCase();
  const has = !!pnl || !!(trades && trades.length);
  if (!busy && !has) return null;
  return (
    <View style={{ gap: 6 }}>
      <Label>{sym ? `THIS WALLET IN $${sym}` : 'THIS WALLET IN THIS TOKEN'}</Label>
      <Glass radius={22} style={st.inTok}>
        {pnl && (
          <View style={st.inRow}>
            <View style={st.inCell}>
              <Text style={st.inLbl}>TAKEN</Text>
              {pnl.realized != null ? <PL pct={null} usdv={pnl.realized} size={13} /> : <Text style={st.inVal}>–</Text>}
            </View>
            <View style={st.inCell}>
              <Text style={st.inLbl}>OPEN</Text>
              {pnl.unrealized != null && Math.abs(pnl.unrealized) >= 0.005 ? <PL pct={null} usdv={pnl.unrealized} size={13} /> : <Text style={st.inVal}>{!holds && pnl.sells > 0 ? 'sold out' : '–'}</Text>}
            </View>
            <View style={st.inCell}>
              <Text style={st.inLbl}>AVG BUY</Text>
              <Text style={st.inVal} numberOfLines={1}>{pnl.avgBuy != null && pnl.avgBuy > 0 ? DD.fmtPrice(pnl.avgBuy) : '–'}</Text>
            </View>
          </View>
        )}
        {pnl && (
          <Text style={st.small} numberOfLines={1}>
            {`${pnl.buys} buy${pnl.buys === 1 ? '' : 's'}${pnl.buyUsd ? ` · ${usd(pnl.buyUsd)}` : ''} · ${pnl.sells} sell${pnl.sells === 1 ? '' : 's'}${pnl.sellUsd ? ` · ${usd(pnl.sellUsd)}` : ''}`}
          </Text>
        )}
        {busy && <View style={st.inWait}><ActivityIndicator size="small" color={theme.mute} /><Text style={st.small}>reading its trades…</Text></View>}
        {trades && trades.slice(0, 10).map((t, i) => (
          <View key={t.tx + i} style={[st.inTrade, i > 0 && st.inTradeLine]}>
            <Text style={[st.inSide, { color: t.side === 'buy' ? theme.up : theme.dn }]} numberOfLines={1}>{t.side === 'buy' ? '▲ buy' : '▼ sell'}</Text>
            <Text style={st.inAmt} numberOfLines={1}>{t.amount != null ? amtShort(t.amount) : '–'}{t.px != null ? ` @ ${DD.fmtPrice(t.px)}` : ''}</Text>
            <Text style={st.inUsd} numberOfLines={1}>{t.usd != null ? usd(t.usd) : ''}</Text>
            <Text style={st.inAgo} numberOfLines={1}>{agoShort(t.at)}</Text>
          </View>
        ))}
        {trades && trades.length === 0 && pnl && <Text style={st.small}>no trades in it on record lately</Text>}
        <DataByCoinGecko what="trades and PnL" style={{ marginTop: 4 }} />
      </Glass>
    </View>
  );
}

const SPRING = { damping: 28, stiffness: 240, mass: 0.9 };

/** The wallet as a sheet over whatever opened it. `w` null: closed.
 *  `onLeave`: what closes before a holding's token opens (the sheet, and a
 *  full-screen map under it); the sheet alone by default. */
export function WalletSheet({ w, onClose, onLeave }: { w: WalletAsk | null; onClose: () => void; onLeave?: () => void }) {
  const closer = useRef<(() => void) | null>(null);   // the open sheet's close, for Android's back
  return (
    <Modal visible={!!w} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={() => closer.current?.()}>
      {w ? <SheetBody w={w} onClose={onClose} onLeave={onLeave} closer={closer} /> : null}
    </Modal>
  );
}

function SheetBody({ w, onClose, onLeave, closer: c }: { w: WalletAsk; onClose: () => void; onLeave?: () => void; closer: { current: (() => void) | null } }) {
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  const H = Math.max(320, winH - insets.top - 10);
  const y = useSharedValue(H);
  const start = useSharedValue(0);
  const shut = useSharedValue(0);
  const r = useWalletRead(w);
  useEffect(() => { y.value = withTiming(0, { duration: 300, easing: Easing.out(Easing.cubic) }); }, []);   // in without a bounce
  const close = useCallback(() => {
    if (shut.value) return;
    shut.value = 1;
    y.value = withTiming(H, { duration: 220, easing: Easing.in(Easing.cubic) }, (done) => { if (done) scheduleOnRN(onClose); });
  }, [H, onClose]);
  useEffect(() => { c.current = close; return () => { if (c.current === close) c.current = null; }; }, [close]);
  /* the head follows the finger down (a little way up, like rubber); let go past a third, or thrown, it closes */
  const pan = Gesture.Pan()
    .activeOffsetY([-6, 6])
    .failOffsetX([-24, 24])
    .onStart(() => { 'worklet'; start.value = y.value; })
    .onUpdate((e) => { 'worklet'; const v = start.value + e.translationY; y.value = v < 0 ? v * 0.2 : v; })
    .onEnd((e) => {
      'worklet';
      const at = Math.max(0, start.value + e.translationY);
      if (at + e.velocityY * 0.18 > H * 0.3) {
        shut.value = 1;
        y.value = withTiming(H, { duration: 200, easing: Easing.out(Easing.cubic) }, (done) => { if (done) scheduleOnRN(onClose); });
      } else y.value = withSpring(0, { ...SPRING, velocity: e.velocityY });
    });
  const moved = useAnimatedStyle(() => ({ transform: [{ translateY: Math.max(-40, y.value) }] }));
  const dim = useAnimatedStyle(() => ({ opacity: 0.62 * Math.max(0, Math.min(1, 1 - y.value / H)) }));
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Animated.View style={[StyleSheet.absoluteFill, st.scrim, dim]}>
        <Pressable style={{ flex: 1 }} onPress={close} accessibilityLabel="Close the wallet" />
      </Animated.View>
      <Animated.View style={[st.sheet, { height: H + 40 }, moved]}>
        <View pointerEvents="none" style={st.edge} />
        <GestureDetector gesture={pan}>
          <View collapsable={false} style={st.grab}>
            {/* the handle: a tap lowers the sheet away, as a drag down does */}
            <Pressable onPress={close} hitSlop={{ top: 8, bottom: 4 }} style={st.handleRow} accessibilityRole="button" accessibilityLabel="Close the wallet">
              <View style={st.handle} />
            </Pressable>
            <WalletHead w={w} busy={r.busy} ok={r.ok} onRead={() => r.read(true)} />
          </View>
        </GestureDetector>
        <CloseButton top={WIN.inset + 6} onPress={close} />
        {/* a holding's token opens in front: the sheet (and what it sits on) closes first, never left over the new page */}
        <HoldingOpen.Provider value={(chain, address) => { (onLeave || onClose)(); openToken(chain, address); }}>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, paddingTop: 4, paddingBottom: insets.bottom + 40 + 40, gap: 14 }}>
            <WalletBody w={w} {...r} />
          </ScrollView>
        </HoldingOpen.Provider>
      </Animated.View>
    </GestureHandlerRootView>
  );
}

const st = StyleSheet.create({
  scrim: { backgroundColor: '#000' },
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: -40, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: 'hidden',
    backgroundColor: theme.card, borderColor: theme.glassLine, borderWidth: StyleSheet.hairlineWidth, borderBottomWidth: 0,
  },
  edge: { position: 'absolute', left: 0, right: 0, top: 0, height: 1, backgroundColor: theme.glassInner, opacity: 0.55 },
  grab: { paddingBottom: 10 },
  handleRow: { height: 18, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 38, height: 4, borderRadius: 2, backgroundColor: theme.faint },
  head: { gap: 5, paddingLeft: 18, paddingRight: WIN.btn + WIN.inset * 2 },
  kick: { color: theme.mute, fontFamily: theme.mono, fontSize: 10, letterSpacing: 1.4 },
  addr: { color: theme.ink, fontFamily: theme.mono, fontSize: 12.5 },
  headTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  addrCopy: {
    flexShrink: 0, height: 28, paddingHorizontal: 11, borderRadius: 14, justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth, borderColor: theme.glassLine, backgroundColor: theme.pane,
  },
  addrCopyDone: { backgroundColor: theme.contrastBg, borderColor: theme.contrastBg },
  addrCopyTxt: { color: theme.ink, fontFamily: theme.mono, fontSize: 9.5, letterSpacing: 1.1 },
  addrCopyTxtDone: { color: theme.contrastInk },
  wait: { padding: 22, alignItems: 'center', gap: 8 },
  waitHead: { color: theme.ink, fontSize: 15, fontWeight: '600' },
  lead: { color: theme.ink, fontSize: 14, lineHeight: 20, opacity: 0.85 },
  small: { color: theme.mute, fontFamily: theme.mono, fontSize: 10.5, lineHeight: 15, paddingHorizontal: 4 },
  inTok: { paddingHorizontal: 14, paddingVertical: 12, gap: 8 },
  inRow: { flexDirection: 'row', gap: 10 },
  inCell: { flex: 1, minWidth: 0, gap: 3 },
  inLbl: { color: theme.faint, fontFamily: theme.mono, fontSize: 9.5, letterSpacing: 1.2 },
  inVal: { color: theme.ink, fontFamily: theme.mono, fontSize: 13 },
  inWait: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  inTrade: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7 },
  inTradeLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.line },
  inSide: { width: 52, fontFamily: theme.mono, fontSize: 11, flexShrink: 0 },
  inAmt: { flex: 1, minWidth: 0, color: theme.ink, fontFamily: theme.mono, fontSize: 11.5 },
  inUsd: { color: theme.ink, fontFamily: theme.mono, fontSize: 11.5, fontWeight: '600', flexShrink: 0 },
  inAgo: { width: 34, textAlign: 'right', color: theme.mute, fontFamily: theme.mono, fontSize: 10.5, flexShrink: 0 },
});
