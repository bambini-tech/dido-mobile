/* Search: a name, a ticker or an address on any supported chain. Runs on
 * submit (never per keystroke), like DiDo: the visitor's own allowance. */
import { Failed as FailedScreen } from '../ui/Safe';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { DD } from '../engine';
import { findPairs, type Pair } from '../data/pipeline';
import { holdPair } from '../state/pairs';
import { Change, ChainTag, Row, TokenLogo } from '../ui/bits';
import { useTheme } from '../ui/theme';
import { Water } from '../ui/Water';
import { Glass, Label } from '../ui/glass';
import { useRecent } from '../state/recent';
import { goBack, useFieldData, openToken } from '../ui/field';

export default function Search() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Pair[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const runId = useRef(0);
  /* a search still running when the screen closes answers no one: it never opens a token over the page the person went back to */
  useEffect(() => () => { runId.current++; }, []);
  const recent = useRecent();
  const field = useFieldData();
  /* one tap to something real: what is trending, what you opened lately */
  const quick = (() => {
    const seen = new Set<string>(), out: { chain: string; address: string; symbol: string; img: string | null }[] = [];
    const add = (chain: string, address: string, symbol: string, img: string | null) => {
      const k = chain + ':' + address.toLowerCase(); if (seen.has(k) || out.length >= 10) return; seen.add(k); out.push({ chain, address, symbol, img });
    };
    recent.slice(0, 4).forEach(r => add(r.chain, r.address, r.symbol, r.image));
    ((field.board && field.board.hot) || []).forEach(r => add(r.chain, r.address, r.symbol || '?', r.img || null));
    return out;
  })();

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
      <Water />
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
          {busy ? <ActivityIndicator color={theme.ink} /> : (
            <Pressable onPress={submit} disabled={!q.trim()} hitSlop={8} style={[st.go, { backgroundColor: theme.contrastBg, opacity: q.trim() ? 1 : 0.35 }]}>
              <Text style={[st.goTxt, { color: theme.contrastInk, fontFamily: theme.mono }]}>GO</Text>
            </Pressable>
          )}
        </View>
        <Pressable onPress={goBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cancel the search">
          <Text style={[st.cancel, { color: theme.mute }]}>Cancel</Text>
        </Pressable>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled">
        {!rows && !busy && !err && (
          <View style={{ paddingHorizontal: 14, gap: 14, paddingTop: 6 }}>
            <Glass radius={20} style={{ padding: 16, gap: 6 }}>
              <Text style={[st.hintTitle, { color: theme.ink }]}>Scan any token</Text>
              <Text style={[st.hint, { color: theme.mute }]}>Type a name or a ticker (BONK, PEPE) or paste a contract address, then press GO. DiDo reads its chart, scores it, and shows where to enter and where to take profit.</Text>
            </Glass>
            {quick.length > 0 && (
              <View style={{ gap: 8 }}>
                <Label>{recent.length ? 'OPENED LATELY AND TRENDING' : 'TRENDING NOW'}</Label>
                <View style={st.chips}>
                  {quick.map(t => (
                    <Pressable key={t.chain + t.address} onPress={() => { Haptics.selectionAsync().catch(() => {}); goBack(); openToken(t.chain, t.address); }}
                      style={({ pressed }) => [st.chip, { backgroundColor: theme.pane, borderColor: theme.glassLine, opacity: pressed ? 0.75 : 1 }]}>
                      <TokenLogo uri={t.img} symbol={t.symbol} size={22} theme={theme} />
                      <Text style={[st.chipTxt, { color: theme.ink }]} numberOfLines={1}>${t.symbol}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
          </View>
        )}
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
  go: { height: 34, borderRadius: 17, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  goTxt: { fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  hintTitle: { fontSize: 16, fontWeight: '700' },
  hint: { fontSize: 13.5, lineHeight: 19 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { height: 38, borderRadius: 19, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 8, paddingRight: 14 },
  chipTxt: { fontSize: 13.5, fontWeight: '600', flexShrink: 0 },
  msg: { paddingHorizontal: 18, paddingVertical: 12, fontSize: 13.5 },
  sym: { fontSize: 15.5, fontWeight: '600', flexShrink: 1 },
  meta: { fontSize: 11.5, marginTop: 2 },
});

/* expo-router shows this when the screen itself throws: the error on screen, never a blank. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  return <FailedScreen name="This screen" error={error} retry={() => { retry(); }} />;
}
