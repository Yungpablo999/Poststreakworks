import { Platform } from 'react-native';

// Which RevenueCat key this build uses, if any. These are RevenueCat's public app keys, bundled
// into the app by design; set them as EAS environment variables (.env.example has the names).
//   release builds      EXPO_PUBLIC_REVENUECAT_IOS_KEY / EXPO_PUBLIC_REVENUECAT_ANDROID_KEY
//   development builds   EXPO_PUBLIC_REVENUECAT_TEST_KEY (the Test Store: no money moves)
// RevenueCat crashes a release build that has a Test Store key, so the start of each key is checked
// as well as its name. No usable key, or the web: no plans page.

export interface PurchaseKey {
  key: string;
  /** Test Store: purchases are simulated */
  test: boolean;
}

const STORE_KEY_START: Record<string, string> = { ios: 'appl_', android: 'goog_' };
const TEST_KEY_START = 'test_';

export function purchaseKeyFor(build: {
  dev: boolean;
  platform: string;
  testKey?: string;
  iosKey?: string;
  androidKey?: string;
}): PurchaseKey | null {
  const start = STORE_KEY_START[build.platform];
  if (!start) return null;
  if (build.dev) return build.testKey?.startsWith(TEST_KEY_START) ? { key: build.testKey, test: true } : null;
  const key = build.platform === 'ios' ? build.iosKey : build.androidKey;
  return key?.startsWith(start) ? { key, test: false } : null;
}

export const PURCHASE_KEY: PurchaseKey | null = purchaseKeyFor({
  dev: __DEV__,
  platform: Platform.OS,
  // Behind __DEV__ so a release bundle drops it, even if someone sets it for production
  testKey: __DEV__ ? process.env.EXPO_PUBLIC_REVENUECAT_TEST_KEY : undefined,
  iosKey: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY,
  androidKey: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY,
});
