/* The candle chart: drawn by Skia on the UI thread, moved by the finger the
 * way DEX Screener's and TradingView's phone charts are (2026-12-08).
 *
 *   one finger      pan through history, with momentum; once the prices are
 *                   set by hand it moves them up and down too
 *   two fingers     pinch to zoom time, around the point between them
 *   price axis      drag up to stretch the prices, down to squeeze them
 *   time axis       drag right to widen the candles, left to fit more
 *   hold, slide     the crosshair: it follows the finger from candle to
 *                   candle, the price and the time marked on the axes, and the
 *                   candle's price, MC, change and age read at the top
 *   double tap      back to the latest candles, prices fitted (on an axis:
 *                   that axis only)
 *   AUTO            shown once the prices are set by hand: fits them again
 *
 * Nothing a finger does crosses to the JS thread: the viewport (`end`, the
 * right edge as a fractional bar index, and `count`, the bars across) and the
 * price scale live in shared values, and every path, tick and label is built
 * from them in a worklet. Only the readout over the chart is React, in a
 * component of its own that re-renders when the crosshair changes candle.
 * Candle mint / coral is DiDo's documented candle tint; zones and the
 * crosshair are ink. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Canvas, Path, Line, vec, Text as SkText, matchFont, usePathValue, Group, rect, Circle, RoundedRect, DashPathEffect,
} from '@shopify/react-native-skia';
import {
  GestureDetector, usePanGesture, usePinchGesture, useTapGesture, useSimultaneousGestures, useExclusiveGestures,
} from 'react-native-gesture-handler';
import Animated, {
  useAnimatedReaction, useAnimatedStyle, useDerivedValue, useSharedValue, withDecay, withTiming, cancelAnimation, type SharedValue,
} from 'react-native-reanimated';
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
  /** the full-screen chart (only the hint and the readout's room differ) */
  full?: boolean;
  /** price × this = market cap (the token's supply, from its MC and price) */
  supply?: number | null;
  /** which series this is (token and timeframe): a new one starts at the latest candles */
  series?: string;
};

const RIGHT_PAD = 58;        // price axis
const AXIS_H = 18;           // time axis
const ZONE_SLOTS = 4, ZONE_KEYS = [0, 1, 2, 3];
const TICK_KEYS = [0, 1, 2, 3, 4, 5, 6];
const MIN_BARS = 12, MAX_BARS = 400, START_BARS = 72;
const Y_STRETCH = 0.006;     // price-axis drag: e^(px * this) per pixel
const X_STRETCH = 0.006;     // time-axis drag
const TICK_GAP = 74;         // the least room between two time labels, px
const TAP_SLOP = 8;          // a double tap fails once the finger has moved this far, so a drag starts at once
const MIN = 60000, HOUR = 3600000, DAY = 86400000;
const PERIODS = [MIN, 2 * MIN, 5 * MIN, 10 * MIN, 15 * MIN, 30 * MIN, HOUR, 2 * HOUR, 3 * HOUR, 4 * HOUR, 6 * HOUR, 12 * HOUR,
  DAY, 2 * DAY, 3 * DAY, 7 * DAY, 14 * DAY, 30 * DAY, 90 * DAY];

/* The axis font: found on first draw, never while the module loads (a font the
   system cannot match leaves the axes without labels, not the screen without a
   chart). */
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

/** the candles' spacing in ms: the most common step, so a gap in trading does not stretch it */
function stepOf(f: Frame | null) {
  if (!f || f.t.length < 2) return HOUR;
  const seen: Record<number, number> = {};
  let best = f.t[1] - f.t[0], most = 0;
  for (let i = 1; i < Math.min(f.t.length, 60); i++) {
    const d = f.t[i] - f.t[i - 1];
    if (d <= 0) continue;
    seen[d] = (seen[d] || 0) + 1;
    if (seen[d] > most) { most = seen[d]; best = d; }
  }
  return best > 0 ? best : HOUR;
}

export function CandleChart({ frame, zones, theme, height, width, full = false, supply, series = '' }: Props) {
  const font = chartFont();
  const data = useSharedValue<Frame | null>(frame);
  const end = useSharedValue(0);
  const count = useSharedValue(START_BARS);
  const cross = useSharedValue(-1);           // crosshair bar index, -1 = off
  const startCount = useSharedValue(START_BARS);
  const startEnd = useSharedValue(0);
  /* the price scale: fitted to the visible candles (auto), or set by hand */
  const auto = useSharedValue(1);
  const yLo = useSharedValue(0);
  const yHi = useSharedValue(1);
  const sLo = useSharedValue(0), sHi = useSharedValue(1);   // the prices a drag started from
  const [manual, setManual] = useState(false);
  const step = useMemo(() => stepOf(frame), [frame]);
  const charW = useMemo(() => { try { return font ? font.getTextWidth('0') : 6; } catch { return 6; } }, [font]);

  /* The axis is as wide as this token's longest price needs: a sub-cent
     price ("0.0005378") was cut at the screen's edge with a fixed gutter. */
  const axisW = useMemo(() => {
    if (!font || !frame || !frame.c.length) return RIGHT_PAD;
    let hi = -Infinity, lo = Infinity;
    for (let i = 0; i < frame.c.length; i++) { if (frame.h[i] > hi) hi = frame.h[i]; if (frame.l[i] < lo) lo = frame.l[i]; }
    const w = Math.max(...[hi, lo, frame.c[frame.c.length - 1]].map(p => {
      try { return font.getTextWidth(fmtAxis(p)); } catch { return 0; }
    }));
    return Math.min(96, Math.max(RIGHT_PAD, Math.ceil(w) + 14));
  }, [font, frame]);
  const plotW = Math.max(1, width - axisW);
  const volH = Math.min(height * 0.14, 80);       // a tall full-screen chart keeps its height for candles
  const footY = height - AXIS_H;                   // where the candles' area ends and the time axis starts
  const priceH = footY - volH - 10;

  /* A new series (another token or timeframe) starts at the latest candles,
     fitted. A live update of the same series keeps the view where the finger
     left it: anchored on its right edge's candle by time (the window may have
     dropped its oldest candle), or, at the live edge, following the new ones. */
  const prev = useRef<{ series: string; f: Frame | null }>({ series: '', f: null });
  useEffect(() => {
    const old = prev.current;
    const n = frame ? frame.c.length : 0;
    data.value = frame;
    if (old.series !== series || !old.f || !old.f.c.length || !n) {
      cancelAnimation(end); cancelAnimation(count);
      count.value = Math.min(START_BARS, Math.max(MIN_BARS, n));
      end.value = n - 1 + 2;   // two empty bars of air on the right
      cross.value = -1;
      auto.value = 1; setManual(false);
    } else if (frame !== old.f) {
      const on = old.f.c.length - 1, e = end.value;
      if (e >= on - 0.5) end.value = n - 1 + (e - on);
      else {
        const k = Math.max(0, Math.min(on, Math.round(e))), t = old.f.t[k];
        let j = n - 1;
        while (j > 0 && frame!.t[j] > t) j--;
        end.value = j + (e - k);
      }
      if (cross.value >= n) cross.value = -1;
    }
    prev.current = { series, f: frame };
  }, [frame, series]);

  const range = useDerivedValue(() => {
    const r = visibleRange(data.value, end.value, count.value);
    return auto.value ? r : { a: r.a, b: r.b, lo: yLo.value, hi: yHi.value };
  });
  const goManual = () => {
    'worklet';
    if (!auto.value) return;
    const r = visibleRange(data.value, end.value, count.value);
    yLo.value = r.lo; yHi.value = r.hi; auto.value = 0;
    scheduleOnRN(setManual, true);
  };
  const goAuto = () => {
    'worklet';
    if (auto.value) return;
    const r = visibleRange(data.value, end.value, count.value);
    yHi.value = withTiming(r.hi, { duration: 220 });
    yLo.value = withTiming(r.lo, { duration: 220 }, (done) => { 'worklet'; if (done) auto.value = 1; });
    scheduleOnRN(setManual, false);
  };

  const yOf = (p: number, lo: number, hi: number) => {
    'worklet';
    return 6 + (1 - (p - lo) / (hi - lo || 1)) * priceH;
  };
  const xOf = (i: number) => {
    'worklet';
    return plotW - (end.value - i + 0.5) * (plotW / count.value);
  };

  const build = (want: 'up' | 'dn' | 'vol-up' | 'vol-dn') => (b: any) => {
    'worklet';
    const f = data.value;
    if (!f) return;
    const r = range.value;
    const bw = plotW / count.value;
    const body = Math.max(1, bw * 0.68);
    let vmax = 0;
    if (want === 'vol-up' || want === 'vol-dn') for (let i = r.a; i <= r.b; i++) if (f.v[i] > vmax) vmax = f.v[i];
    for (let i = r.a; i <= r.b; i++) {
      const up = f.c[i] >= f.o[i];
      if ((want === 'up' || want === 'vol-up') !== up) continue;
      const x = plotW - (end.value - i + 0.5) * bw;
      if (x < -bw || x > plotW + bw) continue;
      if (want === 'vol-up' || want === 'vol-dn') {
        const h = vmax > 0 ? (f.v[i] / vmax) * (volH - 4) : 0;
        if (h > 0.5) b.addRect({ x: x - body / 2, y: footY - h, width: body, height: h });
        continue;
      }
      const yo = yOf(f.o[i], r.lo, r.hi), yc = yOf(f.c[i], r.lo, r.hi);
      const top = Math.min(yo, yc), h = Math.max(1, Math.abs(yo - yc));
      b.addRect({ x: x - body / 2, y: top, width: body, height: h });
      const wick = Math.max(1, bw * 0.08);
      const yh = yOf(f.h[i], r.lo, r.hi);
      b.addRect({ x: x - wick / 2, y: yh, width: wick, height: Math.max(1, yOf(f.l[i], r.lo, r.hi) - yh) });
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

  /* Price axis: four ticks and their hairlines, live with the viewport; a
     label that would sit on the last price's gives way to it. */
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
  /* one path for all four grid hairlines */
  const grid = usePathValue((b) => {
    'worklet';
    const r = range.value;
    for (let k = 0; k < 4; k++) {
      const y = Math.round(yOf(r.hi - (r.hi - r.lo) * (0.12 + k * 0.25), r.lo, r.hi));
      if (y > 2 && y < priceH + 6) b.addRect({ x: 0, y, width: plotW, height: StyleSheet.hairlineWidth });
    }
  });

  /* Time axis: labels on round times (on the hour, the day, the week) that
     travel with their candles, never closer than TICK_GAP; where the day
     turns the label is the date. */
  const timeTicks = useDerivedValue(() => {
    const f = data.value;
    const out: { x: number; label: string }[] = [];
    if (!f || f.t.length < 2) return out;
    const bw = plotW / count.value;
    let P = PERIODS[PERIODS.length - 1];
    for (let k = 0; k < PERIODS.length; k++) if (PERIODS[k] / step * bw >= TICK_GAP) { P = PERIODS[k]; break; }
    const tz = new Date(f.t[0]).getTimezoneOffset() * MIN;   // round in local time
    const a = Math.max(1, Math.floor(end.value - count.value) - 1), b = Math.min(f.t.length - 1, Math.ceil(end.value) + 1);
    let prevDay = -1;
    for (let i = a; i <= b && out.length < TICK_KEYS.length; i++) {
      const t0 = f.t[i - 1] - tz, t1 = f.t[i] - tz;
      if (Math.floor(t0 / P) === Math.floor(t1 / P)) continue;
      const x = xOf(i);
      if (x < 12 || x > plotW - 12) continue;
      const day = Math.floor(t1 / DAY);
      const d = new Date(f.t[i]);
      const dateLabel = `${d.getMonth() + 1}/${d.getDate()}`;
      const label = P >= DAY || (prevDay >= 0 && day !== prevDay) || (prevDay < 0 && Math.floor(t0 / DAY) !== day)
        ? dateLabel : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      prevDay = day;
      out.push({ x, label });
    }
    return out;
  });
  const timeLabels = TICK_KEYS.map(k =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useDerivedValue(() => (timeTicks.value[k] ? timeTicks.value[k].label : '')));
  const timeXs = TICK_KEYS.map(k =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useDerivedValue(() => (timeTicks.value[k] ? timeTicks.value[k].x - timeTicks.value[k].label.length * charW / 2 : -100)));

  const lastP1 = useDerivedValue(() => vec(0, lastY.value));
  const lastP2 = useDerivedValue(() => vec(plotW, lastY.value));
  // the live price's label stays on the axis when the prices are moved past it
  const lastLabelY = useDerivedValue(() => Math.min(priceH + 6, Math.max(9, lastY.value + 3)));
  const lastLabel = useDerivedValue(() => {
    const f = data.value;
    return f && f.c.length ? fmtAxis(f.c[f.c.length - 1]) : '';
  });

  /* The crosshair: the vertical on the candle under the finger, the
     horizontal on its close, both marked on their axes. */
  const on = useDerivedValue(() => (cross.value >= 0 ? 1 : 0));
  const off = useDerivedValue(() => 1 - on.value);   // the time labels step aside for the crosshair's
  const crossX = useDerivedValue(() => (cross.value < 0 ? -100 : xOf(cross.value)));
  const crossY = useDerivedValue(() => {
    const f = data.value, r = range.value;
    if (cross.value < 0 || !f || cross.value >= f.c.length) return -100;
    return yOf(f.c[cross.value], r.lo, r.hi);
  });
  const vP1 = useDerivedValue(() => vec(crossX.value, 0));
  const vP2 = useDerivedValue(() => vec(crossX.value, footY));
  const hP1 = useDerivedValue(() => vec(0, crossY.value));
  const hP2 = useDerivedValue(() => vec(plotW, crossY.value));
  const pxTagY = useDerivedValue(() => Math.min(priceH + 6, Math.max(8, crossY.value)) - 8);
  const pxTagTextY = useDerivedValue(() => pxTagY.value + 11.5);
  const pxTag = useDerivedValue(() => {
    const f = data.value;
    return cross.value >= 0 && f && cross.value < f.c.length ? fmtAxis(f.c[cross.value]) : '';
  });
  const timeTag = useDerivedValue(() => {
    const f = data.value;
    if (cross.value < 0 || !f || cross.value >= f.t.length) return '';
    const d = new Date(f.t[cross.value]);
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  });
  const timeTagW = useDerivedValue(() => timeTag.value.length * charW + 12);
  const timeTagX = useDerivedValue(() => Math.min(plotW - timeTagW.value, Math.max(0, crossX.value - timeTagW.value / 2)));
  const timeTagTextX = useDerivedValue(() => timeTagX.value + 6);

  const clampEnd = (v: number) => {
    'worklet';
    const n = data.value ? data.value.c.length : 0;
    return Math.min(n - 1 + count.value * 0.5, Math.max(count.value * 0.3, v));
  };

  /* One finger: time always; the prices too once they are set by hand (in
     auto they follow the candles, as TradingView's do). From the drag's whole
     travel, so the first step (the one that starts the drag) is never lost. */
  const drag = (tx: number, ty: number) => {
    'worklet';
    end.value = clampEnd(startEnd.value - tx / (plotW / count.value));
    if (!auto.value) {
      const dy = ty * (sHi.value - sLo.value) / priceH;
      yLo.value = sLo.value + dy; yHi.value = sHi.value + dy;
    }
  };
  const fling = (vx: number) => {
    'worklet';
    const n = data.value ? data.value.c.length : 0;
    end.value = withDecay({ velocity: -vx / (plotW / count.value), deceleration: 0.996, clamp: [count.value * 0.3, n - 1 + count.value * 0.5] });
  };
  /* In the page, with the prices fitted, a drag up or down is the page's
     scroll; full screen, or with the prices set by hand, it is the chart's. */
  const free = full || manual;
  const pan = usePanGesture(free ? {
    maxPointers: 1,
    minDistance: 4,
    onActivate: (e) => { 'worklet'; cancelAnimation(end); startEnd.value = end.value; sLo.value = yLo.value; sHi.value = yHi.value; drag(e.translationX, e.translationY); },
    onUpdate: (e) => { 'worklet'; drag(e.translationX, e.translationY); },
    onDeactivate: (e) => { 'worklet'; fling(e.velocityX); },
  } : {
    maxPointers: 1,
    activeOffsetX: [-8, 8],
    failOffsetY: [-14, 14],
    onActivate: (e) => { 'worklet'; cancelAnimation(end); startEnd.value = end.value; drag(e.translationX, 0); },
    onUpdate: (e) => { 'worklet'; drag(e.translationX, 0); },
    onDeactivate: (e) => { 'worklet'; fling(e.velocityX); },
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
  const buzz = () => { Haptics.selectionAsync().catch(() => {}); };
  const barAt = (x: number) => {
    'worklet';
    const bw = plotW / count.value;
    const n = data.value ? data.value.c.length : 0;
    return Math.max(0, Math.min(n - 1, Math.round(end.value - (plotW - Math.min(plotW, x)) / bw - 0.5)));
  };
  /* Hold, then slide: the crosshair follows the finger from candle to candle. */
  const scrub = usePanGesture({
    activateAfterLongPress: 220,
    onActivate: (e) => { 'worklet'; cancelAnimation(end); cross.value = barAt(e.x); scheduleOnRN(buzz); },
    onUpdate: (e) => { 'worklet'; const i = barAt(e.x); if (i !== cross.value) cross.value = i; },
    onFinalize: () => { 'worklet'; cross.value = -1; },
  });
  const latest = () => {
    'worklet';
    const n = data.value ? data.value.c.length : 0;
    count.value = withTiming(Math.min(START_BARS, Math.max(MIN_BARS, n)), { duration: 260 });
    end.value = withTiming(n - 1 + 2, { duration: 260 });
  };
  /* A double tap gives up the moment the finger travels (TAP_SLOP): the
     drag and the pinch wait for it to fail, and with no limit it only failed
     when it timed out, half a second after the touch, so every drag started
     late. */
  const reset = useTapGesture({
    numberOfTaps: 2,
    maxDistance: TAP_SLOP,
    onActivate: () => { 'worklet'; latest(); goAuto(); },
  });
  const gesture = useExclusiveGestures(reset, scrub, useSimultaneousGestures(pinch, pan));

  /* The price axis: drag up to stretch the prices, down to squeeze them,
     around the middle of what is shown; double-tap to fit them again. From
     the drag's whole travel: the span it started with, stretched by
     e^(dy * Y_STRETCH), around the middle it started on. */
  const axisFit = useTapGesture({ numberOfTaps: 2, maxDistance: TAP_SLOP, onActivate: () => { 'worklet'; goAuto(); } });
  const stretch = (dy: number) => {
    'worklet';
    const mid = (sLo.value + sHi.value) / 2;
    const r = visibleRange(data.value, end.value, count.value);
    const fit = r.hi - r.lo || 1;
    const span = Math.min(fit * 40, Math.max(fit / 40, (sHi.value - sLo.value) * Math.exp(dy * Y_STRETCH)));
    yLo.value = mid - span / 2; yHi.value = mid + span / 2;
  };
  const axisDrag = usePanGesture({
    maxPointers: 1,
    activeOffsetY: [-4, 4],
    onActivate: (e) => { 'worklet'; goManual(); sLo.value = yLo.value; sHi.value = yHi.value; stretch(e.translationY); },
    onUpdate: (e) => { 'worklet'; stretch(e.translationY); },
  });
  const axisGesture = useExclusiveGestures(axisFit, axisDrag);

  /* The time axis: drag right to widen the candles, left to fit more in,
     the newest candle held where it is; double-tap for the latest view. */
  const timeFit = useTapGesture({ numberOfTaps: 2, maxDistance: TAP_SLOP, onActivate: () => { 'worklet'; latest(); } });
  const timeDrag = usePanGesture({
    maxPointers: 1,
    activeOffsetX: [-4, 4],
    onActivate: (e) => { 'worklet'; cancelAnimation(end); cancelAnimation(count); startCount.value = count.value; startEnd.value = end.value; },
    onUpdate: (e) => {
      'worklet';
      const n = data.value ? data.value.c.length : 0;
      count.value = Math.min(Math.min(MAX_BARS, Math.max(MIN_BARS, n + 4)), Math.max(MIN_BARS, startCount.value * Math.exp(-e.translationX * X_STRETCH)));
      end.value = clampEnd(startEnd.value);
    },
  });
  const timeGesture = useExclusiveGestures(timeFit, timeDrag);

  const fitNow = () => {
    buzz();
    const r = visibleRange(data.value, end.value, count.value);
    yHi.value = withTiming(r.hi, { duration: 220 });
    yLo.value = withTiming(r.lo, { duration: 220 }, (done) => { 'worklet'; if (done) auto.value = 1; });
    setManual(false);
  };

  const ink = theme.ink;
  return (
    <View style={{ height, width }}>
      <GestureDetector gesture={gesture}>
        <Canvas style={{ height, width }}>
          <Path path={grid} color={inkA(theme, 0.06)} />
          <Group clip={rect(0, 0, plotW, priceH + 8)}>
            {zonePaths.map((p, i) => (
              <Path key={`z${i}`} path={p} color={inkA(theme, zones[i] && zones[i].strong ? 0.12 : 0.06)} />
            ))}
            <Path path={upPath} color={theme.up} />
            <Path path={dnPath} color={theme.dn} />
            <Line p1={lastP1} p2={lastP2} color={inkA(theme, 0.3)} strokeWidth={1}>
              <DashPathEffect intervals={[2, 3]} />
            </Line>
          </Group>
          <Path path={volUp} color={theme.up} opacity={0.28} />
          <Path path={volDn} color={theme.dn} opacity={0.28} />
          <Line p1={vec(0, footY + 0.5)} p2={vec(plotW, footY + 0.5)} color={inkA(theme, 0.1)} strokeWidth={StyleSheet.hairlineWidth} />
          {font && ticks.map((_, k) => <SkText key={`t${k}`} x={plotW + 7} y={tickYs[k]} text={tickLabels[k]} font={font} color={inkA(theme, 0.45)} />)}
          <Group opacity={off}>
            {font && TICK_KEYS.map(k => <SkText key={`x${k}`} x={timeXs[k]} y={height - 5} text={timeLabels[k]} font={font} color={inkA(theme, 0.4)} />)}
          </Group>
          {font && <SkText x={plotW + 7} y={lastLabelY} text={lastLabel} font={font} color={ink} />}
          {/* the crosshair, over everything */}
          <Group opacity={on}>
            <Line p1={vP1} p2={vP2} color={inkA(theme, 0.5)} strokeWidth={1}>
              <DashPathEffect intervals={[3, 3]} />
            </Line>
            <Line p1={hP1} p2={hP2} color={inkA(theme, 0.5)} strokeWidth={1}>
              <DashPathEffect intervals={[3, 3]} />
            </Line>
            <Circle cx={crossX} cy={crossY} r={6} color={inkA(theme, 0.18)} />
            <Circle cx={crossX} cy={crossY} r={3} color={ink} />
            <RoundedRect x={plotW + 2} y={pxTagY} width={axisW - 4} height={16} r={4} color={ink} />
            {font && <SkText x={plotW + 7} y={pxTagTextY} text={pxTag} font={font} color={theme.bg} />}
            <RoundedRect x={timeTagX} y={footY + 1} width={timeTagW} height={AXIS_H - 2} r={4} color={ink} />
            {font && <SkText x={timeTagTextX} y={height - 5} text={timeTag} font={font} color={theme.bg} />}
          </Group>
        </Canvas>
      </GestureDetector>
      {/* each axis takes its own drag */}
      <GestureDetector gesture={axisGesture}>
        <View collapsable={false} style={{ position: 'absolute', left: plotW, top: 0, width: axisW, height: priceH + 8 }} />
      </GestureDetector>
      <GestureDetector gesture={timeGesture}>
        <View collapsable={false} style={{ position: 'absolute', left: 0, top: footY - 6, width: plotW, height: AXIS_H + 6 }} />
      </GestureDetector>
      {manual && (
        <Pressable onPress={fitNow} hitSlop={8} accessibilityLabel="Fit the prices again"
          style={({ pressed }) => [styles.auto, { left: plotW + (axisW - 44) / 2, top: priceH - 14, borderColor: theme.glassLine, backgroundColor: theme.paneSolid, opacity: pressed ? 0.7 : 1 }]}>
          <Text style={[styles.autoTxt, { color: theme.ink, fontFamily: theme.mono }]}>AUTO</Text>
        </Pressable>
      )}
      <Readout frame={frame} cross={cross} zones={zones} theme={theme} supply={supply} maxW={plotW - 16} />
    </View>
  );
}

/* What the crosshair reads, over the top left of the chart: the candle's
   close, its change, the market cap at that price, and how long ago it was.
   With no crosshair, the zones' legend. Its own component: a scrub re-renders
   this, never the chart. */
function Readout({ frame, cross, zones, theme, supply, maxW }: {
  frame: Frame | null; cross: SharedValue<number>; zones: Zone[]; theme: Theme; supply?: number | null; maxW: number;
}) {
  const [i, setI] = useState(-1);
  useAnimatedReaction(() => cross.value, (v, p) => { if (v !== p) scheduleOnRN(setI, v); });
  const fade = useAnimatedStyle(() => ({ opacity: cross.value >= 0 ? 0 : 1 }));
  const r = frame && i >= 0 && i < frame.c.length ? i : -1;
  if (r < 0) {
    if (!zones.length) return null;
    return (
      <Animated.View pointerEvents="none" style={[styles.legend, fade]}>
        {zones.slice(0, 4).map((z, k) => (
          <Text key={k} numberOfLines={1} style={[styles.legendText, { color: inkA(theme, z.strong ? 0.75 : 0.5), fontFamily: theme.mono }]}>
            {z.label} {DD.fmtPrice(z.lo)}–{DD.fmtPrice(z.hi)}
          </Text>
        ))}
      </Animated.View>
    );
  }
  const f = frame!;
  const chg = f.o[r] > 0 ? (f.c[r] / f.o[r] - 1) * 100 : 0;
  const mc = supply && supply > 0 ? f.c[r] * supply : null;
  return (
    <View pointerEvents="none" style={[styles.read, { maxWidth: maxW, backgroundColor: theme.paneSolid, borderColor: theme.glassLine }]}>
      <View style={styles.readRow}>
        <Text numberOfLines={1} style={[styles.readPx, { color: theme.ink, fontFamily: theme.mono }]}>{DD.fmtPrice(f.c[r])}</Text>
        <Text numberOfLines={1} style={[styles.readChg, { color: chg > 0 ? theme.up : chg < 0 ? theme.dn : theme.mute, fontFamily: theme.mono }]}>
          {chg > 0 ? '▲' : chg < 0 ? '▼' : '·'} {Math.abs(chg).toFixed(2)}%
        </Text>
      </View>
      <Text numberOfLines={1} style={[styles.readSub, { color: theme.mute, fontFamily: theme.mono }]}>
        {mc != null ? `MC ${DD.fmtLarge(mc)} · ` : ''}{age(f.t[r], r === f.c.length - 1)}
      </Text>
    </View>
  );
}

/** how long ago a candle opened: "now", "42m ago", "5h 12m ago", "3d 4h ago" */
function age(t: number, last: boolean) {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (last && m < 2) return 'now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${m % 60}m ago`;
  const d = Math.floor(h / 24);
  return d < 60 ? `${d}d ${h % 24}h ago` : `${Math.round(d / 30)}mo ago`;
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
  read: { position: 'absolute', left: 8, top: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, gap: 2 },
  readRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  readPx: { fontSize: 15, fontWeight: '700', flexShrink: 1 },
  readChg: { fontSize: 11 },
  readSub: { fontSize: 10.5 },
  auto: { position: 'absolute', width: 44, height: 22, borderRadius: 11, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  autoTxt: { fontSize: 9.5, letterSpacing: 1 },
});

export type { SharedValue };
