/* Choosing a wallet, the same on every screen that connects one (the trade
 * sheet, the portfolio). `kind` says which: Solana (below) or EVM, whose
 * wallet apps are reached over WalletConnect (trade/wc.ts): MetaMask and
 * Trust Wallet first, Rainbow, Coinbase Wallet, OKX Wallet and any other
 * WalletConnect wallet under them.
 *
 * Solana:
 * Any Android phone, not only the Seeker (decided 2026-12-07):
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

/* Phantom (and Solflare) reach native apps by their app links, which carry
   their Solana account only (docs.phantom.com: "Currently only Solana is
   supported for deeplinks"), and Phantom documents no WalletConnect. So the
   EVM side says so plainly instead of letting a person look for Phantom
   there (decided 2026-12-13: say it, rather than send them to a browser). */
const EVM_PHANTOM_NOTE = 'Phantom and Solflare connect their Solana account only. For EVM tokens, connect MetaMask, Trust, Rainbow, Coinbase or OKX here.';

export function WalletChooser(props: {
  trade: Trade;
  /** which kind of wallet: Solana (the default) or EVM */
  kind?: 'solana' | 'evm';
  onConnected?: (address: string) => void;
  onError?: (message: string) => void;
}) {
  return props.kind === 'evm' ? <EvmChooser {...props} /> : <SolanaChooser {...props} />;
}

/* EVM: the wallet apps by name, over WalletConnect. */
function EvmChooser({ trade, onConnected, onError }: {
  trade: Trade;
  onConnected?: (address: string) => void;
  onError?: (message: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const list = trade.evmWallets ? trade.evmWallets() : [];
  if (!list.length) return <Text style={s.note}>EVM wallets are not available right now. Try again in a moment.</Text>;
  const main = list.slice(0, 2), more = list.slice(2);
  const go = async (c: { name: string; pkg: string | null; uuid: string }) => {
    Haptics.selectionAsync().catch(() => {});
    setBusy(c.name); setMissing(null);
    try {
      const a = await trade.WALLET.connectEvm(c.uuid);
      onConnected && onConnected(a);
    } catch (e: any) {
      if (isNoWallet(e)) setMissing(c.name);
      else if (!e || (e.code !== 'rejected' && e.code !== 'stale' && e.code !== 4001 && !/cancel|reject/i.test(String(e.message || '')))) onError && onError(String((e && e.message) || 'The wallet did not connect.'));
    } finally { setBusy(null); }
  };
  return (
    <View style={s.wrap}>
      {main.map(c => (
        <View key={c.uuid} style={{ gap: 6 }}>
          <Pressable disabled={!!busy} onPress={() => go(c)} accessibilityRole="button" accessibilityLabel={`Connect ${c.name}`}
            style={({ pressed }) => [s.main, { opacity: busy && busy !== c.name ? 0.4 : pressed ? 0.8 : 1 }]}>
            {busy === c.name ? <ActivityIndicator color={T.contrastInk} /> : <Text style={s.mainTxt} numberOfLines={1}>{c.name.toUpperCase()}</Text>}
          </Pressable>
          {missing === c.name && <Missing c={c} />}
        </View>
      ))}
      {busy && <Text style={s.note}>Approve in {busy === 'Other EVM wallet' ? 'your wallet' : busy}, then come back to DiDo.</Text>}
      <View style={s.moreRow}>
        {more.map(c => (
          <Pressable key={c.uuid} disabled={!!busy} onPress={() => go(c)} accessibilityRole="button" accessibilityLabel={`Connect ${c.name}`}
            style={({ pressed }) => [s.more, { opacity: busy && busy !== c.name ? 0.4 : pressed ? 0.75 : 1 }]}>
            {busy === c.name ? <ActivityIndicator color={T.ink} /> : <Text style={s.moreTxt} numberOfLines={1}>{c.name}</Text>}
          </Pressable>
        ))}
      </View>
      {more.map(c => (missing === c.name ? <Missing key={c.uuid} c={c} /> : null))}
      <Text style={s.note}>Over WalletConnect: the wallet app opens, you approve there. Other EVM wallet: any WalletConnect wallet on this phone.</Text>
      <Text style={s.note}>{EVM_PHANTOM_NOTE}</Text>
    </View>
  );
}

function SolanaChooser({ trade, onConnected, onError }: {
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

function Missing({ c }: { c: { name: string; pkg: string | null; via?: string } }) {
  if (!c.pkg) {
    return <Text style={s.note}>{c.via === 'mwa' ? 'No wallet app with Mobile Wallet Adapter answered on this phone. Phantom or Solflare work on any phone.' : 'No WalletConnect wallet app answered on this phone. MetaMask or Trust Wallet work on any phone.'}</Text>;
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
