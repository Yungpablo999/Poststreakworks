import { DEMO_SCREENS, PURCHASE_SCREENS, isHiddenScreen } from '../features';

// Screens that run on sample data, and the Pro sales page, are taken out of the app (no tab, menu
// item, button or link reaches them) instead of being covered: a cover still showed the made-up
// numbers through it. The flags bring each group back with no other change.
describe('hidden screens', () => {
  it('hides every sample-data screen while sample data is off', () => {
    for (const s of ['quests', 'mission-detail', 'challenge-detail', 'growth', 'audience-breakdown', 'platform-growth', 'post-performance', 'voice-studio', 'idea-detail']) {
      expect(isHiddenScreen(s, false, false)).toBe(true);
    }
  });
  it('hides the Pro sales page while payments are off', () => {
    expect(isHiddenScreen('jarvis-pro', false, false)).toBe(true);
    expect(isHiddenScreen('jarvis-pro', true, false)).toBe(true);
  });
  it('brings each group back with its own flag', () => {
    for (const s of DEMO_SCREENS) expect(isHiddenScreen(s, true, false)).toBe(false);
    for (const s of PURCHASE_SCREENS) expect(isHiddenScreen(s, false, true)).toBe(false);
  });
  it('never hides the real screens', () => {
    for (const s of ['dashboard', 'create', 'composer', 'schedule', 'platforms', 'caption', 'script', 'content-angle', 'repurpose', 'hook-studio', 'autopilot']) {
      expect(isHiddenScreen(s, false, false)).toBe(false);
    }
  });
});

describe('turning payments on', () => {
  const load = (os: string, env: Record<string, string>, dev: boolean) => {
    let features: typeof import('../features') | undefined;
    const g = globalThis as unknown as { __DEV__: boolean };
    const before = { ...process.env };
    const wasDev = g.__DEV__;
    jest.isolateModules(() => {
      jest.doMock('react-native', () => ({ Platform: { OS: os } }));
      Object.assign(process.env, env);
      g.__DEV__ = dev;
      features = require('../features');
      g.__DEV__ = wasDev;
      process.env = before;
      jest.dontMock('react-native');
    });
    return features!;
  };
  const KEYS = { EXPO_PUBLIC_REVENUECAT_TEST_KEY: 'test_a', EXPO_PUBLIC_REVENUECAT_IOS_KEY: 'appl_a', EXPO_PUBLIC_REVENUECAT_ANDROID_KEY: 'goog_a' };

  it('a release build with every key still has no plans page while payments are off', () => {
    for (const os of ['ios', 'android', 'web']) {
      const f = load(os, KEYS, false);
      expect(f.PAYMENTS_ENABLED).toBe(false);
      expect(f.PAYMENTS_TEST).toBe(false);
      expect(f.PLANS_PAGE).toBe(false);
      expect(f.isHiddenScreen('jarvis-pro')).toBe(true);
    }
  });
  it('a development build with the test key has it on phones, never on the web', () => {
    expect(load('ios', KEYS, true).PLANS_PAGE).toBe(true);
    expect(load('web', KEYS, true).PLANS_PAGE).toBe(false);
    expect(load('ios', {}, true).PLANS_PAGE).toBe(false);
  });
  it('with payments on, a phone build with its key has the page; no key or the web does not', () => {
    const { plansPageOn } = load('ios', {}, false);
    expect(plansPageOn(true, { key: 'appl_a', test: false })).toBe(true);
    expect(plansPageOn(true, null)).toBe(false);
    expect(plansPageOn(false, { key: 'appl_a', test: false })).toBe(false);
    expect(plansPageOn(false, { key: 'test_a', test: true })).toBe(true);
  });
});
