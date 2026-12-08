/* The one clock every moving thing on a screen runs on (the water, the
 * field): milliseconds on the UI thread, advanced each frame only while its
 * screen is the one in front. A screen pushed under another stops drawing
 * altogether, so the screen on top gets every frame; coming back, the motion
 * carries on from where it stopped (no jump). A screen can also hold it
 * still while what it moves is covered (`active` false): the token page's
 * water under its raised sheet. */
import { useCallback, useEffect, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { useFrameCallback, useSharedValue } from 'react-native-reanimated';

export function useLiveClock(active = true) {
  const clock = useSharedValue(0);
  const last = useSharedValue(-1);
  const frame = useFrameCallback((info) => {
    'worklet';
    const now = info.timestamp;
    // a paused stretch adds nothing: the clock resumes where it stopped
    if (last.value >= 0) clock.value += Math.min(100, now - last.value);
    last.value = now;
  }, false);
  const focused = useRef(false);
  const want = useRef(active);
  want.current = active;
  const apply = () => {
    const on = focused.current && want.current;
    if (on && !frame.isActive) last.value = -1;   // resume where it stopped, no jump
    frame.setActive(on);
  };
  useFocusEffect(useCallback(() => {
    focused.current = true; apply();
    return () => { focused.current = false; apply(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(apply, [active]);
  return clock;
}
