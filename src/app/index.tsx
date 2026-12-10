/* Home: DiDo's home (dido/src/dido.js HOME) for a thumb. The band (mark,
 * name, search pill), the TRENDING strip (the bot's hot list and what the
 * groups called most), the stage (the garden field, or the board as cards),
 * ★ WATCHING with each token's verdict, OPENED LATELY (a strip that drags
 * left and right, like TRENDING), the footer. Every part
 * sits in its own boundary, so one failing part shows its error and the rest
 * of the home stays. */
import { Failed as FailedScreen } from '../ui/Safe';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import Constants from 'expo-constants';
import { DD, META } from '../engine';
import { boardSignal, keyOf, quotes, readBoard, readCalled, signal, type Board, type BoardRow, type Called, type Quote } from '../data/board';
import { useWatch } from '../state/watch';
import { useRecent } from '../state/recent';
import { loadBook, readBook, bookState, useBook } from '../state/book';
import { IS_SEEKER } from '../state/device';
import { TokenLogo, grp } from '../ui/bits';
import { Garden } from '../ui/Garden';
import { buildNodes, emptyNote, fieldCounts, Peek, setFieldData, type PeekAt } from '../ui/field';
import { Glass, Label, Mark, Pill } from '../ui/glass';
import { FullButton, WIN } from '../ui/Window';
import { Safe } from '../ui/Safe';
import { Discover } from '../ui/Discover';
import { Water } from '../ui/Water';
import { theme, tintOf } from '../ui/theme';

const QUOTE_MS = 60000;      // DiDo's QUOTE_TTL
const QUOTE_BACK_MS = 20000; // back on the home this soon, with every token priced: no read again yet
const VIEW_KEY = 'dido.home-view.v1';
const open = (chain: string, address: string) => router.push({ pathname: '/token/[chain]/[address]', params: { chain, address } });
const tap = () => Haptics.selectionAsync().catch(() => {});

// a change that rounds to 0.0% has no direction: '·', never ▼ 0.0%
const pctTxt = (v: number | null | undefined) => {
  if (v == null || !isFinite(+v)) return '–';
  const d = Math.abs(+v) >= 100 ? 0 : 1, flat = +Math.abs(+v).toFixed(d) === 0;
  return `${flat ? '·' : +v > 0 ? '▲' : '▼'} ${Math.abs(+v).toFixed(d)}%`;
};

export default function Home() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [board, setBoard] = useState<Board | null>(null);
  const [boardErr, setBoardErr] = useState<string | null>(null);
  const [called, setCalled] = useState<Called[]>([]);
  const [q, setQ] = useState<Map<string, Quote>>(new Map());
  const [refreshing, setRefreshing] = useState(false);
  const [tick, setTick] = useState(0);
  const watch = useWatch();
  const recent = useRecent();

  const load = useCallback(async () => {
    setBoardErr(null);
    const [b, c] = await Promise.allSettled([readBoard(), readCalled()]);
    if (b.status === 'fulfilled') setBoard(b.value); else setBoardErr(String((b.reason && b.reason.message) || b.reason));
    if (c.status === 'fulfilled') setCalled(c.value);
  }, []);
  useEffect(() => { load(); }, [load]);

  const boardRows = useMemo(() => (board ? [...board.board, ...board.near, ...board.support] : []), [board]);
  const priced = useMemo(() => {
    const seen = new Set<string>(), out: { chain: string; address: string }[] = [];
    const add = (r: { chain: string; address: string }) => { const k = keyOf(r.chain, r.address); if (!seen.has(k)) { seen.add(k); out.push(r); } };
    boardRows.forEach(add); (board?.hot || []).forEach(add); called.slice(0, 12).forEach(add); watch.forEach(add);
    return out;
  }, [boardRows, board, called, watch]);
  // the full-screen field reads the same read (ui/field.tsx)
  useEffect(() => { setFieldData({ board, rows: boardRows, q, err: boardErr }); }, [board, boardRows, q, boardErr]);
  const qNow = useRef(q);
  qNow.current = q;
  const quotedAt = useRef(0);
  const refreshQuotes = useCallback(async (back?: boolean) => {
    if (!priced.length) return;
    // back from a token page seconds after the last read, every token already priced: the next tick reads again
    if (back && Date.now() - quotedAt.current < QUOTE_BACK_MS && priced.every(r => qNow.current.has(keyOf(r.chain, r.address)))) return;
    quotedAt.current = Date.now();
    const next = await quotes(priced);
    setQ(prev => { const m = new Map(prev); next.forEach((v, k) => m.set(k, v)); return m; });
  }, [priced]);
  useFocusEffect(useCallback(() => {
    refreshQuotes(true);
    const id = setInterval(() => refreshQuotes(), QUOTE_MS);
    return () => clearInterval(id);
  }, [refreshQuotes]));

  const onRefresh = async () => {
    setRefreshing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setTick(t => t + 1);
    await load();
    setRefreshing(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <Safe name="The water"><Water /></Safe>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 36 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.ink} colors={[theme.contrastInk]} progressBackgroundColor={theme.contrastBg} />}
      >
        <Band />
        <Safe name="Welcome"><Welcome /></Safe>
        <Safe name="The portfolio"><Wallet /></Safe>
        <Safe name="Trending"><Trending board={board} called={called} q={q} /></Safe>
        <Safe name="The field">
          <Stage board={board} err={boardErr} rows={boardRows} q={q} width={width - 24} height={Math.round(Math.min(height * 0.58, 560))} retry={load} />
        </Safe>
        <Safe name="Discover"><Discover tick={tick} /></Safe>
        <Safe name="Watching"><Watching q={q} /></Safe>
        <Safe name="Opened lately"><Recent rows={recent} /></Safe>
        <Text style={st.foot}>
          DIDO V{String(Constants.expoConfig?.version || '').toUpperCase()} · ENGINE {META.engine_version} · NOT FINANCIAL ADVICE
        </Text>
        <Text style={[st.foot, { marginTop: 6 }]}>MARKET DATA BY COINGECKO</Text>
      </ScrollView>
      {/* the clock and battery stay readable over what scrolls under them */}
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: theme.bg, opacity: 0.88 }} />
    </View>
  );
}

/* ── the band: DigitalDon's mark, the name, the search pill ── */
function Band() {
  return (
    <View style={st.band}>
      <View style={st.brand}>
        <Mark size={28} />
        <Text style={st.word}>DiDo</Text>
      </View>
      <Pressable onPress={() => { tap(); router.push('/search'); }} style={({ pressed }) => [st.search, { opacity: pressed ? 0.8 : 1 }]}>
        <Text style={st.searchTxt} numberOfLines={1}>token, ticker or address</Text>
        <View style={st.go}><Text style={st.goTxt}>GO</Text></View>
      </Pressable>
    </View>
  );
}

/* ── the first open: what DiDo is and what to tap, once, in plain words ── */
const WELCOME_KEY = 'dido.welcome.v1';
function Welcome() {
  const [show, setShow] = useState(false);
  useEffect(() => { AsyncStorage.getItem(WELCOME_KEY).then(v => { if (!v) setShow(true); }).catch(() => {}); }, []);
  if (!show) return null;
  const done = () => { tap(); setShow(false); AsyncStorage.setItem(WELCOME_KEY, '1').catch(() => {}); };
  const steps: [string, string][] = [
    ['◎', 'The field below: every few hours DiDo reads hundreds of new tokens. The bright bubbles are at a good entry right now.'],
    ['↗', 'Tap any token for its live chart, its score, and the prices to buy and to take profit.'],
    ['▣', IS_SEEKER ? 'PORTFOLIO: connect your Seed Vault to see everything you hold, on every chain.' : 'PORTFOLIO: connect your wallet, or follow any address, to see everything it holds.'],
  ];
  return (
    <Glass solid radius={22} style={st.welcome}>
      <Text style={st.welTitle}>{IS_SEEKER ? 'Welcome to DiDo on your Seeker' : 'Welcome to DiDo'}</Text>
      <Text style={st.welLead}>Find tokens at a good entry, see why, and trade them from your wallet.</Text>
      {steps.map(([i, t]) => (
        <View key={i} style={st.welRow}><Text style={st.welIcon}>{i}</Text><Text style={st.welTxt}>{t}</Text></View>
      ))}
      <Pill small on label="Got it" onPress={done} style={{ alignSelf: 'flex-start', marginTop: 4 }} />
    </Glass>
  );
}

/* ── the portfolio strip: DiDo's wallet card on the home, one line; the
   whole portfolio one tap away (app/portfolio.tsx) ── */
function Wallet() {
  const b = useBook();
  useFocusEffect(useCallback(() => {
    loadBook().then(() => { const x = bookState(); if ((x.evm || x.sol) && (!x.scan || Date.now() - x.scan.at > 300000)) readBook(false); });
  }, []));
  const s = b.scan, has = !!(b.evm || b.sol);
  const pl = s && s.pnl ? s.pnl.pct : null;
  const v = s ? (s.total >= 1e6 ? DD.fmtLarge(s.total) : `$${grp(s.total)}`) : '';
  return (
    <Pressable onPress={() => { tap(); router.push('/portfolio'); }} style={({ pressed }) => [st.wal, { opacity: pressed ? 0.8 : 1 }]}>
      <View style={st.walIcon}><View style={st.walFlap} /></View>
      <Text style={st.walLabel}>PORTFOLIO</Text>
      <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
        {!has ? <Text style={st.walHint} numberOfLines={1}>connect your wallet</Text>
          : s ? <>
              <Text style={st.walVal} numberOfLines={1}>{v}</Text>
              {pl != null && isFinite(pl) && <Text numberOfLines={1} style={[st.walPl, { color: tintOf(pl) }]}>{pctTxt(pl)}</Text>}
            </>
          : <Text style={st.walHint} numberOfLines={1}>{b.busy ? 'reading…' : 'tap to read'}</Text>}
      </View>
      <Text style={st.walGo}>›</Text>
    </Pressable>
  );
}

/* ── TRENDING: the bot's hot list, then what the groups called most ── */
function Trending({ board, called, q }: { board: Board | null; called: Called[]; q: Map<string, Quote> }) {
  const rows = useMemo(() => {
    const seen = new Set<string>(), out: { chain: string; address: string; symbol: string; img?: string | null }[] = [];
    for (const r of board?.hot || []) { const k = keyOf(r.chain, r.address); if (!seen.has(k)) { seen.add(k); out.push({ chain: r.chain, address: r.address, symbol: r.symbol || '?', img: r.img }); } }
    for (const r of called) { const k = keyOf(r.chain, r.address); if (!seen.has(k)) { seen.add(k); out.push({ chain: r.chain, address: r.address, symbol: r.symbol || '?' }); } }
    return out.slice(0, 24);
  }, [board, called]);
  if (!rows.length) return null;
  return (
    <View style={{ marginTop: 14 }}>
      <Label style={{ marginBottom: 8 }}>Trending</Label>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 8 }}>
        {rows.map(r => {
          const qq = q.get(keyOf(r.chain, r.address));
          return (
            <Pressable key={r.chain + r.address} onPress={() => { tap(); open(r.chain, r.address); }} style={({ pressed }) => [st.capsule, { opacity: pressed ? 0.75 : 1 }]}>
              <TokenLogo uri={(qq && qq.img) || r.img} symbol={r.symbol} size={22} theme={theme} />
              <Text style={st.capSym} numberOfLines={1}>${r.symbol}</Text>
              <Text style={[st.capChg, qq && { color: tintOf(qq.chg) }]} numberOfLines={1}>{qq ? pctTxt(qq.chg) : String(DD.chainTag(r.chain) || r.chain).toUpperCase()}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/* ── the stage: the garden field, or the board as cards ── */
function Stage({ board, err, rows, q, width, height, retry }: { board: Board | null; err: string | null; rows: BoardRow[]; q: Map<string, Quote>; width: number; height: number; retry: () => void }) {
  const [view, setView] = useState<'field' | 'cards'>('field');
  const [mode, setMode] = useState<'all' | 'board'>('all');
  const [peek, setPeek] = useState<PeekAt | null>(null);
  const [fit, setFit] = useState(0);
  const [help, setHelp] = useState(false);
  useEffect(() => { AsyncStorage.getItem(VIEW_KEY).then(v => { if (v === 'cards') setView('cards'); }).catch(() => {}); }, []);
  const pickView = (v: 'field' | 'cards') => { tap(); setView(v); setPeek(null); AsyncStorage.setItem(VIEW_KEY, v).catch(() => {}); };

  const nodes = useMemo(() => buildNodes(board, rows, q), [board, rows, q]);

  const counts = fieldCounts(board, rows);
  // An empty round says so, with the work it did (DiDo's board shelf): never a field that looks broken.
  const empty = board && !rows.length ? emptyNote(board) : null;
  return (
    <View style={{ marginTop: 16, paddingHorizontal: 12 }}>
      <Glass style={{ height, width }} radius={26}>
        {!board ? (
          <View style={st.center}>
            {err ? (
              <>
                <Text style={st.msg}>The field did not load.</Text>
                <Text style={st.msgSmall}>{err}</Text>
                <Pill label="Try again" small onPress={retry} style={{ marginTop: 12 }} />
              </>
            ) : <Text style={st.msg}>Reading the field…</Text>}
          </View>
        ) : view === 'field' ? (
          <Garden nodes={nodes} width={width} height={height} mode={mode} fit={fit} padTop={44}
            onPeek={(n, at) => setPeek(n && at ? { n, at } : null)} onOpen={n => open(n.chain, n.address)} />
        ) : (
          <Cards rows={rows} q={q} />
        )}
        {board && view === 'field' && (
          <View pointerEvents="none" style={st.stageHead}>
            <Text style={st.stageMeta} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{counts}</Text>
          </View>
        )}
        {empty && (
          <View pointerEvents="none" style={st.emptyWrap}>
            <Glass solid radius={18} style={st.emptyBox}>
              <Text style={st.emptyTitle}>Nothing is at its entry right now.</Text>
              <Text style={st.emptyWork}>{empty}</Text>
            </Glass>
          </View>
        )}
        {board && view === 'field' && <FullButton onPress={() => { setPeek(null); router.push('/field'); }} />}
        {peek && view === 'field' && <Peek peek={peek} q={q} width={width} height={height} close={() => setPeek(null)} />}
        {help && (
          <Pressable style={st.help} onPress={() => setHelp(false)}>
            <Glass solid style={{ padding: 16 }} radius={20}>
              <Text style={st.helpTxt}>
                Every few hours DiDo reads hundreds of fresh tokens. The bright glass bubbles are its picks: tokens at a good entry
                right now, each with its logo, bigger with more liquidity. Higher means more room to the sell level; to the right it rose
                over the last hour, to the left it fell. The ring of light shows how much of the planned move is still ahead. The small
                bubbles were read and passed over. Tap a bubble for its card (its last 24 hours, where the price sits, ★ Watch),
                double-tap to open its full scan, pinch to zoom; the button in the corner opens it on the whole screen.
              </Text>
            </Glass>
          </Pressable>
        )}
        <View style={st.pillBar}>
          <Glass solid radius={22} style={st.pillGlass}>
            <Pill small on={view === 'field'} label="Field" onPress={() => pickView('field')} />
            <Pill small on={view === 'cards'} label="Cards" onPress={() => pickView('cards')} />
            {view === 'field' && <Pill small label={mode === 'all' ? 'All' : 'Picks'} onPress={() => { tap(); setPeek(null); setMode(mode === 'all' ? 'board' : 'all'); }} />}
            {view === 'field' && <Pill small label="○" onPress={() => { tap(); setPeek(null); setFit(f => f + 1); }} />}
            <Pill small label="?" on={help} onPress={() => { tap(); setHelp(!help); }} />
          </Glass>
        </View>
      </Glass>
    </View>
  );
}

function Cards({ rows, q }: { rows: BoardRow[]; q: Map<string, Quote> }) {
  if (!rows.length) return <View />;
  return (
    <ScrollView nestedScrollEnabled contentContainerStyle={{ padding: 12, paddingBottom: 72, gap: 10 }}>
      {rows.map(r => {
        const k = keyOf(r.chain, r.address), qq = q.get(k), sig = boardSignal(r, qq ? qq.px : null);
        return (
          <Pressable key={k} onPress={() => { tap(); open(r.chain, r.address); }} style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>
            <Glass radius={18} style={{ padding: 14 }}>
              <View style={st.peekHead}>
                <TokenLogo uri={(qq && qq.img) || r.img} symbol={r.symbol || '?'} size={34} theme={theme} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.peekSym} numberOfLines={1}>${r.symbol}</Text>
                  <Text style={st.peekSub} numberOfLines={1}>{String(DD.chainTag(r.chain) || r.chain).toUpperCase()} · {r.lane === 'day' ? 'a day' : 'weeks'}{r.liq ? ` · liq ${DD.fmtLarge(r.liq)}` : ''}</Text>
                </View>
                {r.score != null && <Text style={st.score}>{r.score}</Text>}
              </View>
              <View style={st.sigRow}>
                <View style={[st.sigDot, { opacity: sig.k === 'go' ? 1 : sig.k === 'wait' ? 0.55 : 0.3 }]} />
                <Text style={st.sigWord}>{sig.word}</Text>
                {/* the score is the big figure already: not twice */}
                {!!sig.why && <Text style={st.sigWhy} numberOfLines={1}>{String(sig.why).replace(/\s*·\s*score \d+\s*$/, '')}</Text>}
              </View>
              {/* three figures with their names, none cut off: one line cut
                  the live price, the one a first look wants */}
              {r.entry && r.target && (
                <View style={st.figs}>
                  {([
                    ['buy zone', `${DD.fmtPrice(r.entry[0])}–${DD.fmtPrice(r.entry[1])}`, 1.7],
                    ['sell at', DD.fmtPrice(r.target[0]), 1],
                    ['now', qq ? DD.fmtPrice(qq.px) : '…', 1],
                  ] as [string, string, number][]).map(([k, v, f]) => (
                    <View key={k} style={{ flex: f, minWidth: 0 }}>
                      <Text style={st.figV} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{v}</Text>
                      <Text style={st.figK}>{k}</Text>
                    </View>
                  ))}
                </View>
              )}
            </Glass>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/* ── ★ WATCHING: each kept token with its verdict at the live price ── */
function Watching({ q }: { q: Map<string, Quote> }) {
  const watch = useWatch();
  if (!watch.length) return null;
  return (
    <View style={{ marginTop: 22 }}>
      <Label style={{ marginBottom: 8 }}>★ Watching</Label>
      <View style={st.wrap}>
        {watch.map(r => {
          const qq = q.get(keyOf(r.chain, r.address));
          const sig = signal(r.last || null, qq ? qq.px : null, 'st');
          return (
            <Pressable key={r.chain + r.address} onPress={() => { tap(); open(r.chain, r.address); }} style={({ pressed }) => [st.watch, { opacity: pressed ? 0.75 : 1 }]}>
              <TokenLogo uri={(qq && qq.img) || r.image} symbol={r.symbol} size={28} theme={theme} />
              <View style={{ flexShrink: 1 }}>
                <Text style={st.capSym} numberOfLines={1}>${r.symbol} <Text style={st.capChg}>{qq ? `${DD.fmtPrice(qq.px)} ` : ''}</Text>{qq ? <Text style={[st.capChg, { color: tintOf(qq.chg) }]}>{pctTxt(qq.chg)}</Text> : null}</Text>
                <View style={st.sigRow}>
                  <View style={[st.sigDot, { opacity: sig.k === 'go' ? 1 : sig.k === 'wait' ? 0.55 : 0.3 }]} />
                  <Text style={st.watchWord} numberOfLines={1}>{sig.word}</Text>
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Recent({ rows }: { rows: { chain: string; address: string; symbol: string; image: string | null }[] }) {
  if (!rows.length) return null;
  return (
    <View style={{ marginTop: 22 }}>
      <Label style={{ marginBottom: 8 }}>Opened lately</Label>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 8 }}>
        {rows.map(r => (
          <Pressable key={r.chain + r.address} onPress={() => { tap(); open(r.chain, r.address); }} style={({ pressed }) => [st.capsule, { opacity: pressed ? 0.75 : 1 }]}>
            <TokenLogo uri={r.image} symbol={r.symbol} size={22} theme={theme} />
            <Text style={st.capSym} numberOfLines={1}>${r.symbol}</Text>
            <Text style={st.capChg} numberOfLines={1}>{String(DD.chainTag(r.chain) || r.chain).toUpperCase()}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  welcome: { marginHorizontal: 12, marginTop: 10, padding: 16, gap: 10 },
  welTitle: { color: theme.ink, fontSize: 18, fontWeight: '700' },
  welLead: { color: theme.ink, fontSize: 13.5, lineHeight: 19, opacity: 0.85 },
  welRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  welIcon: { color: theme.ink, fontSize: 15, width: 18, textAlign: 'center', marginTop: 1 },
  welTxt: { color: theme.mute, fontSize: 13, lineHeight: 18, flex: 1 },
  wal: { marginHorizontal: 12, marginTop: 10, height: 46, borderRadius: 23, backgroundColor: theme.pane, borderColor: theme.glassLine, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 10 },
  walIcon: { width: 18, height: 13, borderRadius: 3, borderWidth: 1.4, borderColor: theme.ink, alignItems: 'flex-end', justifyContent: 'center' },
  walFlap: { width: 6, height: 5, borderTopLeftRadius: 2, borderBottomLeftRadius: 2, borderWidth: 1.2, borderRightWidth: 0, borderColor: theme.ink, marginRight: -1.4 },
  walLabel: { color: theme.mute, fontFamily: theme.mono, fontSize: 10.5, letterSpacing: 1.6, fontWeight: '600' },
  walVal: { color: theme.ink, fontFamily: theme.mono, fontSize: 14, fontWeight: '700' },
  walPl: { fontFamily: theme.mono, fontSize: 11.5 },
  walHint: { color: theme.ink, fontSize: 13, opacity: 0.8 },
  walGo: { color: theme.mute, fontSize: 20, marginTop: -2 },
  band: { marginHorizontal: 12, height: 56, borderRadius: 28, backgroundColor: theme.band, borderColor: theme.glassLine, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 7, gap: 12 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  word: { color: theme.ink, fontSize: 21, fontWeight: '700', letterSpacing: -0.5 },
  search: { flex: 1, height: 42, borderRadius: 21, backgroundColor: theme.pane, borderColor: theme.glassLine, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 4 },
  searchTxt: { flex: 1, color: theme.faint, fontSize: 13.5 },
  go: { height: 34, paddingHorizontal: 13, borderRadius: 17, backgroundColor: theme.contrastBg, alignItems: 'center', justifyContent: 'center' },
  goTxt: { color: theme.contrastInk, fontFamily: theme.mono, fontWeight: '700', fontSize: 12, letterSpacing: 1 },
  capsule: { height: 38, borderRadius: 19, backgroundColor: theme.pane, borderColor: theme.glassLine, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', paddingLeft: 8, paddingRight: 13, gap: 7 },
  capSym: { color: theme.ink, fontSize: 13.5, fontWeight: '600', flexShrink: 1 },
  capChg: { color: theme.mute, fontFamily: theme.mono, fontSize: 11 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  msg: { color: theme.mute, fontSize: 14, textAlign: 'center' },
  msgSmall: { color: theme.faint, fontSize: 12, marginTop: 6, fontFamily: theme.mono, textAlign: 'center' },
  emptyWrap: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyBox: { paddingHorizontal: 18, paddingVertical: 14, alignItems: 'center', gap: 6, maxWidth: 320 },
  emptyTitle: { color: theme.ink, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  emptyWork: { color: theme.mute, fontFamily: theme.mono, fontSize: 10.5, textAlign: 'center', lineHeight: 16 },
  // centred on the full-screen button's row, clear of it (ui/Window.tsx)
  stageHead: { position: 'absolute', top: WIN.inset, height: WIN.btn, left: WIN.btn + WIN.inset * 2, right: WIN.btn + WIN.inset * 2, alignItems: 'center', justifyContent: 'center' },
  stageMeta: { color: theme.faint, fontFamily: theme.mono, fontSize: 10, letterSpacing: 1.2, textTransform: 'uppercase' },
  pillBar: { position: 'absolute', bottom: 12, left: 0, right: 0, alignItems: 'center' },
  pillGlass: { flexDirection: 'row', gap: 4, padding: 4 },
  help: { position: 'absolute', left: 14, right: 14, top: 40 },
  helpTxt: { color: theme.ink, fontSize: 13.5, lineHeight: 20 },
  peekHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  peekSym: { color: theme.ink, fontSize: 16, fontWeight: '700' },
  peekSub: { color: theme.mute, fontFamily: theme.mono, fontSize: 10.5, marginTop: 2 },
  peekWord: { color: theme.ink, fontSize: 13, marginTop: 10, opacity: 0.85 },
  peekActs: { flexDirection: 'row', gap: 8, marginTop: 12 },
  score: { color: theme.ink, fontFamily: theme.mono, fontSize: 18, fontWeight: '700' },
  sigRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  sigDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: theme.ink },
  sigWord: { color: theme.ink, fontSize: 13, fontWeight: '600' },
  sigWhy: { color: theme.mute, fontSize: 12, flexShrink: 1 },
  figs: { flexDirection: 'row', gap: 10, marginTop: 8 },
  figV: { color: theme.ink, fontFamily: theme.mono, fontSize: 12 },
  figK: { color: theme.faint, fontFamily: theme.mono, fontSize: 9.5, letterSpacing: 0.6, marginTop: 1, textTransform: 'uppercase' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 12, justifyContent: 'center' },
  watch: { minHeight: 52, borderRadius: 26, backgroundColor: theme.pane, borderColor: theme.glassLine, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', paddingLeft: 10, paddingRight: 16, gap: 9, maxWidth: '100%' },
  watchWord: { color: theme.mute, fontSize: 11.5, flexShrink: 1 },
  foot: { color: theme.faint, fontFamily: theme.mono, fontSize: 9, letterSpacing: 1.4, textAlign: 'center', marginTop: 30, paddingHorizontal: 18 },
});

/* expo-router shows this when the screen itself throws: the error on screen, never a blank. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  return <FailedScreen name="This screen" error={error} retry={() => { retry(); }} />;
}
