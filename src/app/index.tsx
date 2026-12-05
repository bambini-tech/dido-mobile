/* Home: the search pill, the watchlist with live prices, and what is trending
 * on each chain right now (CoinGecko). One thumb reaches all of it. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { DD, META } from '../engine';
import { CHAIN_ROW, marketIsCoinGecko } from '../data/config';
import { poolsMulti, trendingPools } from '../data/market';
import type { Pair } from '../data/pipeline';
import { holdPair } from '../state/pairs';
import { useWatch, type WatchRow } from '../state/watch';
import { Change, ChainTag, Chip, Row, SectionTitle, TokenLogo } from '../ui/bits';
import { useTheme, inkA } from '../ui/theme';

const WATCH_REFRESH_MS = 30000;

function openPair(pair: Pair) {
  holdPair(pair);
  router.push({ pathname: '/token/[chain]/[address]', params: { chain: pair.chainId, address: pair.baseToken.address } });
}

export default function Home() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const watch = useWatch();
  const [chain, setChain] = useState('solana');
  const [trend, setTrend] = useState<Pair[] | null>(null);
  const [trendErr, setTrendErr] = useState(false);
  const [live, setLive] = useState<Record<string, Pair>>({});
  const [refreshing, setRefreshing] = useState(false);
  const trendFor = useRef('');

  const loadTrend = useCallback(async (c: string) => {
    trendFor.current = c;
    setTrendErr(false);
    try {
      const rows = await trendingPools(c);
      if (trendFor.current === c) setTrend(rows);
    } catch {
      if (trendFor.current === c) { setTrend([]); setTrendErr(true); }
    }
  }, []);

  const loadWatchPrices = useCallback(async (rows: WatchRow[]) => {
    const byChain = new Map<string, string[]>();
    for (const r of rows) if (r.pool) byChain.set(r.chain, [...(byChain.get(r.chain) || []), r.pool]);
    const next: Record<string, Pair> = {};
    await Promise.all([...byChain].map(async ([c, pools]) => {
      try {
        for (const p of await poolsMulti(c, pools)) next[c + ':' + String(p.baseToken.address).toLowerCase()] = p;
      } catch { /* keep the last read for this chain */ }
    }));
    setLive(prev => ({ ...prev, ...next }));
  }, []);

  useEffect(() => { setTrend(null); loadTrend(chain); }, [chain]);
  useFocusEffect(useCallback(() => {
    loadWatchPrices(watch);
    const id = setInterval(() => loadWatchPrices(watch), WATCH_REFRESH_MS);
    return () => clearInterval(id);
  }, [watch]));

  const onRefresh = async () => {
    setRefreshing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await Promise.all([loadTrend(chain), loadWatchPrices(watch)]);
    setRefreshing(false);
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.bg }}
      contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: insets.bottom + 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.ink} colors={[theme.ink]} progressBackgroundColor={theme.card} />}
    >
      <View style={st.top}>
        <View>
          <Text style={[st.word, { color: theme.ink }]}>DiDo</Text>
          <Text style={[st.sub, { color: theme.mute, fontFamily: theme.mono }]}>DIGITALDON TERMINAL</Text>
        </View>
      </View>

      <Pressable
        onPress={() => { Haptics.selectionAsync().catch(() => {}); router.push('/search'); }}
        style={({ pressed }) => [st.search, { backgroundColor: theme.card, borderColor: theme.hair, opacity: pressed ? 0.8 : 1 }]}
      >
        <Text style={[st.searchIcon, { color: theme.mute }]}>⌕</Text>
        <Text style={[st.searchText, { color: theme.mute }]} numberOfLines={1}>Token, ticker or address · any chain</Text>
      </Pressable>

      <SectionTitle theme={theme}>Watchlist</SectionTitle>
      {watch.length === 0 ? (
        <Text style={[st.empty, { color: theme.faint }]}>Tap ☆ on a token to keep it here.</Text>
      ) : watch.map(r => {
        const p = live[r.chain + ':' + r.address.toLowerCase()];
        return (
          <Row key={r.chain + r.address} theme={theme} onPress={() => (p ? openPair(p) : router.push({ pathname: '/token/[chain]/[address]', params: { chain: r.chain, address: r.address } }))}>
            <TokenLogo uri={r.image} symbol={r.symbol} size={38} theme={theme} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={st.line}>
                <Text style={[st.sym, { color: theme.ink }]} numberOfLines={1}>${r.symbol}</Text>
                <ChainTag chain={r.chain} theme={theme} />
              </View>
              <Text style={[st.name, { color: theme.mute }]} numberOfLines={1}>{r.name}</Text>
            </View>
            <View style={st.right}>
              <Text style={[st.px, { color: theme.ink, fontFamily: theme.mono }]}>{p ? DD.fmtPrice(+p.priceUsd) : '…'}</Text>
              <Change pct={p ? (p.priceChange || {}).h24 : null} theme={theme} />
            </View>
          </Row>
        );
      })}

      <SectionTitle theme={theme} right={<Text style={[st.src, { color: theme.faint, fontFamily: theme.mono }]}>{marketIsCoinGecko() ? 'COINGECKO' : 'GECKOTERMINAL'}</Text>}>
        Trending
      </SectionTitle>
      <FlatList
        horizontal
        data={CHAIN_ROW}
        keyExtractor={c => c}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 18, gap: 8, paddingBottom: 8 }}
        renderItem={({ item }) => <Chip label={String(DD.chainTag(item) || item)} active={item === chain} onPress={() => setChain(item)} theme={theme} />}
      />
      {trend === null ? (
        <Text style={[st.empty, { color: theme.faint }]}>Reading the market…</Text>
      ) : trend.length === 0 ? (
        <Text style={[st.empty, { color: theme.faint }]}>{trendErr ? 'Could not reach the market data. Pull to retry.' : 'Nothing trending here right now.'}</Text>
      ) : trend.map((p, i) => (
        <Row key={p.pairAddress} theme={theme} onPress={() => openPair(p)}>
          <Text style={[st.rank, { color: theme.faint, fontFamily: theme.mono }]}>{i + 1}</Text>
          <TokenLogo uri={(p.info || {}).imageUrl} symbol={p.baseToken.symbol} size={34} theme={theme} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[st.sym, { color: theme.ink }]} numberOfLines={1}>${p.baseToken.symbol}</Text>
            <Text style={[st.name, { color: theme.mute, fontFamily: theme.mono }]} numberOfLines={1}>
              liq {DD.fmtLarge(p.liquidity.usd)} · vol {DD.fmtLarge(p.volume.h24)}
            </Text>
          </View>
          <View style={st.right}>
            <Text style={[st.px, { color: theme.ink, fontFamily: theme.mono }]}>{DD.fmtPrice(+p.priceUsd)}</Text>
            <Change pct={p.priceChange.h24} theme={theme} />
          </View>
        </Row>
      ))}
      <Text style={[st.foot, { color: inkA(theme, 0.3), fontFamily: theme.mono }]}>DIGITALDON ENGINE {META.engine_version}</Text>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  top: { paddingHorizontal: 18, paddingBottom: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  word: { fontSize: 30, fontWeight: '700', letterSpacing: -0.8 },
  sub: { fontSize: 9.5, letterSpacing: 1.6, marginTop: 2 },
  search: { marginHorizontal: 18, height: 52, borderRadius: 26, borderWidth: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, gap: 10 },
  searchIcon: { fontSize: 22, marginTop: -3 },
  searchText: { fontSize: 15, flex: 1 },
  empty: { paddingHorizontal: 18, paddingVertical: 10, fontSize: 13 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sym: { fontSize: 15.5, fontWeight: '650' as any, flexShrink: 1 },
  name: { fontSize: 12, marginTop: 2 },
  right: { alignItems: 'flex-end', gap: 2 },
  px: { fontSize: 14 },
  rank: { width: 16, fontSize: 11, textAlign: 'right' },
  src: { fontSize: 9, letterSpacing: 1.2 },
  foot: { textAlign: 'center', fontSize: 9, letterSpacing: 1.4, marginTop: 28 },
});
