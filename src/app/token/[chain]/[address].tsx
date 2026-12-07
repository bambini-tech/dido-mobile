/* The token: DiDo's token page for a thumb. The water takes the token's own
 * colours (the token ground), the band carries its logo, price and market
 * cap, then the chart with the engine's zones, the score and the trade plan,
 * the pool's numbers. The engine is DigitalDon's own, so every figure here
 * matches the bot, the Web Analyzer and DiDo for the same token. Each part
 * sits in its own boundary: a part that fails shows its error, not a blank. */
import { Failed as FailedScreen } from '../../../ui/Safe';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Canvas, Path, Skia } from '@shopify/react-native-skia';
import { DD, type Frame } from '../../../engine';
import { BOT_API, SUPPORTED, TIMEFRAMES, type Timeframe } from '../../../data/config';
import { getJsonOnce } from '../../../data/http';
import { analyzePair, fetchChartOhlcv, findPinned, infoFor, type Read } from '../../../data/pipeline';
import { heldPair } from '../../../state/pairs';
import { absorb, isWatched, toggleWatch, useWatch } from '../../../state/watch';
import { opened } from '../../../state/recent';
import { Glass, Pill } from '../../../ui/glass';
import { Safe } from '../../../ui/Safe';
import { HolderPane, useHolders } from '../../../ui/HolderMap';
import { Water } from '../../../ui/Water';
import { CandleChart, type Zone } from '../../../ui/Chart';
import { Change, ChainTag, TokenLogo } from '../../../ui/bits';
import { type Theme, inkA, useTheme, theme as THEME } from '../../../ui/theme';
import { TradeSheet } from '../../../ui/TradeSheet';
import { setTokenOnScreen, tradesChain } from '../../../trade';
import { useTrade, useWallet } from '../../../trade/useTrade';

const TFS = Object.keys(TIMEFRAMES) as Timeframe[];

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

export default function TokenScreen() {
  const { chain, address } = useLocalSearchParams<{ chain: string; address: string }>();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height: winH } = useWindowDimensions();
  useWatch(); // re-render when the star changes
  const [head, setHead] = useState<{ pair: any; info: any } | null>(null);
  const [read, setRead] = useState<Read | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [step, setStep] = useState('finding the pool');
  const [dockH, setDockH] = useState(0);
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
  const logo = head?.info?.image_url || null;
  useEffect(() => {
    let alive = true;
    setTint(null);
    if (logo) tintOf(logo).then(v => { if (alive) setTint(v); });
    return () => { alive = false; };
  }, [logo]);
  useEffect(() => {
    const i = head?.info;
    if (i) opened({ chain: i.chain, address: i.address, symbol: i.symbol, name: i.name, image: i.image_url || null });
  }, [head]);
  useEffect(() => {
    const i = head?.info, r = read?.res;
    if (i && r) absorb(i.chain, i.address, { score: r.score, price: i.price_usd || null, st: planOf(r, 'st'), lt: planOf(r, 'lt'), native: !!r.native }).catch(() => {});
  }, [read]);

  /* Trading: DiDo's trade code reads the token on screen through its HOST. */
  const trade = useTrade();
  const wallet = useWallet();
  useEffect(() => { setTokenOnScreen(read); }, [read, trade]);
  useEffect(() => () => setTokenOnScreen(null), []);
  const canTrade = !!(trade && trade.enabled() && read && read.res && tradesChain(String(read.pair.chainId)));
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
  useEffect(() => {
    if (!read || tf === '1h' || tf === '4h' || tf in extra) return;
    let alive = true;
    fetchChartOhlcv(read.pair, tf).then(f => { if (alive) setExtra(x => ({ ...x, [tf]: f })); }).catch(() => { if (alive) setExtra(x => ({ ...x, [tf]: null })); });
    return () => { alive = false; };
  }, [read, tf]);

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
    const on = await toggleWatch({ chain: info.chain, address: info.address, pool: head.pair.pairAddress, symbol: info.symbol, name: info.name, image: info.image_url,
      last: res ? { score: res.score, price: info.price_usd || null, st: planOf(res, 'st'), lt: planOf(res, 'lt'), native: !!res.native } : null });
    Haptics.notificationAsync(on ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning).catch(() => {});
  };
  const share = () => {
    if (!info) return;
    Share.share({ message: `$${info.symbol} on ${DD.chainTag(info.chain)} · ${info.address}${res ? ` · DigitalDon score ${res.score}/100` : ''}` }).catch(() => {});
  };

  const chartW = width - 24;
  const chartH = 290;
  /* the map leads the page and leaves room under it to scroll the page from */
  const mapH = Math.round(Math.min(440, Math.max(300, winH * 0.44)));

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <Safe name="The water"><Water tint={tint} /></Safe>
      <View style={[st.bar, { marginTop: insets.top + 6 }]}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={st.iconBtn}>
          <Text style={[st.icon, { color: theme.ink }]}>‹</Text>
        </Pressable>
        {info ? (
          <View style={st.title}>
            <TokenLogo uri={info.image_url} symbol={info.symbol} size={30} theme={theme} />
            <View style={{ flexShrink: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={[st.titleText, { color: theme.ink }]} numberOfLines={1}>${info.symbol}</Text>
                <ChainTag chain={info.chain} theme={theme} />
              </View>
              <Text style={[st.barSub, { color: theme.mute, fontFamily: theme.mono }]} numberOfLines={1}>
                {DD.fmtPrice(info.price_usd)} · MC {DD.fmtLarge(info.market_cap || info.fdv)}
              </Text>
            </View>
          </View>
        ) : <View style={st.title} />}
        <Pressable onPress={share} hitSlop={10} style={st.iconBtn} disabled={!info}>
          <Text style={[st.iconSm, { color: theme.mute }]}>⇪</Text>
        </Pressable>
        <Pressable onPress={star} hitSlop={10} style={st.iconBtn} disabled={!info}>
          <Text style={[st.icon, { color: watched ? theme.ink : theme.mute }]}>{watched ? '★' : '☆'}</Text>
        </Pressable>
      </View>

      {/* the page ends above the Buy / Sell dock, measured: a fixed gap left
          the pool's last lines under it on a phone with a button bar */}
      <ScrollView contentContainerStyle={{ paddingBottom: canTrade ? Math.max(dockH, insets.bottom + 110) + 16 : insets.bottom + 40 }}>
        {err && (
          <Glass solid style={st.errBox} radius={20}>
            <Text style={[st.errTitle, { color: theme.ink }]}>This token did not load.</Text>
            <Text style={[st.err, { color: theme.mute, fontFamily: theme.mono }]} selectable>{err}</Text>
            <Pill small label="Try again" onPress={load} style={{ alignSelf: 'flex-start', marginTop: 10 }} />
          </Glass>
        )}
        {!info && !err && <View style={st.loading}><ActivityIndicator color={theme.ink} /><Text style={[st.loadingText, { color: theme.mute, fontFamily: theme.mono }]}>{step.toUpperCase()}…</Text></View>}
        {info && (
          <>
            <Safe name="The holder map"><HolderPane info={info} holders={holders} height={mapH} /></Safe>

            <View style={st.price}>
              <Text style={[st.name, { color: theme.mute }]} numberOfLines={1}>{info.name}</Text>
              <View style={st.priceLine}>
                <Text style={[st.priceText, { color: theme.ink, fontFamily: theme.mono }]} adjustsFontSizeToFit numberOfLines={1}>{DD.fmtPrice(info.price_usd)}</Text>
                <Change pct={info.price_change_24h} theme={theme} size={14} />
              </View>
            </View>

            <Safe name="The chart">
            <Glass style={st.chartPane} radius={24}>
            <View style={st.tfs}>
              <Text style={[st.live, { color: theme.ink, fontFamily: theme.mono }]}>● LIVE</Text>
              <View style={{ flex: 1 }} />
              {TFS.map(t => <Pill key={t} small label={t} on={t === tf} onPress={() => { Haptics.selectionAsync().catch(() => {}); setTf(t); }} />)}
            </View>
            <View style={{ height: chartH }}>
              {frame ? (
                <CandleChart frame={frame} zones={zones} theme={theme} width={chartW} height={chartH} />
              ) : (
                <View style={st.chartWait}>
                  {read && !(tf in extra) && tf !== '1h' && tf !== '4h' ? <ActivityIndicator color={theme.ink} /> :
                    read ? <Text style={[st.note, { color: theme.faint }]}>{read.note || 'No candles for this timeframe.'}</Text> :
                      <View style={{ alignItems: 'center', gap: 10 }}><ActivityIndicator color={theme.ink} /><Text style={[st.loadingText, { color: theme.mute, fontFamily: theme.mono }]}>{step.toUpperCase()}…</Text></View>}
                </View>
              )}
            </View>
            {read?.note && <Text style={[st.note, { color: theme.mute, fontFamily: theme.mono }]}>{read.note}</Text>}
            <Text style={[st.hint, { color: theme.faint, fontFamily: theme.mono }]}>PINCH · SWIPE · HOLD FOR A CANDLE · DOUBLE-TAP TO RESET · DATA BY COINGECKO</Text>
            </Glass>
            </Safe>

            {res && <Safe name="The score"><ScoreCard res={res} theme={theme} /></Safe>}
            {res && <Safe name="The trade plan"><Plans res={res} info={info} theme={theme} /></Safe>}
            <Safe name="The pool"><Stats info={info} res={res} theme={theme} /></Safe>
          </>
        )}
      </ScrollView>
      {canTrade && (
        <View onLayout={e => setDockH(Math.ceil(e.nativeEvent.layout.height))} style={[st.dock, { paddingBottom: insets.bottom + 10, backgroundColor: theme.bg, borderColor: theme.glassLine }]}>
          {wallet && <Text style={[st.who, { color: theme.faint, fontFamily: theme.mono }]} numberOfLines={1}>{wallet.address.slice(0, 4)}…{wallet.address.slice(-4)}</Text>}
          <View style={st.dockRow}>
            <Pressable onPress={() => openTrade('buy')} style={({ pressed }) => [st.trade, { backgroundColor: theme.contrastBg, opacity: pressed ? 0.85 : 1 }]}>
              <Text style={[st.tradeTxt, { color: theme.contrastInk }]}>Buy</Text>
            </Pressable>
            <Pressable onPress={() => openTrade('sell')} style={({ pressed }) => [st.trade, { borderWidth: 1, borderColor: theme.hair, opacity: pressed ? 0.7 : 1 }]}>
              <Text style={[st.tradeTxt, { color: theme.ink }]}>Sell</Text>
            </Pressable>
          </View>
        </View>
      )}
      {trade && <Safe name="Trading"><TradeSheet trade={trade} theme={theme} /></Safe>}
    </View>
  );
}

function Gauge({ score, theme }: { score: number; theme: Theme }) {
  const size = 132, sw = 9, r = (size - sw) / 2, cx = size / 2, cy = size / 2;
  const arc = (from: number, to: number) => {
    return Skia.PathBuilder.Make().addArc({ x: cx - r, y: cy - r, width: r * 2, height: r * 2 }, from, to - from).build();
  };
  const start = 135, sweep = 270;
  return (
    <View style={{ width: size, height: size }}>
      <Canvas style={{ width: size, height: size }}>
        <Path path={arc(start, start + sweep)} style="stroke" strokeWidth={sw} strokeCap="round" color={inkA(theme, 0.1)} />
        <Path path={arc(start, start + sweep * Math.max(0.01, Math.min(1, score / 100)))} style="stroke" strokeWidth={sw} strokeCap="round" color={theme.ink} />
      </Canvas>
      <View style={StyleSheet.absoluteFill}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: theme.ink, fontSize: 40, fontWeight: '700', fontFamily: theme.mono, letterSpacing: -1 }}>{score}</Text>
          <Text style={{ color: theme.faint, fontSize: 10, fontFamily: theme.mono, marginTop: -2 }}>/ 100</Text>
        </View>
      </View>
    </View>
  );
}

function ScoreCard({ res, theme }: { res: any; theme: Theme }) {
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
      <Text style={[st.cap, { color: theme.mute, fontFamily: theme.mono }]}>SIGNAL SCORE</Text>
      <View style={st.scoreRow}>
        <Gauge score={res.score} theme={theme} />
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={[st.verdict, { color: theme.ink }]}>{DD.scoreLabel(res.score)}</Text>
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
          <Text style={[st.v, { color: theme.ink }]}>{v}</Text>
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
            <View style={st.planRow}><Text style={[st.k, { color: theme.mute, fontFamily: theme.mono }]}>entry</Text><Text style={[st.planV, { color: theme.ink, fontFamily: theme.mono }]}>{range(el, eh)}</Text></View>
            <View style={st.planRow}><Text style={[st.k, { color: theme.mute, fontFamily: theme.mono }]}>exit</Text><Text style={[st.planV, { color: theme.ink, fontFamily: theme.mono }]}>{range(tl, th)}</Text></View>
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
    ['mcap', DD.fmtLarge(info.market_cap || info.fdv)],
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
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 18, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, gap: 6 },
  dockRow: { flexDirection: 'row', gap: 10 },
  who: { fontSize: 10, letterSpacing: 1, textAlign: 'center' },
  trade: { flex: 1, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  tradeTxt: { fontSize: 16, fontWeight: '700' },
  bar: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 12, height: 60, borderRadius: 30, paddingHorizontal: 4, gap: 2, backgroundColor: THEME.band, borderColor: THEME.glassLine, borderWidth: StyleSheet.hairlineWidth },
  barSub: { fontSize: 11, marginTop: 1 },
  chartPane: { marginHorizontal: 12, paddingTop: 10, paddingBottom: 8 },
  live: { fontSize: 10, letterSpacing: 1.2, opacity: 0.8 },
  errBox: { margin: 14, padding: 16 },
  errTitle: { fontSize: 15, fontWeight: '700' },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  icon: { fontSize: 28, lineHeight: 32 },
  iconSm: { fontSize: 20 },
  title: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
  titleText: { fontSize: 17, fontWeight: '700', flexShrink: 1 },
  err: { fontSize: 12, marginTop: 6, lineHeight: 17 },
  loading: { paddingTop: 80, alignItems: 'center', gap: 12 },
  loadingText: { fontSize: 10, letterSpacing: 1.6 },
  price: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 10 },
  name: { fontSize: 13 },
  priceLine: { flexDirection: 'row', alignItems: 'baseline', gap: 10, marginTop: 2 },
  priceText: { fontSize: 34, fontWeight: '600', letterSpacing: -1, flexShrink: 1 },
  tfs: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingBottom: 8 },
  chartWait: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  note: { paddingHorizontal: 18, paddingTop: 6, fontSize: 11 },
  hint: { textAlign: 'center', fontSize: 8.5, letterSpacing: 1.2, paddingTop: 6 },
  card: { marginHorizontal: 14, marginTop: 14, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, padding: 16 },
  cap: { fontSize: 9.5, letterSpacing: 1.4 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 8, marginBottom: 8 },
  verdict: { fontSize: 17, fontWeight: '700' },
  thesis: { fontSize: 13, lineHeight: 18, marginTop: 4 },
  badge: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 },
  badgeText: { fontSize: 10, letterSpacing: 0.6 },
  kv: { flexDirection: 'row', gap: 12, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth },
  k: { fontSize: 11, width: 74, letterSpacing: 0.3 },
  v: { flex: 1, fontSize: 13 },
  plans: { gap: 10, marginHorizontal: 14, marginTop: 10 },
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
