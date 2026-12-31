// Which calendar day it is for whoever is on screen. Check-ins and streaks are counted by the backend, in the time
// zone it holds for the account, so the app must cut its days at the same midnight. src/api/accountZone.ts tells the
// backend this phone's zone and puts the backend's answer here. This file has no app imports.

export interface DayZone {
  /** The zone the backend counts in now, e.g. Europe/London */
  timezone: string;
  /** A change on its way (someone travelled), and the moment it starts, in ms */
  next?: string | null;
  nextAt?: number | null;
}

let known: DayZone | null = null;
/** The backend's answer, or null when nobody is signed in */
export function setDayZone(zone: DayZone | null): void {
  known = zone;
}

/** The phone's own time zone */
export function deviceZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

const formats = new Map<string, Intl.DateTimeFormat | null>();
/** Writes a date as YYYY-MM-DD in the zone; null when this phone does not know the zone */
function format(zone: string): Intl.DateTimeFormat | null {
  let f = formats.get(zone);
  if (f === undefined) {
    try {
      f = new Intl.DateTimeFormat('en-CA', { timeZone: zone });
    } catch {
      f = null;
    }
    formats.set(zone, f);
  }
  return f;
}

/** The zone days are counted in at a moment. Until the backend has answered: the phone's own. */
export function dayZone(at: Date = new Date()): string {
  const changed = known?.next && known.nextAt != null && at.getTime() >= known.nextAt;
  const zone = changed ? known?.next : known?.timezone;
  if (zone && format(zone)) return zone;
  const device = deviceZone();
  return device && format(device) ? device : 'Europe/London';
}

/** The day a moment falls on, YYYY-MM-DD */
export const dayIn = (at: Date): string => format(dayZone(at))!.format(at);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** The moment a day (YYYY-MM-DD) starts, to the minute */
export function dayStart(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d);
  // Zones run from 14 hours ahead of UTC to 12 behind: halve that window until one minute is left
  let before = utc - 15 * HOUR;
  let from = utc + 13 * HOUR;
  while (from - before > MINUTE) {
    const middle = before + Math.floor((from - before) / 2 / MINUTE) * MINUTE;
    if (dayIn(new Date(middle)) >= day) from = middle;
    else before = middle;
  }
  return new Date(from);
}
