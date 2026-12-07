/* The candle chart: drawn by Skia on the UI thread, moved by the finger.
 *
 *   one finger   pan through history (with momentum)
 *   two fingers  pinch to zoom, around the point between them
 *   long press   crosshair with the candle's open / high / low / close
 *   double tap   back to the latest candles
 *
 * The frame lives in a shared value and every path is rebuilt in a worklet
 * from the viewport (`end`, the right edge as a fractional bar index, and
 * `count`, the bars across), so a gesture never crosses to the JS thread.
 * Candle mint / coral is DiDo's documented candle tint; zones are ink. */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Canvas, Path, Line, vec, Text as SkText, matchFont, usePathValue, Group } from '@shopify/react-native-skia';
import {
  GestureDetector, usePanGesture, usePinchGesture, useTapGesture, useSimultaneousGestures, useExclusiveGestures,
} from 'react-native-gesture-handler';
import { useDerivedValue, useSharedValue, withDecay, withTiming, cancelAnimation, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from 'expo-haptics';
import type { Frame } from '../engine';
import { DD } from '../engine';
import { type Theme, inkA } from './theme';

export type Zone = { lo: number; hi: number; label: string; strong?: boolean };

type Props = {
  frame: Frame | null;
  zones: Zone[];
  theme: Theme;
  height: number;
  width: number;
};

const RIGHT_PAD = 58;        // price axis
const VOL_FRAC = 0.16;       // volume band at the foot
const ZONE_SLOTS = 4, ZONE_KEYS = [0, 1, 2, 3];
const MIN_BARS = 12, MAX_BARS = 400, START_BARS = 72;
/* The price axis's font: found on first draw, never while the module loads
   (a font the system cannot match leaves the axis without labels, not the
   screen without a chart). */
let fontCache: ReturnType<typeof matchFont> | null | undefined;
function chartFont() {
  if (fontCache === undefined) {
    try { fontCache = matchFont({ fontFamily: 'monospace', fontSize: 10 }); } catch { fontCache = null; }
  }
  return fontCache;
}

function visibleRange(f: Frame | null, end: number, count: number) {
  'worklet';
  if (!f || !f.c.length) return { a: 0, b: -1, lo: 0, hi: 1 };
  const n = f.c.length;
  const a = Math.max(0, Math.floor(end - count + 1));
  const b = Math.min(n - 1, Math.ceil(end));
  let lo = Infinity, hi = -Infinity;
  for (let i = a; i <= b; i++) { if (f.l[i] < lo) lo = f.l[i]; if (f.h[i] > hi) hi = f.h[i]; }
  if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
  const pad = (hi - lo) * 0.08 || hi * 0.05 || 1;
  return { a, b, lo: lo - pad, hi: hi + pad };
}

export function CandleChart({ frame, zones, theme, height, width }: Props) {
  const font = chartFont();
  const data = useSharedValue<Frame | null>(frame);
  const end = useSharedValue(0);
  const count = useSharedValue(START_BARS);
  const cross = useSharedValue(-1);           // crosshair bar index, -1 = off
  const startCount = useSharedValue(START_BARS);
  const startEnd = useSharedValue(0);
  const [hover, setHover] = useState<number>(-1);

  /* The axis is as wide as this token's longest price needs: a sub-cent
     price ("0.0005378") was cut at the screen's edge with a fixed gutter. */
  const axisW = (() => {
    if (!font || !frame || !frame.c.length) return RIGHT_PAD;
    let hi = -Infinity, lo = Infinity;
    for (let i = 0; i < frame.c.length; i++) { if (frame.h[i] > hi) hi = frame.h[i]; if (frame.l[i] < lo) lo = frame.l[i]; }
    const w = Math.max(...[hi, lo, frame.c[frame.c.length - 1]].map(p => {
      try { return font.getTextWidth(fmtAxis(p)); } catch { return 0; }
    }));
    return Math.min(96, Math.max(RIGHT_PAD, Math.ceil(w) + 12));
  })();
  const plotW = Math.max(1, width - axisW);
  const priceH = height * (1 - VOL_FRAC) - 14;

  useEffect(() => {
    data.value = frame;
    const n = frame ? frame.c.length : 0;
    count.value = Math.min(START_BARS, Math.max(MIN_BARS, n));
    end.value = n - 1 + 2;   // two empty bars of air on the right
  }, [frame]);

  const range = useDerivedValue(() => visibleRange(data.value, end.value, count.value));

  const yOf = (p: number, lo: number, hi: number) => {
    'worklet';
    return 6 + (1 - (p - lo) / (hi - lo || 1)) * priceH;
  };

  const build = (want: 'up' | 'dn' | 'vol-up' | 'vol-dn') => (b: any) => {
    'worklet';
    const f = data.value;
    if (!f) return;
    const r = range.value;
    const bw = plotW / count.value;
    const body = Math.max(1, bw * 0.68);
    let vmax = 0;
    if (want.startsWith('vol')) for (let i = r.a; i <= r.b; i++) if (f.v[i] > vmax) vmax = f.v[i];
    for (let i = r.a; i <= r.b; i++) {
      const up = f.c[i] >= f.o[i];
      if ((want === 'up' || want === 'vol-up') !== up) continue;
      const x = plotW - (end.value - i + 0.5) * bw;
      if (x < -bw || x > plotW + bw) continue;
      if (want === 'vol-up' || want === 'vol-dn') {
        const h = vmax > 0 ? (f.v[i] / vmax) * (height * VOL_FRAC - 4) : 0;
        if (h > 0.5) b.addRect({ x: x - body / 2, y: height - h, width: body, height: h });
        continue;
      }
      const yo = yOf(f.o[i], r.lo, r.hi), yc = yOf(f.c[i], r.lo, r.hi);
      const top = Math.min(yo, yc), h = Math.max(1, Math.abs(yo - yc));
      b.addRect({ x: x - body / 2, y: top, width: body, height: h });
      const wick = Math.max(1, bw * 0.08);
      b.addRect({ x: x - wick / 2, y: yOf(f.h[i], r.lo, r.hi), width: wick, height: Math.max(1, yOf(f.l[i], r.lo, r.hi) - yOf(f.h[i], r.lo, r.hi)) });
    }
  };
  const upPath = usePathValue(build('up'));
  const dnPath = usePathValue(build('dn'));
  const volUp = usePathValue(build('vol-up'));
  const volDn = usePathValue(build('vol-dn'));

  /* Zones: always ZONE_SLOTS paths (hooks keep their count), empty when unused. */
  const zoneData = useSharedValue<Zone[]>(zones);
  useEffect(() => { zoneData.value = zones.slice(0, ZONE_SLOTS); }, [zones]);
  const zonePaths = ZONE_KEYS.map((k) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    usePathValue((b) => {
      'worklet';
      const z = zoneData.value[k];
      if (!z) return;
      const r = range.value;
      const y1 = yOf(z.hi, r.lo, r.hi), y2 = yOf(z.lo, r.lo, r.hi);
      b.addRect({ x: 0, y: Math.min(y1, y2), width: plotW, height: Math.max(1.5, Math.abs(y2 - y1)) });
    }));

  const lastY = useDerivedValue(() => {
    const f = data.value, r = range.value;
    if (!f || !f.c.length) return -10;
    return yOf(f.c[f.c.length - 1], r.lo, r.hi);
  });

  /* Price axis: four ticks, live with the viewport; one that would sit on the
     last price's label gives way to it. */
  const ticks = [0, 1, 2, 3].map((k) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useDerivedValue(() => {
      const r = range.value;
      const p = r.hi - (r.hi - r.lo) * (0.12 + k * 0.25);
      const y = yOf(p, r.lo, r.hi);
      return { y, label: Math.abs(y - lastY.value) < 13 ? '' : fmtAxis(p) };
    }));
  const tickLabels = ticks.map(t =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useDerivedValue(() => t.value.label));
  const tickYs = ticks.map(t =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useDerivedValue(() => t.value.y + 3));

  const lastP1 = useDerivedValue(() => vec(0, lastY.value));
  const lastP2 = useDerivedValue(() => vec(plotW, lastY.value));
  const lastLabel = useDerivedValue(() => {
    const f = data.value;
    return f && f.c.length ? fmtAxis(f.c[f.c.length - 1]) : '';
  });
  const lastLabelY = useDerivedValue(() => lastY.value + 3);

  const crossX = useDerivedValue(() => {
    if (cross.value < 0) return -100;
    const bw = plotW / count.value;
    return plotW - (end.value - cross.value + 0.5) * bw;
  });
  const crossP1 = useDerivedValue(() => vec(crossX.value, 0));
  const crossP2 = useDerivedValue(() => vec(crossX.value, height));

  const clampEnd = (v: number) => {
    'worklet';
    const n = data.value ? data.value.c.length : 0;
    return Math.min(n - 1 + count.value * 0.5, Math.max(count.value * 0.3, v));
  };

  const pan = usePanGesture({
    maxPointers: 1,
    activeOffsetX: [-8, 8],
    failOffsetY: [-14, 14],
    onActivate: () => { 'worklet'; cancelAnimation(end); },
    onUpdate: (e) => {
      'worklet';
      const bw = plotW / count.value;
      end.value = clampEnd(end.value - e.changeX / bw);
    },
    onDeactivate: (e) => {
      'worklet';
      const bw = plotW / count.value;
      const n = data.value ? data.value.c.length : 0;
      end.value = withDecay({ velocity: -e.velocityX / bw, clamp: [count.value * 0.3, n - 1 + count.value * 0.5] });
    },
  });
  const pinch = usePinchGesture({
    onActivate: () => { 'worklet'; cancelAnimation(end); startCount.value = count.value; startEnd.value = end.value; },
    onUpdate: (e) => {
      'worklet';
      const n = data.value ? data.value.c.length : 0;
      const next = Math.min(Math.min(MAX_BARS, Math.max(MIN_BARS, n + 4)), Math.max(MIN_BARS, startCount.value / e.scale));
      /* keep the bar under the fingers where it is */
      const fx = Math.min(plotW, Math.max(0, e.focalX));
      const fromRight = (plotW - fx) / plotW;
      const anchor = startEnd.value - fromRight * startCount.value;
      count.value = next;
      end.value = clampEnd(anchor + fromRight * next);
    },
  });
  const notifyHover = (i: number) => setHover(i);
  const tick = () => { Haptics.selectionAsync().catch(() => {}); };
  const barAt = (x: number) => {
    'worklet';
    const bw = plotW / count.value;
    const n = data.value ? data.value.c.length : 0;
    return Math.max(0, Math.min(n - 1, Math.round(end.value - (plotW - x) / bw - 0.5)));
  };
  /* Long press, then slide: the crosshair follows the finger. */
  const scrub = usePanGesture({
    activateAfterLongPress: 260,
    onActivate: (e) => {
      'worklet';
      cross.value = barAt(e.x);
      scheduleOnRN(notifyHover, cross.value);
      scheduleOnRN(tick);
    },
    onUpdate: (e) => {
      'worklet';
      const i = barAt(e.x);
      if (i !== cross.value) { cross.value = i; scheduleOnRN(notifyHover, i); }
    },
    onFinalize: () => { 'worklet'; cross.value = -1; scheduleOnRN(notifyHover, -1); },
  });
  const reset = useTapGesture({
    numberOfTaps: 2,
    onActivate: () => {
      'worklet';
      const n = data.value ? data.value.c.length : 0;
      count.value = withTiming(Math.min(START_BARS, Math.max(MIN_BARS, n)), { duration: 260 });
      end.value = withTiming(n - 1 + 2, { duration: 260 });
    },
  });
  const gesture = useExclusiveGestures(reset, scrub, useSimultaneousGestures(pinch, pan));

  const hoverText = useMemo(() => {
    if (!frame || hover < 0 || hover >= frame.c.length) return null;
    const d = new Date(frame.t[hover]);
    const when = `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const chg = frame.o[hover] > 0 ? (frame.c[hover] / frame.o[hover] - 1) * 100 : 0;
    return { when, o: frame.o[hover], h: frame.h[hover], l: frame.l[hover], c: frame.c[hover], chg };
  }, [hover, frame]);

  return (
    <View style={{ height, width }}>
      <GestureDetector gesture={gesture}>
        <Canvas style={{ height, width }}>
          {zonePaths.map((p, i) => (
            <Path key={`z${i}`} path={p} color={inkA(theme, zones[i] && zones[i].strong ? 0.12 : 0.06)} />
          ))}
          {ticks.map((_, k) => (
            <Group key={`t${k}`}>
              {font && <SkText x={plotW + 6} y={tickYs[k]} text={tickLabels[k]} font={font} color={inkA(theme, 0.45)} />}
            </Group>
          ))}
          <Path path={volUp} color={theme.up} opacity={0.28} />
          <Path path={volDn} color={theme.dn} opacity={0.28} />
          <Path path={upPath} color={theme.up} />
          <Path path={dnPath} color={theme.dn} />
          <Line p1={lastP1} p2={lastP2} color={inkA(theme, 0.3)} strokeWidth={1} />
          {font && <SkText x={plotW + 6} y={lastLabelY} text={lastLabel} font={font} color={theme.ink} />}
          <Line p1={crossP1} p2={crossP2} color={inkA(theme, 0.45)} strokeWidth={1} />
        </Canvas>
      </GestureDetector>
      {zones.length > 0 && hover < 0 && (
        <View pointerEvents="none" style={styles.legend}>
          {zones.slice(0, 4).map((z, i) => (
            <Text key={i} style={[styles.legendText, { color: inkA(theme, z.strong ? 0.75 : 0.5), fontFamily: theme.mono }]}>
              {z.label} {DD.fmtPrice(z.lo)}–{DD.fmtPrice(z.hi)}
            </Text>
          ))}
        </View>
      )}
      {hoverText && (
        <View pointerEvents="none" style={[styles.hover, { backgroundColor: theme.card, borderColor: theme.hair }]}>
          <Text style={[styles.hoverText, { color: theme.mute, fontFamily: theme.mono }]}>{hoverText.when}</Text>
          <Text style={[styles.hoverText, { color: theme.ink, fontFamily: theme.mono }]}>
            O {DD.fmtPrice(hoverText.o)}  H {DD.fmtPrice(hoverText.h)}  L {DD.fmtPrice(hoverText.l)}  C {DD.fmtPrice(hoverText.c)}
          </Text>
          <Text style={[styles.hoverText, { color: hoverText.chg >= 0 ? theme.up : theme.dn, fontFamily: theme.mono }]}>
            {hoverText.chg >= 0 ? '▲' : '▼'} {Math.abs(hoverText.chg).toFixed(2)}%
          </Text>
        </View>
      )}
    </View>
  );
}

/* A short price for the axis (worklet: no engine call on the UI thread). */
function fmtAxis(p: number): string {
  'worklet';
  if (!Number.isFinite(p)) return '';
  const a = Math.abs(p);
  if (a >= 1000) return p.toFixed(0);
  if (a >= 1) return p.toFixed(2);
  if (a === 0) return '0';
  const digits = Math.min(10, Math.max(2, 3 - Math.floor(Math.log10(a))));
  return p.toFixed(digits);
}

const styles = StyleSheet.create({
  legend: { position: 'absolute', left: 8, top: 6 },
  legendText: { fontSize: 10, letterSpacing: 0.3 },
  hover: { position: 'absolute', left: 8, top: 6, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  hoverText: { fontSize: 10.5, lineHeight: 15 },
});

export type { SharedValue };
