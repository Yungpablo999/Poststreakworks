import { Linking, Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

// The privacy policy and terms, served by the website. These must stay the same
// addresses as the ones given to the App Store and Google Play.

export const LEGAL_URLS = {
  privacy: 'https://poststreak.app/privacy-policy',
  terms: 'https://poststreak.app/terms-of-service',
} as const;

export type LegalPage = keyof typeof LEGAL_URLS;

/** Opens the page: in an in-app browser on phones, a new tab on the web. Never throws. */
export async function openLegalPage(page: LegalPage): Promise<void> {
  const url = LEGAL_URLS[page];
  try {
    if (Platform.OS === 'web') {
      await Linking.openURL(url);
      return;
    }
    try {
      await WebBrowser.openBrowserAsync(url);
    } catch {
      await Linking.openURL(url);
    }
  } catch (err) {
    console.warn(`[legal] could not open ${url}:`, err instanceof Error ? err.message : err);
  }
}
