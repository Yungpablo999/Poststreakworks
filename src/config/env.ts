// Settings that come from the environment (.env, see .env.example).
//
// Expo only inlines process.env.EXPO_PUBLIC_* when each name is written out in
// full, so every variable is spelled out below rather than looked up by name.
//
// The backend URL and the Supabase settings have NO defaults on purpose: a build
// without them must fail loudly where the API or Supabase client is created,
// not quietly talk to the wrong server.

export class MissingEnvError extends Error {
  constructor(name: string) {
    super(`${name} is not set. Add it to .env (see .env.example) and restart Expo.`);
    this.name = 'MissingEnvError';
  }
}

function required(name: string, value: string | undefined): string {
  const v = (value ?? '').trim();
  if (!v) throw new MissingEnvError(name);
  return v;
}

const stripTrailingSlash = (v: string) => v.replace(/\/+$/, '');

/** Base URL of the PostStreak backend, e.g. https://poststreak.app (no trailing slash). Throws if unset. */
export function getApiUrl(): string {
  return stripTrailingSlash(required('EXPO_PUBLIC_API_URL', process.env.EXPO_PUBLIC_API_URL));
}

/**
 * Google OAuth client IDs for native Google sign-in (iOS and Android). Client IDs
 * are public, not secrets. The web client ID is what Google puts in the ID token's
 * audience for Supabase to check. The iOS client ID is needed on iOS only, so it is
 * read (and required) only when asked for. Throws if a needed one is unset.
 */
export function getGoogleWebClientId(): string {
  return required('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID', process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID);
}

export function getGoogleIosClientId(): string {
  return required('EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID', process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID);
}

/** Supabase project URL and anon (public) key. Throws if either is unset. */
export function getSupabaseConfig(): { url: string; anonKey: string } {
  return {
    url: stripTrailingSlash(required('EXPO_PUBLIC_SUPABASE_URL', process.env.EXPO_PUBLIC_SUPABASE_URL)),
    anonKey: required('EXPO_PUBLIC_SUPABASE_ANON_KEY', process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY),
  };
}
