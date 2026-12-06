/* Home: DiDo's home (dido/src/dido.js HOME) for a thumb. The band (mark,
 * name, search pill), the TRENDING strip (the bot's hot list and what the
 * groups called most), the stage (the garden field, or the board as cards),
 * ★ WATCHING with each token's verdict, OPENED LATELY, the footer. Every part
 * sits in its own boundary, so one failing part shows its error and the rest
 * of the home stays. */
import { Failed as FailedScreen } from '../ui/Safe';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { TokenLogo } from '../ui/bits';
import { Garden, type GNode } from '../ui/Garden';
import { Glass, Label, Mark, Pill } from '../ui/glass';
import { Safe } from '../ui/Safe';
import { Water } from '../ui/Water';
import { theme } from '../ui/theme';

const QUOTE_MS = 60000;      // DiDo's QUOTE_TTL
const VIEW_KEY = 'dido.home-view.v1';
const open = (chain: string, address: string) => router.push({ pathname: '/token/[chain]/[address]', params: { chain, address } });
const tap = () => Haptics.selectionAsync().catch(() => {});

function roomLeft(r: BoardRow, q?: Quote) {
  const px = (q && q.px) || r.price_at_read, tp = r.target && r.target[0], top = r.entry && r.entry[1];
  if (!(px! > 0) || !(tp! > 0) || !(top! > 0) || tp! <= top!) return null;
  return Math.max(0, Math.min(1, Math.log(tp! / px!) / Math.log(tp! / top!)));
}
const pctTxt = (v: number | null | undefined) => (v == null || !isFinite(+v) ? '–' : `${+v > 0 ? '▲' : +v < 0 ? '▼' : '·'} ${Math.abs(+v).toFixed(Math.abs(+v) >= 100 ? 0 : 1)}%`);

export default function Home() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [board, setBoard] = useState<Board | null>(null);
  const [boardErr, setBoardErr] = useState<string | null>(null);
  const [called, setCalled] = useState<Called[]>([]);
  const [q, setQ] = useState<Map<string, Quote>>(new Map());
  const [refreshing, setRefreshing] = useState(false);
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
  const refreshQuotes = useCallback(async () => {
    if (!priced.length) return;
    const next = await quotes(priced);
    setQ(prev => { const m = new Map(prev); next.forEach((v, k) => m.set(k, v)); return m; });
  }, [priced]);
  useFocusEffect(useCallback(() => {
    refreshQuotes();
    const id = setInterval(refreshQuotes, QUOTE_MS);
    return () => clearInterval(id);
  }, [refreshQuotes]));

  const onRefresh = async () => {
    setRefreshing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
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
        <Safe name="Trending"><Trending board={board} called={called} q={q} /></Safe>
        <Safe name="The field">
          <Stage board={board} err={boardErr} rows={boardRows} q={q} width={width - 24} height={Math.round(Math.min(height * 0.58, 560))} retry={load} />
        </Safe>
        <Safe name="Watching"><Watching q={q} /></Safe>
        <Safe name="Opened lately"><Recent rows={recent} /></Safe>
        <Text style={st.foot}>
          DIDO V{String(Constants.expoConfig?.version || '').toUpperCase()} · ENGINE {META.engine_version} · NOT FINANCIAL ADVICE
        </Text>
        <Text style={[st.foot, { marginTop: 6 }]}>MARKET DATA BY COINGECKO</Text>
      </ScrollView>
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
              <Text style={st.capChg} numberOfLines={1}>{qq ? pctTxt(qq.chg) : String(DD.chainTag(r.chain) || r.chain).toUpperCase()}</Text>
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
  const [peek, setPeek] = useState<{ n: GNode; at: { x: number; y: number } } | null>(null);
  const [fit, setFit] = useState(0);
  const [help, setHelp] = useState(false);
  useEffect(() => { AsyncStorage.getItem(VIEW_KEY).then(v => { if (v === 'cards') setView('cards'); }).catch(() => {}); }, []);
  const pickView = (v: 'field' | 'cards') => { tap(); setView(v); setPeek(null); AsyncStorage.setItem(VIEW_KEY, v).catch(() => {}); };

  const nodes = useMemo<GNode[]>(() => {
    if (!board) return [];
    const lit = rows.map(r => {
      const k = keyOf(r.chain, r.address), qq = q.get(k), sig = boardSignal(r, qq ? qq.px : null);
      return { k, chain: r.chain, address: r.address, symbol: r.symbol || '?', lit: true, liq: r.liq, up: r.upside_pct ?? null, left: roomLeft(r, qq), state: sig.k, word: sig.word, img: r.img || null };
    });
    const seen = new Set(lit.map(n => n.k));
    const faint = board.let_go.filter(g => !seen.has(keyOf(g.chain, g.address)))
      .map(g => ({ k: keyOf(g.chain, g.address), chain: g.chain, address: g.address, symbol: g.symbol || '?', lit: false, liq: g.liq }));
    return [...lit, ...faint];
  }, [board, rows, q]);

  const counts = board ? `${rows.length} pick${rows.length === 1 ? '' : 's'} · ${board.let_go.length} let go` : '';
  // An empty round says so, with the work it did (DiDo's board shelf): never a field that looks broken.
  const empty = board && !rows.length ? emptyNote(board) : null;
  const readAt = board && board.read_at ? new Date(board.read_at * (board.read_at < 1e12 ? 1000 : 1)) : null;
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
          <Garden nodes={nodes} width={width} height={height} mode={mode} fit={fit}
            onPeek={(n, at) => setPeek(n && at ? { n, at } : null)} onOpen={n => open(n.chain, n.address)} />
        ) : (
          <Cards rows={rows} q={q} />
        )}
        {board && view === 'field' && (
          <View pointerEvents="none" style={st.stageHead}>
            <Text style={st.stageMeta}>{counts}{readAt ? ` · read ${readAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}</Text>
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
        {peek && view === 'field' && <Peek peek={peek} q={q} width={width} height={height} close={() => setPeek(null)} />}
        {help && (
          <Pressable style={st.help} onPress={() => setHelp(false)}>
            <Glass solid style={{ padding: 16 }} radius={20}>
              <Text style={st.helpTxt}>
                Every token the board read this round. The lit ones are its picks: bigger with more liquidity, higher the more room
                to their sell level. A ring means it sits in its buy zone; the arc of light is how much of the planned move is still ahead.
                The faint ones were let go. Pinch to zoom, tap a bubble for its card, tap again to open it.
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

function Peek({ peek, q, width, height, close }: { peek: { n: GNode; at: { x: number; y: number } }; q: Map<string, Quote>; width: number; height: number; close: () => void }) {
  const { n, at } = peek, qq = q.get(n.k);
  const W = Math.min(260, width - 24), left = Math.max(12, Math.min(width - W - 12, at.x - W / 2));
  const below = at.y < height / 2, top = below ? Math.min(height - 190, at.y + 28) : Math.max(12, at.y - 180);
  return (
    <View style={{ position: 'absolute', left, top, width: W }}>
      <Glass solid radius={18} style={{ padding: 14 }}>
        <View style={st.peekHead}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={st.peekSym} numberOfLines={1}>${n.symbol}</Text>
            <Text style={st.peekSub} numberOfLines={1}>
              {String(DD.chainTag(n.chain) || n.chain).toUpperCase()}{qq ? ` · ${DD.fmtPrice(qq.px)} ${pctTxt(qq.chg)}` : ''}
            </Text>
          </View>
          <TokenLogo uri={(qq && qq.img) || n.img} symbol={n.symbol} size={30} theme={theme} />
        </View>
        {n.lit ? (
          <Text style={st.peekWord}>{n.word}{n.up != null ? ` · +${Math.round(n.up)}% planned` : ''}</Text>
        ) : (
          <Text style={st.peekWord}>let go this round{n.liq ? ` · liq ${DD.fmtLarge(n.liq)}` : ''}</Text>
        )}
        <View style={st.peekActs}>
          <Pill small on label="Scan token" onPress={() => { tap(); close(); open(n.chain, n.address); }} />
          <Pill small label="Close" onPress={close} />
        </View>
      </Glass>
    </View>
  );
}

const hhmm = (t: number) => new Date(t * (t < 1e12 ? 1000 : 1)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
/** DiDo's line under an empty board: how many tokens were checked, how many looked solid, when the next read is. */
function emptyNote(b: Board) {
  const c = b.counts || {};
  const late = b.next_at && b.next_at * 1000 < Date.now();
  return [c.read != null ? `checked ${c.read} tokens` : '', c.solid != null ? `${c.solid} solid` : '',
    b.next_at ? (late ? 'next read due now' : `next read ${hhmm(b.next_at)}`) : ''].filter(Boolean).join(' · ');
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
                {!!sig.why && <Text style={st.sigWhy} numberOfLines={1}>{sig.why}</Text>}
              </View>
              {r.entry && r.target && (
                <Text style={st.range} numberOfLines={1}>
                  zone {DD.fmtPrice(r.entry[0])}–{DD.fmtPrice(r.entry[1])} · sell {DD.fmtPrice(r.target[0])}{qq ? ` · now ${DD.fmtPrice(qq.px)}` : ''}
                </Text>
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
                <Text style={st.capSym} numberOfLines={1}>${r.symbol} <Text style={st.capChg}>{qq ? `${DD.fmtPrice(qq.px)} ${pctTxt(qq.chg)}` : ''}</Text></Text>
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
      <View style={st.wrap}>
        {rows.slice(0, 12).map(r => (
          <Pressable key={r.chain + r.address} onPress={() => { tap(); open(r.chain, r.address); }} style={({ pressed }) => [st.capsule, { opacity: pressed ? 0.75 : 1 }]}>
            <TokenLogo uri={r.image} symbol={r.symbol} size={22} theme={theme} />
            <Text style={st.capSym} numberOfLines={1}>${r.symbol}</Text>
            <Text style={st.capChg}>{String(DD.chainTag(r.chain) || r.chain).toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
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
  stageHead: { position: 'absolute', top: 12, left: 0, right: 0, alignItems: 'center' },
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
  range: { color: theme.mute, fontFamily: theme.mono, fontSize: 10.5, marginTop: 6 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 12, justifyContent: 'center' },
  watch: { minHeight: 52, borderRadius: 26, backgroundColor: theme.pane, borderColor: theme.glassLine, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', paddingLeft: 10, paddingRight: 16, gap: 9, maxWidth: '100%' },
  watchWord: { color: theme.mute, fontSize: 11.5, flexShrink: 1 },
  foot: { color: theme.faint, fontFamily: theme.mono, fontSize: 9, letterSpacing: 1.4, textAlign: 'center', marginTop: 30, paddingHorizontal: 18 },
});

/* expo-router shows this when the screen itself throws: the error on screen, never a blank. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  return <FailedScreen name="This screen" error={error} retry={() => { retry(); }} />;
}
