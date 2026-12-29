// expo-haptics, gated by the Settings "Vibration" switch.
//
// metro.config.js sends every `import ... from 'expo-haptics'` in the app here, so all ~90
// call sites respect the switch without each one checking it. This file is the only one that
// reaches the real module. The enums and anything else pass straight through.
import * as RealHaptics from 'expo-haptics';
import { isVibrationOn, loadVibration } from './vibration';

export * from 'expo-haptics';

void loadVibration();

const skip = () => Promise.resolve();

export function impactAsync(style?: RealHaptics.ImpactFeedbackStyle): Promise<void> {
  return isVibrationOn() ? RealHaptics.impactAsync(style) : skip();
}

export function notificationAsync(type?: RealHaptics.NotificationFeedbackType): Promise<void> {
  return isVibrationOn() ? RealHaptics.notificationAsync(type) : skip();
}

export function selectionAsync(): Promise<void> {
  return isVibrationOn() ? RealHaptics.selectionAsync() : skip();
}

export function performAndroidHapticsAsync(type: RealHaptics.AndroidHaptics): Promise<void> {
  return isVibrationOn() ? RealHaptics.performAndroidHapticsAsync(type) : skip();
}
