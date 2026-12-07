/* The field's shared parts: the home's stage and the full-screen field
 * (app/field.tsx) draw the same garden from the same read. The home holds
 * the read (the board, its picks, the live prices) and publishes it here;
 * the full-screen field reads it, so opening it costs no request and both
 * show the same bubbles. Also the nodes the garden draws (DiDo's feedGarden),
 * the card a tap shows, and DiDo's line under an empty round. */
import React, { useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { DD } from '../engine';
import { boardSignal, keyOf, type Board, type BoardRow, type Quote } from '../data/board';
import type { GNode } from './Garden';
import { TokenLogo } from './bits';
import { Glass, Pill } from './glass';
import { theme } from './theme';

export const openToken = (chain: string, address: string) => router.push({ pathname: '/token/[chain]/[address]', params: { chain, address } });
export const tapFeel = () => Haptics.selectionAsync().catch(() => {});
export const pctTxt = (v: number | null | undefined) => (v == null || !isFinite(+v) ? '–' : `${+v > 0 ? '▲' : +v < 0 ? '▼' : '·'} ${Math.abs(+v).toFixed(Math.abs(+v) >= 100 ? 0 : 1)}%`);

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
    return { k, chain: r.chain, address: r.address, symbol: bare(r.symbol), lit: true, liq: r.liq, up: r.upside_pct ?? null, left: roomLeft(r, qq), state: sig.k, word: sig.word, img: r.img || null, top10: r.top10_pct ?? null, support: !!r.support };
  });
  const seen = new Set(lit.map(n => n.k));
  const faint = board.let_go.filter(g => !seen.has(keyOf(g.chain, g.address)))
    .map(g => ({ k: keyOf(g.chain, g.address), chain: g.chain, address: g.address, symbol: bare(g.symbol), lit: false, liq: g.liq }));
  return [...lit, ...faint];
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

/* ---- the card a tap shows ---- */
export type PeekAt = { n: GNode; at: { x: number; y: number } };
export function Peek({ peek, q, width, height, close, top: minTop = 12 }: { peek: PeekAt; q: Map<string, Quote>; width: number; height: number; close: () => void; top?: number }) {
  const { n, at } = peek, qq = q.get(n.k);
  const W = Math.min(270, width - 24), left = Math.max(12, Math.min(width - W - 12, at.x - W / 2));
  const below = at.y < height / 2, top = below ? Math.min(height - 200, at.y + 28) : Math.max(minTop, at.y - 186);
  return (
    <View style={{ position: 'absolute', left, top, width: W }}>
      <Glass solid radius={18} style={{ padding: 14 }}>
        <View style={s.head}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.sym} numberOfLines={1}>${n.symbol}</Text>
            <Text style={s.sub} numberOfLines={1}>
              {String(DD.chainTag(n.chain) || n.chain).toUpperCase()}{qq ? ` · ${DD.fmtPrice(qq.px)} ${pctTxt(qq.chg)}` : ''}
            </Text>
          </View>
          <TokenLogo uri={(qq && qq.img) || n.img} symbol={n.symbol} size={30} theme={theme} />
        </View>
        {n.lit ? (
          <Text style={s.word}>{n.word}{n.up != null ? ` · the plan aims for +${Math.round(n.up)}%` : ''}</Text>
        ) : (
          <Text style={s.word}>read this round, not a pick{n.liq ? ` · liquidity ${DD.fmtLarge(n.liq)}` : ''}</Text>
        )}
        <View style={s.acts}>
          <Pill small on label="Scan token" onPress={() => { tapFeel(); close(); openToken(n.chain, n.address); }} />
          <Pill small label="Close" onPress={close} />
        </View>
        <Text style={s.hint}>DOUBLE-TAP A BUBBLE TO SCAN IT</Text>
      </Glass>
    </View>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sym: { color: theme.ink, fontSize: 16, fontWeight: '700' },
  sub: { color: theme.mute, fontFamily: theme.mono, fontSize: 10.5, marginTop: 2 },
  word: { color: theme.ink, fontSize: 13, marginTop: 10, opacity: 0.85 },
  acts: { flexDirection: 'row', gap: 8, marginTop: 12 },
  hint: { color: theme.faint, fontFamily: theme.mono, fontSize: 8.5, letterSpacing: 1.2, marginTop: 10 },
});
