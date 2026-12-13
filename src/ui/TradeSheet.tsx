/* The trade sheet: DiDo's trade state machine (flow.js, extracted unchanged)
 * drawn natively for the thumb, as DiDo's own sheet (dido/src/trade/sheet.js)
 * draws it on the page. Every decision is the flow's: what can be pressed,
 * what pays, what is quoted, when the transaction is checked and when the
 * wallet is asked. This view only shows its state and passes taps on.
 *
 * What it carries from DiDo's sheet:
 *   - both wallets at once, EVM and Solana, each one tap from connecting or
 *     disconnecting (the wallets line under the head);
 *   - "Pay with" / "Get paid in": everything the wallets hold that can pay,
 *     on this network and on the others (a cross-chain buy, a sale paid out
 *     on another network), DiDo's own pick, or a token address pasted in;
 *   - gas for later on a cross-chain buy, the trade's steps while it lands,
 *     the route said in full, slippage (auto or the person's own);
 *   - the offers that keep a refusal from being a dead end (the other coin,
 *     the largest amount that fits, signing in to receive).
 *
 * Ink on paper, like DiDo's sheet (THE SECOND RULE): no hue on the sheet.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import type { Trade } from '../trade';
import { useWallet } from '../trade/useTrade';
import { Chip } from './bits';
import { inkA, type Theme } from './theme';
import { WALLET_WORDS } from '../state/device';
import { WalletChooser } from './WalletChooser';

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
const short = (a: string) => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);
const BUSY = ['checking', 'signing', 'submitting', 'landing'];

/* flow.state is a fresh snapshot on every read: kept in state, replaced on each emit. */
function useFlow(trade: Trade) {
  const [st, setSt] = useState(() => trade.flow.state);
  useEffect(() => { setSt(trade.flow.state); return trade.flow.subscribe((x: any) => setSt(x)); }, [trade]);
  return st;
}

type Pay = { chain: any; from: string | null; coin: string; token: string | null; symbol: string };
/** The coin that pays (a buy) or is paid out (a sale), as on screen (sheet.js payOf). */
function payOf(trade: Trade, st: any): Pay | null {
  if (!st.chain) return null;
  const f = trade.flow;
  const pr = f.pair();
  const from = st.side === 'buy' ? f.fromChain() : null;
  const to = st.side === 'sell' ? f.toChain() : null;
  if (to) return { chain: to, from: to.key, coin: 'stable', token: null, symbol: to.cash.symbol };
  const net = from || st.chain;
  const coin = st.pick ? st.pick.coin : st.coin;
  if (!coin) return null;
  const tk = coin === 'token' ? f.payToken() : null;
  const here = !from && pr;
  const symbol = coin === 'native' ? net.native.symbol : coin === 'stable' ? net.cash.symbol : tk ? tk.symbol : here && pr.usable ? pr.symbol : 'token';
  return { chain: net, from: from ? from.key : null, coin, token: coin === 'token' ? (tk ? tk.address : here ? pr.address : null) : null, symbol };
}

/** the network whose coin a coin-typed buy is in (flow.unitChain; the token's own on an older flow) */
function unitChainOf(trade: Trade, st: any) {
  const f: any = trade.flow;
  return (typeof f.unitChain === 'function' ? f.unitChain() : null) || st.chain || null;
}

/** The button says the whole trade: what, how much, and with what (sheet.js primaryLabel). */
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
  if (st.side === 'buy' && st.amount.pct != null) return `Buy with ${st.amount.pct === 100 ? 'all' : `${st.amount.pct}%`} of ${(trade.flow.pair() || {}).symbol || 'the token'}`;
  const p = st.side === 'buy' && st.quote ? payOf(trade, st) : null;
  const nat = st.side === 'buy' && st.unit === 'native';
  const uc = nat ? unitChainOf(trade, st) : null;
  const away = p && p.from ? ` on ${p.chain.name}` : '';
  const withWhat = !p ? '' : nat && p.coin === 'native' ? (p.from ? ` from ${p.chain.name}` : '') : ` with ${p.symbol}${away}`;
  if (nat) return `Buy ${st.amount.native || '0'} ${uc ? uc.native.symbol : ''} of ${sym}${withWhat}`;
  if (st.side === 'buy') return `Buy ${usd(Number(st.amount.usd))} of ${sym}${withWhat}`;
  const fairOut = st.quote && st.quote.fair ? Number(st.quote.fair.out_usd) : NaN;
  const to = trade.flow.toChain();
  return `Sell ${st.amount.pct === 100 ? 'all' : `${st.amount.pct}%`}${isFinite(fairOut) && fairOut > 0 ? ` · ~${usd(fairOut)}` : ''}${to ? ` for ${to.cash.symbol} on ${to.name}` : ''}`;
}

/* ---- what can pay or be paid out (flow.sources): read when the sheet opens
   or the side changes, again after a minute or when the picker opens ---- */
type Src = { key: string | null; status: 'off' | 'reading' | 'ready'; items: any[] & { awayFailed?: boolean; unaskedHidden?: number }; at: number };
function useSources(trade: Trade, st: any, address: string | null) {
  const [src, setSrc] = useState<Src>({ key: null, status: 'off', items: [], at: 0 });
  const ref = useRef(src);
  ref.current = src;
  const put = (x: Src) => { ref.current = x; setSrc(x); };
  const load = useCallback((force: boolean) => {
    const s = trade.flow.state;
    if (!s.chain || !address) return;
    const key = `${s.chain.key}:${address}:${s.side}`;
    const cur = ref.current;
    if (!force && cur.key === key && (cur.status === 'reading' || Date.now() - cur.at < 60000)) return;
    put({ key, status: 'reading', items: cur.key === key ? cur.items : [], at: Date.now() });
    Promise.resolve(trade.flow.sources(s.side)).then((items: any) => {
      if (ref.current.key === key) put({ key, status: items ? 'ready' : 'off', items: items || [], at: Date.now() });
    }, () => { if (ref.current.key === key) put({ key, status: 'off', items: [], at: Date.now() }); });
  }, [trade, address]);
  const quiet = st.stage === 'closed' || st.stage === 'connect' || st.stage === 'done' || BUSY.includes(st.stage);
  useEffect(() => { if (!quiet) load(false); }, [quiet, st.side, st.chain && st.chain.key, address]);
  return { src, load };
}
const sameSrc = (it: any, p: Pay | null) => !!p && (it.from || null) === (p.from || null) && it.coin === p.coin && (it.coin !== 'token' || String(it.token).toLowerCase() === String(p.token || '').toLowerCase());
/** Why this coin cannot pay for the buy on screen, or null (sheet.js blocked). */
function blocked(trade: Trade, it: any, st: any): string | null {
  if (st.side !== 'buy') return null;
  if (it.soon) return 'pays on its own network for now';
  const n = st.unit === 'usd' && st.amount.pct == null ? Number(st.amount.usd) : NaN;
  const cap = Number((trade.config() || {}).max_hop_usd);
  if (it.coin === 'token' && n < trade.flow.PAIR_MIN_USD) return `from $${trade.flow.PAIR_MIN_USD}`;
  if (it.from && cap > 0 && n > cap) return `over the $${cap} cross-chain limit`;
  if (it.usd == null || !(n > 0)) return null;
  if (it.usd <= 0) return 'empty';
  if (it.usd < n) return `not enough for ${usd(n)}`;
  if (it.coin === 'native' && it.usd < n * 1.05) return 'keeps a little for network fees';
  return null;
}
const amountTxt = (it: any) => (it.amount != null && isFinite(it.amount) ? `${compact(it.amount)} ${it.symbol}` : '');

export function TradeSheet({ trade, theme }: { trade: Trade; theme: Theme }) {
  const st = useFlow(trade);
  useWallet(); // a wallet connecting or leaving redraws the wallets line
  const insets = useSafeAreaInsets();
  const [typed, setTyped] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [srcQ, setSrcQ] = useState('');
  const [pairMsg, setPairMsg] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  const [slipText, setSlipText] = useState<string | null>(null);
  const [adding, setAdding] = useState<'evm' | 'solana' | null>(null);
  const open = st.stage !== 'closed' && !st.minimized;
  const busy = BUSY.includes(st.stage);
  const t = st.token;
  const address: string | null = trade.WALLET.address || null;
  const { src, load } = useSources(trade, st, address);

  // The quote refresh pauses when nothing was touched for a minute: the sheet on screen counts as there.
  useEffect(() => {
    if (!open) return;
    trade.flow.setVisible(AppState.currentState === 'active');
    const sub = AppState.addEventListener('change', (x) => trade.flow.setVisible(x === 'active'));
    return () => sub.remove();
  }, [open]);
  useEffect(() => { if (st.stage === 'done' && st.result) Haptics.notificationAsync(st.result.ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {}); }, [st.stage]);
  useEffect(() => { setTyped(null); }, [st.side, st.unit]);
  useEffect(() => { if (!open) { setPicking(false); setAdding(null); setDetails(false); setPairMsg(null); setTyped(null); setSlipText(null); setSrcQ(''); } }, [open]);
  useEffect(() => { if (busy || st.stage === 'connect' || st.stage === 'done') setPicking(false); }, [busy, st.stage]);

  if (!open || !t) return null;
  const tap = (fn: () => void) => () => { Haptics.selectionAsync().catch(() => {}); trade.flow.touch(); fn(); };
  const ink = theme.ink;
  const kind = st.chain && st.chain.vm === 'svm' ? 'solana' : 'evm';
  const evmW = trade.WALLET.of('evm'), solW = trade.WALLET.of('solana');
  const cfg: any = trade.config() || {};
  const fail = (m: string) => { trade.flow.touch(); trade.toast(m); };

  let body: React.ReactNode;
  if (st.stage === 'connect') {
    const other = kind === 'evm' ? solW : evmW;
    body = (
      <View style={st_.gap}>
        <Text style={[st_.lead, { color: ink }]}>
          {kind === 'solana'
            ? `Connect a Solana wallet to trade $${t.symbol}. ${WALLET_WORDS.hint}`
            : `Connect an EVM wallet to trade $${t.symbol} on ${st.chain ? st.chain.name : 'its network'}.`}
        </Text>
        {other && <Text style={[st_.note, { color: theme.mute }]}>{kind === 'evm'
          ? (cfg.hop_from_solana ? 'Your Solana wallet can pay for it in SOL or USDC: the token arrives in the EVM wallet.' : 'The token arrives in your EVM wallet.')
          : (cfg.hop_into_solana ? 'Your EVM wallet can pay for it from its networks: the token arrives in the Solana wallet.' : 'The token arrives in your Solana wallet.')}</Text>}
        {kind === 'evm' && !trade.evmWallets().length
          ? <Text style={[st_.note, { color: theme.mute }]}>EVM wallets could not be reached right now. Open DiDo again in a moment.</Text>
          : <WalletChooser trade={trade} kind={kind} onConnected={() => trade.flow.touch()} onError={fail} />}
      </View>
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
  } else if (picking) {
    body = <Picker trade={trade} st={st} theme={theme} src={src} q={srcQ} setQ={(v) => { setSrcQ(v); setPairMsg(null); }} msg={pairMsg}
      onPick={(it) => {
        Haptics.selectionAsync().catch(() => {}); trade.flow.touch();
        const why = trade.flow.setSource(it ? { from: it.from, coin: it.coin, token: it.token } : null);
        if (why) { setPairMsg(String(why)); return; }
        setPicking(false); setSrcQ(''); setPairMsg(null);
      }}
      onPaste={(v) => {
        trade.flow.touch();
        const why = trade.flow.setPairToken(v);
        if (why) { setPairMsg(String(why)); return; }
        setPicking(false); setSrcQ(''); setPairMsg(null);
      }}
      onAddWallet={(k) => { setPicking(false); setAdding(k); }}
      evmOn={trade.evmWallets().length > 0} hasEvm={!!evmW} hasSol={!!solW} />;
  } else {
    const nat = st.unit === 'native';
    const uc = unitChainOf(trade, st);
    const pr = trade.flow.pair();
    const from = st.side === 'buy' ? trade.flow.fromChain() : null;
    const p = payOf(trade, st);
    const val = typed != null ? typed : st.amount.pct != null ? '' : nat ? st.amount.native : st.amount.usd;
    const presets: string[] = nat ? trade.flow.presets() : ['10', '50', '100'];
    const leg = st.quote && st.quote.legs && st.quote.legs[0];
    const can = !!leg && (st.stage === 'quoted' || st.stage === 'quoting');
    const costs = st.quote ? trade.SETTINGS.costs(st.quote, null) : null;
    const rt = leg && st.side === 'buy' ? trade.SETTINGS.roundTrip(st.quote, st.quote.totals ? st.quote.totals.fee_bps : 0) : null;
    const pairTag = st.coin === 'token' && pr ? ` ${pr.address.slice(0, 6)}…${pr.address.slice(-4)}` : '';
    const outSym = st.side === 'buy' ? `$${t.symbol}` : (p ? p.symbol : '') + pairTag;
    const inUsdQ = st.quote && st.quote.fair ? Number(st.quote.fair.in_usd) : NaN;
    const doneTx = st.stage === 'done' && st.result && st.result.status ? txOf(trade, st) : null;
    const max = st.stage === 'error' && st.side === 'buy' && st.unit === 'usd' && st.amount.pct == null && trade.flow.isAuto('buy') && /^Not enough/.test(st.message || '')
      ? src.items.filter((x: any) => !x.soon && x.coin !== 'token' && x.usd > 0).map((x: any) => ({ x, v: Math.floor(x.coin === 'native' ? x.usd / 1.05 : x.usd) })).sort((a: any, b: any) => b.v - a.v)[0] : null;
    body = (
      <View style={st_.gap}>
        {st.side === 'buy' ? (
          <View style={st_.amountRow}>
            <Text style={[st_.cur, { color: theme.mute, fontFamily: theme.mono }]}>{nat ? (uc ? uc.native.symbol : '') : '$'}</Text>
            <TextInput
              value={val || ''}
              onChangeText={(x) => {
                const clean = x.replace(',', '.').replace(/[^0-9.]/g, '');
                setTyped(clean);
                trade.flow.touch();
                trade.flow.setAmount(nat ? { native: clean } : { usd: clean }); // an emptied field drops the quote, as on the page
              }}
              keyboardType="decimal-pad"
              editable={!busy}
              placeholder={st.amount.pct != null ? `${st.amount.pct}%` : '0'}
              placeholderTextColor={theme.faint}
              style={[st_.amount, { color: ink, fontFamily: theme.mono }]}
            />
            {uc && !uc.native_is_cash && (
              <Pressable onPress={tap(() => trade.flow.setUnit(nat ? 'usd' : 'native'))} disabled={busy} hitSlop={8} style={[st_.unit, { borderColor: theme.hair }]}>
                <Text numberOfLines={1} style={[st_.unitTxt, { color: theme.mute, fontFamily: theme.mono }]}>in {nat ? 'USD' : uc.native.symbol}</Text>
              </Pressable>
            )}
          </View>
        ) : (
          <Text style={[st_.amount, { color: ink, fontFamily: theme.mono }]}>{st.amount.pct}%<Text style={{ color: theme.mute, fontSize: 15 }}> of your ${t.symbol}</Text></Text>
        )}
        {nat && inUsdQ > 0 && <Text style={[st_.note, { color: theme.mute, fontFamily: theme.mono }]}>≈ {usd(inUsdQ)}</Text>}
        <View style={st_.chips}>
          {st.side === 'buy'
            ? presets.map(a => <Chip key={a} label={nat ? a : `$${a}`} active={val === a} theme={theme} onPress={() => { if (busy) return; setTyped(null); trade.flow.touch(); trade.flow.setAmount(nat ? { native: a } : { usd: a }); }} />)
            : [25, 50, 100].map(n => <Chip key={n} label={n === 100 ? 'all' : `${n}%`} active={st.amount.pct === n} theme={theme} onPress={() => { if (busy) return; trade.flow.touch(); trade.flow.setAmount({ pct: n }); }} />)}
        </View>
        {/* paying with a token on this network: a share of it instead of dollars */}
        {st.side === 'buy' && st.coin === 'token' && pr && pr.usable && !from && (
          <View style={st_.chips}>
            <Text style={[st_.lbl, { color: theme.faint, fontFamily: theme.mono }]}>OR PAY</Text>
            {[25, 50, 100].map(n => <Chip key={n} label={n === 100 ? `all ${pr.symbol}` : `${n}%`} active={st.amount.pct === n} theme={theme} onPress={() => { if (busy) return; setTyped(null); trade.flow.touch(); trade.flow.setAmount({ pct: n }); }} />)}
          </View>
        )}

        <SourceRow trade={trade} st={st} theme={theme} p={p} src={src} busy={busy} onOpen={() => { Haptics.selectionAsync().catch(() => {}); trade.flow.touch(); setPicking(true); setSrcQ(''); setPairMsg(null); load(true); }} />

        {st.side === 'buy' && !!st.gasNeed && !!st.chain && <Gas trade={trade} st={st} theme={theme} busy={busy} />}

        <View style={[st_.quote, { borderColor: theme.hair, backgroundColor: theme.dot }]}>
          {leg && st.side === 'buy' && p && p.coin === 'token' && (
            <Rowx theme={theme} k="You pay" v={`${compact(units(leg.in.base, leg.in.decimals))} ${p.symbol}${inUsdQ > 0 ? ` · ~${usd(inUsdQ)}` : ''}`} />
          )}
          <Rowx theme={theme} k="You get" v={leg ? `~${compact(units(leg.out_est.base, leg.out_est.decimals))} ${outSym}` : st.stage === 'quoting' ? 'quoting…' : '—'} />
          {leg && leg.gas_topup && /^[0-9]{1,78}$/.test(String(leg.gas_topup.base)) && (
            <Rowx theme={theme} k="Plus, for gas" v={`${compact(units(leg.gas_topup.base, leg.gas_topup.decimals))} ${String(leg.gas_topup.symbol || (st.chain ? st.chain.native.symbol : '')).slice(0, 12)}`} />
          )}
          {leg && <Rowx theme={theme} k={costs ? 'Cost, all in' : 'Fees'} v={costs ? `${usd(costs.total)} · ${(costs.totalBps / 100).toFixed(1)}%` : usd(Number(st.quote.totals && st.quote.totals.fee_usd))} />}
          {rt && rt.flag && <Text style={[st_.warn, { color: ink }]}>◬ Selling right back returns {trade.SETTINGS.backTxt(rt)}</Text>}
          {leg && leg.impact_bps != null && leg.impact_bps > 100 && <Text style={[st_.warn, { color: ink }]}>◬ Price impact ~{(leg.impact_bps / 100).toFixed(1)}%. A smaller size fills better.</Text>}
          {st.paused && st.stage === 'quoted' && <Ghost theme={theme} label="Price paused · refresh" onPress={tap(() => {})} />}
        </View>

        <Steps trade={trade} st={st} theme={theme} />
        {!!st.message && <Text style={[st_.msg, { color: ink }]}>{st.message}</Text>}
        {st.stage === 'done' && !st.message && !!st.words && <Text style={[st_.msg, { color: ink }]}>{st.words}</Text>}
        {!!st.signin && st.stage === 'error' && (
          <Ghost theme={theme} label={`Sign in with your ${st.signin === 'solana' ? 'Solana' : st.signin === 'evm' ? 'EVM' : kind === 'evm' ? 'EVM' : 'Solana'} wallet`} onPress={tap(() => trade.flow.signInToReceive())} />
        )}
        {st.offer && st.stage === 'error'
          ? <Ghost theme={theme} label={`${st.side === 'buy' ? 'Pay' : 'Get paid'} with ${st.offer === 'native' ? st.chain.native.symbol : st.chain.cash.symbol} instead`} onPress={tap(() => trade.flow.useOffer())} />
          : max && max.v >= 1 && max.v < Number(st.amount.usd)
            ? <Ghost theme={theme} label={`Buy $${max.v} with ${max.x.symbol} on ${max.x.chain.name}`} onPress={tap(() => { setTyped(null); trade.flow.setAmount({ usd: String(max.v) }); })} />
            : null}
        {doneTx && <Ghost theme={theme} label="See it on the explorer" onPress={() => Linking.openURL(doneTx)} />}

        {st.stage !== 'done' && !busy && (
          <Details trade={trade} st={st} theme={theme} open={details} setOpen={(v) => { setSlipText(null); setDetails(v); }}
            slipText={slipText} setSlipText={setSlipText} leg={leg} outSym={outSym} p={p} from={from} />
        )}

        {st.stage === 'done'
          ? <Primary theme={theme} label="Close" onPress={tap(() => trade.flow.close())} />
          : <Primary theme={theme} label={primaryLabel(trade, st)} disabled={!can && !busy} busy={busy} onPress={tap(() => { if (can) { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); trade.flow.confirm(); } })} />}
        <Text style={[st_.fine, { color: theme.faint, fontFamily: theme.mono }]}>{from ? `refunded on ${String(from.name).toLowerCase()} if the fill fails · checked here first` : 'checked on this phone before your wallet is asked'}</Text>
      </View>
    );
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={() => { if (picking) { setPicking(false); return; } if (adding) { setAdding(null); return; } trade.flow.close(); }} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={st_.scrim} onPress={() => { if (!busy) trade.flow.close(); }} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={st_.dock}>
        <View style={[st_.sheet, { backgroundColor: theme.card, borderColor: theme.hair, paddingBottom: insets.bottom + 16 }]}>
          <View style={[st_.grip, { backgroundColor: theme.hair }]} />
          {picking ? (
            <View style={st_.head}>
              <Pressable hitSlop={12} onPress={() => { setPicking(false); setPairMsg(null); }} accessibilityLabel="Back to the trade">
                <Text style={[st_.x, { color: inkA(theme, 0.55) }]}>←</Text>
              </Pressable>
              <Text style={[st_.pickTitle, { color: ink }]}>{st.side === 'buy' ? 'Pay with' : 'Get paid in'}</Text>
            </View>
          ) : (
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
              <Pressable hitSlop={12} disabled={busy && st.stage !== 'landing'} onPress={() => trade.flow.close()} accessibilityRole="button" accessibilityLabel="Close the trade">
                <Text style={[st_.x, { color: inkA(theme, busy ? 0.3 : 0.55) }]}>×</Text>
              </Pressable>
            </View>
          )}
          {!picking && (evmW || solW) && (
            <WalletsLine theme={theme} evm={evmW ? evmW.address : null} sol={solW ? solW.address : null} busy={busy} adding={adding}
              canEvm={trade.evmWallets().length > 0} onAdd={(k) => setAdding(adding === k ? null : k)}
              onDrop={(k) => { setAdding(null); trade.disconnect(k); trade.flow.touch(); }} />
          )}
          <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 600 }}>
            {!picking && adding && (
              <View style={[st_.addBox, { borderColor: theme.hair }]}>
                <Text style={[st_.lbl, { color: theme.faint, fontFamily: theme.mono }]}>{adding === 'evm' ? 'CONNECT AN EVM WALLET' : 'CONNECT A SOLANA WALLET'}</Text>
                <WalletChooser trade={trade} kind={adding} onConnected={() => { setAdding(null); trade.flow.touch(); load(true); }} onError={fail} />
              </View>
            )}
            {body}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/* ---- the wallets line: what is connected, each kind one tap from adding or letting go ---- */
function WalletsLine({ theme, evm, sol, busy, adding, canEvm, onAdd, onDrop }: {
  theme: Theme; evm: string | null; sol: string | null; busy: boolean; adding: 'evm' | 'solana' | null; canEvm: boolean;
  onAdd: (k: 'evm' | 'solana') => void; onDrop: (k: 'evm' | 'solana') => void;
}) {
  const [ask, setAsk] = useState<'evm' | 'solana' | null>(null);
  const chip = (k: 'evm' | 'solana', addr: string) => (
    <View key={k} style={[st_.wChip, { borderColor: ask === k ? theme.ink : theme.hair }]}>
      <Pressable disabled={busy} hitSlop={6} onPress={() => { Haptics.selectionAsync().catch(() => {}); setAsk(ask === k ? null : k); }}
        style={st_.wChipIn} accessibilityLabel={`${k === 'evm' ? 'EVM' : 'Solana'} wallet ${addr}`}>
        <View style={[st_.wDot, { backgroundColor: theme.ink }]} />
        <Text numberOfLines={1} style={[st_.wChipTxt, { color: theme.ink, fontFamily: theme.mono }]}>{k === 'evm' ? 'EVM' : 'SOL'} {short(addr)}</Text>
      </Pressable>
      {ask === k && (
        <Pressable hitSlop={8} onPress={() => { Haptics.selectionAsync().catch(() => {}); setAsk(null); onDrop(k); }} accessibilityLabel={`Disconnect the ${k === 'evm' ? 'EVM' : 'Solana'} wallet`}>
          <Text numberOfLines={1} style={[st_.wDrop, { color: theme.mute, fontFamily: theme.mono }]}>DISCONNECT</Text>
        </Pressable>
      )}
    </View>
  );
  const add = (k: 'evm' | 'solana') => (
    <Pressable key={`add-${k}`} disabled={busy} onPress={() => { Haptics.selectionAsync().catch(() => {}); onAdd(k); }}
      style={({ pressed }) => [st_.wChip, st_.wAdd, { borderColor: adding === k ? theme.ink : theme.hair, opacity: pressed ? 0.7 : 1 }]} accessibilityLabel={`Connect ${k === 'evm' ? 'an EVM' : 'a Solana'} wallet`}>
      <Text numberOfLines={1} style={[st_.wChipTxt, { color: theme.mute, fontFamily: theme.mono }]}>+ {k === 'evm' ? 'EVM' : 'SOL'}</Text>
    </Pressable>
  );
  return (
    <View style={st_.wLine}>
      {evm ? chip('evm', evm) : canEvm ? add('evm') : null}
      {sol ? chip('solana', sol) : add('solana')}
    </View>
  );
}

/* ---- "Pay with" / "Get paid in": the one row that says what pays, and why ---- */
function SourceRow({ trade, st, theme, p, src, busy, onOpen }: { trade: Trade; st: any; theme: Theme; p: Pay | null; src: Src; busy: boolean; onOpen: () => void }) {
  const buy = st.side === 'buy';
  const auto = trade.flow.isAuto(st.side);
  const it = p ? src.items.find((x: any) => sameSrc(x, p)) : null;
  const tok = st.token ? st.token.symbol : '';
  let why = '';
  if (!p) why = buy ? 'finding the best way to pay…' : '';
  else if (!buy && p.from) why = `Sold on ${st.chain.name}, paid out on ${p.chain.name} · one transaction`;
  else if (p.from && p.coin === 'token') why = `Swapped on ${p.chain.name} into one deposit · arrives on ${st.chain.name}`;
  else if (p.from) why = `One deposit on ${p.chain.name} · arrives on ${st.chain.name}`;
  else if (p.coin === 'token') why = buy ? `Swapped for $${tok} in one transaction` : `$${tok} swapped for it in one transaction`;
  else why = buy ? (auto ? `On ${st.chain.name} already · no bridge` : `On ${st.chain.name}`) : `Paid out on ${st.chain.name}`;
  const lost = !buy && p && !p.from ? trade.flow.payoutLost() : null;
  if (lost) why = `${lost} · paid out on ${st.chain.name}`;
  return (
    <View style={{ gap: 6 }}>
      <View style={st_.srcHead}>
        <Text style={[st_.lbl, { color: theme.faint, fontFamily: theme.mono }]}>{buy ? 'PAY WITH' : 'GET PAID IN'}</Text>
        {auto
          ? <Text style={[st_.lbl, { color: theme.faint, fontFamily: theme.mono }]}>{buy ? 'PICKED FOR YOU' : 'BY DEFAULT'}</Text>
          : (
            <Pressable disabled={busy} hitSlop={8} onPress={() => { Haptics.selectionAsync().catch(() => {}); trade.flow.touch(); trade.flow.setSource(null); }}>
              <Text style={[st_.lbl, { color: theme.mute, fontFamily: theme.mono }]}>YOUR CHOICE · <Text style={{ color: theme.ink, textDecorationLine: 'underline' }}>{buy ? 'LET DIDO PICK' : 'DEFAULT'}</Text></Text>
            </Pressable>
          )}
      </View>
      <Pressable disabled={busy} onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${buy ? 'Pay with' : 'Get paid in'} ${p ? p.symbol : ''}: change`}
        style={({ pressed }) => [st_.src, { borderColor: theme.hair, backgroundColor: theme.dot, opacity: busy ? 0.5 : pressed ? 0.75 : 1 }]}>
        <Mark theme={theme} symbol={p ? p.symbol : '…'} chain={p ? p.chain : null} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={[st_.srcT, { color: theme.ink }]}>{p ? p.symbol : '…'}{p ? <Text style={[st_.srcOn, { color: theme.mute }]}> on {p.chain.name}</Text> : null}</Text>
          <Text numberOfLines={2} style={[st_.srcS, { color: theme.mute }]}>{why}</Text>
        </View>
        {it && it.usd != null && (
          <View style={st_.srcR}>
            <Text style={[st_.srcV, { color: theme.ink, fontFamily: theme.mono }]}>{usd(it.usd)}</Text>
            {!!amountTxt(it) && <Text numberOfLines={1} style={[st_.srcA, { color: theme.faint, fontFamily: theme.mono }]}>{amountTxt(it)}</Text>}
          </View>
        )}
        <Text style={[st_.chev, { color: theme.faint }]}>▾</Text>
      </Pressable>
      {p && p.coin === 'token' && p.token && trade.flow.sentUnasked(p.chain.key, p.token) && (
        <Text style={[st_.warn, { color: theme.ink }]}>◬ You never bought {p.symbol}: it was sent to this wallet unasked. Scam tokens arrive this way. Use it only if you know where it came from.</Text>
      )}
    </View>
  );
}

/* A coin's mark: its sign or first letter on a disc, its network's short name beside it. Monochrome. */
const NET_TAG: Record<string, string> = { robinhood: 'RH', base: 'B', ethereum: 'E', arbitrum: 'A', mantle: 'M', arc: 'AR', solana: 'S' };
const GLYPH: Record<string, string> = { ETH: 'Ξ', WETH: 'Ξ', USDC: '$', USDG: '$', USDT: '$', DAI: '$', SOL: '◎', WSOL: '◎' };
function Mark({ theme, symbol, chain }: { theme: Theme; symbol: string; chain: any }) {
  const sym = String(symbol || '?').replace(/^\$/, '');
  const g = GLYPH[sym.toUpperCase()] || sym.slice(0, 1).toUpperCase();
  const n = chain ? (NET_TAG[chain.key] || String(chain.key || '').slice(0, 2).toUpperCase()) : '';
  return (
    <View style={[st_.mark, { borderColor: theme.hair, backgroundColor: theme.pane }]}>
      <Text style={[st_.markG, { color: theme.ink }]}>{g}</Text>
      {!!n && <View style={[st_.markN, { backgroundColor: theme.contrastBg }]}><Text style={[st_.markNTxt, { color: theme.contrastInk, fontFamily: theme.mono }]}>{n}</Text></View>}
    </View>
  );
}

/* ---- the picker: everything the wallets hold that can pay (or be paid out), by value ---- */
function Picker({ trade, st, theme, src, q, setQ, msg, onPick, onPaste, onAddWallet, evmOn, hasEvm, hasSol }: {
  trade: Trade; st: any; theme: Theme; src: Src; q: string; setQ: (v: string) => void; msg: string | null;
  onPick: (it: any | null) => void; onPaste: (v: string) => void; onAddWallet: (k: 'evm' | 'solana') => void;
  evmOn: boolean; hasEvm: boolean; hasSol: boolean;
}) {
  const buy = st.side === 'buy';
  const items = src.items;
  const evm = st.chain && st.chain.vm === 'evm';
  const auto = trade.flow.isAuto(st.side);
  const p = payOf(trade, st);
  const qq = q.trim().toLowerCase();
  const fits = (x: any) => !qq || String(x.symbol).toLowerCase().includes(qq) || String(x.chain.name || '').toLowerCase().includes(qq);
  const here = items.filter((x: any) => !x.from && fits(x));
  const away = items.filter((x: any) => x.from && fits(x)).sort((a: any, b: any) => (b.usd || 0) - (a.usd || 0));
  const total = buy ? items.reduce((s: number, x: any) => s + (x.usd > 0 ? x.usd : 0), 0) : 0;
  const nets = buy ? new Set(items.filter((x: any) => x.usd > 0).map((x: any) => x.from || st.chain.key)).size : 0;
  const cfg: any = trade.config() || {};
  const addr = /^0x[0-9a-fA-F]{40}$/.test(q.trim());
  const row = (x: any) => {
    const why = blocked(trade, x, st);
    const on = !auto && sameSrc(x, p);
    const route = why || (!buy && x.from ? 'paid out there' : x.from && x.coin === 'token' ? 'swapped there, one deposit' : x.from ? 'one deposit there' : x.coin === 'token' ? 'one transaction' : 'no bridge');
    const note = x.unchecked && !why ? `${route} · not checked` : route;
    return (
      <Pressable key={x.id} disabled={!!why} onPress={() => onPick(x)} accessibilityState={{ selected: on, disabled: !!why }}
        style={({ pressed }) => [st_.opt, { borderColor: on ? theme.ink : theme.hair, opacity: why ? 0.4 : pressed ? 0.75 : 1 }]}>
        <Mark theme={theme} symbol={x.symbol} chain={x.chain} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={[st_.srcT, { color: theme.ink }]}>{x.symbol}</Text>
          <Text numberOfLines={1} style={[st_.srcS, { color: theme.mute }]}>{x.chain.name} · {note}</Text>
        </View>
        <View style={st_.srcR}>
          <Text style={[st_.srcV, { color: theme.ink, fontFamily: theme.mono }]}>{x.usd != null ? usd(x.usd) : '—'}</Text>
          {!!amountTxt(x) && <Text numberOfLines={1} style={[st_.srcA, { color: theme.faint, fontFamily: theme.mono }]}>{amountTxt(x)}</Text>}
        </View>
      </Pressable>
    );
  };
  /* the other kind of wallet opens more ways to pay (cross-chain): offered, never assumed */
  const more = buy && st.chain
    ? (st.chain.vm === 'evm' && !hasSol && cfg.hop_from_solana ? { k: 'solana' as const, txt: 'Pay from Solana: connect a Solana wallet' }
      : st.chain.vm === 'svm' && !hasEvm && evmOn && cfg.hop_into_solana ? { k: 'evm' as const, txt: 'Pay from Ethereum, Base…: connect an EVM wallet' } : null)
    : null;
  return (
    <View style={st_.gap}>
      {buy && total > 0 && (
        <View style={st_.spend}>
          <Text style={[st_.lbl, { color: theme.faint, fontFamily: theme.mono }]}>SPENDABLE</Text>
          <Text style={[st_.spendV, { color: theme.ink, fontFamily: theme.mono }]}>{usd(total)}</Text>
          <Text style={[st_.note, { color: theme.mute }]}>across {nets} network{nets === 1 ? '' : 's'}</Text>
        </View>
      )}
      <TextInput value={q} onChangeText={setQ} autoCapitalize="none" autoCorrect={false} placeholder={evm ? 'Search, or paste a token address' : 'Search'}
        placeholderTextColor={theme.faint} returnKeyType="go" onSubmitEditing={() => { if (evm && /^0x/i.test(q.trim())) onPaste(q.trim()); }}
        style={[st_.q, { borderColor: theme.hair, color: theme.ink, fontFamily: theme.mono, backgroundColor: theme.dot }]} />
      {evm && addr && <Ghost theme={theme} label={buy ? 'Pay with this token' : 'Get paid in this token'} onPress={() => onPaste(q.trim())} />}
      {!!msg && <Text style={[st_.note, { color: theme.ink }]}>{msg}</Text>}
      {!qq && (
        <Pressable onPress={() => onPick(null)} style={({ pressed }) => [st_.opt, { borderColor: auto ? theme.ink : theme.hair, opacity: pressed ? 0.75 : 1 }]}>
          <View style={[st_.mark, { borderColor: theme.hair, backgroundColor: theme.pane }]}><Text style={[st_.markG, { color: theme.ink }]}>✓</Text></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={[st_.srcT, { color: theme.ink }]}>{buy ? 'Let DiDo pick' : 'The network\'s own coin'}</Text>
            <Text numberOfLines={2} style={[st_.srcS, { color: theme.mute }]}>{buy ? 'the cheapest coin that covers it, said on the sheet' : `${st.chain.native.symbol} on ${st.chain.name}, the default`}</Text>
          </View>
        </Pressable>
      )}
      {here.length > 0 && <Text style={[st_.lbl, st_.group, { color: theme.faint, fontFamily: theme.mono }]}>ON {String(st.chain.name).toUpperCase()}</Text>}
      {here.map(row)}
      {away.length > 0 && <Text style={[st_.lbl, st_.group, { color: theme.faint, fontFamily: theme.mono }]}>{buy ? 'ON YOUR OTHER NETWORKS' : 'PAID OUT ON ANOTHER NETWORK'}</Text>}
      {away.map(row)}
      {buy && items.awayFailed && <Text style={[st_.note, { color: theme.mute }]}>Your other networks could not be read right now. Open this again in a moment.</Text>}
      {!!items.unaskedHidden && <Text style={[st_.note, { color: theme.mute }]}>{items.unaskedHidden} token{items.unaskedHidden === 1 ? '' : 's'} sent to this wallet unasked {items.unaskedHidden === 1 ? 'is' : 'are'} not listed.</Text>}
      {src.status === 'reading' && !items.length && <Text style={[st_.note, { color: theme.mute }]}>Reading your wallet…</Text>}
      {src.status === 'off' && !items.length && <Text style={[st_.note, { color: theme.mute }]}>Your wallet could not be read right now. DiDo still picks the way to pay.</Text>}
      {!!qq && !addr && !here.length && !away.length && <Text style={[st_.note, { color: theme.mute }]}>Nothing you hold matches "{q}".{evm ? ` Paste a token address to ${buy ? 'pay with' : 'be paid in'} any other.` : ''}</Text>}
      {more && <Ghost theme={theme} label={more.txt} onPress={() => onAddWallet(more.k)} />}
      <Text style={[st_.fine, { color: theme.faint, fontFamily: theme.mono }]}>{buy && evm ? `a token pays from $${trade.flow.PAIR_MIN_USD} · checked here first` : 'checked on this phone before your wallet is asked'}</Text>
    </View>
  );
}

/* ---- gas for later: a cross-chain buy into a network the wallet holds no gas on ---- */
function Gas({ trade, st, theme, busy }: { trade: Trade; st: any; theme: Theme; busy: boolean }) {
  const n = st.chain.native.symbol, net = st.chain.name, sym = st.token ? st.token.symbol : '';
  const lg = st.quote && st.quote.legs && st.quote.legs[0] && st.quote.legs[0].gas_topup;
  const amt = lg && Number(lg.usd) > 0 ? Number(lg.usd) : Number(st.gasUsd);
  const money = amt > 0 ? `$${amt.toFixed(2)} of ${n}` : `some ${n}`;
  const live = lg ? lg.live !== false : st.gasLive !== false;
  const sized = live ? 'sized from today\'s gas price' : 'a standard amount: today\'s gas price could not be read';
  const unk = st.gasNeed === 'unknown';
  let words: string;
  if (st.gasNeed === 'small') words = `You hold too little ${n} on ${net} to sell this token. Gas for later (${money}) needs a buy of at least $${Math.ceil((amt > 0 ? amt : 1) * 4)}.`;
  else if (st.gasOn) words = `${unk ? `Could not read your ${n} on ${net}. ` : ''}${money} on ${net} arrives with your $${sym}, so you can sell it there (${sized}).`;
  else words = unk ? `Could not read your ${n} on ${net}: you need some there to sell this token.` : `You hold too little ${n} on ${net} to sell this token: you will need some.`;
  return (
    <View style={[st_.gas, { borderColor: theme.hair }]}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={[st_.srcT, { color: theme.ink }]}>Gas for later</Text>
        <Text style={[st_.srcS, { color: theme.mute }]}>{words}</Text>
      </View>
      {st.gasNeed !== 'small' && (
        <Switch value={!!st.gasOn} disabled={busy} accessibilityLabel="Gas for later"
          onValueChange={(v) => { Haptics.selectionAsync().catch(() => {}); trade.flow.touch(); trade.flow.setGas(v); }}
          trackColor={{ false: theme.hair, true: theme.ink }} thumbColor={st.gasOn ? theme.bg : theme.mute} />
      )}
    </View>
  );
}

/* ---- the steps of a trade on its way: what is done, what is happening ---- */
function Steps({ trade, st, theme }: { trade: Trade; st: any; theme: Theme }) {
  const ok = st.stage === 'done' && st.result && st.result.ok;
  if (!BUSY.includes(st.stage) && !ok) return null;
  const from = st.side === 'buy' ? trade.flow.fromChain() : null;
  const to = st.side === 'sell' ? trade.flow.toChain() : null;
  const name = st.chain ? st.chain.name : '';
  const list = from
    ? ['Confirm in your wallet', `Deposit on ${from.name}`, `Filling on ${name}`, 'In your wallet']
    : to ? ['Confirm in your wallet', `Selling on ${name}`, `Paying out on ${to.name}`, 'In your wallet']
      : ['Confirm in your wallet', `${st.side === 'buy' ? 'Swapping' : 'Selling'} on ${name}`, 'In your wallet'];
  const now = ok ? list.length : st.stage === 'submitting' ? 1 : st.stage === 'landing' ? list.length - 2 : 0;
  return (
    <View style={{ gap: 6 }}>
      {list.map((x, i) => (
        <View key={x} style={st_.step}>
          <View style={[st_.stepDot, { borderColor: i <= now ? theme.ink : theme.hair, backgroundColor: i < now ? theme.ink : 'transparent' }]}>
            <Text style={[st_.stepNum, { color: i < now ? theme.bg : i === now ? theme.ink : theme.faint }]}>{i < now ? '✓' : i + 1}</Text>
          </View>
          <Text style={[st_.stepTxt, { color: i <= now ? theme.ink : theme.faint, fontWeight: i === now ? '600' : '400' }]}>{x}</Text>
        </View>
      ))}
      {from && !ok && <Text style={[st_.note, { color: theme.mute }]}>If the fill does not happen, your deposit comes back on {from.name} on its own.</Text>}
      {to && !ok && <Text style={[st_.note, { color: theme.mute }]}>If the payout does not happen, the proceeds come back on {name} in {st.chain.vm === 'svm' ? 'a dollar stable (USDC or USDG)' : st.chain.cash.symbol}.</Text>}
    </View>
  );
}

/* ---- Details: the route said in full, the minimum, slippage (auto or the person's own) ---- */
function Details({ trade, st, theme, open, setOpen, slipText, setSlipText, leg, outSym, p, from }: {
  trade: Trade; st: any; theme: Theme; open: boolean; setOpen: (v: boolean) => void; slipText: string | null; setSlipText: (v: string | null) => void;
  leg: any; outSym: string; p: Pay | null; from: any;
}) {
  const S = trade.SETTINGS;
  const mine = S.applies(st.slippage, st.chain);
  const warns: string[] = S.warnings(mine, st.chain, st.quote) || [];
  const autoNow = st.quote && st.quote.slippage && st.quote.slippage.mode === 'auto' && Number.isInteger(st.quote.slippage.bps) ? ` ${S.pct(st.quote.slippage.bps)}` : '';
  const takes = S.takes(st.chain);
  const t = st.token || {};
  const notes: string[] = [];
  if (leg && from && leg.kind === 'hop') {
    const where = from.vm !== st.chain.vm ? `in your ${st.chain.vm === 'svm' ? 'Solana' : 'EVM'} wallet` : 'at the same address';
    const back = from.vm === 'svm' ? 'a dollar stable (USDC or USDG)' : from.native.symbol;
    notes.push(p && p.coin === 'token'
      ? `Your ${p.symbol} is swapped on ${from.name} into one deposit; the $${t.symbol} arrives on ${st.chain.name} ${where}. If the fill fails, you get ${back} back on ${from.name}, not the ${p.symbol}.`
      : `One deposit on ${from.name}; the $${t.symbol} arrives on ${st.chain.name} ${where}, or the deposit is refunded on ${from.name}.`);
  }
  const to = trade.flow.toChain();
  if (leg && st.side === 'sell' && leg.kind === 'hop' && to) {
    // Across Solana and EVM the payout goes to the other kind of wallet connected beside, named (sheet.js).
    const across = to.vm !== st.chain.vm;
    const paid = across ? `to your ${to.vm === 'svm' ? 'Solana' : 'EVM'} wallet${st.quote && st.quote.recipient ? ` ${short(String(st.quote.recipient))}` : ''}` : 'to the same address';
    const back = st.chain.vm === 'svm' ? 'a dollar stable (USDC or USDG)' : st.chain.cash.symbol;
    notes.push(`Your $${t.symbol} is sold on ${st.chain.name}; the ${to.cash.symbol} is paid out on ${to.name} ${paid}. If the payout fails, you get ${back} back on ${st.chain.name}, not the $${t.symbol}.`);
  }
  const rt = leg && st.side === 'buy' && st.quote ? S.roundTrip(st.quote, st.quote.totals ? st.quote.totals.fee_bps : 0) : null;
  if (rt && rt.flag) notes.push('Selling right back returns less than you pay: this token keeps a lot on every trade (its own tax, a pool fee or a thin pool).');
  const mev = S.mev(st.chain);
  const set = (bps: number | null) => { Haptics.selectionAsync().catch(() => {}); setSlipText(null); trade.flow.touch(); trade.flow.setSlippage(bps); };
  const custom = slipText != null ? slipText : mine != null && !S.PRESETS.includes(mine) ? String(mine / 100) : '';
  return (
    <View style={{ gap: 8 }}>
      <Pressable onPress={() => { Haptics.selectionAsync().catch(() => {}); setOpen(!open); }} accessibilityRole="button" accessibilityState={{ expanded: open }}
        style={({ pressed }) => [st_.detBar, { borderColor: theme.hair, opacity: pressed ? 0.7 : 1 }]}>
        <Text style={[st_.detTxt, { color: theme.ink }]}>Details</Text>
        <Text numberOfLines={1} style={[st_.detVal, { color: theme.mute, fontFamily: theme.mono }]}>
          {warns.length ? '◬ ' : ''}{mine == null ? `slippage auto${autoNow}` : `slippage ${S.pct(mine)} · yours`} {open ? '▴' : '▾'}
        </Text>
      </Pressable>
      {open && (
        <View style={{ gap: 10 }}>
          {notes.map((n, i) => <Text key={i} style={[st_.note, { color: theme.mute }]}>{n}</Text>)}
          {leg && <Rowx theme={theme} k="At least" v={`${compact(units(leg.out_min.base, leg.out_min.decimals))} ${outSym}`} />}
          {takes ? (
            <View style={{ gap: 8 }}>
              <Text style={[st_.lbl, { color: theme.faint, fontFamily: theme.mono }]}>SLIPPAGE</Text>
              <View style={st_.chips}>
                <Chip label="Auto" active={mine == null} theme={theme} onPress={() => set(null)} />
                {S.PRESETS.map((b: number) => <Chip key={b} label={S.pct(b)} active={mine === b} theme={theme} onPress={() => set(b)} />)}
                <View style={[st_.slip, { borderColor: mine != null && !S.PRESETS.includes(mine) ? theme.ink : theme.hair }]}>
                  <TextInput value={custom} onChangeText={(x) => {
                    setSlipText(x);
                    const bps = S.parse(x);
                    if (bps != null) { trade.flow.touch(); trade.flow.setSlippage(bps); }
                  }} keyboardType="decimal-pad" placeholder="custom" placeholderTextColor={theme.faint}
                    style={[st_.slipIn, { color: theme.ink, fontFamily: theme.mono }]} accessibilityLabel="Your own slippage in percent" />
                  <Text style={[st_.slipPct, { color: theme.mute, fontFamily: theme.mono }]}>%</Text>
                </View>
              </View>
              {slipText != null && slipText.trim() !== '' && S.parse(slipText) == null && <Text style={[st_.note, { color: theme.ink }]}>That slippage is out of range.</Text>}
              {warns.map((w, i) => <Text key={i} style={[st_.warn, { color: theme.ink }]}>◬ {w}</Text>)}
              {!!mev && <Text style={[st_.note, { color: theme.mute }]}>{mev}</Text>}
            </View>
          ) : <Text style={[st_.note, { color: theme.mute }]}>Slippage is set by DiDo on this network.</Text>}
        </View>
      )}
    </View>
  );
}

function txOf(trade: Trade, st: any): string | null {
  const s = st.result && st.result.status;
  // The backend's status: { status, legs: [{ ref, chain? }] }, a leg's ref its transaction.
  const legs = s && Array.isArray(s.legs) ? s.legs : [];
  const last = legs.length ? legs[legs.length - 1] : null;
  const ref = last ? last.ref : null;
  if (!ref) return null;
  const chain = last && typeof last.chain === 'string' ? last.chain : st.chain ? st.chain.key : null;
  return (chain && trade.txUrl(chain, String(ref))) || (st.chain ? trade.txUrl(st.chain.key, String(ref)) : null);
}

function Primary({ theme, label, onPress, disabled, busy }: { theme: Theme; label: string; onPress: () => void; disabled?: boolean; busy?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} style={({ pressed }) => [st_.primary, { backgroundColor: theme.contrastBg, opacity: disabled ? 0.3 : busy ? 0.7 : pressed ? 0.85 : 1 }]}>
      <Text style={[st_.primaryTxt, { color: theme.contrastInk }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{label}</Text>
    </Pressable>
  );
}
function Ghost({ theme, label, onPress }: { theme: Theme; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} style={({ pressed }) => [st_.ghost, { borderColor: theme.hair, opacity: pressed ? 0.7 : 1 }]}>
      <Text style={[st_.ghostTxt, { color: theme.ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{label}</Text>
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
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  seg: { flexDirection: 'row', borderWidth: 1, borderRadius: 18, padding: 2 },
  segBtn: { paddingHorizontal: 16, height: 32, borderRadius: 16, justifyContent: 'center' },
  segTxt: { fontSize: 14, fontWeight: '600', flexShrink: 0 },
  tok: { flex: 1, fontSize: 13 },
  x: { fontSize: 28, lineHeight: 30, paddingHorizontal: 4 },
  pickTitle: { fontSize: 16, fontWeight: '700' },
  gap: { gap: 12, paddingBottom: 4 },
  lead: { fontSize: 15, lineHeight: 21 },
  point: { fontSize: 13, lineHeight: 19 },
  note: { fontSize: 12, lineHeight: 17 },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cur: { fontSize: 22 },
  amount: { flex: 1, fontSize: 34, paddingVertical: 2 },
  unit: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 10, height: 28, justifyContent: 'center' },
  unitTxt: { fontSize: 11, letterSpacing: 0.6 },
  chips: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  lbl: { fontSize: 9.5, letterSpacing: 1.4, marginRight: 2 },
  group: { marginTop: 4 },
  quote: { borderWidth: 1, borderRadius: 16, padding: 12, gap: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  rk: { fontSize: 13 },
  rv: { fontSize: 13.5, flexShrink: 1 },
  warn: { fontSize: 12.5, lineHeight: 17 },
  msg: { fontSize: 13.5, lineHeight: 19 },
  primary: { height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  primaryTxt: { fontSize: 15.5, fontWeight: '700' },
  ghost: { minHeight: 42, borderRadius: 21, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  ghostTxt: { fontSize: 14 },
  fine: { fontSize: 9.5, letterSpacing: 0.8, textAlign: 'center', marginTop: 2 },
  /* the wallets line: pills, their text never wraps */
  wLine: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  wChip: { height: 30, borderRadius: 15, borderWidth: 1, paddingHorizontal: 11, flexDirection: 'row', alignItems: 'center', gap: 10 },
  wChipIn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  wAdd: { borderStyle: 'dashed' },
  wDot: { width: 6, height: 6, borderRadius: 3 },
  wChipTxt: { fontSize: 10.5, letterSpacing: 0.6, flexShrink: 0 },
  wDrop: { fontSize: 10, letterSpacing: 1, textDecorationLine: 'underline', flexShrink: 0 },
  addBox: { borderWidth: 1, borderRadius: 16, padding: 12, gap: 10, marginBottom: 12 },
  /* pay with / get paid in */
  srcHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  src: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 10 },
  srcT: { fontSize: 14.5, fontWeight: '700' },
  srcOn: { fontWeight: '400' },
  srcS: { fontSize: 11.5, lineHeight: 15 },
  srcR: { alignItems: 'flex-end' },
  srcV: { fontSize: 13 },
  srcA: { fontSize: 9.5, maxWidth: 110 },
  chev: { fontSize: 12, marginLeft: 2 },
  mark: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  markG: { fontSize: 15, fontWeight: '700' },
  markN: { position: 'absolute', right: -5, bottom: -3, borderRadius: 6, paddingHorizontal: 3, height: 13, justifyContent: 'center' },
  markNTxt: { fontSize: 7.5, fontWeight: '700' },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10 },
  spend: { flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
  spendV: { fontSize: 20, fontWeight: '700' },
  q: { height: 42, borderRadius: 21, borderWidth: 1, paddingHorizontal: 14, fontSize: 12.5 },
  /* gas for later */
  gas: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 16, padding: 12 },
  /* the steps */
  step: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepDot: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  stepNum: { fontSize: 11, fontWeight: '700' },
  stepTxt: { fontSize: 13.5 },
  /* details */
  detBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, borderTopWidth: 1, paddingTop: 10 },
  detTxt: { fontSize: 13.5, fontWeight: '600' },
  detVal: { fontSize: 11.5, flexShrink: 1 },
  slip: { flexDirection: 'row', alignItems: 'center', height: 32, borderRadius: 16, borderWidth: 1, paddingHorizontal: 10 },
  slipIn: { width: 58, fontSize: 12.5, paddingVertical: 0 },
  slipPct: { fontSize: 12 },
});
