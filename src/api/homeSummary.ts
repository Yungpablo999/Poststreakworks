import { nextPostLabel, type QueuePost } from './queueMapping';
import type { StreakSnapshot } from './streakMapping';

// What Home shows about the creator, built only from real data: the `user_streaks` row
// (src/api/streak.ts) and the post queue (src/api/queue.ts). Nothing here is estimated or
// made up: a number that is not known yet is left out, not guessed.

export interface HomeSummary {
  /** True once the creator has published, scheduled or drafted anything: Home stops being day one */
  hasActivity: boolean;
  /** Current run of days with a published post (0 when none is running) */
  streakDays: number;
  /** Posts the backend counted as published, all time */
  publishedCount: number;
  /** Scheduled posts still to go out */
  upcomingCount: number;
  /** Drafts waiting in the queue (autopilot "review first" lands here) */
  draftCount: number;
  /** e.g. "Tomorrow · 9:00 AM" for the next scheduled post, or null when nothing is planned */
  nextPostLabel: string | null;
}

export function buildHomeSummary(streak: StreakSnapshot | null, posts: QueuePost[], now: Date = new Date()): HomeSummary {
  const t = now.getTime();
  const upcoming = posts.filter((p) => p.status === 'scheduled' && p.at >= t).sort((a, b) => a.at - b.at);
  const draftCount = posts.filter((p) => p.status === 'draft').length;
  const postedInQueue = posts.filter((p) => p.status === 'posted').length;
  // The streak row counts every published post; the queue only looks back 90 days
  const publishedCount = Math.max(streak?.totalPosts ?? 0, postedInQueue);
  const streakDays = streak?.currentDays ?? 0;
  return {
    hasActivity: publishedCount > 0 || upcoming.length > 0 || draftCount > 0 || streakDays > 0,
    streakDays,
    publishedCount,
    upcomingCount: upcoming.length,
    draftCount,
    nextPostLabel: upcoming.length ? nextPostLabel(upcoming[0].at, now) : null,
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The short lines Home shows under "Welcome back", in order. Only counts that are above zero */
export function homeStatLines(s: HomeSummary): string[] {
  const lines: string[] = [];
  if (s.streakDays > 0) lines.push(`${s.streakDays}-day streak`);
  if (s.publishedCount > 0) lines.push(plural(s.publishedCount, 'post published', 'posts published'));
  if (s.upcomingCount > 0) lines.push(plural(s.upcomingCount, 'post scheduled', 'posts scheduled'));
  if (s.draftCount > 0) lines.push(plural(s.draftCount, 'draft to review', 'drafts to review'));
  return lines;
}

/** The body of Home's "Your schedule" row */
export function scheduleRowBody(s: HomeSummary): string {
  if (s.upcomingCount > 0) return `${plural(s.upcomingCount, 'post', 'posts')} scheduled · next ${s.nextPostLabel}`;
  if (s.draftCount > 0) return `Nothing scheduled yet · ${plural(s.draftCount, 'draft', 'drafts')} waiting`;
  return 'Nothing scheduled yet. Posts you plan will line up here.';
}
