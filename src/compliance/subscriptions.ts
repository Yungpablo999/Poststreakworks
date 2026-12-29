import { Linking } from 'react-native';

// Only the store can change or cancel a store subscription, so the app links to the store's own
// page: from the plans page, Settings, and Delete account (deleting an account does not cancel it).

export type Store = 'ios' | 'android';

export const STORE_NAMES: Record<Store, string> = { ios: 'App Store', android: 'Google Play' };

export const MANAGE_URLS: Record<Store, string> = {
  ios: 'https://apps.apple.com/account/subscriptions',
  android: 'https://play.google.com/store/account/subscriptions?package=com.poststreak.app',
};

/** The stores to offer when we don't know which one sold the plan: this phone's, or both on the web */
export const storesToManage = (platform: string): Store[] =>
  platform === 'ios' || platform === 'android' ? [platform] : ['ios', 'android'];

/** Opens the store's subscriptions page. Never throws. */
export async function openManageSubscription(store: Store): Promise<void> {
  try {
    await Linking.openURL(MANAGE_URLS[store]);
  } catch (err) {
    console.warn('[subscription] could not open the store page:', err instanceof Error ? err.message : err);
  }
}
