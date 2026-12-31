import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { MILESTONE_DAYS } from '../../streak/milestones';
import { addDays } from '../../api/streakMapping';
import { dayIn, setDayZone } from '../../utils/dayZone';
import { planWidget, widgetFace } from '../moods';

const at = (h: number, day = 22) => new Date(2026, 11, day, h, 30);
const streak = (currentDays: number, countedToday: boolean, now: Date, totalPosts = 40) => ({ currentDays, countedToday, today: dayIn(now), totalPosts });

describe('the ghost through the day', () => {
  it.each([[8, 'wave'], [14, 'idea'], [20, 'determined']])('not posted yet, %i:30 → %s', (h, art) => {
    const f = widgetFace(streak(12, false, at(h)), at(h));
    expect(f).toMatchObject({ art, title: '12 days', showMark: true, next: { day: 14, inDays: 2 } });
    expect(f.days.map((d) => d.state)).toEqual(['done', 'done', 'done', 'today']);
  });
  it('is happy once posted, and ticks today', () => {
    const f = widgetFace(streak(13, true, at(14)), at(14));
    expect(f).toMatchObject({ art: 'happy', title: '13 days', next: { day: 14, inDays: 1 } });
    expect(f.days.map((d) => d.state)).toEqual(['done', 'done', 'done', 'done']);
  });
  it('only ticks days that were in the streak', () => {
    expect(widgetFace(streak(2, true, at(14)), at(14)).days.map((d) => d.state)).toEqual(['none', 'none', 'done', 'done']);
  });
  it('says "1 day", not "1 days"', () => {
    expect(widgetFace(streak(1, true, at(14)), at(14)).title).toBe('1 day');
  });
});

describe('special days', () => {
  it.each([...MILESTONE_DAYS])('day %i shows its own character', (d) => {
    const f = widgetFace(streak(d, true, at(14)), at(14));
    expect(f).toMatchObject({ art: `day-${d}`, next: null });
  });
  it('waits for the post: the day after 7 is an ordinary morning', () => {
    expect(widgetFace(streak(7, false, at(8)), at(8)).art).toBe('wave');
  });
  it('has nothing more to unlock after a year', () => {
    expect(widgetFace(streak(400, true, at(14)), at(14)).next).toBeNull();
  });
});

describe('no streak', () => {
  it('invites a brand-new creator', () => {
    expect(widgetFace(streak(0, false, at(8), 0), at(8))).toMatchObject({ title: 'Day one?', art: 'excited', days: [] });
  });
  it('is warm to someone coming back', () => {
    expect(widgetFace(streak(0, false, at(8)), at(8))).toMatchObject({ title: 'Hey, you!', art: 'love', days: [] });
  });
  it('never blames anyone for missing a day', () => {
    const words = readFileSync(join(__dirname, '../moods.ts'), 'utf8').match(/(line|short|title): '[^']+'/g)!.join(' ');
    expect(words).not.toMatch(/lost|lose|miss|broke|abandon|fail|forgot|sad/i);
  });
});

describe('the plan for the next days', () => {
  it('changes by itself, in order, and never repeats the same picture twice in a row', () => {
    const now = at(8);
    const plan = planWidget(streak(12, true, now), now);
    expect(plan[0].date).toEqual(now);
    for (let i = 1; i < plan.length; i++) {
      expect(plan[i].date.getTime()).toBeGreaterThan(plan[i - 1].date.getTime());
      expect(plan[i].face).not.toEqual(plan[i - 1].face);
    }
    expect(plan.length).toBeLessThan(20);
  });
  it('turns to the new day at midnight in the account\'s own time zone', () => {
    setDayZone({ timezone: 'America/New_York' });
    try {
      const now = new Date('2026-12-29T20:00:00Z');
      const plan = planWidget(streak(12, true, now), now);
      expect(plan.map((p) => p.date.toISOString())).toContain('2026-12-30T05:00:00.000Z');
    } finally {
      setDayZone(null);
    }
  });
  it('drops the number once a whole streak day has gone by with no post it knows of', () => {
    const now = at(8);
    const s = streak(12, true, now);
    for (const { date, face } of planWidget(s, now)) {
      const alive = dayIn(date) <= addDays(s.today, 1);
      expect(face.title).toBe(alive ? '12 days' : 'Hey, you!');
    }
    expect(planWidget(s, now).at(-1)!.face.title).toBe('Hey, you!');
  });
});

it('has a picture for everything it can show', () => {
  const dir = join(__dirname, '../../../assets/widget');
  const art = ['wave', 'idea', 'determined', 'happy', 'sleepy', 'love', 'excited', 'mark'];
  for (const n of [...art, ...MILESTONE_DAYS.map((d) => `day-${d}`), ...MILESTONE_DAYS.slice(1).map((d) => `next-${d}`)])
    expect([n, existsSync(join(dir, `${n}.png`))]).toEqual([n, true]);
});
