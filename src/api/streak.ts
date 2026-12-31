import { api } from './authFetch';
import { getSupabase } from '../auth/supabase';
import { activeCreator } from '../creators/activeCreator';
import { checkInToday, getCheckInStreak, hasRealCheckInStreak, setRealCheckInStreak, undoCheckInToday, forgetUnsavedTap, type CheckInStreak, type Persona } from '../data';
import { forgetDayZone, syncDayZone } from './accountZone';
import { checkInView, mapStreakRow, STREAK_COLUMNS, type StreakRow, type StreakSnapshot } from './streakMapping';
import { dayIn } from '../utils/dayZone';

export * from './streakMapping';

// The creator's real streak. The backend counts a day when a post is PUBLISHED (post now, or the
// scheduler publishing one): it updates the streak itself, so the app never calls
// /api/streak/update after a post. The app only reads the row (Row Level Security limits it to the
// signed-in user) and refreshes after a post. A check-in is a separate record (/api/checkin): it never
// adds a posting day, but the check-in card and calendar show both (checkInView).

export interface StreakState {
  loaded: boolean;
  loading: boolean;
  error: string | null;
  /** The posting streak: published posts only */
  snapshot: StreakSnapshot | null;
  /** Today's check-in could not be saved: what to tell the creator */
  checkInError: string | null;
}

const EMPTY: StreakState = { loaded: false, loading: false, error: null, snapshot: null, checkInError: null };
let state: StreakState = EMPTY;
/** Check-in days last read from the backend, kept when a later read fails */
let checkInDays: string[] = [];
/** Bumps on sign-out and when the owner moves to another creator, so an answer for the last creator is dropped */
let run = 0;
let inFlight: Promise<void> | null = null;
let lastLoadedAt = 0;
const listeners = new Set<() => void>();

const setState = (patch: Partial<StreakState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

export const getStreakState = () => state;
export function subscribeToStreak(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Sign-out, moving to another creator, test helper: forget everything, back to the sample check-in */
export function resetStreak() {
  inFlight = null;
  lastLoadedAt = 0;
  run++;
  checkInDays = [];
  forgetDayZone();
  setState(EMPTY);
  setRealCheckInStreak(null);
  undoCheckInToday(); // a tap made before signing in is not the next creator's
}

export async function fetchStreakRow(): Promise<StreakRow | null> {
  // The row is only readable by whoever owns it: an owner working on a creator gets it from the backend
  if (await activeCreator.current()) return (await api.get<{ streak?: StreakRow | null }>('/api/streak')).streak ?? null;
  const supabase = getSupabase();
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (!userId) throw new Error('Sign in to see your streak');
  const { data, error } = await supabase.from('user_streaks').select(STREAK_COLUMNS).eq('user_id', userId).maybeSingle();
  if (error) throw new Error(error.message);
  return (data ?? null) as StreakRow | null;
}

/** The days the creator checked in (up to a year). A failed read keeps the days already known. */
async function fetchCheckInDays(): Promise<string[]> {
  try {
    const { dates } = await api.get<{ dates?: unknown }>('/api/checkin');
    return Array.isArray(dates) ? dates.filter((d): d is string => typeof d === 'string') : checkInDays;
  } catch {
    return checkInDays;
  }
}

export function refreshStreak(): Promise<void> {
  if (inFlight) return inFlight;
  const mine = run;
  setState({ loading: true });
  inFlight = (async () => {
    try {
      const row = await fetchStreakRow();
      const [days] = await Promise.all([fetchCheckInDays(), syncDayZone()]);
      if (mine !== run) return;
      checkInDays = days;
      const snapshot = mapStreakRow(row);
      lastLoadedAt = Date.now();
      setState({ snapshot, loaded: true, loading: false, error: null });
      setRealCheckInStreak(checkInView(snapshot, row?.last_post_date?.slice(0, 10) ?? null, days));
    } catch (e) {
      if (mine === run) setState({ loading: false, loaded: true, error: e instanceof Error ? e.message : 'Could not load your streak' });
    } finally {
      if (mine === run) inFlight = null;
    }
  })();
  return inFlight;
}

/** True once the day has changed since the streak was loaded: yesterday's tick must not hide today's button */
export const isStreakFromAnotherDay = (now: Date = new Date()): boolean => state.snapshot !== null && state.snapshot.today !== dayIn(now);

/** Refreshes unless it was loaded in the last `maxAgeMs` (screens call this on mount) */
export function refreshStreakIfStale(maxAgeMs = 60_000): Promise<void> {
  if (state.loaded && !state.error && !isStreakFromAnotherDay() && Date.now() - lastLoadedAt < maxAgeMs) return Promise.resolve();
  return refreshStreak();
}

export type CheckInSyncResult = { ok: true } | { ok: false; error: string };

/**
 * Tells the backend the creator checked in today (POST /api/checkin). A check-in is NOT a post: the
 * backend records it separately and it never adds a streak day. Never throws: an older backend
 * without the route (404) or a dropped connection comes back as { ok: false }.
 */
export async function sendCheckIn(): Promise<CheckInSyncResult> {
  try {
    await api.post('/api/checkin', {});
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Could not save your check-in' };
  }
}

export const CHECK_IN_NOT_SAVED = "That check-in didn't save. Check your connection and tap again.";
const RETRY_AFTER_MS = 1500;

/** Saves today's check-in, trying twice. If it still fails the tick comes off, so it never looks saved when it isn't. */
async function saveCheckIn(): Promise<CheckInSyncResult> {
  const mine = run;
  if (!hasRealCheckInStreak()) {
    const { data } = await getSupabase().auth.getSession();
    if (!data.session) {
      forgetUnsavedTap();
      return { ok: true };
    } // demo mode: nothing to save it to
    await syncDayZone(); // a new creator's first check-in lands on their own day
  }
  if (mine !== run) return { ok: true }; // a tap for the last creator is never saved under the next one
  let result = await sendCheckIn();
  if (!result.ok) {
    await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));
    if (mine !== run) return result;
    result = await sendCheckIn();
  }
  if (mine !== run) return result;
  if (result.ok) {
    if (!hasRealCheckInStreak()) void refreshStreak();
    return result;
  }
  undoCheckInToday();
  setState({ checkInError: CHECK_IN_NOT_SAVED });
  return { ok: false, error: CHECK_IN_NOT_SAVED };
}

/** The save behind the last tap, so whoever offered the tap can wait for it */
let saving: Promise<CheckInSyncResult> = Promise.resolve({ ok: true });
export const checkInSaved = () => saving;

/**
 * The check-in tap: the local cheer first (instant), then the backend record for a signed-in creator.
 * Signed-out and demo mode stay fully local. Already checked in today does nothing.
 */
export function checkInAndSync(persona: Persona): CheckInStreak {
  const alreadyDone = getCheckInStreak(persona).checkedInToday;
  const result = checkInToday(persona);
  if (!alreadyDone) {
    setState({ checkInError: null });
    saving = saveCheckIn().catch(() => ({ ok: false as const, error: CHECK_IN_NOT_SAVED }));
  }
  return result;
}
