/* The portfolio, DiDo's wallet card and wallet view for a thumb: the wallets
 * a person follows (the Seeker's own wallet connected, or any EVM / Solana
 * address), what they hold on every chain, its value, the open PnL against
 * the cost basis, each holding's share, one tap from its scan. The numbers
 * are the bot's wallet scan (state/book.ts), the same read as DiDo's. PnL
 * figures take DiDo's mint and coral (its `.dd-pl`), and only they do. */
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { DD } from '../engine';
import { addWallet, bookState, forget, loadBook, readBook, setTrust, useBook, type Row, type Scan } from '../state/book';
import { useTrade, useWallet } from '../trade/useTrade';
import { IS_SEEKER, WALLET_APPS, WALLET_WORDS, getWalletApp, isNoWallet } from '../state/device';
import { ChainTag, TokenLogo } from '../ui/bits';
import { openToken, tapFeel } from '../ui/field';
import { Glass, Label, Pill } from '../ui/glass';
import { Failed as FailedScreen } from '../ui/Safe';
import { Water } from '../ui/Water';
import { inkA, theme } from '../ui/theme';

const short = (a: string) => `${a.slice(0, 5)}…${a.slice(-4)}`;
const usd = (v: number) => (v >= 1e6 ? DD.fmtLarge(v) : `$${v >= 100 ? Math.round(v).toLocaleString() : v.toFixed(2)}`);
const amt = (v: number) => (v >= 1e9 ? `${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : v >= 1 ? v.toFixed(2) : v.toPrecision(3));
const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };

/** A PnL figure: DiDo's `.dd-pl`, mint up and coral down, its ▲ / ▼ drawn with it. */
function PL({ pct, usdv, size = 12 }: { pct: number | null; usdv?: number | null; size?: number }) {
  const v = pct != null ? pct : usdv;
  if (v == null || !isFinite(v)) return null;
  const c = v > 0 ? theme.up : v < 0 ? theme.dn : theme.mute;
  const parts = [usdv != null && isFinite(usdv) ? `${usdv < 0 ? '-' : '+'}${usd(Math.abs(usdv))}` : '', pct != null ? `${Math.abs(pct).toFixed(Math.abs(pct) >= 100 ? 0 : 1)}%` : ''].filter(Boolean);
  return <Text numberOfLines={1} style={{ color: c, fontFamily: theme.mono, fontSize: size }}>{v > 0 ? '▲' : v < 0 ? '▼' : '·'} {parts.join(' · ')}</Text>;
}

export default function Portfolio() {
  const insets = useSafeAreaInsets();
  const b = useBook();
  const trade = useTrade();
  const wallet = useWallet();
  const [chain, setChain] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [typed, setTyped] = useState('');
  const [bad, setBad] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [showUnasked, setShowUnasked] = useState(false);
  const [noWallet, setNoWallet] = useState(false);

  // the last read at once, then a new one when it is older than two minutes (DiDo's WAL_CACHE_MS)
  useEffect(() => { loadBook().then(() => { const s = bookState().scan; if (!s || Date.now() - s.at > 120000) readBook(false); }); }, []);
  // the wallet connected with the Seeker joins the portfolio, as DiDo's connected wallet joins its card
  useEffect(() => { if (wallet && wallet.kind === 'solana' && wallet.address) addWallet(wallet.address); }, [wallet && wallet.address]);

  const connect = async () => {
    if (!trade) return;
    tapFeel(); setConnecting(true); setBad('');
    try { await trade.WALLET.connectSolana(trade.mwaName); }
    catch (e: any) {
      if (isNoWallet(e)) setNoWallet(true);
      else if (!e || (e.code !== 'rejected' && e.code !== 4001)) setBad(String((e && e.message) || 'The wallet did not connect.'));
    }
    finally { setConnecting(false); }
  };
  const submit = async (v: string) => {
    const ok = await addWallet(v);
    if (ok) { setAdding(false); setTyped(''); setBad(''); } else setBad('That is not an EVM (0x…) or a Solana address.');
  };

  const has = !!(b.evm || b.sol);
  const s = b.scan;
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <Water />
      <View style={[st.bar, { paddingTop: insets.top + 8 }]}>
        <Pill small label="Close" onPress={() => { tapFeel(); router.back(); }} />
        <Text style={st.title}>PORTFOLIO</Text>
        <View style={{ flex: 1 }} />
        {has && <Pill small label={b.busy ? 'Reading…' : '↻ Read'} disabled={b.busy} onPress={() => { tapFeel(); readBook(true); }} />}
      </View>
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 40, gap: 14 }}
        refreshControl={has ? <RefreshControl refreshing={false} onRefresh={() => readBook(true)} tintColor={theme.ink} colors={[theme.contrastInk]} progressBackgroundColor={theme.contrastBg} /> : undefined}>

        {/* the wallets */}
        <View style={st.chips}>
          {b.sol && <WalletChip label={`SOL ${short(b.sol)}`} live={!!wallet && wallet.address === b.sol} onForget={() => forget('sol')} />}
          {b.evm && <WalletChip label={`EVM ${short(b.evm)}`} onForget={() => forget('evm')} />}
          {has && !adding && (!b.sol || !b.evm) && <Pill small label="+ Add" onPress={() => { tapFeel(); setAdding(true); }} />}
        </View>

        {(!has || adding) && (
          <Glass solid radius={22} style={{ padding: 18, gap: 12 }}>
            {!has && <Text style={st.lead}>{IS_SEEKER ? 'Your Seeker\'s portfolio, as on dido.surf: ' : 'Your portfolio, as on dido.surf: '}{''} every chain at once, its value, the profit and loss against what you paid, and every holding one tap from its scan.</Text>}
            {(!b.sol) && (
              <Pressable disabled={!trade || connecting} onPress={connect} style={({ pressed }) => [st.primary, { opacity: !trade ? 0.4 : pressed ? 0.8 : 1 }]}>
                {connecting ? <ActivityIndicator color={theme.contrastInk} /> : <Text style={st.primaryTxt}>{WALLET_WORDS.connect.toUpperCase()}</Text>}
              </Pressable>
            )}
            {!b.sol && !noWallet && <Text style={st.small}>{WALLET_WORDS.hint}</Text>}
            {!b.sol && noWallet && (
              <View style={{ gap: 8 }}>
                <Text style={st.lead}>No Solana wallet app on this phone yet. Get one, then connect, or follow your address below.</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {WALLET_APPS.map(w => <Pill key={w.pkg} small label={`Get ${w.name}`} onPress={() => { tapFeel(); getWalletApp(w.pkg); }} />)}
                </View>
              </View>
            )}
            <Label>OR FOLLOW AN ADDRESS (EVM OR SOLANA)</Label>
            <View style={st.inputRow}>
              <TextInput value={typed} onChangeText={(t) => { setTyped(t); setBad(''); }} onSubmitEditing={() => submit(typed)} placeholder="0x… or a Solana address"
                placeholderTextColor={theme.faint} autoCapitalize="none" autoCorrect={false} style={st.input} returnKeyType="go" />
              <Pill small label="Add" disabled={!typed.trim()} onPress={() => { tapFeel(); submit(typed); }} />
            </View>
            {!!bad && <Text style={st.bad}>{bad}</Text>}
            <Text style={st.small}>Read only: following an address signs nothing and moves nothing. One EVM and one Solana wallet read together as one portfolio.</Text>
            {has && <Pill small label="Cancel" onPress={() => { setAdding(false); setBad(''); }} style={{ alignSelf: 'flex-start' }} />}
          </Glass>
        )}

        {has && !s && (
          <Glass radius={22} style={{ padding: 22, alignItems: 'center', gap: 10 }}>
            {b.busy ? <ActivityIndicator color={theme.ink} /> : null}
            <Text style={st.lead}>{b.busy ? 'Reading every chain: balances, prices, then what you paid. A busy wallet takes up to a minute.' : b.err || 'Not read yet.'}</Text>
            {!b.busy && <Pill small label="Read now" onPress={() => readBook(true)} />}
          </Glass>
        )}

        {has && s && <Book s={s} chain={chain} setChain={setChain} busy={b.busy} err={b.err} showUnasked={showUnasked} setShowUnasked={setShowUnasked} />}
      </ScrollView>
    </View>
  );
}

function WalletChip({ label, live, onForget }: { label: string; live?: boolean; onForget: () => void }) {
  const [ask, setAsk] = useState(false);
  return (
    <Pressable onPress={() => { tapFeel(); setAsk(!ask); }} style={[st.wchip, live && { borderColor: theme.ink }]}>
      {live && <View style={st.liveDot} />}
      <Text style={st.wchipTxt} numberOfLines={1}>{label}</Text>
      {ask && <Text style={st.forget} onPress={() => { tapFeel(); setAsk(false); onForget(); }}>  FORGET</Text>}
    </Pressable>
  );
}

function Book({ s, chain, setChain, busy, err, showUnasked, setShowUnasked }: {
  s: Scan; chain: string | null; setChain: (c: string | null) => void; busy: boolean; err: string; showUnasked: boolean; setShowUnasked: (v: boolean) => void;
}) {
  const rows = useMemo(() => s.rows.filter(r => (!chain || r.chain === chain) && (!r.unasked || r.trusted)), [s, chain]);
  const unasked = useMemo(() => s.rows.filter(r => r.unasked && !r.trusted && (!chain || r.chain === chain)), [s, chain]);
  const total = chain ? (s.chains.find(c => c.chain === chain) || { total: 0 }).total : s.total;
  const top = rows.slice(0, 6);
  return (
    <>
      <Glass radius={24} style={{ padding: 18 }}>
        <Label>{s.name ? s.name.toUpperCase() : chain ? `ON ${String(DD.chainTag(chain) || chain).toUpperCase()}` : 'EVERY CHAIN'}</Label>
        <Text style={st.total} numberOfLines={1} adjustsFontSizeToFit>{usd(total)}</Text>
        {!chain && s.pnl ? (
          <View style={{ gap: 2 }}>
            <PL pct={s.pnl.pct} usdv={s.pnl.usd} size={14} />
            <Text style={st.small}>open PnL on {s.pnl.n} of {s.pnl.of} holdings, against {usd(s.pnl.basis)} paid</Text>
          </View>
        ) : !chain && s.pnlPending ? <Text style={st.small}>reading what you paid…</Text>
          : !chain ? <Text style={st.small}>no cost basis found for these holdings (received, not bought)</Text> : null}
        {/* where the value sits: the top holdings as one bar, by opacity */}
        {total > 0 && (
          <View style={st.alloc}>
            {top.map((r, i) => <View key={r.chain + r.address + r.symbol} style={{ flex: r.usd, backgroundColor: inkA(theme, 0.9 - i * 0.13) }} />)}
            {total - top.reduce((t, r) => t + r.usd, 0) > 0 && <View style={{ flex: total - top.reduce((t, r) => t + r.usd, 0), backgroundColor: inkA(theme, 0.1) }} />}
          </View>
        )}
        <Text style={[st.small, { marginTop: 8 }]}>{busy ? 'reading again…' : `read ${ago(s.at)}`}{err ? ` · ${err}` : ''}</Text>
      </Glass>

      {s.chains.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          <Pill small on={!chain} label={`All · ${usd(s.total)}`} onPress={() => { tapFeel(); setChain(null); }} />
          {s.chains.map(c => <Pill key={c.chain} small on={chain === c.chain} label={`${c.label} · ${usd(c.total)}`} onPress={() => { tapFeel(); setChain(c.chain); }} />)}
        </ScrollView>
      )}

      <Glass radius={22} style={{ paddingVertical: 6 }}>
        {rows.length === 0 && <Text style={[st.lead, { padding: 16 }]}>Nothing worth a dollar or more here.</Text>}
        {rows.map((r, i) => <Holding key={r.chain + r.address + r.symbol} r={r} total={total} last={i === rows.length - 1} />)}
      </Glass>

      {(unasked.length > 0 || s.dust > 0 || s.nfts > 0 || s.failed.length > 0 || s.notes.length > 0) && (
        <View style={{ gap: 6, paddingHorizontal: 4 }}>
          {unasked.length > 0 && (
            <Text style={st.small} onPress={() => { tapFeel(); setShowUnasked(!showUnasked); }}>
              {unasked.length} token{unasked.length === 1 ? '' : 's'} sent to this wallet unasked, hidden ({usd(unasked.reduce((t, r) => t + r.usd, 0))}) · {showUnasked ? 'hide' : 'show'}
            </Text>
          )}
          {showUnasked && unasked.length > 0 && (
            <Glass radius={18} style={{ paddingVertical: 4 }}>
              {unasked.map((r, i) => <Holding key={r.chain + r.address} r={r} total={0} last={i === unasked.length - 1} trust />)}
            </Glass>
          )}
          {s.dust > 0 && <Text style={st.small}>{s.dust} more under a dollar each ({usd(s.dustUsd)})</Text>}
          {s.nfts > 0 && <Text style={st.small}>{s.nfts} NFT{s.nfts === 1 ? '' : 's'}: the full scan on analyzer.digitaldon.net shows them</Text>}
          {s.failed.length > 0 && <Text style={st.small}>not read this time: {s.failed.join(', ')}</Text>}
          {s.notes.map((n, i) => <Text key={i} style={st.small}>{n}</Text>)}
        </View>
      )}
    </>
  );
}

function Holding({ r, total, last, trust }: { r: Row; total: number; last: boolean; trust?: boolean }) {
  const tappable = !r.native && !!r.address;
  return (
    <Pressable disabled={!tappable || trust} onPress={() => { tapFeel(); openToken(r.chain, r.address); }}
      style={({ pressed }) => [st.row, !last && st.rowLine, { opacity: pressed ? 0.7 : 1 }]}>
      <TokenLogo uri={r.img} symbol={r.symbol} size={34} theme={theme} />
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={st.sym} numberOfLines={1}>{r.native ? r.symbol : `$${r.symbol}`}</Text>
          <ChainTag chain={r.chain} theme={theme} />
        </View>
        <Text style={st.sub} numberOfLines={1}>
          {r.amount != null ? amt(r.amount) : ''}{r.px != null ? ` · ${DD.fmtPrice(r.px)}` : ''}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 3 }}>
        <Text style={st.val} numberOfLines={1}>{usd(r.usd)}</Text>
        {trust ? (
          <Text style={st.trust} onPress={() => { tapFeel(); setTrust(r, true); }}>TRUST</Text>
        ) : r.pl != null ? <PL pct={r.pl} size={11} /> : total > 0 ? <Text style={st.sub}>{(r.usd / total * 100).toFixed(1)}%</Text> : null}
      </View>
    </Pressable>
  );
}

export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  return <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: 60 }}><FailedScreen name="The portfolio" error={error} retry={retry} /></View>;
}

const st = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingBottom: 4 },
  title: { color: theme.ink, fontFamily: theme.mono, fontSize: 12, letterSpacing: 2, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  wchip: { height: 30, borderRadius: 15, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.glassLine, backgroundColor: theme.pane, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  wchipTxt: { color: theme.ink, fontFamily: theme.mono, fontSize: 11, letterSpacing: 0.6, flexShrink: 0 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: theme.ink },
  forget: { color: theme.mute, fontFamily: theme.mono, fontSize: 10.5, letterSpacing: 1 },
  lead: { color: theme.ink, fontSize: 14, lineHeight: 20, opacity: 0.85, textAlign: 'left' },
  primary: { height: 46, borderRadius: 23, backgroundColor: theme.contrastBg, alignItems: 'center', justifyContent: 'center' },
  primaryTxt: { color: theme.contrastInk, fontFamily: theme.mono, fontSize: 12.5, letterSpacing: 1.4, fontWeight: '700' },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, height: 40, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.glassLine, backgroundColor: theme.dot, color: theme.ink, paddingHorizontal: 14, fontFamily: theme.mono, fontSize: 12 },
  bad: { color: theme.ink, fontSize: 12.5 },
  small: { color: theme.mute, fontFamily: theme.mono, fontSize: 10.5, lineHeight: 15 },
  total: { color: theme.ink, fontSize: 38, fontWeight: '700', letterSpacing: -0.5, marginTop: 6, marginBottom: 4 },
  alloc: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 14, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.line },
  sym: { color: theme.ink, fontSize: 15, fontWeight: '600', flexShrink: 1 },
  sub: { color: theme.mute, fontFamily: theme.mono, fontSize: 11 },
  val: { color: theme.ink, fontFamily: theme.mono, fontSize: 13.5, fontWeight: '600' },
  trust: { color: theme.ink, fontFamily: theme.mono, fontSize: 10.5, letterSpacing: 1.2, fontWeight: '700' },
});
