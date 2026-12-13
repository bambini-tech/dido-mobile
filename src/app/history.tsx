/* The trade history: every buy and sell a connected wallet made in DiDo,
 * DiDo's trade history window (dido/src/trade/sheet.js openHistory) for a
 * thumb. The rows, the totals and the files are DiDo's history.js, extracted
 * unchanged (a row that does not read is left out, never shown half; a CSV
 * cell that would start a formula is defused); this screen reads the pages
 * and draws them.
 *
 * Private: DiDo backend's /v1/history answers only the wallet's own sign-in
 * (a signature, never a transaction). Pages of a hundred, newest first; the
 * export reads every page first (the newest 5,000), then hands the file to
 * Android's share sheet (Drive, mail, Files...). Token names come from the
 * market, read from this phone; one without a name keeps its short address.
 *
 * Side words carry ▲ / ▼ in ink: the history lists trades, not PnL
 * (DigitalDon CLAUDE.md, sixth exception), so it takes no tint.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useTrade, useWallet } from '../trade/useTrade';
import type { Trade } from '../trade';
import { WalletChooser } from '../ui/WalletChooser';
import { goBack, tapFeel } from '../ui/field';
import { short } from '../ui/WalletBook';
import { Glass, Label, Pill } from '../ui/glass';
import { Failed as FailedScreen } from '../ui/Safe';
import { Water } from '../ui/Water';
import { theme } from '../ui/theme';

type Kind = 'evm' | 'solana';
type State = 'nowallet' | 'signin' | 'reading' | 'ready' | 'error';
type Hist = { addr: string | null; state: State; list: any[]; next: string | null; started: boolean; dropped: number; message: string; capped: number };
const EXPORT_MAX = 5000;
const EMPTY: Hist = { addr: null, state: 'reading', list: [], next: null, started: false, dropped: 0, message: '', capped: 0 };

/* ---- words and numbers, display only (history.js's own helpers) ---- */
function money(s: string | number, num: (s: any) => string) {
  const n = Number(s);
  if (!isFinite(n)) return '—';
  return `$${n >= 0.01 || n === 0 ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : num(s)}`;
}
const tile = (v: number) => (v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1000 ? `$${Math.round(v).toLocaleString('en-US')}` : `$${v.toFixed(2)}`);
const when = (t: number) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const PROVIDER: Record<string, string> = { lifi: 'LI.FI', kyber: 'KyberSwap', jupiter: 'Jupiter', relay: 'Relay' };
const route = (r: any) => r.providers.map((p: string) => PROVIDER[p] || p.charAt(0).toUpperCase() + p.slice(1)).join(' + ');
const shortAddr = (a: string) => (String(a).length > 14 ? `${String(a).slice(0, 6)}…${String(a).slice(-4)}` : String(a));

export default function History() {
  const insets = useSafeAreaInsets();
  const trade = useTrade();
  useWallet(); // drawn again when a wallet connects or leaves
  const evm = trade ? trade.WALLET.of('evm') : null, sol = trade ? trade.WALLET.of('solana') : null;
  const [kind, setKind] = useState<Kind | null>(null);
  const k: Kind | null = kind === 'evm' && evm ? 'evm' : kind === 'solana' && sol ? 'solana' : sol ? 'solana' : evm ? 'evm' : null;
  const addr = k === 'evm' ? evm.address : k === 'solana' ? sol.address : null;

  const [h, setH] = useState<Hist>(EMPTY);
  const [busy, setBusy] = useState<null | 'signin' | 'more' | 'csv' | 'json'>(null);
  const [err, setErr] = useState('');
  const ref = useRef<Hist>(EMPTY);
  const seq = useRef(0);
  const names = useRef(new Map<string, string>());
  const put = (o: Partial<Hist>) => { ref.current = Object.assign({}, ref.current, o); setH(ref.current); };

  const ctx = useCallback(() => ({
    symbol: (chain: string, a: string) => names.current.get(`${chain}:${/^0x/i.test(a) ? a.toLowerCase() : a}`) || null,
    chainName: (key: string) => { const c = trade ? trade.chainOf(key) : null; return c ? c.name : key; },
    txUrl: (chain: string, r: string) => (trade ? trade.txUrl(chain, r) : null),
  }), [trade]);

  /** Names for the tokens in the list, from the market (28 a read, as DiDo reads them). */
  async function nameTokens(t: Trade, list: any[]) {
    const want: Record<string, Set<string>> = {};
    for (const r of list) for (const x of [r.token, r.counter]) {
      const key = x && x.chain ? `${x.chain}:${/^0x/i.test(x.address) ? x.address.toLowerCase() : x.address}` : '';
      if (!x || x.symbol || !x.chain || x.address === 'native' || !t.chainOf(x.chain) || names.current.has(key)) continue;
      (want[x.chain] = want[x.chain] || new Set()).add(x.address);
    }
    for (const [c, set] of Object.entries(want)) {
      const pin = t.chainOf(c), all = [...set].slice(0, 280);
      for (let i = 0; i < all.length; i += 28) {
        const part = all.slice(i, i + 28);
        try { await t.API.marketPrices(pin, part[0], null, part.slice(1)); } catch { continue; } // the short address stays
        if (names.current.size > 2000) names.current.clear();
        for (const x of part) { const s = t.API.symbolOf(pin, x); if (s) names.current.set(`${c}:${/^0x/i.test(x) ? x.toLowerCase() : x}`, s); }
      }
    }
  }
  /** The next page (or the first); false when it could not be read. */
  async function page(t: Trade, a: string, me: number): Promise<boolean> {
    const cur = ref.current;
    try {
      const d = await t.API.history(cur.started ? cur.next : null, a);
      if (me !== seq.current) return false;
      // An answer without a list is a failed read, never "no trades".
      if (!d || !Array.isArray(d.trades)) throw new Error('bad_answer');
      const seen = new Set(ref.current.list.map((r: any) => r.id));
      const rows = t.HISTORY.rows(d);
      const got = rows.filter((r: any) => !seen.has(r.id));
      await nameTokens(t, got);
      if (me !== seq.current) return false;
      put({ list: ref.current.list.concat(got), dropped: ref.current.dropped + rows.dropped, next: t.HISTORY.next(d), started: true });
      return true;
    } catch (e: any) {
      if (me !== seq.current) return false;
      if (e && (e.code === 'unauthorized' || e.status === 401)) {
        t.API.signOut(a);
        put({ state: 'signin', list: [], next: null, started: false, dropped: 0, message: 'Your sign-in ran out. Sign in again to see your trades.' });
      } else {
        put({ message: e && e.code === 'rate_limited' ? 'Too many reads in the last minute. Try again in a moment.' : 'Your trades could not be read right now.', ...(ref.current.list.length ? {} : { state: 'error' as State }) });
      }
      return false;
    }
  }
  async function load() {
    const me = ++seq.current;
    ref.current = Object.assign({}, EMPTY, { addr });
    setErr('');
    if (!trade || !addr) { put({ state: 'nowallet' }); return; }
    if (!trade.API.signedInAs(addr)) { put({ state: 'signin' }); return; }
    put({ state: 'reading' });
    await page(trade, addr, me);
    if (me === seq.current && ref.current.state === 'reading') put({ state: 'ready' });
  }
  useEffect(() => { load(); }, [trade, addr]);

  const signIn = async () => {
    if (!trade || !k || busy) return;
    tapFeel(); setBusy('signin'); put({ message: '' });
    const ok = await trade.position.signIn(k);
    setBusy(null);
    if (ok) { load(); return; }
    put({ message: (trade.position.state && trade.position.state.message) || 'Not signed in: your trades stay closed.' });
  };
  const more = async () => {
    if (!trade || !addr || busy) return;
    tapFeel(); setBusy('more'); put({ message: '' });
    await page(trade, addr, seq.current);
    setBusy(null);
  };
  const exportAs = async (what: 'csv' | 'json') => {
    if (!trade || !addr || busy) return;
    tapFeel(); setBusy(what); put({ message: '' }); setErr('');
    const me = seq.current;
    let ok = true;
    while (ok && ref.current.next && ref.current.list.length < EXPORT_MAX) ok = await page(trade, addr, me);
    if (!ok || me !== seq.current) { setBusy(null); return; }
    const list = ref.current.list.slice(0, EXPORT_MAX);
    put({ capped: ref.current.next || ref.current.list.length > EXPORT_MAX ? EXPORT_MAX : 0 });
    const day = new Date().toISOString().slice(0, 10);
    const text = what === 'csv' ? trade.HISTORY.csv(list, ctx()) : trade.HISTORY.json(list, ctx(), addr, Date.now(), ref.current.dropped);
    try {
      const f = new File(Paths.cache, `dido-trades-${addr.slice(0, 6)}${addr.slice(-4)}-${day}.${what}`);
      f.create({ overwrite: true });
      await f.write(text);
      if (!(await Sharing.isAvailableAsync())) throw new Error('no_share');
      await Sharing.shareAsync(f.uri, { mimeType: what === 'csv' ? 'text/csv' : 'application/json', dialogTitle: 'Save or send your DiDo trades' });
      trade.toast(`${list.length} trade${list.length === 1 ? '' : 's'} exported as ${what.toUpperCase()}${ref.current.dropped ? ` · ${ref.current.dropped} could not be read` : ''}`);
    } catch {
      setErr('The file could not be made on this phone.');
    }
    setBusy(null);
  };

  const num = trade ? trade.HISTORY.num : (s: any) => String(s);
  const c = ctx();
  const list = h.list;
  const t = trade && list.length ? trade.HISTORY.totals(list) : null;
  const lost = h.dropped > 0 ? `${h.dropped} trade${h.dropped === 1 ? '' : 's'} could not be shown: the answer did not read. They are not in the export either.` : '';

  let body: React.ReactNode;
  if (!trade) body = <ActivityIndicator color={theme.ink} style={{ marginTop: 30 }} />;
  else if (h.state === 'nowallet' || !addr) {
    body = (
      <Glass solid radius={22} style={st.card}>
        <Text style={st.lead}>Connect your wallet to see the trades it made in DiDo.</Text>
        <WalletChooser trade={trade} onError={setErr} />
        {trade.evmWallets().length > 0 && (<><Label>OR CONNECT AN EVM WALLET</Label><WalletChooser trade={trade} kind="evm" onError={setErr} /></>)}
      </Glass>
    );
  } else if (h.state === 'signin') {
    body = (
      <Glass solid radius={22} style={st.card}>
        <Text style={st.lead}>Your trades are private: only your wallet can open them. Sign in with it to see them. It is a signature, never a transaction, and costs nothing.</Text>
        {!!h.message && <Text style={st.said}>{h.message}</Text>}
        <Primary label={busy === 'signin' ? 'Waiting for your wallet…' : 'Sign in with your wallet'} disabled={!!busy} onPress={signIn} />
      </Glass>
    );
  } else if (!list.length) {
    body = (
      <Glass radius={22} style={st.card}>
        {h.state === 'reading' ? <ActivityIndicator color={theme.ink} /> : null}
        <Text style={st.lead}>{h.state === 'reading' ? 'Reading your trades…' : h.state === 'error' ? (h.message || 'Your trades could not be read right now.') : lost || 'No trades yet. Every buy and sell you make in DiDo shows up here, ready to export.'}</Text>
        {(h.state === 'error' || !!lost) && <Pill small label="Try again" onPress={() => { tapFeel(); load(); }} style={{ alignSelf: 'flex-start' }} />}
      </Glass>
    );
  } else {
    body = (
      <>
        {t && (
          <View style={st.sum}>
            <Tile v={String(t.done)} k={h.next ? 'trades shown' : t.done === 1 ? 'trade' : 'trades'} />
            <Tile v={tile(t.bought + t.sold)} k="volume" />
            <Tile v={tile(t.bought)} k={`bought · ${t.buys}`} />
            <Tile v={tile(t.sold)} k={`sold · ${t.sells}`} />
            <Tile v={tile(t.fees)} k="DiDo fees" />
          </View>
        )}
        <Glass radius={22} style={{ paddingHorizontal: 14 }}>
          {list.map((r: any, i: number) => <Row key={r.id} r={r} last={i === list.length - 1} c={c} num={num} status={trade.HISTORY.STATUS} />)}
        </Glass>
        {!!h.next && <Pill small label={busy === 'more' ? 'Reading…' : 'Show older trades'} disabled={!!busy} onPress={more} style={{ alignSelf: 'center' }} />}
        {!!h.message && <Text style={st.said}>{h.message}</Text>}
        {!!lost && <Text style={st.said}>{lost}</Text>}
        <View style={st.export}>
          <Primary label={busy === 'csv' ? 'Preparing…' : 'Export CSV'} disabled={!!busy} onPress={() => exportAs('csv')} flex />
          <Ghost label={busy === 'json' ? 'Preparing…' : 'Export JSON'} disabled={!!busy} onPress={() => exportAs('json')} />
        </View>
        <Text style={st.hint}>{busy === 'csv' || busy === 'json' ? 'Reading every trade for the file…' : `Every trade${h.capped ? ` (the newest ${h.capped})` : ''}, for your own books. CSV opens in Excel, Numbers or Google Sheets.`}</Text>
      </>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <Water />
      <View style={[st.bar, { paddingTop: insets.top + 8 }]}>
        <Pill small label="Close" onPress={() => { tapFeel(); goBack(); }} />
        <Text style={st.title}>TRADE HISTORY</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 40, gap: 14 }}>
        <Text style={st.intro}>Every buy and sell {addr ? <Text style={st.mono}>{shortAddr(addr)}</Text> : 'your wallet'} made in DiDo, with what paid for it, where, and its transaction.</Text>
        {evm && sol && (
          <View style={st.chips}>
            {(['solana', 'evm'] as const).map(x => (
              <Pressable key={x} disabled={!!busy} onPress={() => { tapFeel(); setKind(x); }} style={[st.wchip, k === x && { borderColor: theme.ink }]} accessibilityRole="tab" accessibilityState={{ selected: k === x }}>
                {k === x && <View style={st.liveDot} />}
                <Text style={st.wchipTxt} numberOfLines={1}>{x === 'evm' ? 'EVM' : 'SOL'} {short((x === 'evm' ? evm : sol).address)}</Text>
              </Pressable>
            ))}
          </View>
        )}
        {body}
        {!!err && <Text style={st.said}>{err}</Text>}
      </ScrollView>
    </View>
  );
}

/* One trade: what went in and out, on which network, the price, the fee, the route and its transactions. */
function Row({ r, last, c, num, status }: { r: any; last: boolean; c: any; num: (s: any) => string; status: Record<string, string> }) {
  const nameOf = (a: any) => (!a ? '?' : a.symbol || c.symbol(a.chain, a.address) || shortAddr(a.address));
  const chainOf = (key: string | null) => (key ? c.chainName(key) : 'another network');
  const tok = `${r.token.amount !== null ? `${num(r.token.amount)} ` : ''}$${nameOf(r.token)}`;
  const o = r.counter;
  const other = o ? `${o.amount !== null ? `${num(o.amount)} ` : ''}${nameOf(o)}${o.chain !== r.token.chain ? ` on ${chainOf(o.chain)}` : ''}` : '';
  const stw = status[r.status] || r.status;
  const facts = [when(r.at), r.price !== null ? `$${num(r.price)} each` : '', `fee ${money(r.fee, num)}`, r.providers.length ? `via ${route(r)}` : ''].filter(Boolean).join(' · ');
  return (
    <View style={[st.row, !last && st.rowLine, stw !== 'done' && { opacity: 0.55 }]}>
      <View style={st.l1}>
        <Text style={st.side} numberOfLines={1}>{r.side === 'buy' ? '▲ Bought' : '▼ Sold'}</Text>
        <Text style={st.tok} numberOfLines={1}>{tok}</Text>
        <Text style={st.usd} numberOfLines={1}>{money(r.usd, num)}</Text>
      </View>
      <Text style={st.l2}>on {chainOf(r.token.chain)}{other ? ` · ${r.side === 'buy' ? 'paid with' : 'received'} ${other}` : ''}{r.cross ? ' · cross-chain' : ''}{stw !== 'done' ? ` · ${stw}` : ''}</Text>
      <Text style={st.l3}>{facts}</Text>
      {r.txs.length > 0 && (
        <View style={st.txs}>
          {r.txs.map((x: any, i: number) => {
            const url = c.txUrl(x.chain, x.ref);
            return url ? (
              <Pressable key={`${x.ref}-${i}`} hitSlop={8} onPress={() => { tapFeel(); Linking.openURL(url).catch(() => {}); }} accessibilityRole="link" accessibilityLabel={`The transaction on ${chainOf(x.chain)}'s explorer`}>
                <Text style={st.tx}>{r.txs.length > 1 ? `tx ${i + 1}` : 'tx'} ↗</Text>
              </Pressable>
            ) : null;
          })}
        </View>
      )}
    </View>
  );
}

function Tile({ v, k }: { v: string; k: string }) {
  return (
    <Glass radius={16} style={st.tile}>
      <Text style={st.tileV} numberOfLines={1} adjustsFontSizeToFit>{v}</Text>
      <Text style={st.tileK} numberOfLines={1}>{k}</Text>
    </Glass>
  );
}
function Primary({ label, onPress, disabled, flex }: { label: string; onPress: () => void; disabled?: boolean; flex?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [st.primary, flex && { flex: 1 }, { opacity: disabled ? 0.55 : pressed ? 0.85 : 1 }]}>
      <Text style={st.primaryTxt} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}
function Ghost({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [st.ghost, { opacity: disabled ? 0.55 : pressed ? 0.7 : 1 }]}>
      <Text style={st.ghostTxt} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  return <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: 60 }}><FailedScreen name="The trade history" error={error} retry={retry} /></View>;
}

const st = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingBottom: 4 },
  title: { color: theme.ink, fontFamily: theme.mono, fontSize: 12, letterSpacing: 2, fontWeight: '600' },
  intro: { color: theme.mute, fontSize: 13, lineHeight: 19 },
  mono: { fontFamily: theme.mono, color: theme.ink },
  card: { padding: 18, gap: 12 },
  lead: { color: theme.ink, fontSize: 14, lineHeight: 20, opacity: 0.85 },
  said: { color: theme.ink, fontSize: 12.5, lineHeight: 18 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  wchip: { height: 30, borderRadius: 15, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.glassLine, backgroundColor: theme.pane, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  wchipTxt: { color: theme.ink, fontFamily: theme.mono, fontSize: 11, letterSpacing: 0.6, flexShrink: 0 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: theme.ink },
  sum: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { flexGrow: 1, flexBasis: '30%', paddingVertical: 10, paddingHorizontal: 12, gap: 2 },
  tileV: { color: theme.ink, fontFamily: theme.mono, fontSize: 15, fontWeight: '700' },
  tileK: { color: theme.mute, fontFamily: theme.mono, fontSize: 9.5, letterSpacing: 0.8 },
  row: { paddingVertical: 12, gap: 3 },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.glassLine },
  l1: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  side: { color: theme.mute, fontFamily: theme.mono, fontSize: 11, letterSpacing: 0.4, flexShrink: 0 },
  tok: { color: theme.ink, fontSize: 14, fontWeight: '700', flex: 1 },
  usd: { color: theme.ink, fontFamily: theme.mono, fontSize: 13.5, flexShrink: 0 },
  l2: { color: theme.ink, fontSize: 12.5, lineHeight: 17, opacity: 0.8 },
  l3: { color: theme.mute, fontFamily: theme.mono, fontSize: 10.5, lineHeight: 15 },
  txs: { flexDirection: 'row', gap: 14, marginTop: 2 },
  tx: { color: theme.ink, fontFamily: theme.mono, fontSize: 11, textDecorationLine: 'underline' },
  export: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  primary: { height: 46, borderRadius: 23, backgroundColor: theme.contrastBg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  primaryTxt: { color: theme.contrastInk, fontFamily: theme.mono, fontSize: 12.5, letterSpacing: 1.2, fontWeight: '700' },
  ghost: { height: 46, borderRadius: 23, borderWidth: 1, borderColor: theme.glassLine, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  ghostTxt: { color: theme.ink, fontFamily: theme.mono, fontSize: 12.5, letterSpacing: 1.2 },
  hint: { color: theme.mute, fontFamily: theme.mono, fontSize: 10.5, lineHeight: 15, textAlign: 'center' },
});
