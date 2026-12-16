/* The garden: DiDo's home field (dido/src/dido.js GARDEN), drawn by Skia.
 * Every token the entry board read is a bubble: the picks lit, the rest
 * faint, sized by liquidity on a capped log scale (DiDo's litR / faintR, a
 * pick always LIT_OVER the largest faint one), the picks higher the more
 * room they have to the sell level (targetY), a pick in the buy zone ringed,
 * its ring of light the share of the planned move still ahead (roomLeft).
 * Pinch zooms where the fingers are, a drag moves the field, a tap shows a
 * bubble's card and a second tap opens the token. Mirrors DiDo 0.102.0.
 *
 * The map (0.14.0): a pick's height is its room to the sell level, as in
 * DiDo, and across it sits by its last hour (left falling, right rising,
 * the middle flat), so where a bubble sits says something both ways. Faint
 * guides mark +25 / +50 / +100 % and the flat hour, and the axes say what
 * they mean. A pick that moves glides to its new place. Each pick carries
 * its token's logo inside the glass. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Canvas, Circle, DashPathEffect, Group, PaintStyle, Image as SkImage, Line, Path, Picture, RadialGradient, RoundedRect, Skia, SweepGradient, Text as SkText, TwoPointConicalGradient, createPicture, matchFont, rect, rrect, useImage, usePathValue, vec, type SkPicture, type Transforms3d } from '@shopify/react-native-skia';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Easing, cancelAnimation, useAnimatedReaction, useDerivedValue, useSharedValue, withDecay, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from 'expo-haptics';
import { theme } from './theme';
import { useLiveClock } from './clock';

export type GNode = {
  k: string; chain: string; address: string; symbol: string; lit: boolean;
  liq?: number; up?: number | null; left?: number | null; state?: string; word?: string; img?: string | null;
  top10?: number | null; support?: boolean;
  /** the last hour's change, %: where the map places a pick across */
  mom?: number | null;
  /** the pick's plan on its lane, its lane, score and name (the tap card, ★ Watch) */
  plan?: import('../data/board').Plan | null; lane?: string; score?: number | null; name?: string | null;
};
type Placed = GNode & { x: number; y: number; r: number; box?: [number, number, number] };

const clamp = (v: number, a: number, b: number) => { 'worklet'; return Math.max(a, Math.min(b, v)); };
const LIT_OVER = 1.6, KMAX = 7, KMAX_FULL = 14, FAINT_MAX = 320, FAINT_MAX_FULL = 900;
const FAINT_MIN_R = 1.8;
const LIT_MIN_S = 0.85;         // a pick keeps a size a thumb can find on a phone         // a let-go token stays a visible dot on a phone's scale
const DOUBLE_MS = 300, DOUBLE_SLOP = 28;   // two taps this close in time and place are a double tap
const NAMES_MAX = 220;           // names drawn in the full-screen field, the deepest pools first
const MOM_SCALE = 12;            // a 12 % hour sits about 7/8 of the way across
const GLIDE_MS = 900;            // a pick that moves glides there
const FAINT_GROUPS = 8;          // the let-go field drifts in this many phases, each one path built once
/** where a pick sits across, 0 (falling) to 1 (rising), 0.5 flat; null: its hour is unknown */
const across = (n: GNode) => (n.mom == null || !isFinite(+n.mom) ? null : 0.5 + 0.5 * Math.tanh(+n.mom / MOM_SCALE));
/** the upside's height in the field (DiDo's targetY): shared by the picks and the guides */
const upY = (up: number, lo: number, hi: number) => lo + (1 - clamp((up - 15) / 120, 0, 1)) * (hi - lo) * 0.8;
const litR = (n: GNode) => 1.35 * (6 + 4.5 * clamp(Math.log10(n.liq || 20000) - 4, 0, 6));
const faintR = (n: GNode) => 2.5 + 2.2 * clamp(Math.log10(n.liq || 20000) - 4, 0, 6);
function rng(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => { h = (h + 0x6D2B79F5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/* the pick's capsule (DiDo's `capsule`): the symbol in 600, the plan's upside beside it */
type Fonts = { cap: ReturnType<typeof matchFont>; up: ReturnType<typeof matchFont>; word: ReturnType<typeof matchFont> } | null;
let capCache: Fonts | undefined;
const capFonts = (): Fonts => {
  if (capCache === undefined) {
    try {
      capCache = {
        cap: matchFont({ fontFamily: 'monospace', fontSize: 10.5, fontWeight: '600' }),
        up: matchFont({ fontFamily: 'monospace', fontSize: 10, fontWeight: '500' }),
        word: matchFont({ fontFamily: 'monospace', fontSize: 9.5 }),
      };
    } catch { capCache = null; }
  }
  return capCache;
};
const capText = (n: GNode) => ({ t1: `$${n.symbol}`, t2: n.up != null ? `+${Math.round(n.up)}%` : '' });
function capSize(n: GNode, f: Fonts) {
  const { t1, t2 } = capText(n);
  const w1 = f ? f.cap.measureText(t1).width : t1.length * 6.6, w2 = t2 ? (f ? f.up.measureText(t2).width : t2.length * 6.2) : 0;
  return { w: w1 + (t2 ? w2 + 6 : 0) + 22, h: 20.5, w1 };
}
let nameCache: ReturnType<typeof matchFont> | null | undefined;
const nameFont = () => {   // 3 px in the field: about 11 px on screen at 3.7x, where the names have faded in
  if (nameCache === undefined) { try { nameCache = matchFont({ fontFamily: 'monospace', fontSize: 3 }); } catch { nameCache = null; } }
  return nameCache;
};

/* Where each bubble sits: x seeded by its key (a token keeps its place
   between reads), y by targetY, then a few passes pushing overlaps apart
   on a grid (O(n) a pass). */
function layout(nodes: GNode[], W: number, H: number, pad: { top: number; bottom: number; faint: number }, fonts: Fonts): Placed[] {
  const s = clamp(Math.min(W, H) / 640, 0.62, 1.2);
  const faint = nodes.filter(n => !n.lit).sort((a, b) => (b.liq || 0) - (a.liq || 0)).slice(0, pad.faint);
  const lit = nodes.filter(n => n.lit);
  const fMax = faint.reduce((m, n) => Math.max(m, faintR(n)), 0);
  const top = pad.top, bottom = H - pad.bottom; // the pills sit at the foot
  const out: Placed[] = [];
  for (const n of lit.concat(faint)) {
    const r = n.lit ? Math.max(s, LIT_MIN_S) * Math.max(litR(n), fMax * LIT_OVER) : Math.max(FAINT_MIN_R, s * faintR(n));
    const rnd = rng(n.k), rx = rnd();
    /* a pick across by its hour (unknown: near the middle, seeded), a let-go token anywhere */
    const f = n.lit ? across(n) : null;
    const x = 16 + r + (n.lit ? (f != null ? f : 0.5 + (rx - 0.5) * 0.16) : rx) * (W - 32 - 2 * r);
    let y: number;
    if (n.lit) {
      const lo = top + r + 14 * s, hi = Math.max(lo, bottom - r - 34 * s);
      y = upY(n.up || 0, lo, hi);
    } else y = top + (0.08 + rnd() * 0.86) * (bottom - top);
    /* a pick's whole footprint (DiDo's litBox): half its width (the ring or the
       capsule), how far it reaches up (the ring) and down (the capsule) */
    const box: [number, number, number] | undefined = n.lit
      ? [Math.max(r + 9 * s, capSize(n, fonts).w / 2 + 4), r + 14 * s, r + 24 * s + 18] : undefined;
    out.push(Object.assign({}, n, { x, y, r, box }));
  }
  const picks = out.filter(p => p.lit);
  const cell = 40;
  for (let pass = 0; pass < 40; pass++) {
    const grid = new Map<string, Placed[]>();
    for (const p of out) { const key = `${Math.floor(p.x / cell)}:${Math.floor(p.y / cell)}`; const a = grid.get(key); if (a) a.push(p); else grid.set(key, [p]); }
    for (const p of out) {
      const cx = Math.floor(p.x / cell), cy = Math.floor(p.y / cell);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        for (const q of grid.get(`${cx + dx}:${cy + dy}`) || []) {
          if (q === p) continue;
          const min = p.r + q.r + (p.lit || q.lit ? 10 : 2);
          let vx = q.x - p.x, vy = q.y - p.y, d = Math.hypot(vx, vy);
          if (d >= min) continue;
          if (d < 0.01) { vx = 1; vy = 0; d = 1; }
          const push = (min - d) / 2, ux = vx / d, uy = vy / d;
          // a pick moves less than the field around it
          const wp = p.lit && !q.lit ? 0.15 : q.lit && !p.lit ? 1.85 : 1, wq = 2 - wp;
          p.x -= ux * push * wp; p.y -= uy * push * wp; q.x += ux * push * wq; q.y += uy * push * wq;
        }
      }
    }
    /* two picks keep their whole shapes apart, rings and capsules as boxes,
       pushed along the axis that needs less (DiDo 0.80.0): a name never sits
       on the next pick */
    for (let i = 0; i < picks.length; i++) for (let j = i + 1; j < picks.length; j++) {
      const a = picks[i], b = picks[j], A = a.box!, B = b.box!;
      const dx = b.x - a.x, dy = b.y - a.y;
      const ox = A[0] + B[0] + 6 - Math.abs(dx), oy = dy >= 0 ? A[2] + B[1] + 4 - dy : B[2] + A[1] + 4 + dy;
      if (ox <= 0 || oy <= 0) continue;
      if (ox < oy) { const g = (dx >= 0 ? 1 : -1) * ox * 0.5; a.x -= g; b.x += g; }
      else { const g = (dy >= 0 ? 1 : -1) * oy * 0.5; a.y -= g; b.y += g; }
    }
    for (const p of out) {
      if (p.box) { p.x = clamp(p.x, p.box[0] + 4, W - p.box[0] - 4); p.y = clamp(p.y, top + p.box[1], Math.max(top + p.box[1], bottom - p.box[2])); }
      else { p.x = clamp(p.x, p.r + 4, W - p.r - 4); p.y = clamp(p.y, top + p.r, bottom - p.r); }
    }
  }
  return out;
}

export function Garden({ nodes, width, height, mode, onPeek, onOpen, fit, full = false, padTop = 18, padBottom = 70 }: {
  nodes: GNode[]; width: number; height: number; mode: 'all' | 'board';
  onPeek: (n: GNode | null, at?: { x: number; y: number }) => void; onOpen: (n: GNode) => void; fit: number;
  /** the full-screen field: drag at any zoom with momentum, deeper zoom, every let-go token, names as you come close */
  full?: boolean; padTop?: number; padBottom?: number;
}) {
  const kmax = full ? KMAX_FULL : KMAX;
  const fonts = capFonts();
  const sc = clamp(Math.min(width, height) / 640, 0.62, 1.2);
  // the field holds its drift while a finger moves it or it glides on (bits: 1 drag, 2 pinch, 4 glide)
  const hold = useSharedValue(0);
  const clock = useLiveClock(true, undefined, hold);
  const shown = useMemo(() => (mode === 'board' ? nodes.filter(n => n.lit) : nodes), [nodes, mode]);
  /* the layout moves only when the set of bubbles does, never when a price
     refresh changes a card's words: a refresh redraws in place */
  // the hour counts in tenths of the way across: a pick moves (and glides) when its hour does, not on every tick
  const shape = useMemo(() => shown.map(n => { const f = n.lit ? across(n) : null; return `${n.k}:${n.lit ? 1 : 0}:${n.liq || 0}:${n.up ?? ''}:${f == null ? '' : Math.round(f * 10)}`; }).join('|'), [shown]);
  const geo = useMemo(() => (width > 0 && height > 0 ? layout(shown, width, height, { top: padTop, bottom: padBottom, faint: full ? FAINT_MAX_FULL : FAINT_MAX }, fonts) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shape, width, height, padTop, padBottom, full]);
  const placed = useMemo(() => {
    const by = new Map(shown.map(n => [n.k, n]));
    return geo.map(p => Object.assign({}, p, by.get(p.k) || {}));
  }, [geo, shown]);
  const lit = placed.filter(p => p.lit);
  const faint = useMemo(() => geo.filter(p => !p.lit), [geo]);
  /* the names of the let-go field, drawn small in the field's own space: they
     come into reading size as you fly in (full screen only) */
  const nf = full ? nameFont() : null;
  const names = useMemo(() => {
    if (!nf) return [];
    return geo.filter(p => !p.lit).slice(0, NAMES_MAX).map(p => {
      const t = `$${p.symbol}`;
      return { k: p.k, t, x: p.x - nf.measureText(t).width / 2, y: p.y + p.r + 3.6 };
    });
  }, [geo, nf]);

  /* the camera */
  const k = useSharedValue(1), cx = useSharedValue(width / 2), cy = useSharedValue(height / 2);
  const sk = useSharedValue(1), sx = useSharedValue(0), sy = useSharedValue(0);
  // a second finger took part in this drag (no glide after it); the fingers the last move saw
  const multi = useSharedValue(false), fingers = useSharedValue(0);
  // the pinch: on, the two fingers it is anchored to (and how many were down), their spread then
  const pinching = useSharedValue(false), pair = useSharedValue(''), d0 = useSharedValue(1);
  const rise = useSharedValue(0);
  // the bubbles rise once, when the first read lands; a refresh moves them in place (DiDo: `risen`)
  const risen = useRef(false);
  useEffect(() => { if (!risen.current && geo.length) { risen.current = true; rise.value = withTiming(1, { duration: 900 }); } else if (risen.current) rise.value = 1; }, [geo]);
  // inline, a drag moves the field only once it is zoomed in (at rest the page scrolls under the finger); full screen, always
  const [zoomed, setZoomed] = useState(false);
  const home = () => {
    cancelAnimation(cx); cancelAnimation(cy);
    k.value = withTiming(1, { duration: 320 }); cx.value = withTiming(width / 2, { duration: 320 }); cy.value = withTiming(height / 2, { duration: 320 });
  };
  useEffect(() => { home(); setZoomed(false); }, [width, height, fit]);
  const transform = useDerivedValue(() => [
    { translateX: width / 2 }, { translateY: height / 2 }, { scale: k.value }, { translateX: -cx.value }, { translateY: -cy.value },
  ]);
  const opacity = useDerivedValue(() => rise.value);
  /* 0.21.5: what every pick reads from the zoom is worked out once for the
     field, not once a pick: the drift's calm close up (it changes only when
     the zoom crosses 1.5), the capsule's reading size, the word's fade, the
     rise. A pinch's frame then moves the camera and these few, never a
     value per pick. */
  const damp = useSharedValue(1);
  useAnimatedReaction(() => (k.value > 1.5 ? 0.35 : 1), (c, was) => { if (c !== was) damp.value = c; });
  const capK = useDerivedValue<Transforms3d>(() => [{ translateY: (24 * sc) / k.value }, { scale: 1 / k.value }]);
  const wordOn = useDerivedValue(() => clamp((k.value - 1.5) / 0.6, 0, 1) * 0.55);
  const shownAll = useDerivedValue(() => Math.min(1, rise.value * 1.6));

  /* the let-go field drifts, slow and small (DiDo's drift), and holds nearly
     still while you look closely; a thin light-catch on the bigger ones reads
     as glass too. 0.21.4 built it once in FAINT_GROUPS paths, each drifting
     on its own phase. 0.21.5: each group is a picture of plain circles and
     arcs, which the GPU draws in a batch at any zoom (a path of a hundred
     circles was cut into triangles again on every frame of a pinch), and
     the eight drifts are one picture a beat, one value to hand over instead
     of eight. */
  const faintPics = useMemo(() => {
    const groups: Placed[][] = Array.from({ length: FAINT_GROUPS }, () => []);
    faint.forEach((p, i) => groups[i % FAINT_GROUPS]!.push(p));
    const ink = Skia.Color(theme.ink);
    const paint = (a: number, stroke?: number, white?: boolean) => {
      const q = Skia.Paint(); q.setAntiAlias(true); q.setColor(white ? Skia.Color('#ffffff') : ink); q.setAlphaf(a);
      if (stroke) { q.setStyle(PaintStyle.Stroke); q.setStrokeWidth(stroke); }
      return q;
    };
    const body = paint(full ? 0.09 : 0.075), edge = paint(0.22, 0.75), light = paint(0.26, 0.9, true);
    const bounds = rect(-40, -40, width + 80, height + 80);
    return groups.map(g => createPicture((cv) => {
      for (const p of g) cv.drawCircle(p.x, p.y, p.r, body);
      for (const p of g) cv.drawCircle(p.x, p.y, p.r, edge);
      for (const p of g) if (p.r > 3.2) { const r = p.r - 0.5; cv.drawArc(rect(p.x - r, p.y - r, 2 * r, 2 * r), 194.4, 97.2, false, light); }
    }, bounds));
  }, [faint, full, width, height]);
  const faintPic = useDerivedValue(() => faintFrame(faintPics, clock.value, damp.value, rise.value, width, height), [faintPics, width, height]);
  const namesOpacity = useDerivedValue(() => clamp((k.value - 2.4) / 1.6, 0, 1) * 0.6);

  /* the map's guides, in the field (they zoom with it): +25 / +50 / +100 %
     at the height a pick of the usual size with that upside sits, and the
     flat hour down the middle */
  const guide = useMemo(() => {
    const ls = geo.filter(p => p.lit);
    if (!ls.length) return null;
    const rr = ls.reduce((a, p) => a + p.r, 0) / ls.length;
    const lo = padTop + rr + 14 * sc, hi = Math.max(lo, height - padBottom - rr - 34 * sc);
    return { rows: [100, 50, 25].map(u => ({ u, y: Math.round(upY(u, lo, hi)) + 0.5 })), top: padTop + 6, bottom: height - padBottom };
  }, [geo, padTop, padBottom, height, sc]);

  const [sel, setSel] = useState<string | null>(null);
  const selRef = useRef<string | null>(null);
  const hit = (px: number, py: number): Placed | null => {
    const kk = k.value, X = (px - width / 2) / kk + cx.value, Y = (py - height / 2) / kk + cy.value;
    let best: Placed | null = null, bd = 1e9;
    for (const p of placed) {
      const d = Math.hypot(p.x - X, p.y - Y);
      const reach = (p.lit ? p.r + 22 : Math.max(p.r, 5) + 10) / Math.sqrt(kk);
      if (d <= Math.max(reach, p.r) && (d < bd || (p.lit && best && !best.lit))) { best = p; bd = d; }
    }
    return best;
  };
  const screenOf = (p: Placed) => ({ x: (p.x - cx.value) * k.value + width / 2, y: (p.y - cy.value) * k.value + height / 2 });
  /* The card shows on the first tap, at once: a second tap on the same
     place within DOUBLE_MS is the double tap (open the bubble, or fly in on
     open water). A double-tap recogniser made every single tap wait for it
     to fail first. */
  const last = useRef({ t: 0, x: 0, y: 0 });
  const tapAt = (px: number, py: number) => {
    const now = Date.now(), L = last.current;
    const twice = now - L.t < DOUBLE_MS && Math.hypot(px - L.x, py - L.y) < DOUBLE_SLOP;
    last.current = { t: twice ? 0 : now, x: px, y: py };
    if (twice) { dblAt(px, py); return; }
    const best = hit(px, py);
    if (!best) { selRef.current = null; setSel(null); onPeek(null); return; }
    Haptics.selectionAsync().catch(() => {});
    selRef.current = best.k; setSel(best.k);
    onPeek(best, screenOf(best));
  };
  /* a double tap on a bubble opens its scan; on open water it flies in there (or back out) */
  const dblAt = (px: number, py: number) => {
    const best = hit(px, py);
    if (best) { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); onPeek(null); onOpen(best); return; }
    const nk = k.value > kmax / 2.5 ? 1 : Math.min(kmax, k.value * 2.4);
    const X = (px - width / 2) / k.value + cx.value, Y = (py - height / 2) / k.value + cy.value;
    const hw = width / 2 / nk, hh = height / 2 / nk;
    cancelAnimation(cx); cancelAnimation(cy);
    k.value = withTiming(nk, { duration: 300 });
    cx.value = withTiming(nk === 1 ? width / 2 : clamp(X, hw, width - hw), { duration: 300 });
    cy.value = withTiming(nk === 1 ? height / 2 : clamp(Y, hh, height - hh), { duration: 300 });
    setZoomed(nk > 1); onPeek(null); selRef.current = null; setSel(null);
  };
  const drop = () => { if (selRef.current) { selRef.current = null; setSel(null); onPeek(null); } };

  const clampCam = () => {
    'worklet';
    const hw = width / 2 / k.value, hh = height / 2 / k.value;
    cx.value = clamp(cx.value, hw, width - hw); cy.value = clamp(cy.value, hh, height - hh);
  };
  /* A pinch holds the point between the fingers where it was when they
     landed, 1:1, the holder map's way. 0.21.2 stopped the zoom's way home
     from running under a pinch, the glide after it, and the jump of the
     finger left down. 0.21.3: the pinch reads the fingers itself. Gesture
     Handler's Android pinch runs on until the last finger lifts, and from the
     first lift its focal point is the finger still down: the field followed
     it and jumped sideways by half the fingers' spread as the pinch ended
     (owner's test on the phone, 2026-12-16). Now the field moves only while
     two fingers are down, from their own positions, and starts again from
     where it is whenever a finger lands or lifts. */
  const anchorAt = (mx: number, my: number, d: number) => {
    'worklet';
    sk.value = k.value; d0.value = d;
    sx.value = (mx - width / 2) / k.value + cx.value; sy.value = (my - height / 2) / k.value + cy.value;
  };
  const pinch = Gesture.Pinch()
    .onBegin(() => { 'worklet'; hold.value |= 2; })
    .onStart(() => {
      'worklet';
      cancelAnimation(k); cancelAnimation(cx); cancelAnimation(cy);
      multi.value = true; pinching.value = true; pair.value = '';
      scheduleOnRN(drop);
    })
    .onTouchesMove((e) => {
      'worklet';
      // a move lists only the fingers still down; a lift arrives on its own, and moves nothing
      const t = e.allTouches;
      if (!pinching.value || t.length < 2) { pair.value = ''; return; }
      const a = t[0]!, b = t[1]!;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const key = `${a.id}:${b.id}:${t.length}`;
      if (key !== pair.value) { pair.value = key; anchorAt(mx, my, d); return; }
      const want = sk.value * d / d0.value, nk = Math.max(1, Math.min(kmax, want));
      k.value = nk;
      const wx = sx.value - (mx - width / 2) / nk, wy = sy.value - (my - height / 2) / nk;
      cx.value = wx; cy.value = wy;
      clampCam();
      // at a limit or an edge the pinch starts again from here, so turning back answers at once
      if (nk !== want || cx.value !== wx || cy.value !== wy) anchorAt(mx, my, d);
    })
    .onTouchesUp(() => { 'worklet'; pair.value = ''; })
    .onTouchesDown(() => { 'worklet'; pair.value = ''; })
    .onFinalize(() => { 'worklet'; hold.value &= ~2; pinching.value = false; pair.value = ''; scheduleOnRN(setZoomed, k.value > 1.01); });
  const pan = Gesture.Pan().minDistance(full ? 2 : 6).enabled(full || zoomed)
    .onBegin(() => { 'worklet'; hold.value |= 1; multi.value = false; fingers.value = 0; })
    .onFinalize(() => { 'worklet'; hold.value &= ~1; })
    .onStart((e) => { 'worklet'; cancelAnimation(k); cancelAnimation(cx); cancelAnimation(cy); fingers.value = e.numberOfPointers; scheduleOnRN(drop); })
    .onChange((e) => {
      'worklet';
      const n = e.numberOfPointers;
      if (n > 1) multi.value = true;
      // a finger landing or lifting moves the fingers' middle, not the field: that move is skipped
      const changed = n !== fingers.value;
      fingers.value = n;
      if (n > 1 || changed) return;
      cx.value -= e.changeX / k.value; cy.value -= e.changeY / k.value; clampCam();
    })
    .onEnd((e) => {
      'worklet';
      if ((k.value <= 1.001 && !full) || multi.value) return;
      // the field glides on after the finger lifts, and stops at its edge
      const hw = width / 2 / k.value, hh = height / 2 / k.value;
      hold.value |= 4;
      cx.value = withDecay({ velocity: -e.velocityX / k.value, deceleration: 0.994, clamp: [hw, Math.max(hw, width - hw)] }, () => { 'worklet'; hold.value &= ~4; });
      cy.value = withDecay({ velocity: -e.velocityY / k.value, deceleration: 0.994, clamp: [hh, Math.max(hh, height - hh)] });
    });
  const tap = Gesture.Tap().maxDuration(260).maxDistance(12).onEnd((e, ok) => { 'worklet'; if (ok) scheduleOnRN(tapAt, e.x, e.y); });
  const gesture = Gesture.Simultaneous(pinch, pan, tap);

  return (
    <GestureDetector gesture={gesture}>
      <View style={{ width, height }} collapsable={false}>
        <Canvas style={StyleSheet.absoluteFill}>
          <Group transform={transform}>
            {guide && fonts && (
              <Group opacity={opacity}>
                {guide.rows.map(g => (
                  <Line key={g.u} p1={vec(8, g.y)} p2={vec(width - 8, g.y)} color={theme.ink} opacity={0.07} strokeWidth={1}>
                    <DashPathEffect intervals={[2, 4]} />
                  </Line>
                ))}
                <Line p1={vec(width / 2, guide.top)} p2={vec(width / 2, guide.bottom)} color={theme.ink} opacity={0.06} strokeWidth={1}>
                  <DashPathEffect intervals={[2, 4]} />
                </Line>
                {guide.rows.map(g => <GuideLabel key={g.u} x={10} y={g.y - 4} text={`+${g.u}%`} k={k} font={fonts.word} />)}
              </Group>
            )}
            <Group opacity={opacity}>
              <Picture picture={faintPic} />
              {nf && names.length > 0 && (
                <Group opacity={namesOpacity}>
                  {names.map(m => <SkText key={m.k} x={m.x} y={m.y} text={m.t} font={nf} color={theme.ink} />)}
                </Group>
              )}
              {(() => {
                // the selected let-go token: ringed, so the card points at something
                const p = sel ? faint.find(x => x.k === sel) : null;
                return p ? <Circle cx={p.x} cy={p.y} r={p.r + 3} color={theme.ink} style="stroke" strokeWidth={0.8} opacity={0.9} /> : null;
              })()}
            </Group>
            {lit.slice().sort((a, b) => (a.k === sel ? 1 : 0) - (b.k === sel ? 1 : 0)).map((p) => (
              <Pick key={p.k} p={p} i={lit.indexOf(p)} s={sc} clock={clock} damp={damp} capK={capK} wordOn={wordOn} shown={shownAll} rise={rise} hot={sel === p.k} fonts={fonts} />
            ))}
          </Group>
          {guide && fonts && <Axes width={width} top={padTop} bottom={height - padBottom} font={fonts.word} />}
        </Canvas>
      </View>
    </GestureDetector>
  );
}

/* One beat of the let-go field: each group's picture on its own drift
   (DiDo's drift: a few points, nearly still close up), faded in as the
   field rises. */
function faintFrame(pics: SkPicture[], ms: number, c: number, a: number, w: number, h: number) {
  'worklet';
  const t = ms / 1000;
  return createPicture((cv) => {
    if (a <= 0.001) return;
    const fading = a < 0.999;
    if (fading) { const lp = Skia.Paint(); lp.setAlphaf(a); cv.saveLayer(lp); }
    for (let j = 0; j < pics.length; j++) {
      cv.save();
      cv.translate(Math.sin(t * 0.23 + j * 1.7) * 2.6 * c, Math.cos(t * 0.19 + j * 2.3) * 2.1 * c);
      cv.drawPicture(pics[j]!);
      cv.restore();
    }
    if (fading) cv.restore();
  }, rect(-40, -40, w + 80, h + 80));
}

/* A guide's figure: in the field beside its line, kept at reading size at any zoom. */
function GuideLabel({ x, y, text, k, font }: { x: number; y: number; text: string; k: SharedValue<number>; font: NonNullable<Fonts>['word'] }) {
  const at = useDerivedValue(() => [{ translateX: x }, { translateY: y }, { scale: 1 / k.value }]);
  return <Group transform={at}><SkText x={0} y={0} text={text} font={font} color={theme.ink} opacity={0.34} /></Group>;
}

/* The map's two axes, in words on the glass (fixed to the window, not the
   field): up is room to the sell level, across is the last hour. The arrows
   are drawn, so no font has to carry them. */
const AXIS_A = 0.42;
function Axes({ width, top, bottom, font }: { width: number; top: number; bottom: number; font: NonNullable<Fonts>['word'] }) {
  const up = 'MORE ROOM TO THE SELL LEVEL', fall = 'FALLING 1H', rise = 'RISING 1H';
  const wr = font.measureText(rise).width;
  const yTop = top + 2, yBot = bottom + 14;
  const arrows = useMemo(() => {
    const b = Skia.PathBuilder.Make();
    const ux = 17, uy = yTop - 3.5;                       // up, before the top words
    b.moveTo(ux, uy + 4).lineTo(ux, uy - 4).moveTo(ux - 3, uy - 1).lineTo(ux, uy - 4).lineTo(ux + 3, uy - 1);
    const ly = yBot - 3.5;                                // left, before FALLING
    b.moveTo(22, ly).lineTo(14, ly).moveTo(17, ly - 3).lineTo(14, ly).lineTo(17, ly + 3);
    const rx = width - 14;                                // right, after RISING
    b.moveTo(rx - 8, ly).lineTo(rx, ly).moveTo(rx - 3, ly - 3).lineTo(rx, ly).lineTo(rx - 3, ly + 3);
    return b.build();
  }, [width, yTop, yBot]);
  return (
    <Group opacity={AXIS_A}>
      <Path path={arrows} style="stroke" strokeWidth={1.1} strokeCap="round" strokeJoin="round" color={theme.ink} />
      <SkText x={26} y={yTop} text={up} font={font} color={theme.ink} />
      <SkText x={28} y={yBot} text={fall} font={font} color={theme.ink} />
      <SkText x={width - 28 - wr} y={yBot} text={rise} font={font} color={theme.ink} />
    </Group>
  );
}

/** a token logo at the size a bubble needs: DexScreener's CDN serves it smaller on request */
const logoUri = (u?: string | null) => (u ? u.replace(/([?&])width=\d+&height=\d+/, '$1width=128&height=128') : null);

/* ── a pick, drawn as glass (DiDo 0.80.0) ──
   Ink, white light and black shadow by opacity only: the brand's monochrome,
   no hue. Light falls from the top left: a contact shadow under the sphere, a
   halo, a body lit toward that side, the grain of its holders inside (lumpier
   the more the top ten hold), a fresnel rim, a specular highlight. Round it the
   ring of light: the room left to the sell level, solid in the buy zone,
   dotted waiting for a dip, dashed at support, drawing itself in to a glowing
   head. Under it the capsule with its name and the plan's upside, kept at
   reading size at any zoom. It drifts with the field and breathes. */
const I_ = (a: number) => `rgba(237,237,236,${a})`, W_ = (a: number) => `rgba(255,255,255,${a})`, K_ = (a: number) => `rgba(0,0,0,${a})`;
function grainPath(n: Placed) {
  const r = rng(n.k), c = clamp((n.top10 == null ? 25 : n.top10) / 100, 0.08, 0.9), TAU = Math.PI * 2;
  const lumps = c > 0.5 ? 1 : c > 0.3 ? 2 : 3;
  const cs = Array.from({ length: lumps }, () => { const a = r() * TAU, d = 0.25 + r() * 0.3; return [Math.cos(a) * d, Math.sin(a) * d, 0.1 + c * 0.2]; });
  const b = Skia.PathBuilder.Make();
  for (let i = 0; i < 26; i++) {
    let px: number, py: number, pz: number;
    if (r() < c * 1.05) { const L = cs[Math.floor(r() * lumps)]; px = L[0] + (r() - 0.5) * L[2] * 2; py = L[1] + (r() - 0.5) * L[2] * 2; pz = 0.6 + r() * 1.6; }
    else { const a = r() * TAU, d = Math.sqrt(r()) * 0.82; px = Math.cos(a) * d; py = Math.sin(a) * d; pz = 0.4 + r() * 0.7; }
    const d2 = px * px + py * py;
    if (d2 > 0.9) continue;
    const depth = 1 - Math.sqrt(d2) * 0.5;
    b.addCircle(n.x + px * n.r * 0.92, n.y + py * n.r * 0.92, Math.max(0.6, pz * n.r / 34) * (0.6 + 0.5 * depth));
  }
  return b.build();
}

type PickProps = {
  p: Placed; i: number; s: number; clock: SharedValue<number>; rise: SharedValue<number>; hot: boolean; fonts: Fonts;
  /** the field's own: the drift's calm, the capsule's size and the word's fade at this zoom, the rise's fade */
  damp: SharedValue<number>; capK: SharedValue<Transforms3d>; wordOn: SharedValue<number>; shown: SharedValue<number>;
};
/* a pick redraws only when something it shows changes: the board's minute
   refresh hands every pick a fresh object, most of them alike */
const PICK_FIELDS = ['k', 'x', 'y', 'r', 'top10', 'img', 'left', 'state', 'support', 'word', 'symbol', 'up'] as const;
const samePick = (a: PickProps, b: PickProps) =>
  a.i === b.i && a.s === b.s && a.hot === b.hot && a.fonts === b.fonts && a.clock === b.clock && a.damp === b.damp && a.capK === b.capK && a.wordOn === b.wordOn && a.shown === b.shown && a.rise === b.rise
  && PICK_FIELDS.every(f => a.p[f] === b.p[f]);
const Pick = React.memo(PickView, samePick);
function PickView({ p, i, s, clock, damp, capK, wordOn, shown, rise, hot, fonts }: PickProps) {
  /* drawn round its own centre, placed by `ax`/`ay`: a pick whose hour
     moves it glides to its new place instead of jumping */
  const X = 0, Y = 0, r = p.r, ra = r + 8 * s;
  const ax = useSharedValue(p.x), ay = useSharedValue(p.y);
  useEffect(() => {
    ax.value = withTiming(p.x, { duration: GLIDE_MS, easing: Easing.inOut(Easing.cubic) });
    ay.value = withTiming(p.y, { duration: GLIDE_MS, easing: Easing.inOut(Easing.cubic) });
  }, [p.x, p.y]);
  const grain = useMemo(() => grainPath(Object.assign({}, p, { x: 0, y: 0 })), [p.k, r, p.top10]);
  const rim = useMemo(() => { const q = r - 1.6; return Skia.PathBuilder.Make().addArc({ x: X - q, y: Y - q, width: 2 * q, height: 2 * q }, 27, 126).build(); }, [r]);
  /* the token's logo inside the glass, under its light; a logo that does not load leaves the plain glass and its grain */
  const logo = useImage(logoUri(p.img), () => {});
  const lr = r * 0.9;
  const logoClip = useMemo(() => rrect(rect(-lr, -lr, 2 * lr, 2 * lr), lr, lr), [lr]);
  /* the drift and the breath, on the UI thread; a fresh field rises from under its place */
  const drift = useDerivedValue(() => {
    const t = clock.value / 1000, c = damp.value;
    return [{ translateX: ax.value + Math.sin(t * 0.21 + i * 1.7) * 3.2 * c }, { translateY: ay.value + Math.cos(t * 0.17 + i * 2.3) * 2.6 * c + (1 - rise.value) * 34 }];
  });
  const breath = useDerivedValue(() => [{ scale: 1 + 0.025 * Math.sin(clock.value / 1000 * 0.9 + i * 1.3) }]);
  /* the ring of light eases to the room left: it draws itself in when the
     field arrives and slides when a new price moves it */
  const want = clamp(p.left == null ? 0 : p.left, 0, 1);
  const lf = useSharedValue(0);
  useEffect(() => { lf.value = withTiming(want, { duration: 1400, easing: Easing.out(Easing.cubic) }); }, [want]);
  const arc = usePathValue((b) => {
    'worklet';
    const f = lf.value;
    if (f > 0.004) b.addArc({ x: X - ra, y: Y - ra, width: 2 * ra, height: 2 * ra }, -90, 360 * f);
  });
  const head = useDerivedValue(() => { const a1 = -Math.PI / 2 + lf.value * Math.PI * 2; return vec(X + Math.cos(a1) * ra, Y + Math.sin(a1) * ra); });
  const headOn = useDerivedValue(() => (lf.value > 0.004 ? 1 : 0));

  const lit = hot ? 1 : 0.92, under = p.state === 'under';
  /* the ring's dashes are cut once, not by a path effect on every frame */
  const dash = p.support ? 'support' : p.state !== 'go' ? 'wait' : '';
  const ring = useMemo(() => {
    const c = Skia.PathBuilder.Make().addCircle(X, Y, ra).build();
    const d = dash === 'support' ? [6, 4] : dash === 'wait' ? [1.5, 3] : null;
    return (d && Skia.Path.Dash(c, d[0]!, d[1]!, 0)) || c;
  }, [ra, dash]);
  const steps = [0, 0.25, 0.5, 0.75, 1];
  const { t1, t2 } = capText(p), cs = capSize(p, fonts);
  return (
    <Group transform={drift} opacity={shown}>
      <Group origin={vec(X, Y)} transform={breath}>
        {/* the contact shadow and the halo */}
        <Group transform={[{ translateX: X }, { translateY: Y + r * 0.92 }, { scaleY: 0.3 }]}>
          <Circle cx={0} cy={0} r={r * 1.05}><RadialGradient c={vec(0, 0)} r={r * 1.05} colors={[K_(0.55), K_(0)]} /></Circle>
        </Group>
        <Circle cx={X} cy={Y} r={r * 2.2}><RadialGradient c={vec(X, Y)} r={r * 2.2} colors={[I_(hot ? 0.11 : 0.075), I_(hot ? 0.11 : 0.075), I_(0)]} positions={[0, 0.36, 1]} /></Circle>
        {/* the body: a dark floor, then the light falling from the top left */}
        <Circle cx={X} cy={Y} r={r} color={K_(0.42)} />
        {logo && (
          <Group clip={logoClip} opacity={hot ? 1 : 0.9}>
            <SkImage image={logo} x={-lr} y={-lr} width={2 * lr} height={2 * lr} fit="cover" />
          </Group>
        )}
        <Circle cx={X} cy={Y} r={r}>
          <TwoPointConicalGradient start={vec(X - r * 0.32, Y - r * 0.42)} startR={r * 0.04} end={vec(X, Y)} endR={r * 1.02}
            colors={[I_(0.22), I_(0.075), I_(0.03), I_(0.13)]} positions={[0, 0.45, 0.84, 1]} />
        </Circle>
        {!logo && <Path path={grain} color={theme.ink} opacity={0.55} />}
        {/* the rim, the specular light, the outline */}
        <Path path={rim} color={W_(0.16)} style="stroke" strokeWidth={1.4} />
        <Circle cx={X} cy={Y} r={r - 1} color={W_(0.07)} style="stroke" strokeWidth={0.75} />
        <Group transform={[{ translateX: X - r * 0.36 }, { translateY: Y - r * 0.5 }, { rotate: -0.6 }, { scaleY: 0.52 }]}>
          <Circle cx={0} cy={0} r={r * 0.36}><RadialGradient c={vec(0, 0)} r={r * 0.36} colors={[W_(0.55), W_(0)]} /></Circle>
        </Group>
        <Circle cx={X - r * 0.5} cy={Y - r * 0.3} r={Math.max(1, r * 0.045)} color={W_(0.75)} />
        <Circle cx={X} cy={Y} r={r} color={I_(hot ? 0.95 : 0.5)} style="stroke" strokeWidth={hot ? 1.4 : 0.9} />
      </Group>
      {hot && <Circle cx={X} cy={Y} r={r + 18 * s} color={I_(0.55)} style="stroke" strokeWidth={0.9} />}
      {/* the ring of light (under its zone the plan needs a reread: no ring) */}
      {!under && (
        <>
          <Path path={ring} color={I_(hot ? 0.4 : 0.22)} style="stroke" strokeWidth={1} />
          <Path path={arc} style="stroke" strokeWidth={1.9} strokeCap="round">
            <SweepGradient c={vec(X, Y)} origin={vec(X, Y)} transform={[{ rotate: -Math.PI / 2 }]}
              colors={steps.map(u => I_(lit * (0.18 + 0.82 * Math.pow(u, 1.4))))} positions={steps.map(u => u * Math.max(want, 0.01))} />
          </Path>
          <Group opacity={headOn}>
            <Circle c={head} r={9}><RadialGradient c={head} r={9} colors={[W_(hot ? 0.55 : 0.4), W_(0)]} /></Circle>
            <Circle c={head} r={2.5} color={theme.ink} />
          </Group>
        </>
      )}
      {/* the capsule: the name and the plan's upside */}
      {fonts && (
        <Group transform={[{ translateX: X }, { translateY: Y + r }]}><Group transform={capK}>
          <RoundedRect x={-cs.w / 2} y={-cs.h / 2} width={cs.w} height={cs.h} r={cs.h / 2} color={K_(hot ? 0.62 : 0.48)} />
          <RoundedRect x={-cs.w / 2} y={-cs.h / 2} width={cs.w} height={cs.h} r={cs.h / 2} color={I_(hot ? 0.4 : 0.16)} style="stroke" strokeWidth={0.75} />
          <SkText x={-cs.w / 2 + 11} y={3.8} text={t1} font={fonts.cap} color={I_(hot ? 1 : 0.94)} />
          {!!t2 && <SkText x={-cs.w / 2 + 17 + cs.w1} y={3.6} text={t2} font={fonts.up} color={I_(hot ? 0.8 : 0.58)} />}
          {!!p.word && (
            <Group opacity={wordOn}>
              <SkText x={-fonts.word.measureText(p.word).width / 2} y={cs.h / 2 + 13} text={p.word} font={fonts.word} color={theme.ink} />
            </Group>
          )}
        </Group></Group>
      )}
    </Group>
  );
}
