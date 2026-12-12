import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { analyticsAllowed } from './consent';
import { DESIGN_MODE } from './designMode';

// Anonymous usage stats for the creator journey (board step y4):
// sign-up started → sign-up finished → account connected → first post → week 2.
//
// - Sends nothing unless the creator switched on "anonymous usage stats" in the
//   consent screen, and nothing until a PostHog project key is set
//   (EXPO_PUBLIC_POSTHOG_KEY, EU region by default).
// - Sends no names, emails, captions or other content: only the event name, a
//   random id made on this device, and a few simple properties (counts, kinds).
// - Talks to PostHog's capture endpoint directly, so no extra library or
//   app rebuild is needed.

const KEY = process.env.EXPO_PUBLIC_POSTHOG_KEY ?? '';
const HOST = (process.env.EXPO_PUBLIC_POSTHOG_HOST || 'https://eu.i.posthog.com').replace(/\/$/, '');

export type JourneyEvent =
  | 'signup_started'
  | 'about_you_done'
  | 'about_you_skipped'
  | 'signup_completed'
  | 'platforms_connected'
  | 'post_created'
  | 'app_opened';

type Props = Record<string, string | number | boolean>;

const ID_KEY = 'poststreak-anon-id-v1';
const FIRST_KEY = 'poststreak-first-open-v1';
let anonId: string | null = null;
let firstOpen: number | null = null;

const randomId = () =>
  'anon-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);

async function ids() {
  if (anonId && firstOpen) return { anonId, firstOpen };
  try {
    const [id, first] = await Promise.all([AsyncStorage.getItem(ID_KEY), AsyncStorage.getItem(FIRST_KEY)]);
    anonId = id || randomId();
    firstOpen = first ? Number(first) : Date.now();
    if (!id) AsyncStorage.setItem(ID_KEY, anonId).catch(() => {});
    if (!first) AsyncStorage.setItem(FIRST_KEY, String(firstOpen)).catch(() => {});
  } catch {
    anonId = anonId || randomId();
    firstOpen = firstOpen || Date.now();
  }
  return { anonId: anonId!, firstOpen: firstOpen! };
}

/** Record one moment of the journey. Safe to call anywhere: it never throws. */
export async function track(event: JourneyEvent, props: Props = {}) {
  if (!KEY || !analyticsAllowed()) return;
  try {
    const { anonId: id, firstOpen: first } = await ids();
    const week = Math.floor((Date.now() - first) / (7 * 24 * 60 * 60 * 1000)) + 1;
    await fetch(`${HOST}/i/v0/e/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: KEY,
        event,
        distinct_id: id,
        properties: {
          ...props,
          platform: Platform.OS,
          week_since_first_open: week,
          // Team testing in design mode is kept apart from real creators
          design_mode: DESIGN_MODE,
          $process_person_profile: false,
        },
        timestamp: new Date().toISOString(),
      }),
    });
  } catch {
    // Stats must never get in the way of the app
  }
}
