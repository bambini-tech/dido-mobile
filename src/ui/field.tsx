/* The field's shared parts: the home's stage and the full-screen field
 * (app/field.tsx) draw the same garden from the same read. The home holds
 * the read (the board, its picks, the live prices) and publishes it here;
 * the full-screen field reads it, so opening it costs no request and both
 * show the same bubbles. Also the nodes the garden draws (DiDo's feedGarden),
 * the card a tap shows, and DiDo's line under an empty round. */
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Canvas, Circle, Path, Skia } from '@shopify/react-native-skia';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { DD } from '../engine';
import { boardSignal, keyOf, type Board, type BoardRow, type Last, type Plan, type Quote } from '../data/board';
import { fetchChartOhlcv } from '../data/pipeline';
import { isWatched, toggleWatch, useWatch } from '../state/watch';
import type { GNode } from './Garden';
import { TokenLogo } from './bits';
import { Glass, Pill } from './glass';
import { inkA, theme, tintOf } from './theme';

export const openToken = (chain: string, address: string) => router.push({ pathname: '/token/[chain]/[address]', params: { chain, address } });
/** Back, or home when the screen was opened by a link with nothing under it. */
export const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
export const tapFeel = () => Haptics.selectionAsync().catch(() => {});
export const pctTxt = (v: number | null | undefined) => (v == null || !isFinite(+v) ? '–' : `${Math.abs(+v) < 0.05 ? '·' : +v > 0 ? '▲' : '▼'} ${Math.abs(+v).toFixed(Math.abs(+v) >= 100 ? 0 : 1)}%`);

/* ---- the read, shared ---- */
export type FieldData = { board: Board | null; rows: BoardRow[]; q: Map<string, Quote>; err: string | null };
let data: FieldData = { board: null, rows: [], q: new Map(), err: null };
const subs = new Set<() => void>();
export function setFieldData(d: FieldData) {
  if (d.board === data.board && d.rows === data.rows && d.q === data.q && d.err === data.err) return;
  data = d; subs.forEach(f => f());
}
export function useFieldData(): FieldData {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => data);
}

/* ---- the nodes (DiDo's feedGarden) ---- */
const bare = (s: string | null | undefined) => String(s || '?').replace(/^\$+/, '') || '?';
export function roomLeft(r: BoardRow, q?: Quote) {
  const px = (q && q.px) || r.price_at_read, tp = r.target && r.target[0], top = r.entry && r.entry[1];
  if (!(px! > 0) || !(tp! > 0) || !(top! > 0) || tp! <= top!) return null;
  return Math.max(0, Math.min(1, Math.log(tp! / px!) / Math.log(tp! / top!)));
}
export function buildNodes(board: Board | null, rows: BoardRow[], q: Map<string, Quote>): GNode[] {
  if (!board) return [];
  const lit = rows.map(r => {
    const k = keyOf(r.chain, r.address), qq = q.get(k), sig = boardSignal(r, qq ? qq.px : null);
    return { k, chain: r.chain, address: r.address, symbol: bare(r.symbol), lit: true, liq: r.liq, up: r.upside_pct ?? null, left: roomLeft(r, qq), state: sig.k, word: sig.word, img: r.img || (qq && qq.img) || null, top10: r.top10_pct ?? null, support: !!r.support,
      mom: qq && qq.h1 != null ? qq.h1 : (r.chg_1h ?? null), plan: planOf(r), lane: r.lane, score: r.score ?? null, name: r.name || null };
  });
  const seen = new Set(lit.map(n => n.k));
  const faint = board.let_go.filter(g => !seen.has(keyOf(g.chain, g.address)))
    .map(g => ({ k: keyOf(g.chain, g.address), chain: g.chain, address: g.address, symbol: bare(g.symbol), lit: false, liq: g.liq }));
  return [...lit, ...faint];
}

/** the pick's plan on its own lane: the board's `plans`, else its entry and sell level */
function planOf(r: BoardRow): Plan | null {
  const p = r.plans && (r.lane === 'day' ? r.plans.st : r.plans.lt);
  if (p && p.length >= 3 && p.every(v => +v > 0)) return { lo: +p[0], hi: +p[1], tp: +p[2] };
  if (r.entry && r.target && r.target[0] > 0) return { lo: r.entry[0], hi: r.entry[1], tp: r.target[0] };
  return null;
}

/* ---- an empty round (DiDo's board shelf) ---- */
const hhmm = (t: number) => new Date(t * (t < 1e12 ? 1000 : 1)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
export function emptyNote(b: Board) {
  const c = b.counts || {};
  const late = b.next_at && b.next_at * 1000 < Date.now();
  return [c.read != null ? `checked ${c.read} tokens` : '', c.solid != null ? `${c.solid} solid` : '',
    b.next_at ? (late ? 'next read due now' : `next read ${hhmm(b.next_at)}`) : ''].filter(Boolean).join(' · ');
}
export function fieldCounts(b: Board | null, rows: BoardRow[]) {
  if (!b) return '';
  const at = b.read_at ? ` · read ${hhmm(b.read_at)}` : '';
  return `${rows.length} pick${rows.length === 1 ? '' : 's'} of ${rows.length + b.let_go.length} tokens read${at}`;
}

/* ---- the card a tap shows (0.14.0) ----
   It opens on the first tap. The token, its price and 24 h change, then its
   last 24 hours as a line (the pipeline's hourly candles, CoinGecko's
   on-chain data, read once per token and kept SPARK_MS), and for a pick
   where the price sits between its buy zone and its sell level, the three
   figures under it. Scan token opens the scan; ★ Watch keeps it on the
   home's watchlist with the board's plan, so its verdict shows at once. */
export type PeekAt = { n: GNode; at: { x: number; y: number } };
const SPARK_MS = 5 * 60000;
const SPARKS_MAX = 120;
const sparks = new Map<string, { at: number; c: number[] | null }>();
const asking = new Map<string, Promise<number[] | null | false>>();
/* the closes, null when the pool has none, false when the read did not answer (never kept: the next look asks again) */
function readSpark(k: string, pair: any): Promise<number[] | null | false> {
  const had = sparks.get(k);
  if (had && Date.now() - had.at < SPARK_MS) return Promise.resolve(had.c);
  let p = asking.get(k);
  if (!p) {
    p = fetchChartOhlcv(pair, '1h')
      .then(df => {
        const c = df && df.c.length >= 2 ? df.c.slice(-25) : null;
        if (sparks.size >= SPARKS_MAX) sparks.delete(sparks.keys().next().value as string);
        sparks.set(k, { at: Date.now(), c });
        return c;
      }, () => false as const)
      .finally(() => { asking.delete(k); });
    asking.set(k, p);
  }
  return p;
}
/** the last 24 h of closes: undefined while reading, null when there are none, false when the read did not answer */
function useSpark(k: string, pair: any): number[] | null | false | undefined {
  const [c, setC] = useState<number[] | null | false | undefined>(() => { const h = sparks.get(k); return h && Date.now() - h.at < SPARK_MS ? h.c : undefined; });
  useEffect(() => {
    if (!pair) { setC(null); return; }
    let alive = true;
    readSpark(k, pair).then(v => { if (alive) setC(v); });
    return () => { alive = false; };
  }, [k, pair]);
  return c;
}

/** The 24 h line (PeekSpark): mint when the day is up, coral when down, DiDo's candle tints. */
function PeekSpark({ c, width, height }: { c: number[]; width: number; height: number }) {
  let lo = Infinity, hi = -Infinity;
  for (const v of c) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const span = hi - lo || hi || 1, pad = 3;
  const xy = (v: number, i: number) => [pad + (i / (c.length - 1)) * (width - 2 * pad), pad + (1 - (v - lo) / span) * (height - 2 * pad)];
  const b = Skia.PathBuilder.Make();
  c.forEach((v, i) => { const [x, y] = xy(v, i); if (i) b.lineTo(x, y); else b.moveTo(x, y); });
  const [ex, ey] = xy(c[c.length - 1], c.length - 1);
  const col = c[c.length - 1] >= c[0] ? theme.up : theme.dn;
  return (
    <Canvas style={{ width, height }}>
      <Path path={b.build()} style="stroke" strokeWidth={1.6} strokeJoin="round" strokeCap="round" color={col} />
      <Circle cx={ex} cy={ey} r={2.6} color={col} />
    </Canvas>
  );
}

/** Where the price sits (PeekGauge): the buy zone, the sell level, now, on a log scale. */
function PeekGauge({ plan, px }: { plan: Plan; px: number }) {
  const a = Math.log(Math.min(plan.lo, px)), b = Math.log(Math.max(plan.tp, px));
  const pad = (b - a) * 0.06 || 0.05;
  const at = (v: number) => `${(100 * (Math.log(v) - a + pad) / (b - a + 2 * pad)).toFixed(2)}%` as const;
  return (
    <View style={s.gauge} accessibilityLabel={`Price ${DD.fmtPrice(px)}, buy zone ${DD.fmtPrice(plan.lo)} to ${DD.fmtPrice(plan.hi)}, sell level ${DD.fmtPrice(plan.tp)}`}>
      <View style={s.track} />
      <View style={[s.zone, { left: at(plan.lo), width: `${(100 * (Math.log(plan.hi) - Math.log(plan.lo)) / (b - a + 2 * pad)).toFixed(2)}%` as const }]} />
      <View style={[s.sell, { left: at(plan.tp) }]} />
      <View style={[s.now, { left: at(px) }]} />
    </View>
  );
}

const CARD_H = { lit: 300, faint: 214 };
export function Peek({ peek, q, width, height, close, top: minTop = 12 }: { peek: PeekAt; q: Map<string, Quote>; width: number; height: number; close: () => void; top?: number }) {
  const { n, at } = peek, qq = q.get(n.k);
  useWatch();   // the star follows the list
  const W = Math.min(300, width - 24), left = Math.max(12, Math.min(width - W - 12, at.x - W / 2));
  const H = n.lit ? CARD_H.lit : CARD_H.faint;
  const below = at.y < height / 2, top = below ? Math.max(minTop, Math.min(height - H - 8, at.y + 28)) : Math.max(minTop, at.y - H - 20);
  const spark = useSpark(n.k, qq ? qq.pair : null);
  const px = qq ? qq.px : null;
  const watched = isWatched(n.chain, n.address);
  const watch = () => {
    tapFeel();
    const last: Last | null = n.plan ? { score: n.support ? 55 : (n.score || 0), price: px, st: n.lane === 'day' ? n.plan : null, lt: n.lane === 'day' ? null : n.plan } : null;
    toggleWatch({ chain: n.chain, address: n.address, pool: (qq && qq.pair && qq.pair.pairAddress) || '', symbol: n.symbol, name: n.name || n.symbol,
      image: (qq && qq.img) || n.img || null, last }).catch(() => {});
  };
  const sw = W - 28;
  return (
    <View style={{ position: 'absolute', left, top, width: W }}>
      <Glass solid radius={18} style={{ padding: 14 }}>
        <View style={s.head}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.sym} numberOfLines={1}>${n.symbol}</Text>
            <Text style={s.sub} numberOfLines={1}>
              {String(DD.chainTag(n.chain) || n.chain).toUpperCase()}{qq ? ` · ${DD.fmtPrice(qq.px)} ` : ''}
              {qq && <Text style={{ color: tintOf(qq.chg) }}>{pctTxt(qq.chg)}</Text>}
            </Text>
          </View>
          <TokenLogo uri={(qq && qq.img) || n.img} symbol={n.symbol} size={30} theme={theme} />
        </View>
        <View style={[s.spark, { height: SPARK_H }]}>
          {spark ? <PeekSpark c={spark} width={sw} height={SPARK_H} />
            : <Text style={s.sparkNote}>{spark === undefined ? 'reading the last 24 hours…' : spark === false ? 'the chart did not answer just now' : 'no chart for the last 24 hours'}</Text>}
        </View>
        {n.lit && n.plan && px != null && px > 0 && (
          <>
            <PeekGauge plan={n.plan} px={px} />
            <View style={s.figs}>
              {([
                ['buy zone', `${DD.fmtPrice(n.plan.lo)}–${DD.fmtPrice(n.plan.hi)}`, 1.7, 'left'],
                ['now', DD.fmtPrice(px), 1, 'center'],
                ['sell at', DD.fmtPrice(n.plan.tp), 1, 'right'],
              ] as [string, string, number, 'left' | 'center' | 'right'][]).map(([k, v, f, al]) => (
                <View key={k} style={{ flex: f, minWidth: 0 }}>
                  <Text style={[s.figV, { textAlign: al }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{v}</Text>
                  <Text style={[s.figK, { textAlign: al }]}>{k}</Text>
                </View>
              ))}
            </View>
          </>
        )}
        {n.lit ? (
          <Text style={s.word}>{n.word}{n.up != null ? ` · the plan aims for +${Math.round(n.up)}%` : ''}</Text>
        ) : (
          <Text style={s.word}>read this round, not a pick{n.liq ? ` · liquidity ${DD.fmtLarge(n.liq)}` : ''}</Text>
        )}
        <View style={s.acts}>
          <Pill small on label="Scan token" onPress={() => { tapFeel(); close(); openToken(n.chain, n.address); }} />
          <Pill small label={watched ? '★ Watching' : '☆ Watch'} onPress={watch} />
          <Pill small label="✕" onPress={close} />
        </View>
        <Text style={s.hint}>DOUBLE-TAP A BUBBLE TO SCAN IT</Text>
      </Glass>
    </View>
  );
}

const SPARK_H = 44;
const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sym: { color: theme.ink, fontSize: 16, fontWeight: '700' },
  sub: { color: theme.mute, fontFamily: theme.mono, fontSize: 10.5, marginTop: 2 },
  spark: { marginTop: 10, justifyContent: 'center' },
  sparkNote: { color: theme.faint, fontFamily: theme.mono, fontSize: 9.5, letterSpacing: 0.6 },
  gauge: { height: 14, marginTop: 10, justifyContent: 'center' },
  track: { position: 'absolute', left: 0, right: 0, height: 3, borderRadius: 1.5, backgroundColor: inkA(theme, 0.1) },
  zone: { position: 'absolute', height: 8, borderRadius: 3, backgroundColor: inkA(theme, 0.32) },
  sell: { position: 'absolute', width: 2, height: 14, marginLeft: -1, borderRadius: 1, backgroundColor: theme.ink },
  now: { position: 'absolute', width: 12, height: 12, marginLeft: -6, borderRadius: 6, backgroundColor: theme.ink, borderWidth: 3, borderColor: inkA(theme, 0.25) },
  figs: { flexDirection: 'row', gap: 8, marginTop: 6 },
  figV: { color: theme.ink, fontFamily: theme.mono, fontSize: 11 },
  figK: { color: theme.faint, fontFamily: theme.mono, fontSize: 8.5, letterSpacing: 0.8, marginTop: 1 },
  word: { color: theme.ink, fontSize: 13, marginTop: 10, opacity: 0.85 },
  acts: { flexDirection: 'row', gap: 8, marginTop: 12 },
  hint: { color: theme.faint, fontFamily: theme.mono, fontSize: 8.5, letterSpacing: 1.2, marginTop: 10 },
});
