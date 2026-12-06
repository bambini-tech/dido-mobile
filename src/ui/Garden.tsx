/* The garden: DiDo's home field (dido/src/dido.js GARDEN), drawn by Skia.
 * Every token the entry board read is a bubble: the picks lit, the rest
 * faint, sized by liquidity on a capped log scale (DiDo's litR / faintR, a
 * pick always LIT_OVER the largest faint one), the picks higher the more
 * room they have to the sell level (targetY), a pick in the buy zone ringed,
 * its ring of light the share of the planned move still ahead (roomLeft).
 * Pinch zooms where the fingers are, a drag moves the field, a tap shows a
 * bubble's card and a second tap opens the token. Mirrors DiDo 0.102.0. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Canvas, Circle, Group, Path, Skia, Text as SkText, matchFont } from '@shopify/react-native-skia';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { cancelAnimation, useDerivedValue, useSharedValue, withDecay, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from 'expo-haptics';
import { theme } from './theme';

export type GNode = {
  k: string; chain: string; address: string; symbol: string; lit: boolean;
  liq?: number; up?: number | null; left?: number | null; state?: string; word?: string; img?: string | null;
};
type Placed = GNode & { x: number; y: number; r: number };

const clamp = (v: number, a: number, b: number) => { 'worklet'; return Math.max(a, Math.min(b, v)); };
const LIT_OVER = 1.6, KMAX = 7, KMAX_FULL = 14, FAINT_MAX = 320, FAINT_MAX_FULL = 900;
const FAINT_MIN_R = 1.8;         // a let-go token stays a visible dot on a phone's scale
const NAMES_MAX = 220;           // names drawn in the full-screen field, the deepest pools first
const litR = (n: GNode) => 1.35 * (6 + 4.5 * clamp(Math.log10(n.liq || 20000) - 4, 0, 6));
const faintR = (n: GNode) => 2.5 + 2.2 * clamp(Math.log10(n.liq || 20000) - 4, 0, 6);
function rng(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => { h = (h + 0x6D2B79F5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
let fontCache: ReturnType<typeof matchFont> | null | undefined;
const labelFont = () => {
  if (fontCache === undefined) { try { fontCache = matchFont({ fontFamily: 'monospace', fontSize: 10.5 }); } catch { fontCache = null; } }
  return fontCache;
};
let nameCache: ReturnType<typeof matchFont> | null | undefined;
const nameFont = () => {   // 3 px in the field: about 11 px on screen at 3.7x, where the names have faded in
  if (nameCache === undefined) { try { nameCache = matchFont({ fontFamily: 'monospace', fontSize: 3 }); } catch { nameCache = null; } }
  return nameCache;
};

/* Where each bubble sits: x seeded by its key (a token keeps its place
   between reads), y by targetY, then a few passes pushing overlaps apart
   on a grid (O(n) a pass). */
function layout(nodes: GNode[], W: number, H: number, pad: { top: number; bottom: number; faint: number }): Placed[] {
  const s = clamp(Math.min(W, H) / 640, 0.62, 1.2);
  const faint = nodes.filter(n => !n.lit).sort((a, b) => (b.liq || 0) - (a.liq || 0)).slice(0, pad.faint);
  const lit = nodes.filter(n => n.lit);
  const fMax = faint.reduce((m, n) => Math.max(m, faintR(n)), 0);
  const top = pad.top, bottom = H - pad.bottom; // the pills sit at the foot
  const out: Placed[] = [];
  for (const n of lit.concat(faint)) {
    const r = n.lit ? s * Math.max(litR(n), fMax * LIT_OVER) : Math.max(FAINT_MIN_R, s * faintR(n));
    const rnd = rng(n.k);
    const x = 16 + r + rnd() * (W - 32 - 2 * r);
    let y: number;
    if (n.lit) {
      const lo = top + r + 14 * s, hi = Math.max(lo, bottom - r - 34 * s);
      y = lo + (1 - clamp(((n.up || 0) - 15) / 120, 0, 1)) * (hi - lo) * 0.8;
    } else y = top + (0.08 + rnd() * 0.86) * (bottom - top);
    out.push(Object.assign({}, n, { x, y, r }));
  }
  const cell = 40;
  for (let pass = 0; pass < 24; pass++) {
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
    for (const p of out) { p.x = clamp(p.x, p.r + 4, W - p.r - 4); p.y = clamp(p.y, top + p.r, bottom - p.r); }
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
  const shown = useMemo(() => (mode === 'board' ? nodes.filter(n => n.lit) : nodes), [nodes, mode]);
  /* the layout moves only when the set of bubbles does, never when a price
     refresh changes a card's words: a refresh redraws in place */
  const shape = useMemo(() => shown.map(n => `${n.k}:${n.lit ? 1 : 0}:${n.liq || 0}:${n.up ?? ''}`).join('|'), [shown]);
  const geo = useMemo(() => (width > 0 && height > 0 ? layout(shown, width, height, { top: padTop, bottom: padBottom, faint: full ? FAINT_MAX_FULL : FAINT_MAX }) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shape, width, height, padTop, padBottom, full]);
  const placed = useMemo(() => {
    const by = new Map(shown.map(n => [n.k, n]));
    return geo.map(p => Object.assign({}, p, by.get(p.k) || {}));
  }, [geo, shown]);
  const font = labelFont();
  const faintPath = useMemo(() => {
    const b = Skia.PathBuilder.Make();
    for (const p of geo) if (!p.lit) b.addCircle(p.x, p.y, p.r);
    return b.build();
  }, [geo]);
  const lit = placed.filter(p => p.lit);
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
  const namesOpacity = useDerivedValue(() => clamp((k.value - 2.4) / 1.6, 0, 1) * 0.6);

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
  const tapAt = (px: number, py: number) => {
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
  const pinch = Gesture.Pinch()
    .onStart((e) => {
      'worklet';
      cancelAnimation(cx); cancelAnimation(cy);
      sk.value = k.value; sx.value = (e.focalX - width / 2) / k.value + cx.value; sy.value = (e.focalY - height / 2) / k.value + cy.value;
      scheduleOnRN(drop);
    })
    .onUpdate((e) => {
      'worklet';
      const nk = Math.max(1, Math.min(kmax, sk.value * e.scale));
      k.value = nk;
      cx.value = sx.value - (e.focalX - width / 2) / nk; cy.value = sy.value - (e.focalY - height / 2) / nk;
      clampCam();
    })
    .onEnd(() => { 'worklet'; scheduleOnRN(setZoomed, k.value > 1.01); });
  const pan = Gesture.Pan().minDistance(full ? 2 : 6).enabled(full || zoomed)
    .onStart(() => { 'worklet'; cancelAnimation(cx); cancelAnimation(cy); scheduleOnRN(drop); })
    .onChange((e) => { 'worklet'; if (e.numberOfPointers > 1) return; cx.value -= e.changeX / k.value; cy.value -= e.changeY / k.value; clampCam(); })
    .onEnd((e) => {
      'worklet';
      if (k.value <= 1.001 && !full) return;
      // the field glides on after the finger lifts, and stops at its edge
      const hw = width / 2 / k.value, hh = height / 2 / k.value;
      cx.value = withDecay({ velocity: -e.velocityX / k.value, deceleration: 0.994, clamp: [hw, Math.max(hw, width - hw)] });
      cy.value = withDecay({ velocity: -e.velocityY / k.value, deceleration: 0.994, clamp: [hh, Math.max(hh, height - hh)] });
    });
  const tap = Gesture.Tap().maxDuration(260).onEnd((e, ok) => { 'worklet'; if (ok) scheduleOnRN(tapAt, e.x, e.y); });
  const dbl = Gesture.Tap().numberOfTaps(2).maxDelay(240).onEnd((e, ok) => { 'worklet'; if (ok) scheduleOnRN(dblAt, e.x, e.y); });
  const gesture = Gesture.Simultaneous(pinch, pan, Gesture.Exclusive(dbl, tap));

  return (
    <GestureDetector gesture={gesture}>
      <View style={{ width, height }} collapsable={false}>
        <Canvas style={StyleSheet.absoluteFill}>
          <Group transform={transform} opacity={opacity}>
            <Path path={faintPath} color={theme.ink} opacity={full ? 0.16 : 0.13} />
            {nf && names.length > 0 && (
              <Group opacity={namesOpacity}>
                {names.map(m => <SkText key={m.k} x={m.x} y={m.y} text={m.t} font={nf} color={theme.ink} />)}
              </Group>
            )}
            {lit.map(p => {
              const go = p.state === 'go';
              const on = sel === p.k;
              const ring = p.left != null ? Skia.PathBuilder.Make().addArc({ x: p.x - p.r - 5, y: p.y - p.r - 5, width: 2 * p.r + 10, height: 2 * p.r + 10 }, -90, 360 * clamp(p.left, 0, 1)).build() : null;
              const label = `$${p.symbol}${p.up != null ? ` +${Math.round(p.up)}%` : ''}`;
              const tw = font ? font.measureText(label).width : 0;
              return (
                <Group key={p.k}>
                  <Circle cx={p.x} cy={p.y} r={p.r} color={theme.paneSolid} />
                  <Circle cx={p.x} cy={p.y} r={p.r} color={theme.ink} style="stroke" strokeWidth={on ? 2 : 1} opacity={on ? 1 : 0.55} />
                  {go && <Circle cx={p.x} cy={p.y} r={p.r + 5} color={theme.ink} style="stroke" strokeWidth={1} opacity={0.3} />}
                  {ring && <Path path={ring} color={theme.ink} style="stroke" strokeWidth={2} strokeCap="round" opacity={0.85} />}
                  {font && <SkText x={p.x - tw / 2} y={p.y + p.r + 18} text={label} font={font} color={theme.ink} opacity={0.8} />}
                </Group>
              );
            })}
            {(() => {
              // the selected let-go token: ringed, so the card points at something
              const p = sel ? placed.find(x => x.k === sel && !x.lit) : null;
              return p ? <Circle cx={p.x} cy={p.y} r={p.r + 3} color={theme.ink} style="stroke" strokeWidth={0.8} opacity={0.9} /> : null;
            })()}
          </Group>
        </Canvas>
      </View>
    </GestureDetector>
  );
}
