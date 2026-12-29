jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  selectionAsync: jest.fn(async () => undefined),
  performAndroidHapticsAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
  NotificationFeedbackType: { Success: 'success' },
}));
// Expo's real Metro config loads ESM Jest can't parse; the test only needs the redirect we add
jest.mock('expo/metro-config', () => ({ getDefaultConfig: () => ({ resolver: {} }) }));

import * as Real from 'expo-haptics';
import * as Gated from '../index';
import { isVibrationOn, loadVibration, setVibration, subscribeVibration, setVibrationStoreForTests, type VibrationStore } from '../vibration';

const memory = (initial: string | null = null, failSet = false) => {
  let value = initial;
  const store: VibrationStore = {
    get: async () => value,
    set: async (v) => {
      if (failSet) throw new Error('keychain locked');
      value = v;
    },
  };
  return { store, read: () => value };
};

const real = Real as unknown as Record<string, jest.Mock>;
beforeEach(() => Object.values(real).forEach((f) => typeof f === 'function' && 'mockClear' in f && f.mockClear()));

describe('vibration setting (stored on the phone)', () => {
  it('is on by default and when nothing is saved', async () => {
    setVibrationStoreForTests(memory().store);
    expect(await loadVibration()).toBe(true);
  });

  it('loads a saved "off"', async () => {
    setVibrationStoreForTests(memory('off').store);
    expect(await loadVibration()).toBe(false);
    expect(isVibrationOn()).toBe(false);
  });

  it('applies at once, saves, and tells subscribers', async () => {
    const m = memory();
    setVibrationStoreForTests(m.store);
    const l = jest.fn();
    const off = subscribeVibration(l);
    expect(await setVibration(false)).toBe(true);
    off();
    expect(isVibrationOn()).toBe(false);
    expect(m.read()).toBe('off');
    expect(l).toHaveBeenCalledTimes(1);
  });

  it('still applies for the session when saving fails, and says so', async () => {
    setVibrationStoreForTests(memory(null, true).store);
    expect(await setVibration(false)).toBe(false);
    expect(isVibrationOn()).toBe(false);
  });

  it('ignores junk in storage', async () => {
    setVibrationStoreForTests(memory('maybe').store);
    expect(await loadVibration()).toBe(true);
  });
});

describe('the gated expo-haptics every screen gets (metro.config.js)', () => {
  it('taps when Vibration is on', async () => {
    setVibrationStoreForTests(null);
    await setVibration(true);
    await Gated.impactAsync(Gated.ImpactFeedbackStyle.Medium);
    await Gated.selectionAsync();
    await Gated.notificationAsync(Gated.NotificationFeedbackType.Success);
    expect(real.impactAsync).toHaveBeenCalledWith('medium');
    expect(real.selectionAsync).toHaveBeenCalledTimes(1);
    expect(real.notificationAsync).toHaveBeenCalledWith('success');
  });

  it('does nothing when Vibration is off', async () => {
    setVibrationStoreForTests(null);
    await setVibration(false);
    await Gated.impactAsync(Gated.ImpactFeedbackStyle.Light);
    await Gated.selectionAsync();
    await Gated.notificationAsync();
    expect(real.impactAsync).not.toHaveBeenCalled();
    expect(real.selectionAsync).not.toHaveBeenCalled();
    expect(real.notificationAsync).not.toHaveBeenCalled();
  });
});

describe('metro.config.js', () => {
  const config = require('../../../metro.config.js');
  const path = require('path');
  const root = path.resolve(__dirname, '../../..');
  const fallback = jest.fn((_c: unknown, name: string) => ({ type: 'default', name }));
  const resolve = (origin: string, name: string) =>
    config.resolver.resolveRequest({ originModulePath: path.join(root, origin), resolveRequest: fallback }, name, 'ios');

  it('sends every expo-haptics import to the gate, except the gate itself', () => {
    expect(resolve('src/screens/ScheduleScreen.tsx', 'expo-haptics')).toEqual({ type: 'sourceFile', filePath: path.join(root, 'src/haptics/index.ts') });
    expect(resolve('src/haptics/index.ts', 'expo-haptics')).toEqual({ type: 'default', name: 'expo-haptics' });
    expect(resolve('src/screens/ScheduleScreen.tsx', 'react')).toEqual({ type: 'default', name: 'react' });
  });
});
