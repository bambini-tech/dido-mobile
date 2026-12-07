/* The trade sheet: DiDo's trade state machine (flow.js, extracted unchanged)
 * drawn natively for the thumb. Every decision is the flow's: what can be
 * pressed, what is quoted, when the transaction is checked and when the
 * wallet is asked. This view only shows its state and passes taps on.
 *
 * Ink on paper, like DiDo's sheet (THE SECOND RULE): no hue on the sheet.
 */
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import type { Trade } from '../trade';
import { Chip } from './bits';
import { inkA, type Theme } from './theme';
import { WALLET_APPS, WALLET_WORDS, getWalletApp, isNoWallet } from '../state/device';

/* Numbers, display only (DiDo's sheet.js helpers). */
function units(base: string, decimals: number) {
  const b = String(base || '0').padStart(decimals + 1, '0');
  return Number(b.slice(0, b.length - decimals) + '.' + b.slice(b.length - decimals));
}
function compact(v: number) {
  if (!isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e9) return (v / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return (v / 1e6).toFixed(2) + 'M';
  if (a >= 1e3) return (v / 1e3).toFixed(2) + 'K';
  if (a >= 1) return v.toFixed(a >= 100 ? 0 : 2);
  if (a > 0 && a < 1e-6) return v < 0 ? '>-0.000001' : '<0.000001';
  return v.toPrecision(3);
}
const usd = (v: number) => (isFinite(v) ? `$${v >= 100 ? v.toFixed(0) : v >= 0.1 ? v.toFixed(2) : v >= 0.001 ? v.toFixed(3) : v.toFixed(4)}` : '—');

/* flow.state is a fresh snapshot on every read: kept in state, replaced on each emit. */
function useFlow(trade: Trade) {
  const [st, setSt] = useState(() => trade.flow.state);
  useEffect(() => { setSt(trade.flow.state); return trade.flow.subscribe((x: any) => setSt(x)); }, [trade]);
  return st;
}

function payOf(trade: Trade, st: any) {
  if (!st.chain) return null;
  const coin = st.pick ? st.pick.coin : st.coin;
  if (coin === 'native') return st.chain.native.symbol;
  if (coin === 'stable') return st.chain.cash.symbol;
  return null;
}

function primaryLabel(trade: Trade, st: any) {
  const sym = st.token ? st.token.symbol : '';
  switch (st.stage) {
    case 'checking': return 'Checking the transaction…';
    case 'signing': return 'Confirm in your wallet';
    case 'submitting': return 'Sending…';
    case 'landing': return st.side === 'buy' ? `Buying ${sym} · landing…` : `Selling ${sym} · landing…`;
    case 'done': return st.result && st.result.ok ? 'Done' : 'Closed';
    default: break;
  }
  const p = st.side === 'buy' && st.quote ? payOf(trade, st) : null;
  if (st.side === 'buy' && st.unit === 'native') return `Buy ${st.amount.native || '0'} ${st.chain ? st.chain.native.symbol : ''} of ${sym}`;
  if (st.side === 'buy') return `Buy ${usd(Number(st.amount.usd))} of ${sym}${p ? ` with ${p}` : ''}`;
  const fairOut = st.quote && st.quote.fair ? Number(st.quote.fair.out_usd) : NaN;
  return `Sell ${st.amount.pct === 100 ? 'all' : `${st.amount.pct}%`}${isFinite(fairOut) && fairOut > 0 ? ` · ~${usd(fairOut)}` : ''}`;
}

export function TradeSheet({ trade, theme }: { trade: Trade; theme: Theme }) {
  const st = useFlow(trade);
  const insets = useSafeAreaInsets();
  const [typed, setTyped] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<string | null>(null);
  const [noWallet, setNoWallet] = useState(false);
  const open = st.stage !== 'closed' && !st.minimized;
  const busy = ['checking', 'signing', 'submitting', 'landing'].includes(st.stage);
  const t = st.token;

  // The quote refresh pauses when nothing was touched for a minute: the sheet on screen counts as there.
  useEffect(() => { if (open) trade.flow.setVisible(true); }, [open]);
  useEffect(() => { if (st.stage === 'done' && st.result) Haptics.notificationAsync(st.result.ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {}); }, [st.stage]);
  useEffect(() => { setTyped(null); }, [st.side, st.unit]);

  if (!open || !t) return null;
  const tap = (fn: () => void) => () => { Haptics.selectionAsync().catch(() => {}); trade.flow.touch(); fn(); };
  const ink = theme.ink;
  const leg = st.quote && st.quote.legs && st.quote.legs[0];
  const can = !!leg && (st.stage === 'quoted' || st.stage === 'quoting');
  const kind = st.chain && st.chain.vm === 'svm' ? 'solana' : 'evm';

  const connect = async () => {
    setConnecting(trade.mwaName);
    try {
      await trade.WALLET.connectSolana(trade.mwaName);
    } catch (e: any) {
      trade.flow.touch();
      if (isNoWallet(e)) setNoWallet(true);
      else if (e && e.code !== 'rejected') toast(trade, String(e.message || 'The wallet did not connect'));
    } finally { setConnecting(null); }
  };

  let body: React.ReactNode;
  if (st.stage === 'connect') {
    body = kind === 'solana' ? (
      <View style={st_.gap}>
        <Text style={[st_.lead, { color: ink }]}>Connect a Solana wallet to trade ${t.symbol}. {WALLET_WORDS.hint}</Text>
        <Primary theme={theme} label={connecting ? 'Open your wallet app…' : WALLET_WORDS.connect} disabled={!!connecting} onPress={connect} />
        {noWallet && <Text style={[st_.lead, { color: theme.mute }]}>No Solana wallet app on this phone yet. Get one, set it up, then tap Connect wallet again.</Text>}
        {noWallet && (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {WALLET_APPS.map(w => <Primary key={w.pkg} theme={theme} label={`Get ${w.name}`} onPress={() => getWalletApp(w.pkg)} />)}
          </View>
        )}
      </View>
    ) : (
      <Text style={[st_.lead, { color: ink }]}>${t.symbol} trades on {st.chain ? st.chain.name : 'an EVM network'}: EVM wallets on the phone come with WalletConnect in the next build. Solana tokens trade now.</Text>
    );
  } else if (st.terms && (st.stage === 'quoted' || st.stage === 'quoting')) {
    body = (
      <View style={st_.gap}>
        <Text style={[st_.lead, { color: ink, fontWeight: '700' }]}>{trade.TERMS.title}</Text>
        {trade.TERMS.points.map((p: string, i: number) => <Text key={i} style={[st_.point, { color: theme.mute }]}>·  {p}</Text>)}
        <Primary theme={theme} label={trade.TERMS.agree} onPress={tap(() => trade.flow.acceptTerms())} />
        <Ghost theme={theme} label={trade.TERMS.later} onPress={tap(() => trade.flow.declineTerms())} />
      </View>
    );
  } else {
    const nat = st.unit === 'native';
    const val = typed != null ? typed : st.amount.pct != null ? '' : nat ? st.amount.native : st.amount.usd;
    const presets: string[] = nat ? trade.flow.presets() : ['10', '50', '100'];
    const costs = st.quote ? trade.SETTINGS.costs(st.quote, null) : null;
    const outSym = st.side === 'buy' ? `$${t.symbol}` : (payOf(trade, st) || '');
    const coins = st.chain ? [['native', st.chain.native.symbol], ...(st.chain.cash && !st.chain.native_is_cash ? [['stable', st.chain.cash.symbol]] : [])] : [];
    const coinNow = st.pick ? st.pick.coin : st.coin;
    const doneTx = st.stage === 'done' && st.result && st.result.status ? txOf(trade, st) : null;
    body = (
      <View style={st_.gap}>
        {st.side === 'buy' ? (
          <View style={st_.amountRow}>
            <Text style={[st_.cur, { color: theme.mute, fontFamily: theme.mono }]}>{nat ? (st.chain ? st.chain.native.symbol : '') : '$'}</Text>
            <TextInput
              value={val || ''}
              onChangeText={(x) => {
                const clean = x.replace(',', '.').replace(/[^0-9.]/g, '');
                setTyped(clean);
                trade.flow.touch();
                if (clean && Number(clean) > 0) trade.flow.setAmount(nat ? { native: clean } : { usd: clean });
              }}
              keyboardType="decimal-pad"
              editable={!busy}
              placeholder="0"
              placeholderTextColor={theme.faint}
              style={[st_.amount, { color: ink, fontFamily: theme.mono }]}
            />
            {st.chain && !st.chain.native_is_cash && (
              <Pressable onPress={tap(() => trade.flow.setUnit(nat ? 'usd' : 'native'))} disabled={busy} hitSlop={8} style={[st_.unit, { borderColor: theme.hair }]}>
                <Text style={[st_.unitTxt, { color: theme.mute, fontFamily: theme.mono }]}>in {nat ? 'USD' : st.chain.native.symbol}</Text>
              </Pressable>
            )}
          </View>
        ) : (
          <Text style={[st_.amount, { color: ink, fontFamily: theme.mono }]}>{st.amount.pct}%<Text style={{ color: theme.mute, fontSize: 15 }}> of your ${t.symbol}</Text></Text>
        )}
        <View style={st_.chips}>
          {st.side === 'buy'
            ? presets.map(a => <Chip key={a} label={nat ? a : `$${a}`} active={val === a} theme={theme} onPress={() => { if (busy) return; setTyped(null); trade.flow.touch(); trade.flow.setAmount(nat ? { native: a } : { usd: a }); }} />)
            : [25, 50, 100].map(n => <Chip key={n} label={n === 100 ? 'all' : `${n}%`} active={st.amount.pct === n} theme={theme} onPress={() => { if (busy) return; trade.flow.touch(); trade.flow.setAmount({ pct: n }); }} />)}
        </View>
        {coins.length > 1 && (
          <View style={st_.chips}>
            <Text style={[st_.lbl, { color: theme.faint, fontFamily: theme.mono }]}>{st.side === 'buy' ? 'PAY WITH' : 'GET PAID IN'}</Text>
            {coins.map(([c, sym]) => <Chip key={c} label={sym} active={coinNow === c} theme={theme} onPress={() => { if (busy) return; trade.flow.touch(); trade.flow.setCoin(c); }} />)}
          </View>
        )}
        <View style={[st_.quote, { borderColor: theme.hair, backgroundColor: theme.dot }]}>
          <Rowx theme={theme} k="You get" v={leg ? `~${compact(units(leg.out_est.base, leg.out_est.decimals))} ${outSym}` : st.stage === 'quoting' ? 'quoting…' : '—'} />
          {leg && <Rowx theme={theme} k="At least" v={`${compact(units(leg.out_min.base, leg.out_min.decimals))} ${outSym}`} />}
          {leg && <Rowx theme={theme} k={costs ? 'Cost, all in' : 'Fees'} v={costs ? `${usd(costs.total)} · ${(costs.totalBps / 100).toFixed(1)}%` : usd(Number(st.quote.totals && st.quote.totals.fee_usd))} />}
          {leg && leg.impact_bps != null && leg.impact_bps > 100 && <Text style={[st_.warn, { color: ink }]}>◬ Price impact ~{(leg.impact_bps / 100).toFixed(1)}%. A smaller size fills better.</Text>}
          {st.paused && st.stage === 'quoted' && <Ghost theme={theme} label="Price paused · refresh" onPress={tap(() => {})} />}
        </View>
        {!!st.message && <Text style={[st_.msg, { color: ink }]}>{st.message}</Text>}
        {st.stage === 'done' && !!st.words && <Text style={[st_.msg, { color: ink }]}>{st.words}</Text>}
        {doneTx && <Ghost theme={theme} label="See it on the explorer" onPress={() => Linking.openURL(doneTx)} />}
        {st.stage === 'done'
          ? <Primary theme={theme} label="Close" onPress={tap(() => trade.flow.close())} />
          : <Primary theme={theme} label={primaryLabel(trade, st)} disabled={!can && !busy} busy={busy} onPress={tap(() => { if (can) { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); trade.flow.confirm(); } })} />}
        <Text style={[st_.fine, { color: theme.faint, fontFamily: theme.mono }]}>checked on this phone before your wallet is asked · beta</Text>
      </View>
    );
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={() => trade.flow.close()} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={st_.scrim} onPress={() => { if (!busy) trade.flow.close(); }} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={st_.dock}>
        <View style={[st_.sheet, { backgroundColor: theme.card, borderColor: theme.hair, paddingBottom: insets.bottom + 16 }]}>
          <View style={[st_.grip, { backgroundColor: theme.hair }]} />
          <View style={st_.head}>
            <View style={[st_.seg, { borderColor: theme.hair }]}>
              {(['buy', 'sell'] as const).map(side => (
                <Pressable key={side} disabled={busy || st.stage === 'connect'} onPress={tap(() => trade.flow.setSide(side))}
                  style={[st_.segBtn, st.side === side && { backgroundColor: theme.contrastBg }]}>
                  <Text style={[st_.segTxt, { color: st.side === side ? theme.contrastInk : theme.mute }]}>{side === 'buy' ? 'Buy' : 'Sell'}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={[st_.tok, { color: ink, fontFamily: theme.mono }]} numberOfLines={1}>${t.symbol} · {st.chain ? st.chain.name : ''}</Text>
            <Pressable hitSlop={12} disabled={busy && st.stage !== 'landing'} onPress={() => trade.flow.close()}>
              <Text style={[st_.x, { color: inkA(theme, busy ? 0.3 : 0.55) }]}>×</Text>
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 560 }}>{body}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function txOf(trade: Trade, st: any): string | null {
  const s = st.result && st.result.status;
  // The backend's status: { status, legs: [{ ref }] }, a leg's ref its transaction.
  const legs = s && Array.isArray(s.legs) ? s.legs : [];
  const ref = legs.length ? legs[legs.length - 1].ref : null;
  return ref && st.chain ? trade.txUrl(st.chain.key, String(ref)) : null;
}
function toast(trade: Trade, text: string) { trade.toast(text); }

function Primary({ theme, label, onPress, disabled, busy }: { theme: Theme; label: string; onPress: () => void; disabled?: boolean; busy?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} style={({ pressed }) => [st_.primary, { backgroundColor: theme.contrastBg, opacity: disabled ? 0.3 : busy ? 0.7 : pressed ? 0.85 : 1 }]}>
      <Text style={[st_.primaryTxt, { color: theme.contrastInk }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}
function Ghost({ theme, label, onPress }: { theme: Theme; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} style={({ pressed }) => [st_.ghost, { borderColor: theme.hair, opacity: pressed ? 0.7 : 1 }]}>
      <Text style={[st_.ghostTxt, { color: theme.ink }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}
function Rowx({ theme, k, v }: { theme: Theme; k: string; v: string }) {
  return (
    <View style={st_.row}>
      <Text style={[st_.rk, { color: theme.mute }]}>{k}</Text>
      <Text style={[st_.rv, { color: theme.ink, fontFamily: theme.mono }]} numberOfLines={1}>{v}</Text>
    </View>
  );
}

const st_ = StyleSheet.create({
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.35)' },
  dock: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderBottomWidth: 0, paddingHorizontal: 18, paddingTop: 8 },
  grip: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  seg: { flexDirection: 'row', borderWidth: 1, borderRadius: 18, padding: 2 },
  segBtn: { paddingHorizontal: 16, height: 32, borderRadius: 16, justifyContent: 'center' },
  segTxt: { fontSize: 14, fontWeight: '600', flexShrink: 0 },
  tok: { flex: 1, fontSize: 13 },
  x: { fontSize: 28, lineHeight: 30, paddingHorizontal: 4 },
  gap: { gap: 12, paddingBottom: 4 },
  lead: { fontSize: 15, lineHeight: 21 },
  point: { fontSize: 13, lineHeight: 19 },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cur: { fontSize: 22 },
  amount: { flex: 1, fontSize: 34, paddingVertical: 2 },
  unit: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 10, height: 28, justifyContent: 'center' },
  unitTxt: { fontSize: 11, letterSpacing: 0.6 },
  chips: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  lbl: { fontSize: 9.5, letterSpacing: 1.4, marginRight: 2 },
  quote: { borderWidth: 1, borderRadius: 16, padding: 12, gap: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  rk: { fontSize: 13 },
  rv: { fontSize: 13.5, flexShrink: 1 },
  warn: { fontSize: 12.5 },
  msg: { fontSize: 13.5, lineHeight: 19 },
  primary: { height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  primaryTxt: { fontSize: 15.5, fontWeight: '700' },
  ghost: { height: 42, borderRadius: 21, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  ghostTxt: { fontSize: 14 },
  fine: { fontSize: 9.5, letterSpacing: 0.8, textAlign: 'center', marginTop: 2 },
});
