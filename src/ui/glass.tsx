/* DiDo's glass (dido/src/dido.css, the "Glass" block): a frosted pane over
 * the water, a hairline rim, a white top edge. And DigitalDon's mark, the one
 * DiDo's band draws, extracted from DigitalDon at build time. */
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Canvas, FillType, Group, Path, Skia } from '@shopify/react-native-skia';
import { theme } from './theme';

const LOGO = require('../engine/logo.generated.js') as { viewBox: number[]; d: string; evenOdd: boolean };

export function Glass({ style, children, solid, radius = 22 }: { style?: StyleProp<ViewStyle>; children?: React.ReactNode; solid?: boolean; radius?: number }) {
  return (
    <View style={[{ backgroundColor: solid ? theme.paneSolid : theme.pane, borderColor: theme.glassLine, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius, overflow: 'hidden' }, style]}>
      <View pointerEvents="none" style={[g.edge, { borderTopLeftRadius: radius, borderTopRightRadius: radius }]} />
      {children}
    </View>
  );
}

/** A glass pill button: on = the ink pill (DiDo's `.dd-chip.on`). */
export function Pill({ label, on, onPress, style, disabled, mono = true, small }: { label: string; on?: boolean; onPress?: () => void; style?: StyleProp<ViewStyle>; disabled?: boolean; mono?: boolean; small?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={6}
      style={({ pressed }) => [g.pill, small && g.pillSm, on ? { backgroundColor: theme.contrastBg, borderColor: theme.contrastBg } : { backgroundColor: theme.pane, borderColor: theme.glassLine }, { opacity: disabled ? 0.35 : pressed ? 0.75 : 1 }, style]}>
      <Text numberOfLines={1} style={[g.pillTxt, small && g.pillTxtSm, { color: on ? theme.contrastInk : theme.mute, fontFamily: mono ? theme.mono : theme.sans }]}>{label}</Text>
    </Pressable>
  );
}

export function Mark({ size = 26, color = theme.ink }: { size?: number; color?: string }) {
  const [, , vw, vh] = LOGO.viewBox;
  const path = useMemo(() => {
    try {
      const p = Skia.Path.MakeFromSVGString(LOGO.d);
      if (!p || !LOGO.evenOdd) return p;
      return Skia.PathBuilder.MakeFromPath(p).setFillType(FillType.EvenOdd).build();
    } catch { return null; }
  }, []);
  const h = size, w = (size * vw) / vh, k = size / vh;
  if (!path) return <View style={{ width: w, height: h }} />;
  return (
    <Canvas style={{ width: w, height: h }}>
      <Group transform={[{ scale: k }]}>
        <Path path={path} color={color} />
      </Group>
    </Canvas>
  );
}

/** A section's quiet title, DiDo's `TRENDING` / `WATCHING` (mono, spaced, faint). */
export function Label({ children, style }: { children: React.ReactNode; style?: any }) {
  return <Text style={[g.label, style]}>{children}</Text>;
}

const g = StyleSheet.create({
  edge: { position: 'absolute', left: 0, right: 0, top: 0, height: 1, backgroundColor: theme.glassInner, opacity: 0.55 },
  pill: { height: 38, borderRadius: 19, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  pillSm: { height: 30, borderRadius: 15, paddingHorizontal: 12 },
  pillTxt: { fontSize: 12.5, letterSpacing: 1.2, textTransform: 'uppercase', fontWeight: '600' },
  pillTxtSm: { fontSize: 11, letterSpacing: 0.9 },
  label: { color: theme.mute, fontFamily: theme.mono, fontSize: 10.5, letterSpacing: 2.2, textAlign: 'center', textTransform: 'uppercase', fontWeight: '700' },
});
