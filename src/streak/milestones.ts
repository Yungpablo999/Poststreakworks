import { addDays, type StreakSnapshot } from '../api/streakMapping';

// The streak days worth stopping for. Each one has its own character (assets/streak/day-N.webp),
// shown full screen once per streak (src/components/streak/StreakCelebration.tsx).
//
// Only the creator's real streak counts (the backend's number of days in a row with a published
// post), never sample data. Always warm: nothing here mentions losing a streak.

export const MILESTONE_DAYS = [1, 3, 7, 14, 30, 50, 100, 200, 365] as const;
export type MilestoneDay = (typeof MILESTONE_DAYS)[number];

export interface Milestone {
  day: MilestoneDay;
  title: string;
  body: string;
  /** Night-sky background, top to bottom */
  sky: [string, string];
  /** The light behind the character */
  glow: string;
  confetti: string[];
}

export const MILESTONES: Record<MilestoneDay, Milestone> = {
  1: {
    day: 1,
    title: 'You started!',
    body: 'Day one is in. Every great streak begins right here.',
    sky: ['#1E1258', '#5B3EE8'],
    glow: '#C9BCFF',
    confetti: ['#FFD166', '#C9BCFF', '#F472B6', '#FFFFFF'],
  },
  3: {
    day: 3,
    title: 'Three in a row!',
    body: 'You’re finding your rhythm. It looks good on you.',
    sky: ['#1E1258', '#5B3EE8'],
    glow: '#D6CCFF',
    confetti: ['#FFD166', '#A99BFF', '#38BDF8', '#FFFFFF'],
  },
  7: {
    day: 7,
    title: 'A whole week!',
    body: 'Seven days of showing up. You’re on fire.',
    sky: ['#23071F', '#8E1F3A'],
    glow: '#FFB066',
    confetti: ['#FF7A3D', '#FFD166', '#FF4D6D', '#FFE8C2'],
  },
  14: {
    day: 14,
    title: 'Two weeks strong!',
    body: 'That’s real creator muscle. Keep lifting.',
    sky: ['#14114A', '#3F55DB'],
    glow: '#BFD0FF',
    confetti: ['#38BDF8', '#FFD166', '#A99BFF', '#FFFFFF'],
  },
  30: {
    day: 30,
    title: 'Thirty days!',
    body: 'A full month of posting. Bow down, everyone.',
    sky: ['#24124F', '#7443D6'],
    glow: '#FFE3A3',
    confetti: ['#FFD166', '#FFE8A8', '#A99BFF', '#FFFFFF'],
  },
  50: {
    day: 50,
    title: 'Fifty days. Lift-off!',
    body: 'Halfway to a hundred, and still climbing.',
    sky: ['#080C33', '#3547D6'],
    glow: '#B9C6FF',
    confetti: ['#FF7A3D', '#FFD166', '#38BDF8', '#FFFFFF'],
  },
  100: {
    day: 100,
    title: 'One hundred days!',
    body: 'A hundred days of showing up. That’s out of this world.',
    sky: ['#05030F', '#3A1783'],
    glow: '#D05CFF',
    confetti: ['#E04BFF', '#38BDF8', '#FFD166', '#FFFFFF'],
  },
  200: {
    day: 200,
    title: 'Two hundred days!',
    body: 'You’ve turned posting into something that shines.',
    sky: ['#1D1457', '#7A4FE0'],
    glow: '#BDF0FF',
    confetti: ['#7DE3FF', '#FFE27A', '#FF9AD5', '#A6F5C8'],
  },
  365: {
    day: 365,
    title: 'One whole year!',
    body: '365 days in a row. The throne is yours.',
    sky: ['#1F0A33', '#8A1F52'],
    glow: '#FFDF94',
    confetti: ['#FFD166', '#FF4D6D', '#FFE8A8', '#FFFFFF'],
  },
};

/** The last milestone this creator saw, and the first day of the streak it was for */
export interface SeenMilestone {
  runStart: string;
  day: number;
}

/** The first day of the current streak (YYYY-MM-DD), or null with no streak */
export function runStart(s: Pick<StreakSnapshot, 'currentDays' | 'countedToday' | 'today'>): string | null {
  if (s.currentDays < 1) return null;
  const last = s.countedToday ? s.today : addDays(s.today, -1);
  return addDays(last, -(s.currentDays - 1));
}

// A scheduled post can reach a big day while the app is closed, so the bigger ones still
// celebrate if the app is opened a day or two later. Days 1 and 3 are too close together for that.
const graceDays = (day: number) => (day >= 7 ? 2 : 0);

const dayGap = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;

/** The milestone to celebrate now, or null. A new streak celebrates its milestones afresh. */
export function dueMilestone(
  s: Pick<StreakSnapshot, 'currentDays' | 'countedToday' | 'today'> | null,
  seen: SeenMilestone | null,
): MilestoneDay | null {
  const start = s && runStart(s);
  if (!s || !start) return null;
  const day = [...MILESTONE_DAYS].reverse().find((d) => d <= s.currentDays);
  if (!day || s.currentDays - day > graceDays(day)) return null;
  // Two separate streaks always start at least two days apart, so a day's difference is the same one
  const sameRun = seen !== null && dayGap(seen.runStart, start) <= 1;
  return sameRun && seen.day >= day ? null : day;
}

export const nextMilestone = (day: number): MilestoneDay | null => MILESTONE_DAYS.find((d) => d > day) ?? null;

export const previousMilestone = (day: number): MilestoneDay | null => [...MILESTONE_DAYS].reverse().find((d) => d < day) ?? null;

export const shareText = (day: number) =>
  day === 1
    ? 'Day 1 of my posting streak. Here we go! Made with PostStreak: https://poststreak.app'
    : `I’ve posted ${day} days in a row! Made with PostStreak: https://poststreak.app`;
