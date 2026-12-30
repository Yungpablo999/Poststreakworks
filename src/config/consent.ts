import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Two choices the creator makes, saved on the device:
// - ai: may PostStreak send the content they choose to our AI partners?
//   (App stores require asking first.) Asked once, at the first AI action.
// - analytics: anonymous usage stats (PostHog). Off unless they switch it on.
// TODO (Ayo): also save these to the account once real accounts are live.

export type AiConsent = 'unknown' | 'granted' | 'declined';
type State = { loaded: boolean; ai: AiConsent; analytics: boolean; asking: boolean };

const KEY = 'poststreak-consent-v1';
/** A Studio owner answers for each of their creators: whose answer `ai` is ('' is the owner), and the others' */
let person = '';
let others: Record<string, AiConsent> = {};
let state: State = { loaded: false, ai: 'unknown', analytics: false, asking: false };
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

/** Called when the creator taps yes or no to AI, not when a saved choice is loaded */
let onAiChosen: ((allowed: boolean) => void) | null = null;
export function setAiChosenHandler(fn: typeof onAiChosen) {
  onAiChosen = fn;
}

/** For code outside React */
export const subscribeConsent = subscribe;
export const aiConsentGranted = () => state.ai === 'granted';

export function useConsent() {
  return useSyncExternalStore(subscribe, get, get);
}

const save = () => {
  AsyncStorage.setItem(KEY, JSON.stringify({ ai: state.ai, analytics: state.analytics, ...(person ? { person } : {}), ...(Object.keys(others).length ? { others } : {}) })).catch(() => {});
};

// Load saved choices when the app starts
const asAnswer = (v: unknown): AiConsent => (v === 'granted' || v === 'declined' ? v : 'unknown');
const loading = AsyncStorage.getItem(KEY)
  .then((raw) => {
    if (!raw) return set({ loaded: true });
    const saved = JSON.parse(raw) as Partial<State> & { person?: unknown; others?: unknown };
    person = typeof saved.person === 'string' ? saved.person : '';
    others = saved.others && typeof saved.others === 'object' ? Object.fromEntries(Object.entries(saved.others).map(([k, v]) => [k, asAnswer(v)])) : {};
    set({
      loaded: true,
      ai: asAnswer(saved.ai),
      analytics: saved.analytics === true,
    });
  })
  .catch(() => set({ loaded: true }));

// ─── Asking before AI ───────────────────────────────────────────────────────
let waiting: ((ok: boolean) => void)[] = [];

/**
 * Call before any AI action. Resolves true straight away if the creator has
 * agreed; otherwise shows the consent sheet once and resolves with their answer.
 */
export function requireAIConsent(): Promise<boolean> {
  if (state.ai === 'granted') return Promise.resolve(true);
  return new Promise((resolve) => {
    waiting.push(resolve);
    set({ asking: true });
  });
}

/** Called by the consent sheet */
export function answerAIConsent(ok: boolean, analytics: boolean) {
  set({ ai: ok ? 'granted' : 'declined', analytics, asking: false });
  save();
  // The usage-stats choice lives in the app's one consent store (src/consent), shared with Settings
  void consentStoreRef().set(analytics ? 'granted' : 'denied');
  const w = waiting;
  waiting = [];
  w.forEach((r) => r(ok));
  onAiChosen?.(ok);
}

/** The creator signed out: the next person on this device is asked for themselves */
export function forgetAIConsent() {
  person = '';
  others = {};
  set({ ai: 'unknown' });
  save();
}

/** The owner is working on this creator now (null: themselves). Each is asked once, and each answer stays theirs. */
export function aiConsentFor(creatorId: string | null) {
  const change = () => {
    const next = creatorId ?? '';
    if (next === person) return;
    const { [next]: theirs = 'unknown', ...rest } = { ...others, [person]: state.ai };
    others = rest;
    person = next;
    set({ ai: theirs });
    save();
  };
  if (state.loaded) change();
  else void loading.then(change);
}

/** Privacy settings toggles */
export function setAIConsent(ok: boolean) {
  set({ ai: ok ? 'granted' : 'declined' });
  save();
  onAiChosen?.(ok);
}
export function setAnalyticsConsent(ok: boolean) {
  set({ analytics: ok });
  save();
  void consentStoreRef().set(ok ? 'granted' : 'denied');
}

/** Run an AI action only once the creator has agreed */
export function withAIConsent(action: () => void) {
  requireAIConsent().then((ok) => {
    if (ok) action();
  });
}

/** Has the creator switched on anonymous usage stats? (for code outside React) */
export const analyticsAllowed = () => consentStoreRef().get() === 'granted';

// Loaded lazily so this file stays free of the session storage in tests
function consentStoreRef() {
  return (require('../consent/consentStore') as typeof import('../consent/consentStore')).consentStore;
}
