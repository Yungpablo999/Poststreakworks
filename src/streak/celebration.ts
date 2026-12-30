import AsyncStorage from '@react-native-async-storage/async-storage';
import { getStreakState, subscribeToStreak } from '../api/streak';
import { getSupabase } from '../auth/supabase';
import { activeCreator } from '../creators/activeCreator';
import { dueMilestone, runStart, type MilestoneDay, type SeenMilestone } from './milestones';

// Decides when a streak milestone is waiting to be celebrated. It watches the real streak
// (src/api/streak.ts) and remembers, per creator on this device, the last one shown.

export interface PendingCelebration {
  day: MilestoneDay;
  /** The streak right now (can be a day or two past the milestone) */
  currentDays: number;
}

const key = (userId: string) => `poststreak-streak-seen-v1:${userId}`;

let pending: PendingCelebration | null = null;
let mark: (() => Promise<void>) | null = null;
let checkId = 0;
const listeners = new Set<() => void>();
const set = (next: PendingCelebration | null, save: (() => Promise<void>) | null) => {
  if (!next && !pending) return;
  pending = next;
  mark = save;
  listeners.forEach((l) => l());
};

export const getPendingCelebration = () => pending;
export function subscribeToCelebration(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

async function readSeen(userId: string): Promise<SeenMilestone | null> {
  const raw = await AsyncStorage.getItem(key(userId));
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as SeenMilestone;
    return typeof v.day === 'number' && typeof v.runStart === 'string' ? v : null;
  } catch {
    return null;
  }
}

/** Looks at the current streak and queues its celebration if it hasn't been shown yet */
export async function checkForCelebration(): Promise<void> {
  const id = ++checkId;
  const { snapshot } = getStreakState();
  if (!snapshot) return set(null, null); // signed out, or not loaded yet
  // Most days aren't milestones: don't touch storage for them
  if (dueMilestone(snapshot, null) === null) return set(null, null);
  try {
    const { data } = await getSupabase().auth.getSession();
    const userId = (await activeCreator.current())?.id ?? data.session?.user.id;
    if (!userId) return;
    const day = dueMilestone(snapshot, await readSeen(userId));
    if (id !== checkId) return; // the streak changed while reading
    const start = runStart(snapshot);
    if (!day || !start) return set(null, null);
    if (pending?.day === day) return;
    set({ day, currentDays: snapshot.currentDays }, () => AsyncStorage.setItem(key(userId), JSON.stringify({ runStart: start, day })));
  } catch {
    // If the phone can't say whether it was shown, skip it: once too few is better than every time
  }
}

/** It is on screen: never show this one again. */
export function markCelebrationShown() {
  void mark?.().catch(() => undefined);
  mark = null;
}
export const clearCelebration = () => set(null, null);

/** Starts watching the streak. Returns a stop function. */
export function watchStreakCelebrations(): () => void {
  let last = getStreakState().snapshot;
  void checkForCelebration();
  return subscribeToStreak(() => {
    const { snapshot } = getStreakState();
    if (snapshot === last) return;
    last = snapshot;
    void checkForCelebration();
  });
}
