import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { getSupabase } from './supabase';
import { resetQueue } from '../api/queue';
import { resetStreak } from '../api/streak';
import { forgetCreator } from '../api/purchases';

// Small helpers over the Supabase session for App.tsx.

/** The saved session (on the web this also finishes a Google redirect), or null when signed out. */
export async function getCurrentSession(): Promise<Session | null> {
  const { data } = await getSupabase().auth.getSession();
  return data.session;
}

/** Calls `fn` whenever the creator signs in or out (including on another tab). Returns an unsubscribe.
 *  No session does not mean signed out: opening the app offline gives none either. Only the event
 *  'SIGNED_OUT' does. */
export function onAuthChange(fn: (session: Session | null, event: AuthChangeEvent) => void): () => void {
  const { data } = getSupabase().auth.onAuthStateChange((event, session) => fn(session, event));
  return () => data.subscription.unsubscribe();
}

/** Signs out on this device only (Supabase's default would end every session). */
export async function signOut(): Promise<void> {
  try {
    await getSupabase().auth.signOut({ scope: 'local' });
  } finally {
    void forgetCreator(); // the next person must not see or restore this creator's subscription
  }
  resetQueue(); // the next person to sign in must not see this creator's posts
  resetStreak(); // ...or this creator's streak
}
