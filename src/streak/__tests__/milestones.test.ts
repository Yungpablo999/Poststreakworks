import fs from 'fs';
import path from 'path';
import { MILESTONES, MILESTONE_DAYS, dueMilestone, nextMilestone, runStart, shareText } from '../milestones';

const on = (currentDays: number, countedToday = true, today = '2026-12-22') => ({ currentDays, countedToday, today });

describe('dueMilestone', () => {
  it('celebrates every milestone day on the day', () => {
    for (const d of MILESTONE_DAYS) expect(dueMilestone(on(d), null)).toBe(d);
  });

  it('stays quiet with no streak and on ordinary days', () => {
    expect(dueMilestone(null, null)).toBeNull();
    for (const d of [0, 2, 4, 5, 6, 10, 13, 20, 99, 150, 364]) expect(dueMilestone(on(d), null)).toBeNull();
  });

  it('still celebrates a big day when the app is opened up to two days later', () => {
    expect(dueMilestone(on(8), null)).toBe(7);
    expect(dueMilestone(on(102), null)).toBe(100);
    expect(dueMilestone(on(103), null)).toBeNull();
  });

  it('shows each milestone once per streak', () => {
    const seen = { runStart: runStart(on(7))!, day: 7 };
    expect(dueMilestone(on(7), seen)).toBeNull();
    expect(dueMilestone(on(8, true, '2026-12-23'), seen)).toBeNull();
    expect(dueMilestone(on(7, false, '2026-12-23'), seen)).toBeNull(); // next morning, not posted yet
    expect(dueMilestone(on(14, true, '2026-12-29'), seen)).toBe(14);
  });

  it('celebrates again when a new streak gets there', () => {
    expect(dueMilestone(on(3), { runStart: '2026-10-01', day: 30 })).toBe(3);
  });
});

describe('runStart', () => {
  it('is the same day before and after posting today', () => {
    expect(runStart(on(3))).toBe('2026-12-20');
    expect(runStart(on(2, false))).toBe('2026-12-20');
    expect(runStart(on(0))).toBeNull();
  });
});

it('has a character picture and kind words for every milestone', () => {
  for (const d of MILESTONE_DAYS) {
    expect(fs.existsSync(path.join(__dirname, `../../../assets/streak/day-${d}.webp`))).toBe(true);
    const words = `${MILESTONES[d].title} ${MILESTONES[d].body} ${shareText(d)}`;
    expect(words).not.toMatch(/lose|lost|miss|break|don.t/i);
    expect(shareText(d)).toContain('https://poststreak.app');
  }
});

it('knows the next milestone', () => {
  expect(nextMilestone(1)).toBe(3);
  expect(nextMilestone(8)).toBe(14);
  expect(nextMilestone(365)).toBeNull();
});
