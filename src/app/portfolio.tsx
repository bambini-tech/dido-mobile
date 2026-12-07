/* The portfolio, DiDo's wallet card and wallet view for a thumb: the wallets
 * a person follows (the Seeker's own wallet connected, or any EVM / Solana
 * address), what they hold on every chain, its value, the open PnL against
 * the cost basis, each holding's share, one tap from its scan. The numbers
 * are the bot's wallet scan (state/book.ts), the same read as DiDo's. PnL
 * figures take DiDo's mint and coral (its `.dd-pl`), and only they do. */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { addWallet, bookState, forget, loadBook, readBook, useBook } from '../state/book';
import { useTrade, useWallet } from '../trade/useTrade';
import { IS_SEEKER, WALLET_APPS, WALLET_WORDS, getWalletApp, isNoWallet } from '../state/device';
import { tapFeel } from '../ui/field';
import { Book, short } from '../ui/WalletBook';
import { Glass, Label, Pill } from '../ui/glass';
import { Failed as FailedScreen } from '../ui/Safe';
import { Water } from '../ui/Water';
import { theme } from '../ui/theme';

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
            {!has && <Text style={st.lead}>{IS_SEEKER ? 'See everything your Seeker\'s wallet holds' : 'See everything a wallet holds'}, on every chain at once: what it is worth, your profit or loss against what you paid, and each token one tap from its scan.</Text>}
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
});
