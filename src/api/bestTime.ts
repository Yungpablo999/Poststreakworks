import { api } from './authFetch';

// "Suggest my best time": the hour the creator most often published at, from their own
// published posts (no audience data, no guesses). Computed in the device's time zone.
//
//   GET /api/schedule/best-time?tz=<IANA zone> -> { enabled, hour: 0-23 | null, basedOn, minPosts, timeZone }
//
// enabled is the Settings switch; hour is null until the creator has published minPosts posts.

export interface BestTime {
  enabled: boolean;
  hour: number | null;
  basedOn: number;
  minPosts: number;
}

export interface BestTimeApi {
  get: <T>(path: string) => Promise<T>;
}

const count = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback);

/** Null for anything that isn't a best-time answer, so the screen keeps the general tip */
export function toBestTime(raw: unknown): BestTime | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.enabled !== 'boolean') return null;
  const hour = typeof r.hour === 'number' && Number.isInteger(r.hour) && r.hour >= 0 && r.hour <= 23 ? r.hour : null;
  return { enabled: r.enabled, hour: r.enabled ? hour : null, basedOn: count(r.basedOn, 0), minPosts: count(r.minPosts, 5) };
}

export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export async function getBestTime(client: BestTimeApi = api, timeZone: string = deviceTimeZone()): Promise<BestTime | null> {
  return toBestTime(await client.get<unknown>(`/api/schedule/best-time?tz=${encodeURIComponent(timeZone)}`));
}

/** 19 -> "7:00 PM", 0 -> "12:00 AM" (matches the app's other times) */
export function formatHour(hour: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:00 ${hour < 12 ? 'AM' : 'PM'}`;
}

// The Settings switch tells open screens to fetch again, so Schedule updates without a restart.
const listeners = new Set<() => void>();
export function onBestTimeSettingChanged(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
export function notifyBestTimeSettingChanged(): void {
  listeners.forEach((l) => l());
}
