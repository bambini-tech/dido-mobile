/* CoinGecko's mark, where the app shows CoinGecko's data (decided 2026-12-09
 * by the owner: CoinGecko is the app's data backbone and says so on screen).
 *
 * A partner's mark, like the wallet logos: shown as CoinGecko publishes it, in
 * its own colours (their API logo, assets/partners/, from their docs' brand
 * assets), and only in the mark's own square or strip. It is never on text, a
 * control or data of ours, and nothing of the app's takes a hue from it
 * (CLAUDE.md, the brand rule's partner-mark exception). */
import React from 'react';
import { Image, Linking, Pressable, StyleSheet, Text } from 'react-native';
import { theme } from './theme';

const MARK = require('../../assets/partners/coingecko-mark.png');
const LOGO = require('../../assets/partners/coingecko-api.png');
const API_PAGE = 'https://www.coingecko.com/en/api';

/** "Data by CoinGecko": the gecko and the words, one tap from CoinGecko's API page. */
export function DataByCoinGecko({ what, style }: { what?: string; style?: any }) {
  return (
    <Pressable onPress={() => { Linking.openURL(API_PAGE).catch(() => {}); }} hitSlop={6} accessibilityRole="link"
      accessibilityLabel={`${what ? `${what}: ` : ''}data by CoinGecko`} style={({ pressed }) => [st.by, { opacity: pressed ? 0.7 : 1 }, style]}>
      <Image source={MARK} style={st.mark} accessibilityIgnoresInvertColors />
      <Text numberOfLines={1} style={st.byTxt}>{what ? `${what} · ` : ''}data by CoinGecko</Text>
    </Pressable>
  );
}

/** CoinGecko's API logo as they publish it (512 x 89), for a section's head. */
export function CoinGeckoLogo({ height = 18 }: { height?: number }) {
  return <Image source={LOGO} style={{ height, width: Math.round(height * 512 / 89) }} resizeMode="contain" accessibilityLabel="CoinGecko API" accessibilityIgnoresInvertColors />;
}

const st = StyleSheet.create({
  by: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  mark: { width: 14, height: 14 },
  byTxt: { color: theme.mute, fontFamily: theme.mono, fontSize: 10.5, flexShrink: 0 },
});
