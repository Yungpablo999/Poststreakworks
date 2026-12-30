import { useEffect, useSyncExternalStore } from 'react';
import { api } from './authFetch';
import { onAuthChange } from '../auth/session';

// How much of their plan the creator has used, from the backend (GET /api/me): AI this week, and the Free plan's
// scheduled posts and repurposes. The ring (components/usage/UsageRing.tsx) draws it. Nothing here is counted on the
// phone, and nothing is shown until the backend really counts it.

export type UsageLine = { used: number; limit: number; resetsAt: string };
export type Usage = {
  /** AI credits as used / limit; null while the backend is not counting them */
  ai: (UsageLine & { period: 'week' | 'month' }) | null;
  scheduled: UsageLine | null;
  repurpose: UsageLine | null;
};

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

function line(used: unknown, limit: unknown, resetsAt: unknown): UsageLine | null {
  const u = num(used);
  const l = num(limit);
  if (u === null || !l || typeof resetsAt !== 'string' || Number.isNaN(Date.parse(resetsAt))) return null;
  return { used: Math.min(u, l), limit: l, resetsAt };
}

type Raw = {
  credits?: { enforced?: unknown; used?: unknown; allowance?: unknown; resetsAt?: unknown; period?: unknown };
  limits?: { scheduled?: Partial<UsageLine>; repurpose?: Partial<UsageLine> } | null;
};

/** The backend's answer, made safe to draw. An older backend, or one that is not counting, gives nulls. */
export function toUsage(raw: unknown): Usage {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Raw;
  const ai = r.credits?.enforced === true ? line(r.credits.used, r.credits.allowance, r.credits.resetsAt) : null;
  const of = (l?: Partial<UsageLine>) => (l ? line(l.used, l.limit, l.resetsAt) : null);
  return {
    ai: ai && { ...ai, period: r.credits?.period === 'week' ? 'week' : 'month' },
    scheduled: of(r.limits?.scheduled),
    repurpose: of(r.limits?.repurpose),
  };
}

/** 0 to 1 */
export const share = (l: UsageLine) => Math.min(1, l.used / l.limit);
/** Whole percent. Never shows 100% while something is left, or 0% once something is used */
export function percent(l: UsageLine): number {
  if (l.used >= l.limit) return 100;
  return l.used === 0 ? 0 : Math.min(99, Math.max(1, Math.round(share(l) * 100)));
}

/** "Resets Monday at 00:00" within a week, else "Resets 1 February" */
export function resetLabel(resetsAt: string, now: Date = new Date(), locale?: string): string {
  const at = new Date(resetsAt);
  if (at.getTime() - now.getTime() > 7 * 86_400_000) return `Resets ${at.toLocaleDateString(locale, { day: 'numeric', month: 'long' })}`;
  return `Resets ${at.toLocaleDateString(locale, { weekday: 'long' })} at ${at.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}`;
}

const NONE: Usage = { ai: null, scheduled: null, repurpose: null };
let state: { usage: Usage; loaded: boolean } = { usage: NONE, loaded: false };
/** Bumps at sign-out, so a late answer for the last creator is dropped */
let run = 0;
let inFlight: Promise<void> | null = null;
const listeners = new Set<() => void>();
const set = (next: typeof state) => {
  state = next;
  listeners.forEach((l) => l());
};

export function refreshUsage(): Promise<void> {
  if (inFlight) return inFlight;
  const mine = run;
  inFlight = api
    .get<unknown>('/api/me')
    .then((raw) => {
      if (mine === run) set({ usage: toUsage(raw), loaded: true });
    })
    // Keeps what was known: a ring that vanishes on a bad connection is worse than one a minute old
    .catch(() => undefined)
    .finally(() => {
      if (mine === run) inFlight = null;
    });
  return inFlight;
}

export function resetUsage() {
  run++;
  inFlight = null;
  set({ usage: NONE, loaded: false });
}

let watching = false;
export function useUsage(): Usage {
  const s = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
  useEffect(() => {
    if (!watching) {
      watching = true;
      onAuthChange((session) => {
        if (!session) resetUsage();
      });
    }
    void refreshUsage();
  }, []);
  return s.usage;
}
