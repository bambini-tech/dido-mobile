/* The token page's sheet (decided 2026-12-07, concept "map ground + sheet"):
 * an opaque card over the holder map (through glass the bubbles would read
 * through the text) that rests at one of three stops, the peek (the verdict, the price, Buy and Sell), half and full. Its head
 * follows the finger on the UI thread, stretches like rubber past either
 * end, and lets go to the stop nearest where the throw would carry it (the
 * position plus the velocity over 180 ms). The body under the head scrolls on
 * its own; only the head moves the sheet, so a list or a chart never fights
 * it. `y` is the sheet's offset from its full stop, for the page to dim what
 * lies under it. */
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from 'expo-haptics';
import { theme } from './theme';

const SPRING = { damping: 26, stiffness: 260, mass: 0.9 };
const THROW_S = 0.18;   // how far a throw carries: velocity × 180 ms
const RUBBER = 0.25;    // past either end the sheet moves a quarter of the finger

/** stop y (offset from the full stop) for each stop's visible height */
export const stopY = (height: number, visible: number) => Math.max(0, height - visible);

export function Sheet({ top, height, stops, index, onIndex, y, head, children }: {
  top: number; height: number;
  /** visible heights, lowest first: peek, half, full */
  stops: number[];
  index: number; onIndex: (i: number) => void;
  y: SharedValue<number>;
  head: React.ReactNode; children?: React.ReactNode;
}) {
  const ys = stops.map(v => stopY(height, v));
  const start = useSharedValue(0);
  const target = useSharedValue(ys[index]);
  /* a stop set from outside (a tab, the back button, a tap on the map) */
  useEffect(() => {
    const to = ys[index];
    if (target.value !== to) { target.value = to; y.value = withSpring(to, SPRING); }
  }, [index, ys.join(',')]);
  const tick = () => { Haptics.selectionAsync().catch(() => {}); };
  const hi = ys[0];
  const pan = Gesture.Pan()
    .activeOffsetY([-6, 6])
    .failOffsetX([-24, 24])
    .onStart(() => { 'worklet'; start.value = y.value; })
    .onUpdate((e) => {
      'worklet';
      let v = start.value + e.translationY;
      if (v < 0) v = v * RUBBER;
      if (v > hi) v = hi + (v - hi) * RUBBER;
      y.value = v;
    })
    .onEnd((e) => {
      'worklet';
      /* where the finger let go, even when the last move event never came */
      let at = start.value + e.translationY;
      if (at < 0) at = at * RUBBER;
      if (at > hi) at = hi + (at - hi) * RUBBER;
      y.value = at;
      const land = at + e.velocityY * THROW_S;
      let best = 0;
      for (let i = 1; i < ys.length; i++) if (Math.abs(ys[i] - land) < Math.abs(ys[best] - land)) best = i;
      target.value = ys[best];
      y.value = withSpring(ys[best], { ...SPRING, velocity: e.velocityY });
      scheduleOnRN(onIndex, best);
      scheduleOnRN(tick);
    });
  const moved = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <Animated.View style={[sh.sheet, { top, height }, moved]}>
      <View pointerEvents="none" style={sh.edge} />
      <GestureDetector gesture={pan}>
        <View collapsable={false}>
          {/* the handle: a tap steps the sheet up a stop, and from the top back to its peek */}
          <Pressable onPress={() => { tick(); onIndex(index >= stops.length - 1 ? 0 : index + 1); }} style={sh.handleRow}
            accessibilityRole="adjustable" accessibilityLabel={index === 0 ? 'Show more' : index >= stops.length - 1 ? 'Show less' : 'Show all'}>
            <View style={sh.handle} />
          </Pressable>
          {head}
        </View>
      </GestureDetector>
      <View style={{ flex: 1 }}>{children}</View>
    </Animated.View>
  );
}

const sh = StyleSheet.create({
  sheet: {
    position: 'absolute', left: 0, right: 0, zIndex: 30, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: 'hidden',
    backgroundColor: theme.card, borderColor: theme.glassLine, borderWidth: StyleSheet.hairlineWidth, borderBottomWidth: 0,
  },
  edge: { position: 'absolute', left: 0, right: 0, top: 0, height: 1, backgroundColor: theme.glassInner, opacity: 0.55, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  handleRow: { height: 20, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 38, height: 4, borderRadius: 2, backgroundColor: theme.faint },
});
