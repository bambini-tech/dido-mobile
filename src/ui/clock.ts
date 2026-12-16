/* The one clock every moving thing on a screen runs on (the water, the
 * field): milliseconds on the UI thread, advanced each frame only while its
 * screen is the one in front. A screen pushed under another stops drawing
 * altogether, so the screen on top gets every frame; coming back, the motion
 * carries on from where it stopped (no jump). A screen can also hold it
 * still while what it moves is covered (`active` false): the token page's
 * water under its raised sheet. */
import { useCallback, useEffect, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';

/** The beat the slow motion is drawn at (0.21.4, DiDo's own since its
 *  0.83.0): the water's light and the field's drift move a few points a
 *  second, so 30 frames show them as smoothly as 60 or 120. Each published
 *  tick redraws every canvas that reads the clock; between ticks nothing is
 *  redrawn unless something else moves (a pinch, a drag, a glide), and
 *  that still draws on every frame. Before, both ran at the display's full
 *  rate (120 Hz on many phones) for as long as the screen was open. */
export const BEAT_MS = 1000 / 30;

/** `hold` (above 0): the clock stands still and picks up where it stopped,
 *  no jump (0.21.5: the field holds its drift while a finger moves it, so a
 *  pinch's frames carry the camera alone). */
export function useLiveClock(active = true, beatMs = BEAT_MS, hold?: SharedValue<number>) {
  const clock = useSharedValue(0);
  const last = useSharedValue(-1);
  const time = useSharedValue(0);
  const frame = useFrameCallback((info) => {
    'worklet';
    const now = info.timestamp;
    if (hold && hold.value > 0) { last.value = now; return; }
    // a paused stretch adds nothing: the clock resumes where it stopped
    if (last.value >= 0) time.value += Math.min(100, now - last.value);
    last.value = now;
    // published on the beat (4 ms early, so a 60 Hz frame lands on every second one)
    if (time.value - clock.value >= beatMs - 4) clock.value = time.value;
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
