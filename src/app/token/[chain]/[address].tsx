/* The token: DiDo's token page for a thumb (decided 2026-12-07, concept "map
 * ground + sheet"). The live holder map is the ground of the screen, under
 * the token's band; a sheet rests over it at its peek with the price, the
 * market cap, Buy and Sell. Drag the sheet up for more, by half or to the
 * top, and swipe sideways through its pages: the chart, the holders, the
 * safety checks, the pool, and the plan, which opens on DiDo's verdict. The water
 * takes the token's own colours. The engine is DigitalDon's own, so every
 * figure here matches the bot, the Web Analyzer and DiDo for the same token.
 * Each part sits in its own boundary: a part that fails shows its error, not
 * a blank. */
import { Failed as FailedScreen } from '../../../ui/Safe';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Modal, Pressable, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, Extrapolation, FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Canvas, Path, Skia } from '@shopify/react-native-skia';
import { DD, type Frame } from '../../../engine';
import { BOT_API, SUPPORTED, TIMEFRAMES, chainOn, type Timeframe } from '../../../data/config';
import { getJsonOnce } from '../../../data/http';
import { analyzePair, fetchChartOhlcv, findPinned, infoFor, type Read } from '../../../data/pipeline';
import { heldPair } from '../../../state/pairs';
import { absorb, isWatched, toggleWatch, useWatch } from '../../../state/watch';
import { signal } from '../../../data/board';
import { opened } from '../../../state/recent';
import { Glass, Pill } from '../../../ui/glass';
import { Safe } from '../../../ui/Safe';
import { MapGround, holderFacts, pc, useHolders, type Holders, type MapCmd } from '../../../ui/HolderMap';
import { Sheet, stopY } from '../../../ui/Sheet';
import { WalletSheet, type WalletAsk } from '../../../ui/WalletPane';
import { Water } from '../../../ui/Water';
import { FullButton, WIN } from '../../../ui/Window';
import { CandleChart, type Zone } from '../../../ui/Chart';
import { Change, ChainTag, TokenLogo } from '../../../ui/bits';
import { type Theme, inkA, useTheme, theme as THEME } from '../../../ui/theme';
import { TradeSheet } from '../../../ui/TradeSheet';
import { PositionLine, PositionSheet } from '../../../ui/PositionSheet';
import { DataByCoinGecko } from '../../../ui/partners';
import { cgTokenInfo, type CgInfo } from '../../../data/cginfo';
import { leaveTokenOnScreen, setTokenOnScreen, tradesChain } from '../../../trade';
import { goBack } from '../../../ui/field';
import { useTrade } from '../../../trade/useTrade';

const TFS = Object.keys(TIMEFRAMES) as Timeframe[];
const PAGES = ['chart', 'holders', 'safety', 'pool', 'plan'] as const;
const BAR_H = 60;          // the token's band
const PEEK_GUESS = 214;    // the peek's height until it is measured

/* The token ground: the token's two colours, read from its logo by the bot
   (one image read per logo there, then memory; here, memory for the session). */
const tints = new Map<string, [string, string?] | null>();
async function tintOf(url: string): Promise<[string, string?] | null> {
  if (tints.has(url)) return tints.get(url)!;
  let v: [string, string?] | null = null;
  try {
    const j = await getJsonOnce(`${BOT_API}/api/token-tint?u=${encodeURIComponent(url)}`, 8000);
    const c = j && j.ok && j.data && Array.isArray(j.data.colors) ? j.data.colors.filter((x: string) => /^#[0-9a-f]{6}$/i.test(x)) : [];
    v = c.length ? [c[0], c[1]] : null;
  } catch { v = null; }
  if (tints.size > 200) tints.clear();
  tints.set(url, v);
  return v;
}
const planOf = (res: any, h: 'st' | 'lt') => {
  const lo = h === 'st' ? res.stEntryLow : res.ltEntryLow, hi = h === 'st' ? res.stEntryHigh : res.ltEntryHigh, tp = h === 'st' ? res.stTpLow : res.ltTpLow;
  return lo != null && hi != null && tp != null ? { lo, hi, tp } : null;
};
const why = (e: any) => String((e && e.message) || e || 'unknown error').slice(0, 160);

/* DiDo's verdict at the live price, in words: read from the engine's result,
   nothing computed anew. */
function verdictOf(res: any, info: any): { head: string; body: string; h: 'st' | 'lt' } | null {
  if (!res) return null;
  const h: 'st' | 'lt' = planOf(res, 'st') ? 'st' : 'lt';
  const p = planOf(res, h);
  const px = +info.price_usd || null;
  const sig = signal({ score: res.score, price: px, st: planOf(res, 'st'), lt: planOf(res, 'lt'), native: !!res.native }, px, h);
  const f = (v: number) => DD.fmtPrice(v);
  const when = h === 'st' ? 'a trade of about a day' : 'a trade of a few weeks';
  let body = '';
  if (sig.k === 'go' && p) body = `The price sits in DiDo's buy zone (${f(p.lo)}–${f(p.hi)}) for ${when}. The plan sells at ${f(p.tp)}, ${Math.round((p.tp / (px || p.hi) - 1) * 100)}% above today's price.`;
  else if (sig.word === 'wait for a dip' && p) body = `The price is ${sig.why.replace(' above zone', '')} above where DiDo would buy for ${when} (${f(p.lo)}–${f(p.hi)}). Wait for it to come down; the plan sells at ${f(p.tp)}.`;
  else if (sig.word === 'past the sell level' && p) body = `The price is already past the plan's sell level (${f(p.tp)}). Buying now chases a move that has happened.`;
  else if (sig.k === 'under' && p) body = `The price fell under DiDo's buy zone (${f(p.lo)}–${f(p.hi)}): the plan is out of date until the next read.`;
  else if (sig.word === 'not a buy') body = `DiDo scores it ${res.score} of 100. Under 55 it is not a buy, whatever the chart looks like.`;
  else if (sig.word === 'no setup') body = res.native ? 'Our own token: DiDo sets no trade plan for it.' : 'The price has no clear range to trade right now.';
  else body = sig.why;
  return { head: sig.word.charAt(0).toUpperCase() + sig.word.slice(1), body, h };
}

/* The safety checks DiDo's band shows on dido.surf (honeypot, mint, freeze,
   owner, tax), as questions. Missing is "?", never "safe". */
type Check = { q: string; a: string; state: 'ok' | 'bad' | 'none'; cg?: boolean };
function checksOf(holders: Holders | null, cg: CgInfo | null): Check[] {
  const sec = (holders && holders.base && holders.base.security) || null;
  if (!sec && !cg) return [];
  const s: any = sec || {};
  const tri = (v: any, q: string, ok: string, bad: string): Check => v === true ? { q, a: ok, state: 'ok' } : v === false ? { q, a: bad, state: 'bad' } : { q, a: 'no data', state: 'none' };
  // CoinGecko answers only where DigitalDon's read has none (`cg: true` credits it)
  const fill = (own: Check, v: boolean | null, okA: string, badA: string): Check =>
    own.state !== 'none' || v == null ? own : v ? { q: own.q, a: badA, state: 'bad', cg: true } : { q: own.q, a: okA, state: 'ok', cg: true };
  const out: Check[] = [];
  out.push(fill(s.honeypot === 'yes' ? { q: 'Can you sell it?', a: 'honeypot', state: 'bad' } : s.honeypot === 'no' ? { q: 'Can you sell it?', a: 'sells ok', state: 'ok' } : { q: 'Can you sell it?', a: 'no data', state: 'none' },
    cg ? cg.honeypot : null, 'sells ok', 'honeypot'));
  out.push(fill(tri(s.renounced_mint, 'Can more be minted?', 'mint off', 'can mint'), cg ? cg.mint : null, 'mint off', 'can mint'));
  out.push(fill(tri(s.renounced_freeze, 'Can your tokens be frozen?', 'freeze off', 'can freeze'), cg ? cg.freeze : null, 'freeze off', 'can freeze'));
  const sec2 = s;
  if (sec2.owner_renounced != null) out.push(tri(sec2.owner_renounced, 'Does someone own the contract?', 'renounced', 'owned'));
  const tax = [sec2.buy_tax, sec2.sell_tax].map((t: any) => (t == null || t === '') ? null : +t);
  if (tax[0] != null || tax[1] != null) {
    const m = Math.max(tax[0] || 0, tax[1] || 0), hi = m <= 1 ? m * 100 : m;
    out.push({ q: 'Does it take a tax?', a: `tax ${hi.toFixed(hi % 1 ? 1 : 0)}%`, state: hi >= 10 ? 'bad' : 'ok' });
  }
  // CoinGecko's trust score of the token (its pools, trading, age, info and holders)
  if (cg && cg.score != null) out.push({ q: 'How does CoinGecko rate it?', a: `${Math.round(cg.score)}/100${cg.verified ? ' · verified' : ''}`, state: cg.score < 30 ? 'bad' : 'ok', cg: true });
  return out;
}

/* The screen's slide in comes first. What is not seen at once (the holder
   map's web view, the four pages beside the chart) is built once the slide
   has finished, so the screen follows the finger from its first frame; a
   phone that never reports the end of the slide gets them after SETTLE_MS. */
const SETTLE_MS = 550;
function useSettled() {
  const navigation = useNavigation();
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (settled) return;
    const done = () => setSettled(true);
    const t = setTimeout(done, SETTLE_MS);
    const off = (navigation as any).addListener?.('transitionEnd', (e: any) => { if (!(e && e.data && e.data.closing)) done(); });
    return () => { clearTimeout(t); if (typeof off === 'function') off(); };
  }, [settled, navigation]);
  return settled;
}

/* A link to a token on a chain the app has switched off (data/config.ts OFF_CHAINS): said plainly, not as a failure. */
const OFF_MSG = 'Its holders cannot be mapped well enough there yet, so DiDo Mobile leaves its tokens out for now.';
/* A token is named by its address: an EVM contract or a Solana mint, nothing else reaches the market reads. */
const TOKEN_RE = /^(?:0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/;
const NOT_TOKEN_MSG = 'That is not a token address DiDo can read.';
/* A price or market cap of 0 from the pair is "not known" (a new pool without
   a market cap or FDV): a dash, never "$0" or "$NaN". */
const priceOr = (v: any) => (+v > 0 ? DD.fmtPrice(+v) : '–');
const largeOr = (v: any) => (+v > 0 ? DD.fmtLarge(+v) : '–');

export default function TokenScreen() {
  const { chain, address } = useLocalSearchParams<{ chain: string; address: string }>();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height: winH } = useWindowDimensions();
  const settled = useSettled();
  useWatch(); // re-render when the star changes
  const [head, setHead] = useState<{ pair: any; info: any } | null>(null);
  const [read, setRead] = useState<Read | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [step, setStep] = useState('finding the pool');
  const [tint, setTint] = useState<[string, string?] | null>(null);
  const [tf, setTf] = useState<Timeframe>('1h');
  const [extra, setExtra] = useState<Partial<Record<Timeframe, Frame | null>>>({});
  const runId = useRef(0);

  const load = async () => {
    const me = ++runId.current;
    setErr(null);
    let at = 'finding the pool';
    const now = (s: string) => { at = s; if (me === runId.current) setStep(s); };
    try {
      now('finding the pool');
      // BNB Chain is off in the app (data/config.ts): a link to one of its tokens says so
      if (!chainOn(String(chain))) { setErr(OFF_MSG); return; }
      if (!TOKEN_RE.test(String(address || '').trim())) { setErr(NOT_TOKEN_MSG); return; }
      let pair = heldPair(String(chain), String(address));
      if (!pair) {
        const found = await findPinned(String(chain).toLowerCase(), String(address));
        if (me !== runId.current) return;
        if (!found.length) { setErr('No pool found for this token on a supported chain.'); return; }
        pair = found[0];
      }
      now('reading the token');
      const h = await infoFor(pair);
      if (me !== runId.current) return;
      setHead(h);
      now('reading the chart');
      const r = await analyzePair(h.pair, h.info);
      if (me !== runId.current) return;
      setRead(r);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft).catch(() => {});
    } catch (e) {
      if (me === runId.current) setErr(`Stopped while ${at}: ${why(e)}`);
    }
  };
  useEffect(() => { load(); }, [chain, address]);

  /* the token ground, opened lately, and the watchlist's verdict from this read */
  /* CoinGecko's facts about the token: its logo when the pair has none, and
     the safety answers DigitalDon's read leaves open (data/cginfo.ts) */
  const [cg, setCg] = useState<CgInfo | null>(null);
  useEffect(() => {
    let alive = true;
    setCg(null);
    cgTokenInfo(String(chain), String(address)).then(v => { if (alive) setCg(v); });
    return () => { alive = false; };
  }, [chain, address]);
  const logo = head?.info?.image_url || cg?.image || null;
  useEffect(() => {
    let alive = true;
    setTint(null);
    if (logo) tintOf(logo).then(v => { if (alive) setTint(v); });
    return () => { alive = false; };
  }, [logo]);
  useEffect(() => {
    const i = head?.info;
    if (i) opened({ chain: i.chain, address: i.address, symbol: i.symbol, name: i.name, image: logo });
  }, [head, logo]);
  useEffect(() => {
    const i = head?.info, r = read?.res;
    if (i && r) absorb(i.chain, i.address, { score: r.score, price: i.price_usd || null, st: planOf(r, 'st'), lt: planOf(r, 'lt'), native: !!r.native }).catch(() => {});
  }, [read]);

  /* Trading: DiDo's trade code reads the token on screen through its HOST. */
  const trade = useTrade();
  /* The token on screen is this screen's while it is in front: a token opened
     over it takes its place, and back here this one is the token again, so
     Buy and Sell still work after a visit to another token (0.18.1). */
  const navigation = useNavigation();
  const readRef = useRef(read);
  readRef.current = read;
  useEffect(() => { if ((navigation as any).isFocused?.() !== false) setTokenOnScreen(read); }, [read, trade]);
  useFocusEffect(useCallback(() => {
    setTokenOnScreen(readRef.current);
    return () => leaveTokenOnScreen(readRef.current);
  }, []));
  const canTrade = !!(trade && trade.enabled() && read && read.res && tradesChain(String(read.pair.chainId)));
  /* the position card (DiDo's, over Buy and Sell while the wallet holds the token) */
  const [posOpen, setPosOpen] = useState(false);
  const openTrade = (side: 'buy' | 'sell') => {
    if (!trade) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    trade.flow.open(side);
  };

  /* Chart frames: 1h and 4h are the engine's own; the others are fetched on demand. */
  const frame: Frame | null = useMemo(() => {
    if (!read) return null;
    if (read.df1m && !read.res) return read.df1m;
    if (tf === '1h') return read.df1;
    if (tf === '4h') return read.df4;
    return extra[tf] ?? null;
  }, [read, tf, extra]);
  /* a timeframe whose candles did not come (an outage, a rate limit) is not
     kept as "no candles": it says so, and a tap asks again */
  const [tfFail, setTfFail] = useState<Timeframe | null>(null);
  const [tfTry, setTfTry] = useState(0);
  useEffect(() => {
    if (!read || tf === '1h' || tf === '4h' || tf in extra) return;
    let alive = true;
    setTfFail(null);
    fetchChartOhlcv(read.pair, tf).then(f => { if (alive) setExtra(x => ({ ...x, [tf]: f })); }).catch(() => { if (alive) setTfFail(tf); });
    return () => { alive = false; };
  }, [read, tf, tfTry]);

  const res = read?.res;
  const info = head?.info;
  const holders = useHolders(info && SUPPORTED.has(String(info.chain || '').toLowerCase()) ? info : null);
  const zones: Zone[] = useMemo(() => {
    if (!res) return [];
    const z: Zone[] = [];
    if (res.stEntryLow != null && res.stEntryHigh != null && !res.stNoSetup) z.push({ lo: res.stEntryLow, hi: res.stEntryHigh, label: 'entry', strong: true });
    if (res.stTpLow != null && res.stTpHigh != null && !res.stNoSetup) z.push({ lo: res.stTpLow, hi: res.stTpHigh, label: 'exit', strong: true });
    if (res.ltEntryLow != null && res.ltEntryHigh != null) z.push({ lo: res.ltEntryLow, hi: res.ltEntryHigh, label: 'lt entry' });
    return z;
  }, [res]);

  const watched = info ? isWatched(info.chain, info.address) : false;
  const star = async () => {
    if (!info || !head) return;
    const on = await toggleWatch({ chain: info.chain, address: info.address, pool: head.pair.pairAddress, symbol: info.symbol, name: info.name, image: logo,
      last: res ? { score: res.score, price: info.price_usd || null, st: planOf(res, 'st'), lt: planOf(res, 'lt'), native: !!res.native } : null });
    Haptics.notificationAsync(on ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning).catch(() => {});
  };
  const share = () => {
    if (!info) return;
    Share.share({ message: `$${info.symbol} on ${DD.chainTag(info.chain)} · ${info.address}${res ? ` · DigitalDon score ${res.score}/100` : ''}` }).catch(() => {});
  };

  /* ── the sheet's geometry: its full stop sits under the band, its peek is
     what the peek's own content measures, its half a little over half the screen */
  const barBottom = insets.top + 6 + BAR_H;
  const sheetTop = barBottom + 8;
  const sheetH = Math.max(320, winH - sheetTop);
  const [peekH, setPeekH] = useState(PEEK_GUESS);
  const [tabsH, setTabsH] = useState(44);
  const peekV = Math.min(sheetH - 120, peekH + 20 + insets.bottom);   // + the handle row
  const halfV = Math.min(sheetH - 48, Math.max(peekV + tabsH + 220, Math.round(winH * 0.6)));
  const stops = [peekV, halfV, sheetH];
  const [stop, setStop] = useState(0);
  const y = useSharedValue(stopY(sheetH, peekV));
  /* the map dims as the sheet rises over it */
  const peekY = stopY(sheetH, peekV);
  const dim = useAnimatedStyle(() => ({
    opacity: interpolate(y.value, [peekY, 0], [0, 0.62], Extrapolation.CLAMP),
  }));
  /* at the peek the tabs sit under the phone's own buttons: they show as the sheet rises */
  const tabsIn = useAnimatedStyle(() => ({
    opacity: interpolate(y.value, [peekY, peekY - 48], [0, 1], Extrapolation.CLAMP),
  }));
  /* Android's back lowers a raised sheet before it leaves the token */
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { if (stop > 0) { setStop(0); return true; } return false; });
    return () => sub.remove();
  }, [stop]);

  /* ── the pages, sideways: the tab underline follows the finger */
  const [page, setPage] = useState(0);
  const px = useSharedValue(0);
  const pager = useRef<any>(null);
  const onPager = useAnimatedScrollHandler({ onScroll: (e) => { px.value = e.contentOffset.x / Math.max(1, width); } });
  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, width));
    if (i !== page) { setPage(i); Haptics.selectionAsync().catch(() => {}); }
  };
  const goPage = (i: number) => {
    Haptics.selectionAsync().catch(() => {});
    setPage(i);
    pager.current?.scrollTo({ x: i * width, animated: true });
    if (stop === 0) setStop(1);
  };
  const tabW = (width - 24) / PAGES.length;
  const underline = useAnimatedStyle(() => ({ transform: [{ translateX: px.value * tabW }] }));
  /* a page's last lines stay above the screen's edge at every stop */
  const bodyPad = (sheetH - stops[stop]) + insets.bottom + 28;

  /* "Show on map" in the holder list: the sheet drops to its peek and the map flies to the wallet */
  const mapCmd = useRef<MapCmd | null>(null);
  const focusHolder = useCallback((addr: string) => {
    Haptics.selectionAsync().catch(() => {});
    setStop(0);
    setTimeout(() => mapCmd.current?.focus(addr), 260);
  }, []);
  /* an opened wallet in the holder list scrolls up until its actions clear
     the sheet's visible edge (the screen's foot, the system bar) */
  const holdersScroll = useRef<any>(null);
  const holdersAt = useRef({ y: 0, h: 0, hidden: 0 });
  holdersAt.current.hidden = (sheetH - stops[stop]) + insets.bottom + 12;
  const revealHolder = useCallback((el: any) => {
    const sv: any = holdersScroll.current;
    const inner = sv && sv.getInnerViewRef && sv.getInnerViewRef();
    if (!el || !inner || !el.measureLayout) return;
    el.measureLayout(inner, (_x: number, y: number, _w: number, h: number) => {
      const at = holdersAt.current, vis = at.h - at.hidden;
      if (vis > 0 && y + h > at.y + vis) sv.scrollTo({ y: Math.max(0, Math.min(y - 12, y + h - vis)), animated: true });
    }, () => {});
  }, []);
  /* "Scan wallet" in the holder list: the wallet's sheet over this one, the list left as it was */
  const [listWal, setListWal] = useState<WalletAsk | null>(null);
  const scanHolder = useCallback((addr: string) => {
    if (!info) return;
    setListWal({ address: addr, chain: info.chain, token: info.address, sym: info.symbol });
  }, [info]);

  const chartW = width - 24;
  const chartH = Math.round(Math.min(500, Math.max(280, winH * 0.5)));   // a tall phone gets a taller chart
  const [chartFull, setChartFull] = useState(false);
  /* price × supply = market cap: the crosshair reads a candle's MC from its price */
  const supply = info && +info.price_usd > 0 && +(info.market_cap || info.fdv) > 0 ? +(info.market_cap || info.fdv) / +info.price_usd : null;
  const [fullH, setFullH] = useState(0);
  /* the timeframes and the waiting state, shared by the chart in the sheet and full screen */
  const tfPills = TFS.map(t => <Pill key={t} small label={t} on={t === tf} onPress={() => { Haptics.selectionAsync().catch(() => {}); setTf(t); }} />);
  const chartWait = (
    <View style={st.chartWait}>
      {read && tfFail === tf && !(tf in extra) ? (
        <View style={{ alignItems: 'center', gap: 10 }}>
          <Text style={[st.note, { color: theme.faint }]}>The chart data did not answer just now.</Text>
          <Pill small label="Try again" onPress={() => { Haptics.selectionAsync().catch(() => {}); setTfTry(n => n + 1); }} />
        </View>
      ) : read && !(tf in extra) && tf !== '1h' && tf !== '4h' ? <ActivityIndicator color={theme.ink} /> :
        read ? <Text style={[st.note, { color: theme.faint }]}>{read.note || 'No candles for this timeframe.'}</Text> :
          <View style={{ alignItems: 'center', gap: 10 }}><ActivityIndicator color={theme.ink} /><Text style={[st.loadingText, { color: theme.mute, fontFamily: theme.mono }]}>{step.toUpperCase()}…</Text></View>}
    </View>
  );

  const v = info ? verdictOf(res, info) : null;
  const checks = checksOf(holders, cg);

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      {/* the water and the map hold still while they are covered (the sheet
          raised over them, the full-screen chart open): every frame goes to
          what is in front */}
      <Safe name="The water"><Water tint={tint} still={stop > 0 || chartFull} /></Safe>

      {/* the ground: the holder map, from under the band to the sheet's peek */}
      <View collapsable={false} style={[st.ground, { top: barBottom + 2, bottom: peekV + 4 }]}>
        {info && settled && <Safe name="The holder map"><MapGround info={info} holders={holders} token={{ chain: info.chain, address: info.address, symbol: info.symbol }} cmd={mapCmd} still={stop > 0 || chartFull} /></Safe>}
        {!info && !err && <View style={st.loading}><ActivityIndicator color={theme.ink} /><Text style={[st.loadingText, { color: theme.mute, fontFamily: theme.mono }]}>{step.toUpperCase()}…</Text></View>}
        {err && (
          <Glass solid style={st.errBox} radius={20}>
            <Text style={[st.errTitle, { color: theme.ink }]}>{err === OFF_MSG ? 'BNB Chain is not in DiDo Mobile yet.' : 'This token did not load.'}</Text>
            <Text style={[st.err, { color: theme.mute, fontFamily: theme.mono }]} selectable>{err}</Text>
            {err === OFF_MSG || err === NOT_TOKEN_MSG
              ? <Pill small label="Back" onPress={goBack} style={{ alignSelf: 'flex-start', marginTop: 10 }} />
              : <Pill small label="Try again" onPress={load} style={{ alignSelf: 'flex-start', marginTop: 10 }} />}
          </Glass>
        )}
      </View>
      <Animated.View pointerEvents={stop > 0 ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, { top: barBottom, backgroundColor: '#000' }, dim]}>
        <Pressable style={{ flex: 1 }} onPress={() => setStop(0)} accessibilityLabel="Lower the sheet" />
      </Animated.View>

      <View style={[st.bar, { marginTop: insets.top + 6 }]}>
        <Pressable onPress={goBack} hitSlop={12} style={st.iconBtn} accessibilityRole="button" accessibilityLabel="Back">
          <Text style={[st.icon, { color: theme.ink }]}>‹</Text>
        </Pressable>
        {info ? (
          <View style={st.title}>
            <TokenLogo uri={logo} symbol={info.symbol} size={30} theme={theme} />
            <View style={{ flexShrink: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={[st.titleText, { color: theme.ink }]} numberOfLines={1}>${info.symbol}</Text>
                <ChainTag chain={info.chain} theme={theme} />
              </View>
              <Text style={[st.barSub, { color: theme.mute, fontFamily: theme.mono }]} numberOfLines={1}>
                {priceOr(info.price_usd)} · MC {largeOr(info.market_cap || info.fdv)}
              </Text>
            </View>
          </View>
        ) : <View style={st.title} />}
        <Pressable onPress={share} hitSlop={10} style={st.iconBtn} disabled={!info} accessibilityRole="button" accessibilityLabel="Share the token">
          <Text style={[st.iconSm, { color: theme.mute }]}>⇪</Text>
        </Pressable>
        <Pressable onPress={star} hitSlop={10} style={st.iconBtn} disabled={!info} accessibilityRole="button" accessibilityLabel={watched ? 'Stop watching' : 'Watch the token'}>
          <Text style={[st.icon, { color: watched ? theme.ink : theme.mute }]}>{watched ? '★' : '☆'}</Text>
        </Pressable>
      </View>

      {info && (
        <Sheet top={sheetTop} height={sheetH} stops={stops} index={stop} onIndex={setStop} y={y}
          head={
            <>
              {/* the peek: the price and the market cap over Buy and Sell; DiDo's verdict is on the Plan page */}
              <View onLayout={e => setPeekH(Math.ceil(e.nativeEvent.layout.height))} style={st.peek}>
                <View style={st.pxRow}>
                  <Text style={[st.pxBig, { color: theme.ink, fontFamily: theme.mono }]} numberOfLines={1} adjustsFontSizeToFit>{priceOr(info.price_usd)}</Text>
                  <Change pct={info.price_change_24h} theme={theme} size={13} />
                  <View style={{ flex: 1 }} />
                  <Text style={[st.pxMc, { color: theme.mute, fontFamily: theme.mono }]} numberOfLines={1}>MC {largeOr(info.market_cap || info.fdv)}</Text>
                </View>
                {canTrade && trade && <PositionLine trade={trade} theme={theme} onOpen={() => setPosOpen(true)} />}
                {canTrade ? (
                  <View style={st.tradeRow}>
                    <Pressable onPress={() => openTrade('buy')} style={({ pressed }) => [st.trade, { backgroundColor: theme.contrastBg, opacity: pressed ? 0.85 : 1 }]}>
                      <Text style={[st.tradeTxt, { color: theme.contrastInk }]}>Buy</Text>
                    </Pressable>
                    <Pressable onPress={() => openTrade('sell')} style={({ pressed }) => [st.trade, { borderWidth: 1, borderColor: theme.hair, opacity: pressed ? 0.7 : 1 }]}>
                      <Text style={[st.tradeTxt, { color: theme.ink }]}>Sell</Text>
                    </Pressable>
                  </View>
                ) : read?.retry ? (
                  <Pill small label="Chart did not load · Try again" onPress={load} style={{ alignSelf: 'flex-start', marginTop: 10 }} />
                ) : null}
              </View>
              {/* the pages' tabs: tap one, or swipe the pages under them */}
              <Animated.View onLayout={e => setTabsH(Math.ceil(e.nativeEvent.layout.height))} style={[st.tabs, { borderColor: theme.line }, tabsIn]}>
                {PAGES.map((p, i) => (
                  <Pressable key={p} onPress={() => goPage(i)} style={[st.tab, { width: tabW }]} hitSlop={4} accessibilityRole="tab" accessibilityState={{ selected: page === i }}>
                    <Text numberOfLines={1} style={[st.tabTxt, { color: page === i ? theme.ink : theme.faint, fontFamily: theme.mono }]}>{p.toUpperCase()}</Text>
                  </Pressable>
                ))}
                <Animated.View style={[st.tabLine, { width: tabW - 20, backgroundColor: theme.ink }, underline]} />
              </Animated.View>
            </>
          }>
          <Animated.ScrollView ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false} onScroll={onPager} scrollEventThrottle={16}
            onMomentumScrollEnd={settle} nestedScrollEnabled style={{ flex: 1 }}>
            {/* CHART */}
            <ScrollView style={{ width }} nestedScrollEnabled contentContainerStyle={{ paddingBottom: bodyPad }}>
              <Safe name="The chart">
                <View style={st.chartWin}>
                  <View style={[st.tfs, { paddingRight: WIN.btn + WIN.inset + 6 }]}>
                    <Text style={[st.live, { color: theme.ink, fontFamily: theme.mono }]}>● LIVE</Text>
                    <View style={{ flex: 1 }} />
                    {tfPills}
                  </View>
                  <FullButton onPress={() => setChartFull(true)} />
                  <View style={{ height: chartH }}>
                    {frame && !chartFull ? (
                      <CandleChart frame={frame} zones={zones} theme={theme} width={chartW} height={chartH} supply={supply} series={`${address}|${tf}`} />
                    ) : frame ? null : chartWait}
                  </View>
                  {read?.note && <Text style={[st.note, { color: theme.mute, fontFamily: theme.mono }]}>{read.note}</Text>}
                  {read?.retry && <Pill small label="Read the chart again" onPress={load} style={{ alignSelf: 'center', marginTop: 8 }} />}
                  <Text numberOfLines={1} adjustsFontSizeToFit style={[st.hint, { color: theme.faint, fontFamily: theme.mono }]}>HOLD FOR CROSSHAIR</Text>
                  <DataByCoinGecko what="candles and prices" style={{ alignSelf: 'center', marginTop: 6 }} />
                </View>
              </Safe>
            </ScrollView>
            {/* HOLDERS */}
            <ScrollView ref={holdersScroll} style={{ width }} nestedScrollEnabled contentContainerStyle={{ paddingBottom: bodyPad }}
              onScroll={e => { holdersAt.current.y = e.nativeEvent.contentOffset.y; }} scrollEventThrottle={32}
              onLayout={e => { holdersAt.current.h = e.nativeEvent.layout.height; }}>
              {settled && <Safe name="The holders"><HoldersPage holders={holders} mcap={+(info.market_cap || info.fdv) || 0} theme={theme} onScan={scanHolder} onShow={focusHolder} onReveal={revealHolder} /></Safe>}
            </ScrollView>
            {/* SAFETY */}
            <ScrollView style={{ width }} nestedScrollEnabled contentContainerStyle={{ paddingBottom: bodyPad }}>
              {settled && <Safe name="The safety checks"><SafetyPage checks={checks} holders={holders} theme={theme} /></Safe>}
            </ScrollView>
            {/* POOL */}
            <ScrollView style={{ width }} nestedScrollEnabled contentContainerStyle={{ paddingBottom: bodyPad }}>
              {settled && <Safe name="The pool"><Stats info={info} res={res} theme={theme} /></Safe>}
              {settled && <DataByCoinGecko what="pool and market" style={{ alignSelf: 'center', marginTop: 14 }} />}
            </ScrollView>
            {/* PLAN */}
            <ScrollView style={{ width }} nestedScrollEnabled contentContainerStyle={{ paddingBottom: bodyPad }}>
              {!settled ? null : res ? (
                <>
                  {v && <Safe name="The verdict"><Verdict res={res} head={v.head} theme={theme} /></Safe>}
                  {v && <Safe name="The ladder"><Ladder res={res} info={info} h={v.h} body={v.body} theme={theme} /></Safe>}
                  <Safe name="The trade plan"><Plans res={res} info={info} theme={theme} /></Safe>
                  <Safe name="The score"><ScoreCard res={res} theme={theme} /></Safe>
                </>
              ) : (
                <View>
                  <Text style={[st.empty, { color: theme.mute }]}>{read ? (read.note || 'No plan without a score.') : 'Reading the chart…'}</Text>
                  {read?.retry && <Pill small label="Read the chart again" onPress={load} style={{ alignSelf: 'center' }} />}
                </View>
              )}
            </ScrollView>
          </Animated.ScrollView>
        </Sheet>
      )}

      {info && (
        /* no fade: the full chart is there on the next frame. Its height is
           measured once and kept, so a second opening draws it at once */
        <Modal visible={chartFull} animationType="none" onRequestClose={() => setChartFull(false)} statusBarTranslucent>
          <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.bg }}>
            <Water />
            <View style={[st.fullTop, { paddingTop: insets.top + WIN.inset, paddingRight: WIN.btn + WIN.inset + 8 }]}>
              <TokenLogo uri={logo} symbol={info.symbol} size={28} theme={theme} />
              <View style={{ flexShrink: 1, minWidth: 0 }}>
                <Text style={[st.fullSym, { color: theme.ink }]} numberOfLines={1}>${info.symbol}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={[st.fullPx, { color: theme.ink, fontFamily: theme.mono }]} numberOfLines={1}>{priceOr(info.price_usd)}</Text>
                  <Change pct={info.price_change_24h} theme={theme} size={11} />
                </View>
              </View>
            </View>
            <FullButton open top={insets.top + WIN.inset} onPress={() => setChartFull(false)} />
            <View style={[st.tfs, { paddingTop: 12 }]}>
              <Text style={[st.live, { color: theme.ink, fontFamily: theme.mono }]}>● LIVE</Text>
              <View style={{ flex: 1 }} />
              {tfPills}
            </View>
            <View style={{ flex: 1 }} onLayout={(e) => setFullH(Math.floor(e.nativeEvent.layout.height))}>
              {chartFull && frame && fullH > 0 ? (
                <CandleChart full frame={frame} zones={zones} theme={theme} width={width} height={fullH} supply={supply} series={`${address}|${tf}`} />
              ) : frame ? null : chartWait}
            </View>
            <Text style={[st.hint, { color: theme.faint, fontFamily: theme.mono, paddingBottom: insets.bottom + 10, paddingTop: 8 }]}>HOLD FOR THE CROSSHAIR · DRAG AN AXIS TO STRETCH · DOUBLE-TAP TO FIT</Text>
          </GestureHandlerRootView>
        </Modal>
      )}
      {trade && <Safe name="Trading"><TradeSheet trade={trade} theme={theme} /></Safe>}
      {trade && canTrade && <Safe name="Your position"><PositionSheet trade={trade} theme={theme} open={posOpen} onClose={() => setPosOpen(false)} /></Safe>}
      <WalletSheet w={listWal} onClose={() => setListWal(null)} />
    </View>
  );
}

/* The score as a ring: ink up to the score, a tick at 55, where a buy starts. */
function Ring({ score, theme }: { score: number; theme: Theme }) {
  const size = 58, sw = 5, r = (size - sw) / 2, c = size / 2;
  const oval = { x: c - r, y: c - r, width: r * 2, height: r * 2 };
  const track = Skia.PathBuilder.Make().addArc(oval, 0, 359.9).build();
  const done = Skia.PathBuilder.Make().addArc(oval, -90, 360 * Math.max(0.01, Math.min(1, score / 100))).build();
  const a = (-90 + 360 * 0.55) * Math.PI / 180;
  const tick = Skia.PathBuilder.Make().moveTo(c + Math.cos(a) * (r - 5), c + Math.sin(a) * (r - 5)).lineTo(c + Math.cos(a) * (r + 3), c + Math.sin(a) * (r + 3)).build();
  return (
    <View style={{ width: size, height: size }} accessibilityLabel={`Score ${score} of 100`}>
      <Canvas style={{ width: size, height: size }}>
        <Path path={track} style="stroke" strokeWidth={sw} color={inkA(theme, 0.12)} />
        <Path path={done} style="stroke" strokeWidth={sw} strokeCap="round" color={theme.ink} />
        <Path path={tick} style="stroke" strokeWidth={1.5} color={inkA(theme, 0.55)} />
      </Canvas>
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
        <Text style={[st.ringNum, { color: theme.ink, fontFamily: theme.mono }]}>{score}</Text>
      </View>
    </View>
  );
}

/* ── PLAN, first: DiDo's verdict at the live price and the score's ring. */
function Verdict({ res, head, theme }: { res: any; head: string; theme: Theme }) {
  return (
    <View style={[st.pagePad, st.verdictRow]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[st.cap, { color: theme.mute, fontFamily: theme.mono }]}>IN SHORT</Text>
        <Text style={[st.verdict, { color: theme.ink }]} numberOfLines={1}>{head}</Text>
        <Text style={[st.scoreLine, { color: theme.mute }]} numberOfLines={1}>
          {res.native ? res.nativeBadge : `Score ${res.score} of 100 · ${res.score >= 55 ? 'over the 55 a buy needs' : 'a buy starts at 55'}`}
        </Text>
      </View>
      <Ring score={res.score} theme={theme} />
    </View>
  );
}

/* ── HOLDERS: the three facts, the quality note, and the top wallets; a
   wallet picked here is lit on the map. */
const GROUP_LETTERS = 'ABCDE';
/** a short dollar figure for a holding: $3.4K, $812 */
const holdUsd = (v: number) => (v >= 1000 ? DD.fmtLarge(v) : `$${Math.round(v)}`);

/* One top wallet in the list. A tap rolls out a small panel under it, the
   list staying where it is (decided 2026-12-08: a tap that threw the person
   onto the map, the sheet gone, lost their place): what the wallet holds, its
   group and its wires, then "Scan wallet" (the wallet's sheet over this one)
   and "Show on map" (the sheet lowers, the map flies to the wallet and lights
   it with its group). A second tap folds it away. */
function HolderRow({ o, rank, top, group, groupPct, groupSize, links, mcap, open, onToggle, onScan, onShow, onReveal, theme }: {
  o: any; rank: number; top: number; group: number; groupPct: number; groupSize: number; links: number; mcap: number;
  open: boolean; onToggle: () => void; onScan: () => void; onShow: () => void; onReveal: (el: any) => void; theme: Theme;
}) {
  const box = useRef<any>(null);
  /* once the row has rolled out (the layout transition is 180 ms) */
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => onReveal(box.current), 220);
    return () => clearTimeout(t);
  }, [open, onReveal]);
  const tag = String(o.label || o.kind || '').trim();
  const pct = +o.pct || 0;
  const facts = [
    mcap > 0 ? `holds ${holdUsd(pct / 100 * mcap)}` : '',
    group >= 0 ? `group ${GROUP_LETTERS[group]}: ${groupSize} wallets, ${pc(groupPct)}` : 'in no group',
    links > 0 ? `${links} link${links === 1 ? '' : 's'} on the map` : group >= 0 ? '' : 'no links on the map',
  ].filter(Boolean).join(' · ');
  return (
    <Animated.View layout={LinearTransition.duration(180)} style={[st.holderBox, { borderColor: theme.line }, open && { backgroundColor: theme.dot }]}>
      <View ref={box} collapsable={false}>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`Wallet ${rank}, ${pc(pct)}`}
        style={({ pressed }) => [st.holder, { opacity: pressed ? 0.6 : 1 }]}>
        <Text style={[st.holderRank, { color: theme.faint, fontFamily: theme.mono }]}>{rank}</Text>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={st.holderTop}>
            <Text style={[st.holderAddr, { color: theme.ink, fontFamily: theme.mono }]} numberOfLines={1}>{o.address.slice(0, 6)}…{o.address.slice(-4)}</Text>
            {group >= 0 && <Text style={[st.holderGroup, { color: theme.ink, borderColor: theme.glassLine, fontFamily: theme.mono }]}>{GROUP_LETTERS[group]}</Text>}
            {!!tag && <Text style={[st.holderTag, { color: theme.mute, borderColor: theme.hair }]} numberOfLines={1}>{tag}</Text>}
          </View>
          <View style={[st.holderTrack, { backgroundColor: theme.dot }]}>
            <View style={[st.holderFill, { width: `${Math.max(2, pct / top * 100)}%`, backgroundColor: inkA(theme, 0.55) }]} />
          </View>
        </View>
        <Text style={[st.holderPct, { color: theme.ink, fontFamily: theme.mono }]}>{pc(pct)}</Text>
        <Text style={[st.holderChev, { color: theme.faint, transform: [{ rotate: open ? '180deg' : '0deg' }] }]}>⌄</Text>
      </Pressable>
      {open && (
        <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(100)} style={st.holderMore}>
          <Text style={[st.holderFacts, { color: theme.mute, fontFamily: theme.mono }]}>{facts}</Text>
          <View style={st.holderActs}>
            <Pressable onPress={onScan} accessibilityRole="button" style={({ pressed }) => [st.holderAct, st.holderActMain, { backgroundColor: theme.ink, opacity: pressed ? 0.8 : 1 }]}>
              <Text numberOfLines={1} style={[st.holderActTxt, { color: theme.bg }]}>Scan wallet</Text>
            </Pressable>
            <Pressable onPress={onShow} accessibilityRole="button" style={({ pressed }) => [st.holderAct, { borderColor: theme.glassLine, opacity: pressed ? 0.7 : 1 }]}>
              <Text numberOfLines={1} style={[st.holderActTxt, { color: theme.ink }]}>Show on map</Text>
            </Pressable>
          </View>
        </Animated.View>
      )}
      </View>
    </Animated.View>
  );
}

/* ── HOLDERS: every wallet the map draws, each one tap from its actions. */
function HoldersPage({ holders, mcap, theme, onScan, onShow, onReveal }: {
  holders: Holders | null; mcap: number; theme: Theme; onScan: (addr: string) => void; onShow: (addr: string) => void; onReveal: (el: any) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const d = holders && (holders.full || holders.base);
  /* the map's own reading: its top wallets (the ones ranked past the bubble
     cap only ride along to complete a group), its five groups, its wires */
  const owners = useMemo(() => ((d && d.top_owners) || [] as any[]).filter((o: any) => o && !o.beyond && typeof o.address === 'string'), [d]);
  const groups = useMemo(() => {
    const m = new Map<string, number>();
    ((d && d.clusters) || []).slice(0, 5).forEach((c: any, ci: number) => (c.members || []).forEach((a: string) => m.set(a, ci)));
    return m;
  }, [d]);
  const linkCount = useMemo(() => {
    const m = new Map<string, number>();
    ((d && d.links) || []).forEach((l: any) => { [l.source, l.target].forEach((a: string) => m.set(a, (m.get(a) || 0) + 1)); });
    return m;
  }, [d]);
  if (!holders) return <Text style={[st.empty, { color: theme.mute }]}>No holder map for this chain yet.</Text>;
  if (!d) return <Text style={[st.empty, { color: theme.mute }]}>{holders.state === 'failed' ? (holders.note || 'Holder data is not available right now.') : 'Reading the holders…'}</Text>;
  const facts = holderFacts(holders);
  const top = Math.max(0.0001, ...owners.map((o: any) => +o.pct || 0));
  const clusters = (d.clusters || []).slice(0, 5);
  const tap = (fn: () => void) => () => { Haptics.selectionAsync().catch(() => {}); fn(); };
  return (
    <View style={st.pagePad}>
      <View style={st.facts}>
        {facts.map(([k, val]) => (
          <View key={k} style={[st.fact, { backgroundColor: theme.dot }]}>
            <Text style={[st.factV, { color: theme.ink, fontFamily: theme.mono }]}>{val}</Text>
            <Text style={[st.factK, { color: theme.mute }]} numberOfLines={2}>{k}</Text>
          </View>
        ))}
      </View>
      {!!d.quality_note && <Text style={[st.quality, { color: theme.mute }]}>{String(d.quality_note).replace(/ -- /g, ': ')}</Text>}
      <Text style={[st.cap, { color: theme.mute, fontFamily: theme.mono, marginTop: 18 }]}>
        {`TOP ${owners.length} WALLETS · EVERY ONE ON THE MAP${holders.full ? '' : holders.state === 'failed' ? ' · GROUPS NOT TRACED THIS TIME' : ' · GROUPS ON THEIR WAY'}`}
      </Text>
      {owners.map((o: any, i: number) => {
        const g = groups.has(o.address) ? groups.get(o.address)! : -1;
        return (
          <HolderRow key={o.address} o={o} rank={o.rank || i + 1} top={top} group={g}
            groupPct={g >= 0 ? +clusters[g].pct || 0 : 0} groupSize={g >= 0 ? (clusters[g].members || []).length : 0}
            links={linkCount.get(o.address) || 0} mcap={mcap} open={open === o.address} theme={theme}
            onToggle={tap(() => setOpen(open === o.address ? null : o.address))}
            onScan={tap(() => onScan(o.address))} onShow={() => onShow(o.address)} onReveal={onReveal} />
        );
      })}
    </View>
  );
}

/* ── SAFETY: each check as the question a buyer asks, and its answer. */
function SafetyPage({ checks, holders, theme }: { checks: Check[]; holders: Holders | null; theme: Theme }) {
  if (!checks.length) {
    const msg = !holders ? 'No safety checks for this chain yet.' : holders.state === 'base' ? 'Reading the checks…' : 'No safety data for this token right now.';
    return <Text style={[st.empty, { color: theme.mute }]}>{msg}</Text>;
  }
  const bad = checks.filter(c => c.state === 'bad').length;
  return (
    <View style={st.pagePad}>
      <Text style={[st.safetyHead, { color: theme.ink }]}>{bad ? `${bad} check${bad > 1 ? 's' : ''} to read twice` : 'Nothing flagged'}</Text>
      {checks.map(c => (
        <View key={c.q} style={[st.check, { borderColor: theme.line }]}>
          <Text style={[st.checkQ, { color: theme.ink }]}>{c.q}</Text>
          <View style={[st.checkA, { borderColor: c.state === 'bad' ? theme.ink : theme.glassLine, borderStyle: c.state === 'none' ? 'dashed' : 'solid' }]}>
            <View style={[st.checkDot, c.state === 'ok' ? { backgroundColor: theme.ink } : c.state === 'bad' ? { borderWidth: 1.5, borderColor: theme.ink } : { borderWidth: 1, borderColor: theme.faint, borderStyle: 'dashed' }]} />
            <Text numberOfLines={1} style={[st.checkTxt, { color: c.state === 'none' ? theme.faint : theme.ink, fontWeight: c.state === 'bad' ? '700' : '400' }]}>{c.a}</Text>
          </View>
        </View>
      ))}
      <Text style={[st.quality, { color: theme.faint }]}>"No data" means the check could not be read, never that it is safe.</Text>
      {checks.some(c => c.cg) && <DataByCoinGecko what="some checks" style={{ alignSelf: 'center', marginTop: 12 }} />}
    </View>
  );
}

/* ── PLAN: the plan's prices on one ladder, the live price among them. */
function Ladder({ res, info, h, body, theme }: { res: any; info: any; h: 'st' | 'lt'; body: string; theme: Theme }) {
  const p = planOf(res, h);
  const now = +info.price_usd || null;
  const H = 200, pad = 14;
  if (!p) return <View style={st.pagePad}><Text style={[st.quality, { color: theme.mute, marginTop: 0 }]}>{body}</Text></View>;
  const vals = [p.lo, p.hi, p.tp, ...(now ? [now] : [])];
  const lo = Math.min(...vals), hi = Math.max(...vals), span = Math.max(hi - lo, hi * 0.02);
  const yOf = (x: number) => pad + (1 - (x - lo) / span) * (H - pad * 2);
  /* labels keep 20 px apart, from the top down */
  const marks = [
    { k: 'sell', y: yOf(p.tp), text: `sell at ${DD.fmtPrice(p.tp)}`, strong: true },
    { k: 'zone', y: (yOf(p.hi) + yOf(p.lo)) / 2, text: `buy ${DD.fmtPrice(p.lo)}–${DD.fmtPrice(p.hi)}`, strong: false },
    ...(now ? [{ k: 'now', y: yOf(now), text: `now ${DD.fmtPrice(now)}`, strong: true }] : []),
  ].sort((a, b) => a.y - b.y);
  for (let i = 1; i < marks.length; i++) if (marks[i].y - marks[i - 1].y < 20) marks[i].y = marks[i - 1].y + 20;
  const zTop = yOf(p.hi), zH = Math.max(4, yOf(p.lo) - zTop);
  return (
    <View style={st.pagePad}>
      <Text style={[st.cap, { color: theme.mute, fontFamily: theme.mono }]}>{h === 'st' ? 'SHORT-TERM PLAN · ABOUT A DAY' : 'LONG-TERM PLAN · A FEW WEEKS'}</Text>
      <View style={[st.ladder, { height: H + 12 }]}>
        <View style={[st.ladderRail, { backgroundColor: theme.hair, top: pad, height: H - pad * 2 }]} />
        <View style={[st.ladderZone, { top: zTop, height: zH, backgroundColor: inkA(theme, 0.14), borderColor: theme.hair }]} />
        <View style={[st.ladderTp, { top: yOf(p.tp), backgroundColor: theme.ink }]} />
        {now && <View style={[st.ladderNow, { top: yOf(now) - 6, backgroundColor: theme.ink, borderColor: theme.bg }]} />}
        {marks.map(m => (
          <Text key={m.k} numberOfLines={1} style={[st.ladderLbl, { top: m.y - 9, color: m.strong ? theme.ink : theme.mute, fontFamily: theme.mono }]}>{m.text}</Text>
        ))}
      </View>
      <Text style={[st.quality, { color: theme.mute }]}>{body}</Text>
    </View>
  );
}

const MEANS: Record<string, string> = {
  'trend 4h': 'the direction over the last days',
  'trend 1h': 'the direction over the last hours',
  rsi: 'momentum from 0 to 100: over 70 it ran hot, under 30 it was sold hard',
  'ema cross': 'two moving averages crossing: the trend changing hands',
  pattern: 'a shape the chart has drawn, which often comes before a move',
  range: 'where the price sits between its recent low and high',
};

function ScoreCard({ res, theme }: { res: any; theme: Theme }) {
  const [explain, setExplain] = useState(false);
  const lines: [string, string][] = [
    ['trend 4h', res.trendLong + (res.trendLongDetail ? ` · ${res.trendLongDetail}` : '')],
    ['trend 1h', res.trendShort + (res.trendShortDetail ? ` · ${res.trendShortDetail}` : '')],
  ];
  if (res.rsiValue != null) lines.push(['rsi', `${Math.round(res.rsiValue)}${res.rsiDivergence ? ` · ${res.rsiDivergence} divergence` : ''}`]);
  if (res.emaCrossSignal) lines.push(['ema cross', res.emaCrossSignal + (res.emaCrossConfirmed ? ', volume-confirmed' : '')]);
  if (res.chartPattern) lines.push(['pattern', res.chartPattern]);
  if (res.pctAboveChartLow != null) lines.push(['range', `+${res.pctAboveChartLow}% above low · ${res.pctBelowChartHigh}% below high`]);
  return (
    <View style={[st.card, { backgroundColor: theme.pane, borderColor: theme.glassLine }]}>
      <View style={st.capRow}>
        <Text style={[st.cap, { color: theme.mute, fontFamily: theme.mono }]}>SIGNAL SCORE</Text>
        <Pressable hitSlop={10} onPress={() => { Haptics.selectionAsync().catch(() => {}); setExplain(!explain); }}
          style={[st.explain, { borderColor: explain ? theme.ink : theme.glassLine }]}>
          <Text style={[st.explainTxt, { color: theme.ink, fontFamily: theme.mono }]}>{explain ? 'HIDE' : '? WHAT IS THIS'}</Text>
        </Pressable>
      </View>
      {explain && <Text style={[st.thesis, { color: theme.mute }]}>DiDo reads the chart and gives it a score from 0 to 100. From 55 up it can be a buy; the plan below says at what price.</Text>}
      <View style={st.scoreRow}>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={[st.scoreVerdict, { color: theme.ink }]}>{DD.scoreLabel(res.score)}</Text>
          {res.native ? (
            <View style={[st.badge, { borderColor: theme.ink }]}>
              <Text style={[st.badgeText, { color: theme.ink, fontFamily: theme.mono }]}>{res.nativeBadge}</Text>
            </View>
          ) : null}
          {/* the thesis, when it says more than the verdict above it */}
          {!!res.thesis && String(res.thesis).trim().toLowerCase() !== String(DD.scoreLabel(res.score)).trim().toLowerCase() &&
            <Text style={[st.thesis, { color: theme.mute }]}>{res.thesis}</Text>}
        </View>
      </View>
      {lines.map(([k, v]) => (
        <View key={k} style={[st.kv, { borderColor: theme.line }]}>
          <Text style={[st.k, { color: theme.mute, fontFamily: theme.mono }]}>{k}</Text>
          <View style={{ flex: 1 }}>
            <Text style={[st.v, { color: theme.ink }]}>{v}</Text>
            {explain && !!MEANS[k] && <Text style={[st.mean, { color: theme.faint }]}>{MEANS[k]}</Text>}
          </View>
        </View>
      ))}
    </View>
  );
}

function Plans({ res, info, theme }: { res: any; info: any; theme: Theme }) {
  const isStock = info.asset_class === 'stock';
  const range = (a: number | null, b: number | null) => a == null ? '—' : DD.fmtPrice(a) === DD.fmtPrice(b) ? DD.fmtPrice(a) : `${DD.fmtPrice(a)} – ${DD.fmtPrice(b)}`;
  const plan = (title: string, tag: string, el: number | null, eh: number | null, tl: number | null, th: number | null, stretch: boolean, noSetup: string | null) => {
    if (!noSetup && el == null && tl == null) return null;
    const up = tl != null && eh ? (tl - eh) / eh * 100 : null;
    return (
      <View key={title} style={[st.plan, { backgroundColor: theme.pane, borderColor: theme.glassLine }]}>
        <View style={st.planHead}>
          <Text style={[st.planTitle, { color: theme.ink }]}>{title}</Text>
          <Text style={[st.cap, { color: theme.faint, fontFamily: theme.mono }]}>{tag.toUpperCase()}</Text>
        </View>
        {noSetup ? <Text style={[st.thesis, { color: theme.mute }]}>{noSetup}</Text> : (
          <>
            <View style={st.planRow}><Text style={[st.k, { color: theme.mute, fontFamily: theme.mono }]}>buy at</Text><Text style={[st.planV, { color: theme.ink, fontFamily: theme.mono }]}>{range(el, eh)}</Text></View>
            <View style={st.planRow}><Text style={[st.k, { color: theme.mute, fontFamily: theme.mono }]}>sell at</Text><Text style={[st.planV, { color: theme.ink, fontFamily: theme.mono }]}>{range(tl, th)}</Text></View>
            {up != null && up > 0 && <View style={st.planRow}><Text style={[st.k, { color: theme.mute, fontFamily: theme.mono }]}>upside</Text><Text style={[st.planV, { color: theme.ink, fontFamily: theme.mono }]}>+{up.toFixed(0)}%</Text></View>}
            {stretch && <Text style={[st.thesis, { color: theme.mute }]}>Upper target is a stretch: it reaches toward the chart high.</Text>}
          </>
        )}
      </View>
    );
  };
  return (
    <View style={st.plans}>
      {plan(isStock ? 'Swing' : 'Short-term', isStock ? 'days horizon' : '1d horizon', res.stEntryLow, res.stEntryHigh, res.stTpLow, res.stTpHigh, false,
        res.stNoSetup ? DD.stNoSetupNote(res.stRangePct, res.stNoSetupNative, res.stNoSetupStock) : null)}
      {plan(isStock ? 'Position' : 'Long-term', 'weeks horizon', res.ltEntryLow, res.ltEntryHigh, res.ltTpLow, res.ltTpHigh, !!res.ltStretch, null)}
    </View>
  );
}

function Stats({ info, res, theme }: { info: any; res: any; theme: Theme }) {
  const total = (info.buys_24h || 0) + (info.sells_24h || 0);
  const cells: [string, string][] = [
    ['mcap', largeOr(info.market_cap || info.fdv)],
    // "$58.0K USDC · $128K pool": the real liquidity in the tile, the whole pool under it
    (() => { const parts = String(DD.fmtLiquidity(info) || '—').split(' · ');
      return parts.length > 1 ? [`liquidity\n${parts[1].replace(/\s*pool$/, '')} pool`, parts[0]] : ['liquidity', parts[0]]; })() as [string, string],
    ['vol 24h', !(+info.volume_24h > 0) && info.priced_via ? 'n/a' : DD.fmtLarge(info.volume_24h)],
    ['buy share 24h', total > 0 ? `${Math.round(info.buys_24h / total * 100)}%` : '—'],
    ['age', info.age_label || (info.age_days != null ? `${Math.round(info.age_days)}d` : '—')],
    ['profile', res ? String((DD.PROFILE_LABELS || {})[res.profile] || res.profile).toLowerCase() : '—'],
  ];
  return (
    <View style={[st.card, { backgroundColor: theme.pane, borderColor: theme.glassLine }]}>
      <Text style={[st.cap, { color: theme.mute, fontFamily: theme.mono }]}>POOL</Text>
      <View style={st.grid}>
        {cells.map(([k, v]) => (
          <View key={k} style={st.cell}>
            <Text style={[st.cellV, { color: theme.ink, fontFamily: theme.mono }]} numberOfLines={1} adjustsFontSizeToFit>{v}</Text>
            <Text style={[st.k, { color: theme.mute, fontFamily: theme.mono }]} numberOfLines={3}>{k}</Text>
          </View>
        ))}
      </View>
      {res?.volMcapLabel ? <Text style={[st.thesis, { color: theme.mute }]}>vol/mcap: {res.volMcapLabel}</Text> : null}
      {res?.launchSpikeAth ? <Text style={[st.thesis, { color: theme.mute }]}>ATH was a launch spike: long-term targets adjusted.</Text> : null}
      <Text style={[st.addr, { color: theme.faint, fontFamily: theme.mono }]} selectable numberOfLines={1} ellipsizeMode="middle">{info.address}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  // its own layer: the map's full-screen button (zIndex 20) must stay under the sheet
  ground: { position: 'absolute', left: 0, right: 0, zIndex: 0 },
  bar: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 12, height: BAR_H, borderRadius: 30, paddingHorizontal: 4, gap: 2, backgroundColor: THEME.band, borderColor: THEME.glassLine, borderWidth: StyleSheet.hairlineWidth },
  barSub: { fontSize: 11, marginTop: 1 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  icon: { fontSize: 28, lineHeight: 32 },
  iconSm: { fontSize: 20 },
  title: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
  titleText: { fontSize: 17, fontWeight: '700', flexShrink: 1 },
  errBox: { margin: 14, padding: 16 },
  errTitle: { fontSize: 15, fontWeight: '700' },
  err: { fontSize: 12, marginTop: 6, lineHeight: 17 },
  loading: { paddingTop: 80, alignItems: 'center', gap: 12 },
  loadingText: { fontSize: 10, letterSpacing: 1.6 },
  // the peek
  peek: { paddingHorizontal: 18, paddingBottom: 12 },
  verdictRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  verdict: { fontSize: 23, fontWeight: '700', marginTop: 4, letterSpacing: -0.3 },
  scoreLine: { fontSize: 12.5, lineHeight: 17, marginTop: 2 },
  ringNum: { fontSize: 17, fontWeight: '700', letterSpacing: -0.5 },
  pxRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 2 },
  pxBig: { fontSize: 25, fontWeight: '600', letterSpacing: -0.8, flexShrink: 1 },
  pxMc: { fontSize: 12, flexShrink: 0 },
  tradeRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  trade: { flex: 1, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  tradeTxt: { fontSize: 16, fontWeight: '700' },
  // the tabs
  tabs: { flexDirection: 'row', marginHorizontal: 12, borderBottomWidth: StyleSheet.hairlineWidth, height: 42 },
  tab: { height: 42, alignItems: 'center', justifyContent: 'center' },
  tabTxt: { fontSize: 10.5, letterSpacing: 1.3, fontWeight: '700' },
  tabLine: { position: 'absolute', left: 10, bottom: -1, height: 2, borderRadius: 1 },
  // the pages
  pagePad: { paddingHorizontal: 18, paddingTop: 14 },
  empty: { paddingHorizontal: 18, paddingTop: 22, fontSize: 14, lineHeight: 20 },
  // the timeframes row is centred on the full-screen button (ui/Window.tsx; small pills are 30 high)
  chartWin: { marginHorizontal: 12, marginTop: 6, paddingTop: WIN.inset + (WIN.btn - 30) / 2 },
  live: { fontSize: 10, letterSpacing: 1.2, opacity: 0.8 },
  tfs: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingBottom: 8 },
  chartWait: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  note: { paddingHorizontal: 18, paddingTop: 6, fontSize: 11 },
  hint: { textAlign: 'center', fontSize: 8.5, letterSpacing: 1.2, paddingTop: 6, paddingHorizontal: 10 },
  fullTop: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, minHeight: WIN.btn },
  fullSym: { fontSize: 16, fontWeight: '700' },
  fullPx: { fontSize: 12 },
  facts: { flexDirection: 'row', gap: 8 },
  fact: { flex: 1, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 10, gap: 2 },
  factV: { fontSize: 17, fontWeight: '700' },
  factK: { fontSize: 11, lineHeight: 14 },
  quality: { fontSize: 13, lineHeight: 18, marginTop: 12 },
  holder: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  holderRank: { width: 18, fontSize: 11, textAlign: 'right' },
  holderBox: { borderBottomWidth: StyleSheet.hairlineWidth, borderRadius: 14, marginHorizontal: -8, paddingHorizontal: 8 },
  holderGroup: { fontSize: 10, fontWeight: '700', borderWidth: StyleSheet.hairlineWidth, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1, overflow: 'hidden' },
  holderChev: { fontSize: 14, width: 14, textAlign: 'center', marginTop: -6 },
  holderMore: { paddingLeft: 30, paddingRight: 4, paddingBottom: 12, gap: 10 },
  holderFacts: { fontSize: 10.5, lineHeight: 15 },
  holderActs: { flexDirection: 'row', gap: 8 },
  holderAct: { flex: 1, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  holderActMain: { borderWidth: 0 },
  holderActTxt: { fontSize: 13.5, fontWeight: '600' },
  holderTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  holderAddr: { fontSize: 13, flexShrink: 1 },
  holderTag: { fontSize: 10, borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1, flexShrink: 1 },
  holderTrack: { height: 3, borderRadius: 2, marginTop: 6, overflow: 'hidden' },
  holderFill: { height: 3, borderRadius: 2 },
  holderPct: { fontSize: 13, minWidth: 48, textAlign: 'right' },
  safetyHead: { fontSize: 18, fontWeight: '700', marginBottom: 6 },
  check: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  checkQ: { flex: 1, fontSize: 15 },
  checkA: { height: 30, borderRadius: 15, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 11, flexDirection: 'row', alignItems: 'center', gap: 6 },
  checkDot: { width: 7, height: 7, borderRadius: 4 },
  checkTxt: { fontSize: 12.5 },
  ladder: { marginTop: 10 },
  ladderRail: { position: 'absolute', left: 24, width: 2, borderRadius: 1 },
  ladderZone: { position: 'absolute', left: 8, width: 34, borderRadius: 6, borderWidth: StyleSheet.hairlineWidth },
  ladderTp: { position: 'absolute', left: 8, width: 34, height: 2, borderRadius: 1 },
  ladderNow: { position: 'absolute', left: 19, width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
  ladderLbl: { position: 'absolute', left: 56, right: 0, fontSize: 12.5, lineHeight: 18 },
  card: { marginHorizontal: 14, marginTop: 14, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, padding: 16 },
  cap: { fontSize: 9.5, letterSpacing: 1.4 },
  capRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  explain: { height: 24, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 9, justifyContent: 'center' },
  explainTxt: { fontSize: 9.5, letterSpacing: 1 },
  mean: { fontSize: 11.5, lineHeight: 15, marginTop: 2 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 8, marginBottom: 8 },
  scoreVerdict: { fontSize: 17, fontWeight: '700' },
  thesis: { fontSize: 13, lineHeight: 18, marginTop: 4 },
  badge: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 },
  badgeText: { fontSize: 10, letterSpacing: 0.6 },
  kv: { flexDirection: 'row', gap: 12, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth },
  k: { fontSize: 11, width: 74, letterSpacing: 0.3 },
  v: { flex: 1, fontSize: 13 },
  plans: { gap: 10, marginHorizontal: 14, marginTop: 14 },
  plan: { borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 6 },
  planHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 },
  planTitle: { fontSize: 14, fontWeight: '700' },
  planRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  planV: { fontSize: 12.5, flexShrink: 1, textAlign: 'right' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 },
  cell: { width: '33.33%', paddingVertical: 8 },
  cellV: { fontSize: 14, marginBottom: 2 },
  addr: { fontSize: 10, marginTop: 10 },
});

/* expo-router shows this when the screen itself throws: the error on screen, never a blank. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  return <FailedScreen name="This screen" error={error} retry={() => { retry(); }} />;
}
