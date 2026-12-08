/* A window's full-screen control: one button, one place, everywhere.
 *
 * The design rule (decided 2026-12-07): every full-screen button sits in the
 * same place, the top-right corner of its window, as on a desktop window, so
 * the app reads as one system:
 *
 *   - Every window that opens full screen (the home's field, the holder map,
 *     the chart) has this button in its top-right corner, WIN.inset from the
 *     top and the right edge of the window, WIN.btn square, nothing else in
 *     that corner.
 *   - Full screen, the same button sits in the same corner of the screen
 *     (under the status bar) and closes it: the corners point in. Android's
 *     back closes it too.
 *   - It is drawn, never a word or an emoji, so it reads the same in every
 *     window and every language.
 *
 * Any new window that goes full screen uses this component; see CLAUDE.md. */
import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import { theme } from './theme';

export const WIN = { inset: 10, btn: 34 } as const;

const S = 14, C = 5, B = 1.6;   // glyph box, corner length, stroke

export function FullButton({ open = false, onPress, top = WIN.inset, style }: {
  /** full screen now: the corners point in, and the button closes it */
  open?: boolean; onPress: () => void; top?: number; style?: StyleProp<ViewStyle>;
}) {
  const ink = theme.ink;
  // corner pieces: pointing out (expand) or in (collapse)
  const corner = (v: 'top' | 'bottom', h: 'left' | 'right') => {
    const outV = open ? (v === 'top' ? 'Bottom' : 'Top') : v === 'top' ? 'Top' : 'Bottom';
    const outH = open ? (h === 'left' ? 'Right' : 'Left') : h === 'left' ? 'Left' : 'Right';
    return (
      <View key={v + h} style={{ position: 'absolute', width: C, height: C, [v]: 0, [h]: 0, borderColor: ink,
        [`border${outV}Width`]: B, [`border${outH}Width`]: B } as ViewStyle} />
    );
  };
  return (
    <Pressable
      onPress={() => { Haptics.selectionAsync().catch(() => {}); onPress(); }}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={open ? 'Leave full screen' : 'Full screen'}
      style={({ pressed }) => [w.btn, { top, opacity: pressed ? 0.65 : 1 }, style]}>
      <View style={{ width: S, height: S }}>
        {corner('top', 'left')}{corner('top', 'right')}{corner('bottom', 'left')}{corner('bottom', 'right')}
      </View>
    </Pressable>
  );
}

const w = StyleSheet.create({
  btn: {
    position: 'absolute', right: WIN.inset, width: WIN.btn, height: WIN.btn, borderRadius: WIN.btn / 2, zIndex: 20,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: theme.paneSolid, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.glassLine,
  },
  closeBox: { width: 14, height: 14, alignItems: 'center', justifyContent: 'center' },
  closeBar: { position: 'absolute', width: 16, height: 1.6, borderRadius: 1, backgroundColor: theme.ink },
});

/** A sheet's close control (the wallet sheet): the window button's shape in
 * the same top-right corner, an ✕ drawn from two strokes. */
export function CloseButton({ onPress, top = WIN.inset, style }: { onPress: () => void; top?: number; style?: StyleProp<ViewStyle> }) {
  const bar = (deg: number) => <View style={[w.closeBar, { transform: [{ rotate: `${deg}deg` }] }]} />;
  return (
    <Pressable
      onPress={() => { Haptics.selectionAsync().catch(() => {}); onPress(); }}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel="Close"
      style={({ pressed }) => [w.btn, { top, opacity: pressed ? 0.65 : 1 }, style]}>
      <View style={w.closeBox}>{bar(45)}{bar(-45)}</View>
    </Pressable>
  );
}

