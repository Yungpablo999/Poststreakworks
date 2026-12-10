import { isAuthError, isAuthRetryableFetchError } from '@supabase/supabase-js';
import { getSupabase } from './supabase';
import { normalizeEmail } from './email';

// App Review sign-in. Apple's reviewer can't receive our emailed sign-in code, so ONE
// account, named at build time by EXPO_PUBLIC_REVIEW_EMAIL, signs in with a password
// instead (supabase.auth.signInWithPassword). Every other email keeps the code path.
//
// - Unset or empty EXPO_PUBLIC_REVIEW_EMAIL: the feature is off, no password field anywhere.
// - The match is exact after trimming and lower-casing both sides (no "contains", no domain match).
// - The password is never in code or env: the founder sets it on the Supabase user and types it
//   into App Store Connect. It is never logged.

export type ReviewSignInResult = { status: 'signedIn' } | { status: 'error'; message: string };

export const REVIEW_LOGIN_MESSAGES = {
  missingPassword: 'Enter your password.',
  wrongPassword: 'That email and password do not match.',
  network: "Couldn't reach the server. Check your connection and try again.",
  unavailable: 'Password sign-in is not available for this email.',
  failed: "Couldn't sign in. Try again.",
} as const;

/** The review account's email (normalized), or null when the feature is off. */
export function getReviewEmail(raw: string | undefined = process.env.EXPO_PUBLIC_REVIEW_EMAIL): string | null {
  return normalizeEmail(raw ?? '');
}

/** True only for the exact review email (case and surrounding spaces ignored). */
export function isReviewEmail(email: string, reviewEmail: string | null = getReviewEmail()): boolean {
  if (!reviewEmail) return false;
  const typed = normalizeEmail(email);
  return typed !== null && typed === reviewEmail;
}

function mapError(err: unknown): string {
  if (isAuthRetryableFetchError(err) || err instanceof TypeError) return REVIEW_LOGIN_MESSAGES.network;
  if (isAuthError(err)) {
    if (err.code === 'invalid_credentials' || err.status === 400) return REVIEW_LOGIN_MESSAGES.wrongPassword;
  }
  return REVIEW_LOGIN_MESSAGES.failed;
}

/** Signs the review account in with its password. Refuses any other email without calling Supabase. */
export async function signInWithReviewPassword(
  email: string,
  password: string,
  reviewEmail: string | null = getReviewEmail(),
): Promise<ReviewSignInResult> {
  if (!isReviewEmail(email, reviewEmail)) return { status: 'error', message: REVIEW_LOGIN_MESSAGES.unavailable };
  if (!password) return { status: 'error', message: REVIEW_LOGIN_MESSAGES.missingPassword };

  const supabase = getSupabase();
  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email: reviewEmail as string, password });
    if (error) return { status: 'error', message: mapError(error) };
    if (!data?.session) return { status: 'error', message: REVIEW_LOGIN_MESSAGES.failed };
    return { status: 'signedIn' };
  } catch (err) {
    return { status: 'error', message: mapError(err) };
  }
}
