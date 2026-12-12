import { ApiError, api } from './authFetch';

// The creator's server-side Settings switches. Account and payment emails are always sent.
//
//   GET  /api/email/preferences -> { marketingOptOut, postingReminder, weeklyRecap, bestTimeSuggestions }
//   POST /api/email/preferences    body: any of those as booleans -> the same shape, as stored
//
// marketingOptOut is the "Product emails" switch inverted (tips, the welcome series, the weekly recap).
// postingReminder: the evening streak-at-risk email. weeklyRecap: the Monday recap email.
// bestTimeSuggestions: Schedule shows "your best time" from the creator's own posts.
// A backend that predates the three switches only answers marketingOptOut: they then read as on.

export const EMAIL_PREF_MESSAGES = {
  signedOut: 'Your session has expired. Sign in again.',
  network: "Couldn't reach PostStreak. Check your connection and try again.",
  generic: "Couldn't save that. Try again in a moment.",
} as const;

export interface EmailPreferencesApi {
  get: <T>(path: string) => Promise<T>;
  post: <T>(path: string, body?: unknown) => Promise<T>;
}

const PATH = '/api/email/preferences';

/** Anything but a clear `true` counts as subscribed (no row means opted in) */
export function toProductEmails(raw: unknown): boolean {
  return !(raw && typeof raw === 'object' && (raw as { marketingOptOut?: unknown }).marketingOptOut === true);
}

export type NotificationSwitch = 'postingReminder' | 'weeklyRecap' | 'bestTimeSuggestions';

export interface NotificationPrefs {
  productEmails: boolean;
  postingReminder: boolean;
  weeklyRecap: boolean;
  bestTimeSuggestions: boolean;
}

/** Anything but a clear `false` counts as on (no row means on) */
export function toNotificationPrefs(raw: unknown): NotificationPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    productEmails: toProductEmails(raw),
    postingReminder: r.postingReminder !== false,
    weeklyRecap: r.weeklyRecap !== false,
    bestTimeSuggestions: r.bestTimeSuggestions !== false,
  };
}

/** Every switch the server keeps for the creator */
export async function getNotificationPrefs(client: EmailPreferencesApi = api): Promise<NotificationPrefs> {
  return toNotificationPrefs(await client.get<unknown>(PATH));
}

/** Saves one switch and returns everything the backend stored */
export async function setNotificationSwitch(key: NotificationSwitch, on: boolean, client: EmailPreferencesApi = api): Promise<NotificationPrefs> {
  return toNotificationPrefs(await client.post<unknown>(PATH, { [key]: on }));
}

/** True when the creator receives product emails */
export async function getProductEmails(client: EmailPreferencesApi = api): Promise<boolean> {
  return toProductEmails(await client.get<unknown>(PATH));
}

/** Saves the choice and returns what the backend stored */
export async function setProductEmails(on: boolean, client: EmailPreferencesApi = api): Promise<boolean> {
  return toProductEmails(await client.post<unknown>(PATH, { marketingOptOut: !on }));
}

export function describeEmailPrefError(e: unknown): string {
  if (e instanceof ApiError) return e.status === 401 ? EMAIL_PREF_MESSAGES.signedOut : EMAIL_PREF_MESSAGES.generic;
  return EMAIL_PREF_MESSAGES.network;
}
