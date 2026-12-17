import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { GoogleSignin, isErrorWithCode, statusCodes } from '@react-native-google-signin/google-signin';
import { getGoogleIosClientId, getGoogleWebClientId } from '../config/env';
import { getSupabase } from './supabase';

// Google sign-in through Supabase Auth.
//
// Web:    signInWithOAuth sends the page to Google; Google -> Supabase -> back to
//         <origin>/auth/callback?code=, which the Supabase client exchanges on load
//         (detectSessionInUrl, src/auth/supabase.ts).
// Phones: the native Google sheet (@react-native-google-signin/google-signin) returns
//         an ID token, which Supabase checks with signInWithIdToken, as Apple sign-in
//         does (src/auth/apple.ts). Google's iOS SDK still opens a system web sheet,
//         so iOS still shows a short "Wants to Use ... to Sign In" pop-up, but it
//         names google.com instead of the Supabase domain.
//
// The free Google Sign-In library cannot pass a nonce, so the Supabase Google
// provider needs "Skip nonce check" turned on. Supabase still checks the token's
// signature and that its audience is one of the configured client IDs.
//
// A missing EXPO_PUBLIC_SUPABASE_* or EXPO_PUBLIC_GOOGLE_*_CLIENT_ID setting throws
// (MissingEnvError) before the Google sheet opens, rather than being reported as an
// ordinary failure.

// Web: if this page is the redirect target of a popup sign-in, close the popup.
WebBrowser.maybeCompleteAuthSession();

export const AUTH_CALLBACK_PATH = 'auth/callback';

export type GoogleSignInResult =
  | { status: 'signedIn' }
  /** Web: the page is leaving for Google; the session is picked up when it comes back. */
  | { status: 'redirecting' }
  /** The person closed the Google sheet: say nothing. */
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

/** Where Supabase sends the creator back to on the web. Must be in Supabase's Redirect URLs list. */
export function googleRedirectUrl(): string {
  // A real path (not the bare "/") so it matches Supabase's allow list entry
  // https://app.poststreak.app/** (and the exact-path form). If it doesn't match,
  // Supabase silently falls back to its Site URL, which is the waitlist page.
  if (Platform.OS === 'web') return `${window.location.origin}/${AUTH_CALLBACK_PATH}`;
  // poststreak://auth/callback in dev-client and store builds (app.json "scheme")
  return Linking.createURL(AUTH_CALLBACK_PATH);
}

const failed = (detail?: string): GoogleSignInResult => ({
  status: 'error',
  message: detail ? `Could not sign in with Google: ${detail}` : 'Could not sign in with Google. Please try again.',
});

export async function signInWithGoogle(): Promise<GoogleSignInResult> {
  const supabase = getSupabase();

  if (Platform.OS === 'web') {
    const redirectTo = googleRedirectUrl();
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
    return error ? { status: 'error', message: error.message } : { status: 'redirecting' };
  }

  GoogleSignin.configure({
    webClientId: getGoogleWebClientId(),
    ...(Platform.OS === 'ios' ? { iosClientId: getGoogleIosClientId() } : {}),
  });

  let idToken: string | null;
  try {
    // Android: asks the person to update Google Play services if needed; always true on iOS.
    await GoogleSignin.hasPlayServices();
    const response = await GoogleSignin.signIn();
    if (response.type === 'cancelled') return { status: 'cancelled' };
    idToken = response.data.idToken;
  } catch (err) {
    if (isErrorWithCode(err)) {
      // Older Android versions report closing the sheet as an error; IN_PROGRESS means
      // a sign-in is already open, which the screen already shows.
      if (err.code === statusCodes.SIGN_IN_CANCELLED || err.code === statusCodes.IN_PROGRESS) {
        return { status: 'cancelled' };
      }
      if (err.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        return failed('Google Play services is not available on this device.');
      }
    }
    return failed(err instanceof Error ? err.message : undefined);
  }
  if (!idToken) return failed('Google did not return an ID token.');

  const { data, error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: idToken });
  if (error || !data.session) return failed(error?.message);
  return { status: 'signedIn' };
}
