import type { ConfigContext, ExpoConfig } from 'expo/config';

// Adds to app.json what depends on environment variables (set in EAS per build
// profile, or in .env for local builds; see .env.example).
//
// Native Google sign-in (src/auth/google.ts): the Google Sign-In config plugin
// registers the iOS URL scheme Google returns to, which is the iOS OAuth client ID
// reversed: 123-abc.apps.googleusercontent.com -> com.googleusercontent.apps.123-abc.
// Client IDs are public, not secrets.

const GOOGLE_SUFFIX = '.apps.googleusercontent.com';

/** The iOS URL scheme for an iOS OAuth client ID, or null if it is not one. */
export function googleIosUrlScheme(iosClientId: string | undefined): string | null {
  const id = (iosClientId ?? '').trim();
  if (!id.endsWith(GOOGLE_SUFFIX)) return null;
  return `com.googleusercontent.apps.${id.slice(0, -GOOGLE_SUFFIX.length)}`;
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const iosUrlScheme = googleIosUrlScheme(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID);
  if (!iosUrlScheme) {
    // A store build without it would ship with Google sign-in broken on iOS: stop it.
    if (process.env.EAS_BUILD_PROFILE === 'production') {
      throw new Error(
        'EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID is not set (or is not an iOS OAuth client ID ending in .apps.googleusercontent.com). Set it in EAS for the production environment.',
      );
    }
    console.warn('[app.config] EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID is not set: Google sign-in will not work in this iOS build.');
  }

  return {
    ...(config as ExpoConfig),
    plugins: [
      ...(config.plugins ?? []),
      ...(iosUrlScheme ? [['@react-native-google-signin/google-signin', { iosUrlScheme }] as [string, unknown]] : []),
    ],
  };
};
