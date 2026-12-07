/* Choosing a Solana wallet, the same on every screen that connects one (the
 * trade sheet, the portfolio).
 *
 * Any Android phone first (owner, 2026-12-07: "we need to be easy to use and
 * connect with all kinds of phones, not only solana seeker phones"):
 *   - Phantom and Solflare by name, through their own app links
 *     (trade/deeplink.ts): the wallet opens, the person approves, the app
 *     comes back by itself.
 *   - "Other wallet": Mobile Wallet Adapter (trade/mwa.ts), for any other
 *     Solana wallet app that speaks it.
 * On a Seeker, its Seed Vault (Mobile Wallet Adapter) leads, with Phantom
 * and Solflare under it.
 *
 * A wallet that is not installed says so on its own button, with a way to
 * the Play Store. */
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import type { Trade } from '../trade';
import { IS_SEEKER, getWalletApp, isNoWallet } from '../state/device';
import { theme as T } from './theme';

type Choice = { name: string; pkg: string | null; via: 'link' | 'mwa' };

export function WalletChooser({ trade, onConnected, onError }: {
  trade: Trade;
  onConnected?: (address: string) => void;
  /** a failure worth saying (a cancel is not one) */
  onError?: (message: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const list: Choice[] = trade.solanaWallets ? [...trade.solanaWallets] : [{ name: trade.mwaName, pkg: null, via: 'mwa' }];
  const mwa = list.find(c => c.via === 'mwa');
  const links = list.filter(c => c.via === 'link');
  const main = IS_SEEKER && mwa ? [mwa] : links;
  const more = IS_SEEKER && mwa ? links : mwa ? [mwa] : [];

  const go = async (c: Choice) => {
    Haptics.selectionAsync().catch(() => {});
    setBusy(c.name); setMissing(null);
    try {
      const a = await trade.WALLET.connectSolana(c.name);
      onConnected && onConnected(a);
    } catch (e: any) {
      if (isNoWallet(e)) setMissing(c.name);
      else if (!e || (e.code !== 'rejected' && e.code !== 4001 && !/cancel|reject/i.test(String(e.message || '')))) onError && onError(String((e && e.message) || 'The wallet did not connect.'));
    } finally { setBusy(null); }
  };
  const label = (c: Choice) => (c.via === 'mwa' ? (IS_SEEKER ? 'Seed Vault' : 'Other wallet') : c.name);

  return (
    <View style={s.wrap}>
      {main.map(c => (
        <View key={c.name} style={{ gap: 6 }}>
          <Pressable disabled={!!busy} onPress={() => go(c)} accessibilityRole="button" accessibilityLabel={`Connect ${label(c)}`}
            style={({ pressed }) => [s.main, { opacity: busy && busy !== c.name ? 0.4 : pressed ? 0.8 : 1 }]}>
            {busy === c.name ? <ActivityIndicator color={T.contrastInk} /> : <Text style={s.mainTxt}>{label(c).toUpperCase()}</Text>}
          </Pressable>
          {missing === c.name && <Missing c={c} />}
        </View>
      ))}
      {busy && <Text style={s.note}>Approve in {busy === trade.mwaName ? (IS_SEEKER ? 'Seed Vault' : 'your wallet') : busy}, then you come straight back here.</Text>}
      {more.length > 0 && (
        <View style={s.moreRow}>
          {more.map(c => (
            <Pressable key={c.name} disabled={!!busy} onPress={() => go(c)} accessibilityRole="button" accessibilityLabel={`Connect ${label(c)}`}
              style={({ pressed }) => [s.more, { opacity: busy && busy !== c.name ? 0.4 : pressed ? 0.75 : 1 }]}>
              {busy === c.name ? <ActivityIndicator color={T.ink} /> : <Text style={s.moreTxt}>{label(c)}</Text>}
            </Pressable>
          ))}
        </View>
      )}
      {more.map(c => (missing === c.name ? <Missing key={c.name} c={c} /> : null))}
      {!IS_SEEKER && mwa && <Text style={s.note}>Other wallet: any Solana wallet app with Mobile Wallet Adapter.</Text>}
    </View>
  );
}

function Missing({ c }: { c: Choice }) {
  if (!c.pkg) {
    return <Text style={s.note}>No wallet app with Mobile Wallet Adapter answered on this phone. Phantom or Solflare work on any phone.</Text>;
  }
  return (
    <View style={s.missing}>
      <Text style={[s.note, { flex: 1 }]}>{c.name} is not on this phone yet.</Text>
      <Pressable onPress={() => getWalletApp(c.pkg!)} hitSlop={8} style={({ pressed }) => [s.get, { opacity: pressed ? 0.7 : 1 }]}>
        <Text style={s.getTxt}>GET {c.name.toUpperCase()}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 10 },
  main: { height: 48, borderRadius: 24, backgroundColor: T.contrastBg, alignItems: 'center', justifyContent: 'center' },
  mainTxt: { color: T.contrastInk, fontFamily: T.mono, fontSize: 13, letterSpacing: 1.4, fontWeight: '700' },
  moreRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  more: { height: 38, paddingHorizontal: 16, borderRadius: 19, borderWidth: StyleSheet.hairlineWidth, borderColor: T.glassLine, backgroundColor: T.pane, alignItems: 'center', justifyContent: 'center' },
  moreTxt: { color: T.ink, fontFamily: T.mono, fontSize: 12, letterSpacing: 0.8 },
  note: { color: T.mute, fontFamily: T.mono, fontSize: 10.5, lineHeight: 15 },
  missing: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  get: { height: 30, paddingHorizontal: 12, borderRadius: 15, borderWidth: StyleSheet.hairlineWidth, borderColor: T.ink, justifyContent: 'center' },
  getTxt: { color: T.ink, fontFamily: T.mono, fontSize: 10.5, letterSpacing: 1, fontWeight: '700' },
});
