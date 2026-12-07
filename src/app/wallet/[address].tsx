/* A wallet opened from the holder map: "scan wallet" on a bubble's menu or
 * card, as on dido.surf, where the map opens DiDo's wallet pane (owner,
 * 2026-12-07: "when i scan a token and check its cluster view i can not scan
 * wallets like i could on dido.surf"). Everything that wallet holds on every
 * chain, its value and open PnL, each holding one tap from its scan; the
 * token the map was drawn for first. The bot's wallet scan, the same read as
 * the portfolio's, read only: nothing is saved, and the person's own
 * portfolio is left as it was. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { EVM_RE, SOL_RE, readWallet, type Scan } from '../../state/book';
import { tapFeel } from '../../ui/field';
import { Glass, Label, Pill } from '../../ui/glass';
import { Failed as FailedScreen } from '../../ui/Safe';
import { Book, Holding, short } from '../../ui/WalletBook';
import { Water } from '../../ui/Water';
import { theme } from '../../ui/theme';

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || '';

export default function Wallet() {
  const insets = useSafeAreaInsets();
  const p = useLocalSearchParams<{ address: string; chain?: string; token?: string; sym?: string }>();
  const address = one(p.address).trim(), tChain = one(p.chain).toLowerCase(), tAddr = one(p.token).toLowerCase(), sym = one(p.sym).replace(/^\$/, '').slice(0, 24);
  const ok = EVM_RE.test(address) || SOL_RE.test(address);
  const [scan, setScan] = useState<Scan | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [chain, setChain] = useState<string | null>(null);
  const [showUnasked, setShowUnasked] = useState(false);
  const run = useRef(0);

  const read = useCallback((fresh: boolean) => {
    if (!ok) return;
    const me = ++run.current;
    readWallet(address, fresh, (u) => { setBusy(u.busy); setErr(u.err); if (u.scan) setScan(u.scan); }, () => me === run.current);
  }, [address, ok]);
  useEffect(() => { read(false); return () => { run.current++; }; }, [read]);

  // the token the map was drawn for, when this wallet still holds it
  const held = useMemo(() => {
    if (!scan || !tAddr) return null;
    const same = scan.rows.filter(r => r.address.toLowerCase() === tAddr);
    return same.find(r => r.chain.toLowerCase() === tChain) || same[0] || null;
  }, [scan, tAddr, tChain]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <Water />
      <View style={[st.bar, { paddingTop: insets.top + 8 }]}>
        <Pill small label="‹ Back" onPress={() => { tapFeel(); router.back(); }} />
        <Text style={st.title}>WALLET</Text>
        <Text style={st.addr} numberOfLines={1}>{ok ? short(address) : ''}</Text>
        <View style={{ flex: 1 }} />
        {ok && <Pill small label={busy ? 'Reading…' : '↻ Read'} disabled={busy} onPress={() => { tapFeel(); read(true); }} />}
      </View>
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 40, gap: 14 }}
        refreshControl={ok ? <RefreshControl refreshing={false} onRefresh={() => read(true)} tintColor={theme.ink} colors={[theme.contrastInk]} progressBackgroundColor={theme.contrastBg} /> : undefined}>

        <Glass radius={22} style={{ padding: 16, gap: 8 }}>
          <Label>{sym ? `A $${sym} HOLDER` : 'A WALLET FROM THE HOLDER MAP'}</Label>
          <Text style={st.full} selectable>{address}</Text>
          <Text style={st.small}>Everything this wallet holds, on every chain: what it is worth, and its profit or loss against what it paid. Read only: it is not added to your portfolio.</Text>
          {ok && <Pill small label="Share address" style={{ alignSelf: 'flex-start' }} onPress={() => { tapFeel(); Share.share({ message: address }).catch(() => {}); }} />}
        </Glass>

        {!ok && <Text style={st.lead}>That is not a wallet address DiDo can read.</Text>}

        {ok && !scan && (
          <Glass radius={22} style={{ padding: 22, alignItems: 'center', gap: 10 }}>
            {busy ? <ActivityIndicator color={theme.ink} /> : null}
            <Text style={st.lead}>{busy ? 'Reading every chain: balances, prices, then what it paid. A busy wallet takes up to a minute.' : err || 'Not read yet.'}</Text>
            {!busy && <Pill small label="Read again" onPress={() => read(true)} />}
          </Glass>
        )}

        {held && scan && (
          <View style={{ gap: 6 }}>
            <Label>{`$${held.symbol.replace(/^\$/, '')} IN THIS WALLET`}</Label>
            <Glass radius={22} style={{ paddingVertical: 4 }}><Holding r={held} total={scan.total} last /></Glass>
          </View>
        )}

        {scan && <Book s={scan} chain={chain} setChain={setChain} busy={busy} err={err} showUnasked={showUnasked} setShowUnasked={setShowUnasked} theirs />}
      </ScrollView>
    </View>
  );
}

export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  return <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: 60 }}><FailedScreen name="The wallet" error={error} retry={retry} /></View>;
}

const st = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingBottom: 4 },
  title: { color: theme.ink, fontFamily: theme.mono, fontSize: 12, letterSpacing: 2, fontWeight: '600' },
  addr: { color: theme.mute, fontFamily: theme.mono, fontSize: 11, flexShrink: 1 },
  full: { color: theme.ink, fontFamily: theme.mono, fontSize: 12, lineHeight: 17 },
  lead: { color: theme.ink, fontSize: 14, lineHeight: 20, opacity: 0.85 },
  small: { color: theme.mute, fontFamily: theme.mono, fontSize: 10.5, lineHeight: 15 },
});
