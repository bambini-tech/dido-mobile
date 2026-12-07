/* The one clock every moving thing on a screen runs on (the water, the
 * field): milliseconds on the UI thread, advanced each frame only while its
 * screen is the one in front. A screen pushed under another stops drawing
 * altogether, so the screen on top gets every frame; coming back, the motion
 * carries on from where it stopped (no jump). */
import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { useFrameCallback, useSharedValue } from 'react-native-reanimated';

export function useLiveClock() {
  const clock = useSharedValue(0);
  const last = useSharedValue(-1);
  const frame = useFrameCallback((info) => {
    'worklet';
    const now = info.timestamp;
    // a paused stretch adds nothing: the clock resumes where it stopped
    if (last.value >= 0) clock.value += Math.min(100, now - last.value);
    last.value = now;
  }, false);
  useFocusEffect(useCallback(() => {
    last.value = -1;
    frame.setActive(true);
    return () => frame.setActive(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []));
  return clock;
}
