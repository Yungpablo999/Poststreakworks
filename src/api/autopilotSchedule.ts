import type { AutopilotConfig } from './autopilot';

// What autopilot actually does on its own, in words, from the saved config. This mirrors the
// backend's scheduled run (poststreak-web src/lib/cron-dispatch.ts): while autopilot is on, every
// 24h / `frequency` hours it picks one of the topics and writes ONE post per chosen platform
// (drafts in "Review first"; in "Schedule after I approve" it waits for the creator's OK and is
// only scheduled once they approve it). It never posts
// more than each platform's daily limit. `last_run_at` is set by that run and by "Run now".

/** e.g. "Once a day", "Twice a day", "3 times a day" */
export function describeCadence(frequency: number): string {
  const n = Number.isFinite(frequency) && frequency >= 1 ? Math.min(5, Math.floor(frequency)) : 1;
  if (n === 1) return 'Once a day';
  if (n === 2) return 'Twice a day';
  return `${n} times a day`;
}

/** The on/off card's hint: what it will do, said plainly, from the saved setup */
export function describeAutopilotPlan(c: Pick<AutopilotConfig, 'enabled' | 'frequency' | 'mode' | 'platforms'>): string {
  if (!c.enabled) return 'Off. Nothing is written until you turn it on (Run now still works).';
  const per = c.platforms.length === 1 ? 'one post' : 'one post for each platform';
  const where = c.mode === 'auto' ? 'waiting for your OK before it is scheduled' : 'saved as drafts for you to review';
  return `${describeCadence(c.frequency)}, Jarvis writes ${per} on one of your topics, ${where}.`;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "Last ran 5 min ago" etc., or "Hasn't run yet". Never guesses: an unreadable date says nothing */
export function describeLastRun(lastRunAt: string | null, now: Date = new Date()): string | null {
  if (!lastRunAt) return 'Hasn’t run yet';
  const t = new Date(lastRunAt).getTime();
  if (Number.isNaN(t)) return null;
  const ago = Math.max(0, now.getTime() - t);
  if (ago < MINUTE) return 'Last ran just now';
  if (ago < HOUR) return `Last ran ${Math.floor(ago / MINUTE)} min ago`;
  if (ago < DAY) {
    const h = Math.floor(ago / HOUR);
    return `Last ran ${h} ${h === 1 ? 'hour' : 'hours'} ago`;
  }
  const d = Math.floor(ago / DAY);
  return `Last ran ${d} ${d === 1 ? 'day' : 'days'} ago`;
}
