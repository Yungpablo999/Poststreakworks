import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Age check at sign-up: PostStreak is for creators 16 and over (see our Terms).
// We ask for the birth year only and keep just that, nothing more. If someone
// is under 16, this device remembers, so going back and picking a different
// year doesn't get round it.
// TODO (Hizy): send birthYear with the new account and refuse under-16
// sign-ups on the server too; this screen alone can be skipped.

export const MIN_AGE = 16;
export const thisYear = () => new Date().getFullYear();

// blockedUntil: the year they're sure to be 16, after which they can sign up
type State = { loaded: boolean; birthYear: number | null; blocked: boolean; blockedUntil: number | null };

const KEY = 'poststreak-age-v1';
let state: State = { loaded: false, birthYear: null, blocked: false, blockedUntil: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const get = () => state;

export function useAgeCheck() {
  return useSyncExternalStore(subscribe, get, get);
}

const save = () => {
  AsyncStorage.setItem(KEY, JSON.stringify({ birthYear: state.birthYear, blockedUntil: state.blockedUntil })).catch(() => {});
};

AsyncStorage.getItem(KEY)
  .then((raw) => {
    if (!raw) return set({ loaded: true });
    const saved = JSON.parse(raw) as Partial<State>;
    const until = typeof saved.blockedUntil === 'number' ? saved.blockedUntil : null;
    set({
      loaded: true,
      birthYear: typeof saved.birthYear === 'number' ? saved.birthYear : null,
      blockedUntil: until,
      blocked: until !== null && thisYear() < until,
    });
  })
  .catch(() => set({ loaded: true }));

/** A believable four-digit birth year */
export function isValidYear(year: number) {
  return Number.isInteger(year) && year >= thisYear() - 110 && year <= thisYear();
}

/**
 * Check a birth year. 'ask' means they turn 16 this year, so we need to know
 * whether their birthday has passed: call again with hadBirthday.
 */
export function checkBirthYear(year: number, hadBirthday?: boolean): 'ok' | 'under' | 'ask' {
  const age = thisYear() - year;
  let ok: boolean;
  if (age > MIN_AGE) ok = true;
  else if (age < MIN_AGE) ok = false;
  else if (hadBirthday === undefined) return 'ask';
  else ok = hadBirthday;

  if (ok) set({ birthYear: year, blocked: false, blockedUntil: null });
  // Younger: ask again in the year they turn 16. Turning 16 later this year:
  // ask again next year.
  else set({ birthYear: null, blocked: true, blockedUntil: age < MIN_AGE ? year + MIN_AGE : year + MIN_AGE + 1 });
  save();
  return ok ? 'ok' : 'under';
}

/** Design mode only: let the team try the check again */
export function resetAgeCheck() {
  set({ birthYear: null, blocked: false, blockedUntil: null });
  save();
}
