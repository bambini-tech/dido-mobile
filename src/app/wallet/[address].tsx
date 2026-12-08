/* A wallet as a screen of its own, for a link that names one. From the holder
 * map a wallet opens as a sheet over the token page instead (ui/WalletPane,
 * 0.11.0); this screen draws the same head and body. */
import React from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { tapFeel } from '../../ui/field';
import { Pill } from '../../ui/glass';
import { Failed as FailedScreen } from '../../ui/Safe';
import { WalletBody, WalletHead, useWalletRead, type WalletAsk } from '../../ui/WalletPane';
import { Water } from '../../ui/Water';
import { theme } from '../../ui/theme';

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || '';

export default function Wallet() {
  const insets = useSafeAreaInsets();
  const p = useLocalSearchParams<{ address: string; chain?: string; token?: string; sym?: string }>();
  const w: WalletAsk = { address: one(p.address).trim(), chain: one(p.chain), token: one(p.token), sym: one(p.sym) };
  const r = useWalletRead(w);
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <Water />
      <View style={[st.bar, { paddingTop: insets.top + 8 }]}>
        <Pill small label="‹ Back" onPress={() => { tapFeel(); router.back(); }} />
        <Text style={st.title}>WALLET</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 40, gap: 14 }}
        refreshControl={r.ok ? <RefreshControl refreshing={false} onRefresh={() => r.read(true)} tintColor={theme.ink} colors={[theme.contrastInk]} progressBackgroundColor={theme.contrastBg} /> : undefined}>
        <View style={{ marginHorizontal: -14 }}><WalletHead w={w} busy={r.busy} ok={r.ok} onRead={() => r.read(true)} /></View>
        <WalletBody w={w} {...r} />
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
});
