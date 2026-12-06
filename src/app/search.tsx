/* Search: a name, a ticker or an address on any supported chain. Runs on
 * submit (never per keystroke), like DiDo: the visitor's own allowance. */
import { Failed as FailedScreen } from '../ui/Safe';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { DD } from '../engine';
import { findPairs, type Pair } from '../data/pipeline';
import { holdPair } from '../state/pairs';
import { Change, ChainTag, Row, TokenLogo } from '../ui/bits';
import { useTheme } from '../ui/theme';

export default function Search() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Pair[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const runId = useRef(0);

  const open = (p: Pair) => {
    holdPair(p);
    router.replace({ pathname: '/token/[chain]/[address]', params: { chain: p.chainId, address: p.baseToken.address } });
  };

  const submit = async () => {
    const query = q.trim();
    if (!query) return;
    const me = ++runId.current;
    setBusy(true); setErr(null); setRows(null);
    try {
      const found = await findPairs(query);
      if (me !== runId.current) return;
      if (found.length === 1) { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); return open(found[0]); }
      setRows(found);
      if (!found.length) setErr(`No token found for "${query}" on a supported chain.`);
    } catch {
      if (me === runId.current) setErr('Could not reach the market data right now. Try again in a moment.');
    } finally {
      if (me === runId.current) setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top + 8 }}>
      <View style={st.bar}>
        <View style={[st.field, { backgroundColor: theme.card, borderColor: theme.ink }]}>
          <TextInput
            autoFocus
            value={q}
            onChangeText={setQ}
            onSubmitEditing={submit}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="Token, ticker or address"
            placeholderTextColor={theme.faint}
            style={[st.input, { color: theme.ink }]}
            selectionColor={theme.ink}
          />
          {busy && <ActivityIndicator color={theme.ink} />}
        </View>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Text style={[st.cancel, { color: theme.mute }]}>Cancel</Text>
        </Pressable>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled">
        {err && <Text style={[st.msg, { color: theme.mute }]}>{err}</Text>}
        {rows && rows.length > 1 && <Text style={[st.msg, { color: theme.faint }]}>On more than one chain. Pick one:</Text>}
        {(rows || []).map(p => (
          <Row key={p.chainId + p.pairAddress} theme={theme} onPress={() => open(p)}>
            <TokenLogo uri={(p.info || {}).imageUrl} symbol={p.baseToken.symbol} size={38} theme={theme} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={[st.sym, { color: theme.ink }]} numberOfLines={1}>${p.baseToken.symbol}</Text>
                <ChainTag chain={p.chainId} theme={theme} />
              </View>
              <Text style={[st.meta, { color: theme.mute, fontFamily: theme.mono }]} numberOfLines={1}>
                liq {DD.fmtLiquidity(DD.tokenInfo(p))}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 2 }}>
              <Text style={{ color: theme.ink, fontFamily: theme.mono, fontSize: 14 }}>{DD.fmtPrice(+p.priceUsd)}</Text>
              <Change pct={(p.priceChange || {}).h24} theme={theme} />
            </View>
          </Row>
        ))}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 12, paddingBottom: 8 },
  field: { flex: 1, height: 50, borderRadius: 25, borderWidth: 1.5, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18 },
  input: { flex: 1, fontSize: 16, height: 50 },
  cancel: { fontSize: 15 },
  msg: { paddingHorizontal: 18, paddingVertical: 12, fontSize: 13.5 },
  sym: { fontSize: 15.5, fontWeight: '600', flexShrink: 1 },
  meta: { fontSize: 11.5, marginTop: 2 },
});

/* expo-router shows this when the screen itself throws: the error on screen, never a blank. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  return <FailedScreen name="This screen" error={error} retry={() => { retry(); }} />;
}
