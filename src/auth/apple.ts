import { Platform } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { getSupabase } from './supabase';

// Sign in with Apple through Supabase Auth (App Store guideline 4.8: it has to be
// offered next to Google sign-in). iOS only: Android and the web never show it.
//
// The Apple sheet returns an identity token (a JWT signed by Apple) that Supabase
// checks with signInWithIdToken. Against replay, Apple is given SHA-256(nonce) and
// Supabase the raw nonce: Supabase hashes it and compares with the token's claim.
//
// Apple shares the person's name only the first time they sign in to the app, so
// it is saved on the account then (user_metadata.full_name, read by profile.ts).
//
// A missing EXPO_PUBLIC_SUPABASE_* setting throws (MissingEnvError) before the
// Apple sheet opens, rather than being reported as an ordinary failure.

export type AppleSignInResult =
  | { status: 'signedIn' }
  /** The person closed the Apple sheet: say nothing. */
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

/** True only on iOS devices that offer Sign in with Apple. Never throws. */
export async function isAppleSignInAvailable(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

const toHex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/** A one-time random nonce (64 hex characters) and its SHA-256 in hex. */
export async function createNonce(): Promise<{ raw: string; hashed: string }> {
  const raw = toHex(Crypto.getRandomBytes(32));
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, raw);
  return { raw, hashed };
}

/** "Ada King Lovelace" from the parts Apple shares; '' when it shares none. */
export function appleFullName(name: AppleAuthentication.AppleAuthenticationFullName | null | undefined): string {
  if (!name) return '';
  return [name.givenName, name.middleName, name.familyName]
    .map((part) => (part ?? '').trim())
    .filter(Boolean)
    .join(' ');
}

const failed = (detail?: string): AppleSignInResult => ({
  status: 'error',
  message: detail ? `Could not sign in with Apple: ${detail}` : 'Could not sign in with Apple. Please try again.',
});

const errorCode = (err: unknown): unknown => (typeof err === 'object' && err !== null ? (err as { code?: unknown }).code : undefined);

export async function signInWithApple(): Promise<AppleSignInResult> {
  const supabase = getSupabase();
  const { raw, hashed } = await createNonce();

  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashed,
    });
  } catch (err) {
    if (errorCode(err) === 'ERR_REQUEST_CANCELED') return { status: 'cancelled' };
    return failed(err instanceof Error ? err.message : undefined);
  }
  if (!credential.identityToken) return failed('Apple did not return an identity token.');

  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: 'apple',
    token: credential.identityToken,
    nonce: raw,
  });
  if (error || !data.session) return failed(error?.message);

  // First sign-in only: keep the name Apple shared, unless the account already has one.
  const fullName = appleFullName(credential.fullName);
  const existingName = data.user?.user_metadata?.full_name;
  if (fullName && !(typeof existingName === 'string' && existingName.trim())) {
    const saved = await supabase.auth.updateUser({ data: { full_name: fullName } });
    // The sign-in itself worked: the profile then shows the email name instead.
    if (saved.error) console.warn('[auth] could not save the name from Apple:', saved.error.message);
  }
  return { status: 'signedIn' };
}
