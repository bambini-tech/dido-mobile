/* Small shared pieces: token logo, chain tag, change figure, pressable row. */
import React from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { DD } from '../engine';
import { type Theme, inkA, tintOf } from './theme';

export function TokenLogo({ uri, symbol, size, theme }: { uri: string | null | undefined; symbol: string; size: number; theme: Theme }) {
  const r = size / 2;
  if (uri) {
    return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: r, backgroundColor: theme.dot }} contentFit="cover" transition={120} />;
  }
  return (
    <View style={{ width: size, height: size, borderRadius: r, backgroundColor: theme.dot, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: theme.mute, fontSize: size * 0.38, fontWeight: '700' }}>{(symbol || '?').slice(0, 2).toUpperCase()}</Text>
    </View>
  );
}

export function ChainTag({ chain, theme }: { chain: string; theme: Theme }) {
  return (
    <View style={[s.chain, { borderColor: theme.hair }]}>
      <Text style={[s.chainText, { color: theme.mute, fontFamily: theme.mono }]}>{String(DD.chainTag(chain) || chain).toUpperCase()}</Text>
    </View>
  );
}

/** A whole number grouped by thousands as "853,790", whatever the phone's locale
 * (toLocaleString follows it, and a German phone reads "853.790" as 853 dollars). */
export const grp = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** A price change, %: mint up, coral down, as DiDo draws it; '·' when it rounds to 0. */
export function Change({ pct, theme, size = 12 }: { pct: number | null | undefined; theme: Theme; size?: number }) {
  if (pct == null || !Number.isFinite(+pct)) return <Text style={{ color: theme.faint, fontSize: size, fontFamily: theme.mono }}>—</Text>;
  const v = +pct, flat = Math.abs(v) < 0.05;
  return (
    <Text style={{ color: tintOf(v), fontSize: size, fontFamily: theme.mono }} numberOfLines={1}>
      {flat ? '·' : v > 0 ? '▲' : '▼'} {Math.abs(v) >= 1000 ? grp(Math.abs(v)) : Math.abs(v).toFixed(Math.abs(v) >= 100 ? 0 : 1)}%
    </Text>
  );
}

export function Row({ onPress, children, theme, style }: { onPress: () => void; children: React.ReactNode; theme: Theme; style?: ViewStyle }) {
  return (
    <Pressable
      onPress={() => { Haptics.selectionAsync().catch(() => {}); onPress(); }}
      android_ripple={{ color: inkA(theme, 0.08) }}
      style={({ pressed }) => [s.row, { opacity: pressed ? 0.7 : 1 }, style]}
    >
      {children}
    </Pressable>
  );
}

export function Chip({ label, active, onPress, theme }: { label: string; active: boolean; onPress: () => void; theme: Theme }) {
  return (
    <Pressable
      onPress={() => { Haptics.selectionAsync().catch(() => {}); onPress(); }}
      style={[s.chip, { borderColor: active ? theme.ink : theme.hair, backgroundColor: active ? theme.contrastBg : 'transparent' }]}
      hitSlop={6}
    >
      <Text style={[s.chipText, { color: active ? theme.contrastInk : theme.mute, fontFamily: theme.mono }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

export function SectionTitle({ children, theme, right }: { children: React.ReactNode; theme: Theme; right?: React.ReactNode }) {
  return (
    <View style={s.section}>
      <Text style={[s.sectionText, { color: theme.mute, fontFamily: theme.mono }]}>{children}</Text>
      {right}
    </View>
  );
}

export const s = StyleSheet.create({
  chain: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 },
  chainText: { fontSize: 9, letterSpacing: 0.8 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, paddingHorizontal: 18, gap: 12 },
  chip: { height: 32, borderRadius: 16, borderWidth: 1, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontSize: 11.5, letterSpacing: 0.6, textTransform: 'uppercase', whiteSpace: 'nowrap' } as any,
  section: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 22, paddingBottom: 6 },
  sectionText: { fontSize: 10.5, letterSpacing: 1.4, textTransform: 'uppercase' },
});
