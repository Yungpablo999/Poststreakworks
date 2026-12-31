import { api, ApiError } from './authFetch';
import { deviceZone, setDayZone, type DayZone } from '../utils/dayZone';

// Tells the backend this phone's time zone (POST /api/account/timezone) and counts days in the zone it answers with.
// That is not always the zone we sent: a change waits for midnight, and only one a day is taken, so nobody loses or
// repeats a day by travelling. For a Studio owner working on a creator, the call is about that creator.

const PATH = '/api/account/timezone';
const ASK_AGAIN_MS = 6 * 60 * 60 * 1000;

let asked: { device: string | undefined; at: number } | null = null;
let running: Promise<void> | null = null;
/** Bumps when someone else comes on screen, so an answer for the last person is dropped */
let run = 0;

/** Sign-out, or moving to another creator */
export function forgetDayZone(): void {
  run++;
  asked = null;
  running = null;
  setDayZone(null);
}

function read(answer: unknown): DayZone | null {
  const { timezone, pendingTimezone, effectiveAt } = (answer ?? {}) as Record<string, unknown>;
  if (typeof timezone !== 'string') return null;
  const nextAt = typeof effectiveAt === 'string' ? Date.parse(effectiveAt) : NaN;
  return typeof pendingTimezone === 'string' && Number.isFinite(nextAt) ? { timezone, next: pendingTimezone, nextAt } : { timezone };
}

async function ask(device: string | undefined): Promise<DayZone | null> {
  try {
    return read(device ? await api.post(PATH, { timezone: device }) : await api.get(PATH));
  } catch (e) {
    if (!(e instanceof ApiError)) return null;
    if (e.status === 404) return { timezone: 'Africa/Lagos' }; // a backend from before time zones
    if (e.status === 503 && (e.body as { code?: unknown } | null)?.code === 'not_ready') return { timezone: 'Europe/London' };
    // It does not take this phone's name for its zone: use the one it has
    return e.status === 400 && device ? ask(undefined) : null;
  }
}

/** Never throws. With no answer the app keeps the zone it knew, or the phone's own, and asks again next time. */
export function syncDayZone(now: number = Date.now()): Promise<void> {
  if (running) return running;
  const device = deviceZone();
  if (asked && asked.device === device && now - asked.at < ASK_AGAIN_MS) return Promise.resolve();
  const mine = run;
  running = (async () => {
    const zone = await ask(device);
    if (mine !== run) return;
    running = null;
    if (!zone) return;
    setDayZone(zone);
    asked = { device, at: now };
  })();
  return running;
}
