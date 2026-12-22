import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import type { Feel, Pulse } from './timeline';

const STYLE = {
  soft: Haptics.ImpactFeedbackStyle.Soft,
  light: Haptics.ImpactFeedbackStyle.Light,
  medium: Haptics.ImpactFeedbackStyle.Medium,
  heavy: Haptics.ImpactFeedbackStyle.Heavy,
  rigid: Haptics.ImpactFeedbackStyle.Rigid,
} as const;

/** One tap of vibration. Phones only; silent when the phone has vibration turned off. */
export function feel(f: Feel) {
  if (Platform.OS === 'web') return;
  const done = f === 'success' ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) : Haptics.impactAsync(STYLE[f]);
  void done.catch(() => undefined);
}

/** Plays the pulses from a point in the timeline. Returns a stop function. */
export function playPulses(pulses: Pulse[], from = 0): () => void {
  const timers = pulses.filter((p) => p.at >= from).map((p) => setTimeout(() => feel(p.feel), p.at - from));
  return () => timers.forEach(clearTimeout);
}
