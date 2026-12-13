/* Your position on the token on screen: DiDo's position card
 * (dido/src/trade/sheet.js renderPos) drawn natively. Every figure is DiDo's
 * position.js, extracted unchanged: what the wallet holds at the live price,
 * the PnL against DiDo's exact average entry (or the person's own figure,
 * said so), how much of the holding DiDo's records cover, where the entry
 * sat on the plan. DiDo never invents a PnL: no records and no entry of
 * one's own reads "entry unknown".
 *
 *   PositionLine   the one-line capsule over Buy and Sell, only while the
 *                  connected wallet holds the token: its worth and its PnL
 *   PositionSheet  the card it opens: value, PnL, the records behind the
 *                  wallet's own sign-in, the fills, "set my entry", and
 *                  Sell 25% / 50% / all, Buy more, the trade history
 *
 * Ink on paper; the PnL figures alone take DiDo's mint and coral (its
 * `.dd-pl`, through WalletBook's PL), as everywhere in the app.
 */
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import type { Trade } from '../trade';
import { usePosition } from '../trade/useTrade';
import { PL, usd } from './WalletBook';
import { inkA, type Theme } from './theme';

const feel = () => { Haptics.selectionAsync().catch(() => {}); };
function compact(v: number | null | undefined) {
  if (v == null || !isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e9) return (v / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return (v / 1e6).toFixed(2) + 'M';
  if (a >= 1e3) return (v / 1e3).toFixed(2) + 'K';
  return a >= 1 ? v.toFixed(2) : v.toPrecision(3);
}
/** A price as people write it, never in exponent form (DiDo's priceTxt). */
function priceTxt(v: number | null | undefined) {
  if (v == null || !(v > 0) || !isFinite(v)) return '—';
  return v >= 1 ? `$${v.toFixed(v >= 100 ? 2 : 4)}` : `$${v.toLocaleString('en-US', { maximumSignificantDigits: 4, useGrouping: false })}`;
}
const money = (v: number | null | undefined) => (v == null || !isFinite(v) ? '—' : usd(Math.abs(v)));
const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${money(v)}`;

/** The capsule over Buy and Sell: shown only while the wallet holds the token. */
export function PositionLine({ trade, theme, onOpen }: { trade: Trade; theme: Theme; onOpen: () => void }) {
  const { view: v } = usePosition(trade);
  if (!v || !v.holds) return null;
  const worth = v.value != null ? usd(v.value) : compact(v.held);
  return (
    <Pressable onPress={() => { feel(); onOpen(); }} hitSlop={4}
      style={({ pressed }) => [st.line, { borderColor: theme.hair, opacity: pressed ? 0.75 : 1 }]}
      accessibilityRole="button" accessibilityLabel={`Your position: ${worth}${v.pnl ? `, ${v.pnl.pct >= 0 ? 'up' : 'down'} ${Math.abs(v.pnl.pct * 100).toFixed(1)}%` : ''}. Open it`}>
      <Text numberOfLines={1} style={[st.lineLbl, { color: theme.faint, fontFamily: theme.mono }]}>YOUR POSITION</Text>
      <View style={{ flex: 1 }} />
      <Text numberOfLines={1} style={[st.lineV, { color: theme.ink, fontFamily: theme.mono }]}>{worth}</Text>
      {v.pnl ? <PL pct={v.pnl.pct} size={12} /> : <Text numberOfLines={1} style={[st.lineSub, { color: theme.mute, fontFamily: theme.mono }]}>entry unknown</Text>}
      <Text style={[st.chev, { color: theme.mute }]}>›</Text>
    </Pressable>
  );
}

export function PositionSheet({ trade, theme, open, onClose }: { trade: Trade; theme: Theme; open: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { state: s, view: v } = usePosition(trade);
  const [typed, setTyped] = useState<string | null>(null);
  const [fills, setFills] = useState(false);
  // Opened: a read older than half a minute is read again (DiDo reads on open too).
  useEffect(() => { if (open && !trade.position.fresh(30000)) trade.position.read(); }, [open]);
  useEffect(() => { if (!open) { setTyped(null); setFills(false); } }, [open]);
  if (!open) return null;

  const t = trade.token();
  const sym = t ? t.symbol : '';
  const chain = t ? trade.chainOf(t.chain) : null;
  const signedIn = trade.position.signedIn();
  const busy = !!(s && s.busy);
  const ink = theme.ink;

  const go = (side: 'buy' | 'sell', pct?: number) => {
    feel();
    onClose();
    trade.flow.open(side);
    if (side === 'sell' && pct) trade.flow.setAmount({ pct });
  };
  const signIn = async () => { feel(); await trade.position.signIn(chain ? (chain.vm === 'svm' ? 'solana' : 'evm') : undefined); };
  const saveEntry = async (p: string | null) => { feel(); const ok = await trade.position.setEntry(p); if (ok) setTyped(null); };

  let body: React.ReactNode;
  if (!v) {
    body = <Text style={[st.note, { color: theme.mute }]}>{s && s.status === 'reading' ? 'Reading your position…' : (s && s.message) || 'Connect a wallet to see your position.'}</Text>;
  } else {
    const rows: [string, React.ReactNode][] = [];
    if (signedIn && v.records) {
      if (v.entry) rows.push(['Average entry', <Text style={[st.rv, { color: ink, fontFamily: theme.mono }]} numberOfLines={1}>{priceTxt(v.entry)} → {priceTxt(trade.livePrice())}</Text>]);
      if (v.pnl) rows.push(['Unrealised', <PL pct={null} usdv={v.pnl.usd} size={13} />]);
      rows.push(['Realised', <PL pct={null} usdv={v.realised || 0} size={13} />]);
      if (v.pnl) rows.push(['Total', <PL pct={null} usdv={v.pnl.usd + (v.realised || 0)} size={13} />]);
      if (v.fees) rows.push(['Fees paid', <Text style={[st.rv, { color: ink, fontFamily: theme.mono }]}>{money(v.fees)}</Text>]);
      rows.push(['Cost basis', <Text style={[st.rv, { color: ink, fontFamily: theme.mono }]} numberOfLines={1}>{v.source === 'dido' ? 'DiDo\'s own trade records' : v.source === 'yours' ? 'your own figure' : 'unknown'}</Text>]);
    }
    const entryValue = typed != null ? typed : v.source === 'yours' && v.entryText ? v.entryText : '';
    body = (
      <View style={st.gap}>
        <View style={st.valRow}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={[st.big, { color: ink, fontFamily: theme.mono }]}>{v.value != null ? usd(v.value) : '—'}</Text>
          {v.pnl ? <PL pct={v.pnl.pct} usdv={v.pnl.usd} size={14} /> : <Text style={[st.sub, { color: theme.mute, fontFamily: theme.mono }]}>entry unknown</Text>}
        </View>
        <Text style={[st.note, { color: theme.mute, fontFamily: theme.mono }]}>
          {compact(v.held)} {sym}{v.days != null ? ` · held ${v.days === 0 ? 'since today' : `${v.days} day${v.days === 1 ? '' : 's'}`}` : ''}{v.source === 'yours' ? ' · entry is your own figure' : ''}
        </Text>
        {v.coverage != null && v.coverage > 0 && v.coverage < 0.995 && (
          <Text style={[st.note, { color: theme.mute }]}>PnL covers {Math.round(v.coverage * 100)}% of these tokens: the rest came from outside DiDo.</Text>
        )}
        {v.against && <Text style={[st.verdict, { color: ink }]}>{v.against.k === 'reread' ? '◬ ' : '● '}{v.against.words}</Text>}
        {v.native && <Text style={[st.note, { color: theme.mute }]}>Our own token: DiDo's house policy applies to its plan.</Text>}

        {!signedIn ? (
          <View style={{ gap: 6 }}>
            <Ghost theme={theme} label={busy ? 'Confirm in your wallet…' : 'Sign in to see your PnL'} disabled={busy} onPress={signIn} />
            <Text style={[st.fine, { color: theme.faint, fontFamily: theme.mono }]}>your wallet signs a message · no transaction, no cost</Text>
          </View>
        ) : (
          <>
            {rows.length > 0 && (
              <View style={[st.box, { borderColor: theme.hair }]}>
                {rows.map(([k, val]) => (
                  <View key={k} style={st.row}><Text style={[st.rk, { color: theme.mute }]}>{k}</Text>{val}</View>
                ))}
              </View>
            )}
            {v.fills.length > 0 && (
              <View style={[st.box, { borderColor: theme.hair }]}>
                <Pressable onPress={() => { feel(); setFills(!fills); }} style={st.row} accessibilityRole="button" accessibilityState={{ expanded: fills }}>
                  <Text style={[st.lbl, { color: theme.faint, fontFamily: theme.mono }]}>YOUR FILLS IN DIDO · {v.fills.length}</Text>
                  <Text style={[st.chev, { color: theme.mute }]}>{fills ? '▴' : '▾'}</Text>
                </Pressable>
                {fills && v.fills.slice().reverse().map((f: any, i: number) => (
                  <View key={`${f.at}-${i}`} style={st.fill}>
                    <Text numberOfLines={1} style={[st.fillT, { color: theme.mute, fontFamily: theme.mono }]}>{dayOf(f.at)}</Text>
                    <Text numberOfLines={1} style={[st.fillT, { color: ink, fontFamily: theme.mono, flex: 1 }]}>{f.side === 'sell' ? '▼ sold' : '▲ bought'} {compact(units(trade, f.base, v.decimals))}</Text>
                    <Text numberOfLines={1} style={[st.fillT, { color: ink, fontFamily: theme.mono }]}>{money(Number(f.usd))}</Text>
                  </View>
                ))}
              </View>
            )}
            {v.source !== 'dido' && (
              <View style={{ gap: 6 }}>
                <Text style={[st.lbl, { color: theme.faint, fontFamily: theme.mono }]}>SET MY ENTRY · FOR TOKENS BOUGHT ELSEWHERE</Text>
                <View style={st.entryRow}>
                  <TextInput value={entryValue} onChangeText={setTyped} editable={!busy} placeholder="price in $" placeholderTextColor={theme.faint}
                    keyboardType="decimal-pad" autoCorrect={false} style={[st.entry, { color: ink, borderColor: theme.hair, fontFamily: theme.mono }]}
                    accessibilityLabel="Your own entry price in dollars" onSubmitEditing={() => saveEntry(entryValue.trim() || null)} />
                  <Small theme={theme} label="Save" disabled={busy || !entryValue.trim()} onPress={() => saveEntry(entryValue.trim())} />
                  {v.source === 'yours' && <Small theme={theme} label="Clear" disabled={busy} onPress={() => saveEntry(null)} />}
                </View>
              </View>
            )}
          </>
        )}
        {!!(s && s.message) && <Text style={[st.msg, { color: ink }]} accessibilityLiveRegion="polite">{s.message}</Text>}

        <View style={st.acts}>
          {[25, 50, 100].map(p => <Small key={p} theme={theme} label={p === 100 ? 'Sell all' : `Sell ${p}%`} onPress={() => go('sell', p)} />)}
          <Small theme={theme} label="Buy more" onPress={() => go('buy')} />
        </View>
        <Pressable onPress={() => { feel(); onClose(); router.push('/history'); }} style={({ pressed }) => [st.link, { borderColor: theme.hair, opacity: pressed ? 0.7 : 1 }]} accessibilityRole="button">
          <Text style={[st.linkTxt, { color: ink }]}>All my DiDo trades</Text>
          <Text style={[st.sub, { color: theme.mute, fontFamily: theme.mono }]}>history · export</Text>
          <Text style={[st.chev, { color: theme.mute }]}>›</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={st.scrim} onPress={() => { if (!busy) onClose(); }} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={st.dock}>
        <View style={[st.sheet, { backgroundColor: theme.card, borderColor: theme.hair, paddingBottom: insets.bottom + 16 }]}>
          <View style={[st.grip, { backgroundColor: theme.hair }]} />
          <View style={st.head}>
            <Text style={[st.lbl, { color: theme.faint, fontFamily: theme.mono }]}>YOUR POSITION</Text>
            <Text style={[st.tok, { color: ink, fontFamily: theme.mono }]} numberOfLines={1}>${sym}{chain ? ` · ${chain.name}` : ''}</Text>
            <Pressable hitSlop={12} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close your position">
              <Text style={[st.x, { color: inkA(theme, 0.55) }]}>×</Text>
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 620 }}>{body}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function units(trade: Trade, base: any, decimals: number) {
  try { return Number.isInteger(decimals) ? trade.JOURNAL.units(String(base), decimals) : NaN; } catch { return NaN; }
}
function dayOf(at: string) {
  const d = new Date(at);
  return isFinite(d.getTime()) ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '—';
}

function Ghost({ theme, label, onPress, disabled }: { theme: Theme; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={6} style={({ pressed }) => [st.ghost, { borderColor: theme.hair, opacity: disabled ? 0.5 : pressed ? 0.7 : 1 }]}>
      <Text style={[st.ghostTxt, { color: theme.ink }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}
function Small({ theme, label, onPress, disabled }: { theme: Theme; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={4} style={({ pressed }) => [st.small, { borderColor: theme.hair, opacity: disabled ? 0.45 : pressed ? 0.7 : 1 }]}>
      <Text style={[st.smallTxt, { color: theme.ink }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  /* the capsule: one line, its parts never wrap (the pill grows instead) */
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 40, borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, marginTop: 12 },
  lineLbl: { fontSize: 9.5, letterSpacing: 1.4, flexShrink: 0 },
  lineV: { fontSize: 14, fontWeight: '700', flexShrink: 0 },
  lineSub: { fontSize: 11, flexShrink: 0 },
  chev: { fontSize: 16, marginLeft: 2 },
  /* the card */
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.35)' },
  dock: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderBottomWidth: 0, paddingHorizontal: 18, paddingTop: 8 },
  grip: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  tok: { flex: 1, fontSize: 13 },
  x: { fontSize: 28, lineHeight: 30, paddingHorizontal: 4 },
  gap: { gap: 12, paddingBottom: 4 },
  valRow: { flexDirection: 'row', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' },
  big: { fontSize: 30, fontWeight: '700' },
  sub: { fontSize: 11.5 },
  note: { fontSize: 12, lineHeight: 17 },
  verdict: { fontSize: 13, lineHeight: 18 },
  lbl: { fontSize: 9.5, letterSpacing: 1.4 },
  fine: { fontSize: 9.5, letterSpacing: 0.8, textAlign: 'center' },
  msg: { fontSize: 13.5, lineHeight: 19 },
  box: { borderWidth: 1, borderRadius: 16, padding: 12, gap: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  rk: { fontSize: 13 },
  rv: { fontSize: 13.5, flexShrink: 1 },
  fill: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  fillT: { fontSize: 11.5 },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  entry: { flex: 1, height: 40, borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, fontSize: 13 },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  small: { height: 36, borderRadius: 18, borderWidth: 1, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  smallTxt: { fontSize: 13, fontWeight: '600', flexShrink: 0 },
  ghost: { minHeight: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  ghostTxt: { fontSize: 14 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, height: 48 },
  linkTxt: { fontSize: 14, fontWeight: '600', flex: 1 },
});
