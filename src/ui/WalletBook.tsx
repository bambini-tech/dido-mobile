/* A wallet's book: its value on every chain, the open PnL against what was
 * paid, the chain filter, each holding one tap from its scan, and what the
 * scan left out (unasked tokens, dust, NFTs, chains not read). Drawn for the
 * person's own portfolio (app/portfolio.tsx) and for any wallet opened from
 * the holder map (app/wallet/[address].tsx). The numbers are the bot's wallet
 * scan (state/book.ts); PnL figures take DiDo's mint and coral (its `.dd-pl`),
 * and only they do. */
import React, { createContext, useContext, useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { DD } from '../engine';
import { setTrust, type Row, type Scan } from '../state/book';
import { ChainTag, TokenLogo, grp } from './bits';
import { openToken, tapFeel } from './field';
import { Glass, Label, Pill } from './glass';
import { DataByCoinGecko } from './partners';
import { inkA, theme, tintOf } from './theme';

export const short = (a: string) => `${a.slice(0, 5)}…${a.slice(-4)}`;
/** How a holding opens its token: over a sheet, the sheet closes first (ui/WalletPane), so the token is never opened behind it. */
export const HoldingOpen = createContext<((chain: string, address: string) => void) | null>(null);
export const usd = (v: number) => (v >= 1e6 ? DD.fmtLarge(v) : `$${v >= 100 ? grp(v) : v.toFixed(2)}`);
const amt = (v: number) => (v >= 1e9 ? `${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : v >= 1 ? v.toFixed(2) : v.toPrecision(3));
const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };

/** A percentage without its sign, short however large (+4200000% reads 42K%). */
export const pctShort = (v: number) => { const a = Math.abs(v); return a >= 1e6 ? `${(a / 1e6).toFixed(1)}M%` : a >= 1e4 ? `${(a / 1e3).toFixed(a >= 1e5 ? 0 : 1)}K%` : `${a.toFixed(a >= 100 ? 0 : 1)}%`; };
/** A PnL figure: DiDo's `.dd-pl`, mint up and coral down, its ▲ / ▼ drawn with it. */
export function PL({ pct, usdv, size = 12 }: { pct: number | null; usdv?: number | null; size?: number }) {
  const v = pct != null ? pct : usdv;
  if (v == null || !isFinite(v)) return null;
  const c = v > 0 ? theme.up : v < 0 ? theme.dn : theme.mute;
  const parts = [usdv != null && isFinite(usdv) ? `${usdv < 0 ? '-' : '+'}${usd(Math.abs(usdv))}` : '', pct != null ? pctShort(pct) : ''].filter(Boolean);
  return <Text numberOfLines={1} style={{ color: c, fontFamily: theme.mono, fontSize: size }}>{v > 0 ? '▲' : v < 0 ? '▼' : '·'} {parts.join(' · ')}</Text>;
}

export function Book({ s, chain, setChain, busy, err, showUnasked, setShowUnasked, theirs }: {
  s: Scan; chain: string | null; setChain: (c: string | null) => void; busy: boolean; err: string; showUnasked: boolean; setShowUnasked: (v: boolean) => void;
  /** someone else's wallet (opened from the holder map): "was paid", and no trusting tokens for it */
  theirs?: boolean;
}) {
  /* a chain picked before a read again that no longer lists it (not read this time, or emptied) is let go: never "$0.00" for a chain that was not read */
  const picked = chain && s.chains.some(c => c.chain === chain) ? chain : null;
  chain = picked;
  const rows = useMemo(() => s.rows.filter(r => (!chain || r.chain === chain) && (!r.unasked || r.trusted)), [s, chain]);
  const unasked = useMemo(() => s.rows.filter(r => r.unasked && !r.trusted && (!chain || r.chain === chain)), [s, chain]);
  const total = chain ? (s.chains.find(c => c.chain === chain) || { total: 0 }).total : s.total;
  const top = rows.slice(0, 6);
  return (
    <>
      <Glass radius={24} style={{ padding: 18 }}>
        <Label>{s.name ? s.name.toUpperCase() : chain ? `ON ${String(DD.chainTag(chain) || chain).toUpperCase()}` : 'EVERY CHAIN'}</Label>
        <Text style={st.total} numberOfLines={1} adjustsFontSizeToFit>{usd(total)}</Text>
        {!chain && s.pnl ? (
          <View style={{ gap: 2 }}>
            <PL pct={s.pnl.pct} usdv={s.pnl.usd} size={14} />
            <Text style={st.small}>open PnL on {s.pnl.n} of {s.pnl.of} holdings, against {usd(s.pnl.basis)} paid</Text>
          </View>
        ) : !chain && s.pnlPending ? <Text style={st.small}>{theirs ? 'reading what was paid…' : 'reading what you paid…'}</Text>
          : !chain ? <Text style={st.small}>no cost basis found for these holdings (received, not bought)</Text> : null}
        {/* the PnL already taken: sold, and counted against what was paid (CoinGecko's) */}
        {!chain && s.realized != null && Math.abs(s.realized) >= 0.5 && (
          <View style={st.taken}>
            <Text style={st.small}>taken</Text>
            <PL pct={null} usdv={s.realized} size={12} />
          </View>
        )}
        {/* where the value sits: the top holdings as one bar, by opacity */}
        {total > 0 && (
          <View style={st.alloc}>
            {top.map((r, i) => <View key={r.chain + r.address + r.symbol} style={{ flex: r.usd, backgroundColor: inkA(theme, 0.9 - i * 0.13) }} />)}
            {total - top.reduce((t, r) => t + r.usd, 0) > 0 && <View style={{ flex: total - top.reduce((t, r) => t + r.usd, 0), backgroundColor: inkA(theme, 0.1) }} />}
          </View>
        )}
        <Text style={[st.small, { marginTop: 8 }]}>{busy ? 'reading again…' : `read ${ago(s.at)}`}{err ? ` · ${err}` : ''}</Text>
        {s.src.cg && <DataByCoinGecko what={s.src.bot ? 'holdings and PnL' : 'wallet'} style={{ marginTop: 8 }} />}
      </Glass>

      {s.chains.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          <Pill small on={!chain} label={`All · ${usd(s.total)}`} onPress={() => { tapFeel(); setChain(null); }} />
          {s.chains.map(c => <Pill key={c.chain} small on={chain === c.chain} label={`${c.label} · ${usd(c.total)}`} onPress={() => { tapFeel(); setChain(c.chain); }} />)}
        </ScrollView>
      )}

      <Glass radius={22} style={{ paddingVertical: 6 }}>
        {rows.length === 0 && <Text style={[st.lead, { padding: 16 }]}>Nothing worth a dollar or more here.</Text>}
        {rows.map((r, i) => <Holding key={r.chain + r.address + r.symbol} r={r} total={total} last={i === rows.length - 1} />)}
      </Glass>

      {(unasked.length > 0 || s.dust > 0 || s.nfts > 0 || s.failed.length > 0 || s.notes.length > 0) && (
        <View style={{ gap: 6, paddingHorizontal: 4 }}>
          {unasked.length > 0 && (
            <Text style={st.small} onPress={() => { tapFeel(); setShowUnasked(!showUnasked); }}>
              {unasked.length} token{unasked.length === 1 ? '' : 's'} sent to this wallet unasked, hidden ({usd(unasked.reduce((t, r) => t + r.usd, 0))}) · {showUnasked ? 'hide' : 'show'}
            </Text>
          )}
          {showUnasked && unasked.length > 0 && (
            <Glass radius={18} style={{ paddingVertical: 4 }}>
              {unasked.map((r, i) => <Holding key={r.chain + r.address} r={r} total={0} last={i === unasked.length - 1} trust={!theirs} />)}
            </Glass>
          )}
          {s.dust > 0 && <Text style={st.small}>{s.dust} more under a dollar each ({usd(s.dustUsd)})</Text>}
          {s.nfts > 0 && <Text style={st.small}>{s.nfts} NFT{s.nfts === 1 ? '' : 's'}: the full scan on analyzer.digitaldon.net shows them</Text>}
          {s.failed.length > 0 && <Text style={st.small}>not read this time: {s.failed.join(', ')}</Text>}
          {s.notes.map((n, i) => <Text key={i} style={st.small}>{n}</Text>)}
        </View>
      )}
    </>
  );
}

export function Holding({ r, total, last, trust }: { r: Row; total: number; last: boolean; trust?: boolean }) {
  const tappable = !r.native && !!r.address;
  const open = useContext(HoldingOpen) || openToken;
  return (
    <Pressable disabled={!tappable || trust} onPress={() => { tapFeel(); open(r.chain, r.address); }}
      style={({ pressed }) => [st.row, !last && st.rowLine, { opacity: pressed ? 0.7 : 1 }]}>
      <TokenLogo uri={r.img} symbol={r.symbol} size={34} theme={theme} />
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={st.sym} numberOfLines={1}>{r.native ? r.symbol : `$${r.symbol.replace(/^\$+/, '')}`}</Text>
          <ChainTag chain={r.chain} theme={theme} />
        </View>
        <Text style={st.sub} numberOfLines={1}>
          {r.amount != null ? amt(r.amount) : ''}{r.px != null ? ` · ${DD.fmtPrice(r.px)}` : ''}{r.ch24 != null && Math.abs(r.ch24) >= 0.05 ? <>{' · '}<Text style={{ color: tintOf(r.ch24) }}>{`${r.ch24 >= 0 ? '+' : '−'}${Math.abs(r.ch24).toFixed(Math.abs(r.ch24) >= 100 ? 0 : 1)}%`}</Text>{' 24h'}</> : null}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 3 }}>
        <Text style={st.val} numberOfLines={1}>{usd(r.usd)}</Text>
        {trust ? (
          <Text style={st.trust} onPress={() => { tapFeel(); setTrust(r, true); }}>TRUST</Text>
        ) : r.pl != null ? <PL pct={r.pl} size={11} /> : total > 0 ? <Text style={st.sub}>{(r.usd / total * 100).toFixed(1)}%</Text> : null}
      </View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  lead: { color: theme.ink, fontSize: 14, lineHeight: 20, opacity: 0.85, textAlign: 'left' },
  small: { color: theme.mute, fontFamily: theme.mono, fontSize: 10.5, lineHeight: 15 },
  total: { color: theme.ink, fontSize: 38, fontWeight: '700', letterSpacing: -0.5, marginTop: 6, marginBottom: 4 },
  taken: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  alloc: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 14, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.line },
  sym: { color: theme.ink, fontSize: 15, fontWeight: '600', flexShrink: 1 },
  sub: { color: theme.mute, fontFamily: theme.mono, fontSize: 11 },
  val: { color: theme.ink, fontFamily: theme.mono, fontSize: 13.5, fontWeight: '600' },
  trust: { color: theme.ink, fontFamily: theme.mono, fontSize: 10.5, letterSpacing: 1.2, fontWeight: '700' },
});
