/* The water: DiDo's ground (dido/src/dido.js `ground`, its WebGL light),
 * the same caustics drawn by Skia on the phone's GPU. As DiDo does it, the
 * light is drawn small and the screen scales it up, which is the frost; one
 * slow beat, no pointer. Plain light, or the token's own two colours (the
 * token ground, CLAUDE.md's fourth exception: the token's colour behind the
 * field, never on text, a control or data). A faint dot grid lies over it. */
import React, { useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Blur, Canvas, Fill, Group, Points, Shader, Skia, vec } from '@shopify/react-native-skia';
import { useLiveClock } from './clock';
import { useDerivedValue } from 'react-native-reanimated';
import { WATER } from './theme';

const SKSL = `
uniform float2 R; uniform float t; uniform float3 C1; uniform float3 C2; uniform float G;
float light(float2 q) {
  float a = sin(q.x*1.3+t) + sin(q.y*1.7-t*.8) + sin((q.x+q.y)*.9+t*.6) + sin(length(q-float2(4.5,3.))*1.6-t);
  return pow(max(0., 1.-abs(a)*.55), 6.);
}
half4 main(float2 xy) {
  float2 uv = xy / R;
  float2 a = float2((uv.x-.28+sin(t*.3)*.08)/.36, (uv.y-.22)/.34);
  float2 b = float2((uv.x-.82)/.3, (uv.y-.86+cos(t*.25)*.06)/.3);
  float ma = exp(-dot(a,a)); float mb = .8*exp(-dot(b,b)); float m = ma+mb;
  float3 col = (C1*ma + C2*mb) / max(m, .001);
  float al = light(uv*float2(9.,6.)) * G * min(1., m) / 255.;
  return half4(half3(col/255.*al), half(al));
}`;
let effect: ReturnType<typeof Skia.RuntimeEffect.Make> | null | undefined;
function waterEffect() {
  if (effect === undefined) { try { effect = Skia.RuntimeEffect.Make(SKSL); } catch { effect = null; } }
  return effect;
}

const SMALL = 0.25;              // drawn at a quarter of the screen, then scaled up (the frost)
const PACE = 0.045;              // DiDo: 0.010 * 0.15 per 33 ms frame
const rgb = (h: string) => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16));
const lift = (c: number[]) => c.map(x => x + (255 - x) * 0.3);   // DiDo's dark lift of a token colour

export function Water({ tint, still = false }: { tint?: [string, string?] | null; /** hold the light still: it is covered */ still?: boolean }) {
  const { width, height } = useWindowDimensions();
  const w = Math.max(1, Math.round(width * SMALL)), h = Math.max(1, Math.round(height * SMALL));
  const fx = waterEffect();
  const clock = useLiveClock(!still);
  const t0 = useMemo(() => Math.random() * 10, []);
  const ok = !!tint && /^#[0-9a-f]{6}$/i.test(tint[0] || '');
  const c1 = ok ? lift(rgb(tint![0]!)) : WATER.rgb;
  const c2 = ok ? lift(rgb(tint![1] && /^#[0-9a-f]{6}$/i.test(tint![1]) ? tint![1] : tint![0]!)) : WATER.rgb;
  const gain = (ok ? 170 : WATER.gain) * 1.1;
  const uniforms = useDerivedValue(() => ({
    R: vec(w, h), t: t0 + (clock.value / 1000) * PACE, C1: c1, C2: c2, G: gain,
  }), [w, h, c1[0], c1[1], c1[2], c2[0], c2[1], c2[2], gain]);
  const dots = useMemo(() => {
    const out = [], step = 26;
    for (let y = step / 2; y < height; y += step) for (let x = step / 2; x < width; x += step) out.push(vec(x, y));
    return out;
  }, [width, height]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {fx && (
        <View style={{ width: w, height: h, transform: [{ scale: 1 / SMALL }], transformOrigin: 'top left' as any }}>
          <Canvas style={{ width: w, height: h }}>
            <Fill>
              <Shader source={fx} uniforms={uniforms} />
              <Blur blur={14 * SMALL} />
            </Fill>
          </Canvas>
        </View>
      )}
      <Canvas style={StyleSheet.absoluteFill}>
        <Group opacity={0.06}>
          <Points points={dots} mode="points" color="#ededec" strokeWidth={2} strokeCap="round" />
        </Group>
      </Canvas>
    </View>
  );
}
