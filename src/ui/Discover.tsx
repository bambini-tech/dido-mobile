/* The home's Discover section: CoinGecko's lists across every chain the app
 * offers (data/discover.ts), under CoinGecko's own logo. A row is the token's
 * logo, ticker and chain, its price and day's change, and the volume and
 * liquidity behind it; a tap opens its page. The day's change takes the
 * mint / coral (tintOf); everything else is ink. */
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { DD } from '../engine';
import { discoverTabs, readDiscover, type DiscoverKind } from '../data/discover';
import { marketBus } from '../data/config';
import type { Pair } from '../data/pipeline';
import { TokenLogo } from './bits';
import { Glass, Label, Pill } from './glass';
import { CoinGeckoLogo, DataByCoinGecko } from './partners';
import { theme, tintOf } from './theme';

const pct = (v: number | null | undefined) => (v == null || !isFinite(+v) ? '–' : `${Math.abs(+v) < 0.05 ? '·' : +v > 0 ? '▲' : '▼'} ${Math.abs(+v) >= 1000 ? `${Math.round(Math.abs(+v)).toLocaleString('en-US')}` : Math.abs(+v).toFixed(Math.abs(+v) >= 100 ? 0 : 1)}%`);
const big = (v: number | null | undefined) => (v == null || !(v > 0) ? '–' : DD.fmtLarge(v));
const ago = (t: number | null | undefined) => {
  if (!t) return '';
  const h = Math.max(0, (Date.now() - t) / 3600000);
  return h < 1 ? `${Math.max(1, Math.round(h * 60))}m old` : h < 48 ? `${Math.round(h)}h old` : `${Math.round(h / 24)}d old`;
};

/** `tick` changes on a pull to refresh: the open list reads again. */
export function Discover({ tick }: { tick: number }) {
  useSyncExternalStore(marketBus.subscribe, marketBus.get);   // the relay turned on after the first draw: its tabs show
  const tabs = discoverTabs();
  const [kind, setKind] = useState<DiscoverKind>('trending');
  const [rows, setRows] = useState<Pair[] | null>(null);
  const [err, setErr] = useState('');
  const run = useRef(0);
  const load = useCallback((k: DiscoverKind, fresh: boolean) => {
    const me = ++run.current;
    setErr('');
    readDiscover(k, fresh)
      .then((r) => { if (me === run.current) setRows(r); })
      // a read again that fails keeps the list it had; only an empty one says CoinGecko did not answer
      .catch((e) => { if (me === run.current) { setRows(had => (fresh && had && had.length ? had : [])); setErr(String((e && e.message) || e)); } });
  }, []);
  const shown = tabs.some(t => t.kind === kind) ? kind : 'trending';
  // a tab that left (the relay resting) takes its list with it: Trending is read, never another tab's rows under its name
  useEffect(() => { if (shown !== kind) setKind(shown); }, [shown, kind]);
  useEffect(() => { setRows(null); load(kind, false); }, [kind]);
  useEffect(() => { if (tick) load(kind, true); }, [tick]);
  return (
    <View style={{ marginTop: 22 }}>
      {/* centred like every other section's label, CoinGecko's logo beside it */}
      <View style={st.discHead}>
        <Label>Discover</Label>
        <CoinGeckoLogo height={14} />
      </View>
      {tabs.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.discTabs}>
          {tabs.map(t => (
            <Pill key={t.kind} small label={t.label} on={shown === t.kind}
              onPress={() => { Haptics.selectionAsync().catch(() => {}); if (t.kind !== kind) setKind(t.kind); }} />
          ))}
        </ScrollView>
      )}
      <Glass radius={22} style={st.discCard}>
        {rows == null && <View style={st.discWait}><ActivityIndicator color={theme.mute} /></View>}
        {rows && !rows.length && (
          <View style={st.discWait}>
            <Text style={st.discNote}>{err ? 'CoinGecko did not answer just now.' : 'Nothing on this list right now.'}</Text>
            {!!err && <Pill small label="Read again" onPress={() => { setRows(null); load(kind, true); }} />}
          </View>
        )}
        {rows && rows.map((p, i) => <Row key={`${p.chainId}:${p.baseToken.address}`} p={p} kind={shown} first={i === 0} />)}
        <DataByCoinGecko what={shown === 'searched' ? 'most searched' : shown} style={{ marginTop: 8, marginLeft: 4 }} />
      </Glass>
    </View>
  );
}

function Row({ p, kind, first }: { p: Pair; kind: DiscoverKind; first: boolean }) {
  const sym = String(p.baseToken.symbol || '?').replace(/^\$/, '');
  const chg = p.priceChange ? p.priceChange.h24 : null;
  const sub = `${String(DD.chainTag(p.chainId) || p.chainId).toUpperCase()} · VOL ${big(p.volume && p.volume.h24)} · LIQ ${big(p.liquidity && p.liquidity.usd)}${kind === 'new' ? ` · ${ago(p.pairCreatedAt)}` : ''}`;
  return (
    <Pressable onPress={() => { Haptics.selectionAsync().catch(() => {}); router.push({ pathname: '/token/[chain]/[address]', params: { chain: p.chainId, address: p.baseToken.address } }); }}
      style={({ pressed }) => [st.discRow, !first && st.discRowLine, { opacity: pressed ? 0.7 : 1 }]}
      accessibilityRole="button" accessibilityLabel={`Open $${sym}`}>
      <TokenLogo uri={(p.info || {}).imageUrl} symbol={sym} size={30} theme={theme} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={st.discSym} numberOfLines={1}>${sym}</Text>
        <Text style={st.discSub} numberOfLines={1}>{sub}</Text>
      </View>
      <View style={st.discRight}>
        <Text style={st.discPx} numberOfLines={1}>{p.priceUsd != null ? DD.fmtPrice(+p.priceUsd) : '–'}</Text>
        {p.priceUsd != null && <Text style={[st.discChg, { color: tintOf(chg) }]} numberOfLines={1}>{pct(chg)}</Text>}
      </View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  discHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 8 },
  discTabs: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 12, gap: 6, marginBottom: 8 },
  discCard: { marginHorizontal: 12, paddingHorizontal: 12, paddingVertical: 8 },
  discWait: { paddingVertical: 22, alignItems: 'center', gap: 10 },
  discNote: { color: theme.mute, fontSize: 13 },
  discRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 },
  discRowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.line },
  discSym: { color: theme.ink, fontSize: 14, fontWeight: '600' },
  discSub: { color: theme.mute, fontFamily: theme.mono, fontSize: 10, marginTop: 2, letterSpacing: 0.3 },
  discRight: { alignItems: 'flex-end', flexShrink: 0 },
  discPx: { color: theme.ink, fontFamily: theme.mono, fontSize: 12.5 },
  discChg: { fontFamily: theme.mono, fontSize: 11, marginTop: 2 },
});
