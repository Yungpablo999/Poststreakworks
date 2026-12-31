import { addDays, type StreakSnapshot } from '../api/streakMapping';
import { dayIn, dayStart } from '../utils/dayZone';
import { MILESTONE_DAYS, nextMilestone, type MilestoneDay } from '../streak/milestones';

// What the home-screen widget says and shows, and when it changes. Pure: no phone code here.
//
// The widget can't read the backend. Each time the app has the creator's real streak it hands the
// phone a short plan of the next days (planWidget), and the phone switches pictures by itself.
// The plan never assumes a post it doesn't know about: once a day passes with none known, the number
// goes away and the ghost says a warm hello. Nothing here blames anyone for missing a day.

export type WidgetArt = 'wave' | 'idea' | 'determined' | 'happy' | 'sleepy' | 'love' | 'excited' | `day-${MilestoneDay}`;

export interface WidgetFace {
  title: string;
  line: string;
  /** A shorter line for the small widget */
  short: string;
  art: WidgetArt;
  /** Background, left to right */
  colors: string[];
  /** Beside the title: PostStreak's little ghost, when the title is a streak number */
  showMark: boolean;
  /** The last four days, today last. Empty when there is no streak. */
  days: { letter: string; state: 'done' | 'today' | 'none' }[];
  /** The next character, as a mystery shape, and how many days away it is */
  next: { day: MilestoneDay; inDays: number } | null;
}

type Look = Pick<WidgetFace, 'line' | 'short' | 'art' | 'colors'>;

const MORNING: Look = { line: 'Rise and post!', short: 'Rise and post!', art: 'wave', colors: ['#F0417A', '#FF7A45', '#FFC93D'] };
const AFTERNOON: Look = { line: 'I have an idea…', short: 'I have an idea…', art: 'idea', colors: ['#1570EF', '#17A8F5', '#5CE1E6'] };
const EVENING: Look = { line: 'Let’s cook. Now.', short: 'Let’s cook.', art: 'determined', colors: ['#C2185B', '#F0483E', '#FFB02E'] };
const NIGHT: Look = { line: 'Dreaming of views…', short: 'Zzz…', art: 'sleepy', colors: ['#0B0A2A', '#1B1552', '#2A1F7A'] };
const POSTED: Look = { line: 'You ate that.', short: 'You ate that.', art: 'happy', colors: ['#00875F', '#12B76A', '#A6EF67'] };
const AWAY: Look = { line: 'I saved your spot.', short: 'Spot saved.', art: 'love', colors: ['#FF4FA3', '#FF6C80', '#FF8A5C'] };
const NEW: Look = { line: 'I’m so ready.', short: 'I’m so ready.', art: 'excited', colors: ['#0E9384', '#22C7B0', '#B7F36B'] };

const SPECIAL: Record<MilestoneDay, Omit<Look, 'art' | 'short'>> = {
  1: { line: 'And we’re off!', colors: ['#3B1A94', '#6D3BE0', '#B78BFF'] },
  3: { line: 'Look at you!', colors: ['#1E3A9F', '#3F6BF0', '#7FB2FF'] },
  7: { line: 'We’re on FIRE.', colors: ['#3A0713', '#A3182F', '#FF6B2C'] },
  14: { line: 'So strong.', colors: ['#14114A', '#3F55DB', '#6FA8FF'] },
  30: { line: 'Bow down.', colors: ['#3B1A94', '#6D3BE0', '#B78BFF'] },
  50: { line: 'Lift-off!', colors: ['#0A0E3F', '#2231A0', '#3B55F0'] },
  100: { line: 'Not of this world.', colors: ['#14093B', '#4B1FB0', '#B02BE0'] },
  200: { line: 'Simply iconic.', colors: ['#1D1457', '#4A2FB5', '#7A4FE0'] },
  365: { line: 'All hail.', colors: ['#1F0A33', '#5A1545', '#8A1F52'] },
};

/** When the ghost changes, on the phone's own clock */
export const MOOD_HOURS = { morning: 5, afternoon: 12, evening: 18, night: 22 } as const;

const partOfDay = (hour: number) =>
  hour < MOOD_HOURS.morning || hour >= MOOD_HOURS.night
    ? 'night'
    : hour < MOOD_HOURS.afternoon ? 'morning' : hour < MOOD_HOURS.evening ? 'afternoon' : 'evening';

type Streak = Pick<StreakSnapshot, 'currentDays' | 'countedToday' | 'today' | 'totalPosts'>;

/** The widget at one moment, from the last streak the app knew about */
export function widgetFace(s: Streak, at: Date): WidgetFace {
  const today = dayIn(at);
  const last = s.currentDays > 0 ? (s.countedToday ? s.today : addDays(s.today, -1)) : null;
  const posted = last === today;
  if (last === null || (!posted && last !== addDays(today, -1))) {
    const isNew = s.totalPosts === 0 && s.currentDays === 0;
    return { ...(isNew ? NEW : AWAY), title: isNew ? 'Day one?' : 'Hey, you!', showMark: false, days: [], next: null };
  }

  const count = s.currentDays;
  const special = posted ? MILESTONE_DAYS.find((d) => d === count) : undefined;
  const part = partOfDay(at.getHours());
  const look: Look = special
    ? { ...SPECIAL[special], short: SPECIAL[special].line, art: `day-${special}` }
    : part === 'night' ? NIGHT
    : posted ? POSTED
    : part === 'morning' ? MORNING : part === 'afternoon' ? AFTERNOON : EVENING;

  const first = addDays(last, -(count - 1));
  const days = [3, 2, 1, 0].map((ago) => {
    const day = addDays(today, -ago);
    const letter = 'SMTWTFS'[new Date(`${day}T00:00:00Z`).getUTCDay()];
    return { letter, state: day >= first && day <= last ? ('done' as const) : ago === 0 ? ('today' as const) : ('none' as const) };
  });
  const upcoming = nextMilestone(count);
  return {
    ...look,
    title: `${count} ${count === 1 ? 'day' : 'days'}`,
    showMark: true,
    days,
    // On a special day the character of the day has the space to itself
    next: special || !upcoming ? null : { day: upcoming, inDays: upcoming - count },
  };
}

/** The next days of the widget: one entry each time something on it changes */
export function planWidget(s: Streak, now: Date): { date: Date; face: WidgetFace }[] {
  const times = [now];
  for (let d = 0; d <= 3; d++) {
    for (const hour of Object.values(MOOD_HOURS)) times.push(new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, hour));
    // The streak's own day ends at midnight in the account's time zone, which can differ from the phone's
    times.push(dayStart(addDays(dayIn(now), d + 1)));
  }
  const plan: { date: Date; face: WidgetFace }[] = [];
  for (const date of times.filter((t) => t >= now).sort((a, b) => a.getTime() - b.getTime())) {
    const face = widgetFace(s, date);
    if (plan.length === 0 || JSON.stringify(plan[plan.length - 1].face) !== JSON.stringify(face)) plan.push({ date, face });
  }
  return plan;
}
