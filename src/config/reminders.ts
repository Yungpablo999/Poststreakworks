import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { activeCreator } from '../creators/activeCreator';

// Daily check-in reminder (board step b7b): a gentle nudge at a time the
// creator picks, set on the phone itself, so it works without a server.
// Asked after their first check-in, not at app start.
// TODO (Ayo, b7a): server push and email reminders, which can skip the nudge
// on days they already checked in.

export const REMINDER_TIMES = [
  { label: 'Morning', hour: 9, minute: 0 },
  { label: 'Lunchtime', hour: 12, minute: 30 },
  { label: 'Evening', hour: 19, minute: 30 },
] as const;

export const remindersSupported = Platform.OS === 'ios' || Platform.OS === 'android';

type State = {
  loaded: boolean;
  enabled: boolean;
  hour: number;
  minute: number;
  /** They said "No thanks" to the offer after check-in */
  dismissed: boolean;
  /** The phone's notification permission was refused */
  blocked: boolean;
};

const KEY = 'poststreak-reminder-v1';
const CHANNEL = 'check-in';
let state: State = { loaded: false, enabled: false, hour: 19, minute: 30, dismissed: false, blocked: false };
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

export function useReminder() {
  return useSyncExternalStore(subscribe, get, get);
}

const save = () => {
  const { enabled, hour, minute, dismissed } = state;
  AsyncStorage.setItem(KEY, JSON.stringify({ enabled, hour, minute, dismissed })).catch(() => {});
};

AsyncStorage.getItem(KEY)
  .then((raw) => {
    if (!raw) return set({ loaded: true });
    const s = JSON.parse(raw) as Partial<State>;
    set({
      loaded: true,
      enabled: s.enabled === true,
      hour: typeof s.hour === 'number' ? s.hour : 19,
      minute: typeof s.minute === 'number' ? s.minute : 30,
      dismissed: s.dismissed === true,
    });
  })
  .catch(() => set({ loaded: true }));

if (remindersSupported) {
  // Show the nudge even if the app happens to be open
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export const timeLabel = (hour: number, minute: number) => {
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
};

async function askPermission() {
  if (Platform.OS === 'android') {
    // Android 13+ only shows the permission prompt once a channel exists
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Daily check-in',
      description: 'A gentle daily reminder to check in',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted || current.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) return true;
  if (!current.canAskAgain) return false;
  const asked = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
  return asked.granted;
}

// Film reminders (scheduleFilmReminder) carry this prefix, so changing the daily nudge leaves them alone
const FILM_PREFIX = 'film-';
/** One planned while working on a creator says whose video it is, and goes when that creator is removed */
const filmPrefix = (creatorId?: string) => (creatorId ? `${FILM_PREFIX}${creatorId}-` : FILM_PREFIX);

async function cancelDaily() {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(all.filter((n) => !n.identifier.startsWith(FILM_PREFIX)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
}

async function schedule(hour: number, minute: number) {
  await cancelDaily();
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Ready for today’s check-in?',
      body: 'One small step keeps your habit going. No pressure.',
    },
    // A daily repeat is a calendar trigger on iPhone and a daily trigger on Android
    trigger:
      Platform.OS === 'ios'
        ? { type: Notifications.SchedulableTriggerInputTypes.CALENDAR, hour, minute, repeats: true }
        : { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: CHANNEL },
  });
}

/** Turn the daily nudge on at this time. Returns false if the phone said no. */
export async function enableReminder(hour: number, minute: number) {
  if (!remindersSupported) return false;
  try {
    const ok = await askPermission();
    if (!ok) {
      set({ blocked: true, enabled: false });
      save();
      return false;
    }
    await schedule(hour, minute);
    set({ enabled: true, hour, minute, blocked: false, dismissed: false });
    save();
    return true;
  } catch {
    return false;
  }
}

export async function disableReminder() {
  set({ enabled: false });
  save();
  if (remindersSupported) await cancelDaily().catch(() => {});
}

/** "No thanks" to the offer after check-in: don't ask again */
export function dismissReminderOffer() {
  set({ dismissed: true });
  save();
}

/**
 * One nudge to film a planned video, at the time the creator picked. False when this device can't remind them
 * (the web, or notifications refused), so the screen never says a reminder is set when it isn't.
 */
export async function scheduleFilmReminder(at: Date, idea: string): Promise<boolean> {
  if (!remindersSupported || at.getTime() <= Date.now()) return false;
  const creator = activeCreator.peek();
  const planned = idea.trim() ? `you planned to film “${idea.trim().slice(0, 90)}”.` : 'you planned to film a video now.';
  try {
    if (!(await askPermission())) return false;
    await Notifications.scheduleNotificationAsync({
      // Two videos planned for the same minute each keep their own reminder
      identifier: `${filmPrefix(creator?.id)}${at.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
      content: { title: 'Time to film', body: creator ? `For ${creator.name}: ${planned}` : planned.replace('you', 'You') },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, ...(Platform.OS === 'android' ? { channelId: CHANNEL } : {}) },
    });
    return true;
  } catch {
    return false;
  }
}

/** Signing out: the next person on this phone must not get the last creator's film reminders. With an id: only that creator's. */
export async function cancelFilmReminders(creatorId?: string): Promise<void> {
  if (!remindersSupported) return;
  try {
    const all = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(all.filter((n) => n.identifier.startsWith(filmPrefix(creatorId))).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  } catch {
    // Nothing to cancel, or the phone would not say: signing out goes on
  }
}
