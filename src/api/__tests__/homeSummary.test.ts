import { buildHomeSummary, homeStatLines, scheduleRowBody } from '../homeSummary';
import type { QueuePost } from '../queueMapping';
import type { StreakSnapshot } from '../streakMapping';

const NOW = new Date(2026, 11, 10, 12, 0); // Thu 10 Dec 2026, noon local

const post = (id: string, status: QueuePost['status'], at: Date): QueuePost => ({
  id,
  title: id,
  platform: 'linkedin',
  time: '',
  status,
  dayKey: '',
  at: at.getTime(),
  error: null,
  cancellable: status === 'scheduled',
});

const streak = (currentDays: number, totalPosts: number): StreakSnapshot => ({
  currentDays,
  week: Array(7).fill(false),
  todayIndex: 3,
  checkedInToday: false,
  longestDays: currentDays,
  totalPosts,
  today: '2026-12-10',
});

describe('buildHomeSummary', () => {
  it('is day one when nothing is loaded or nothing exists', () => {
    const s = buildHomeSummary(null, [], NOW);
    expect(s).toEqual({ hasActivity: false, streakDays: 0, publishedCount: 0, upcomingCount: 0, draftCount: 0, nextPostLabel: null });
    expect(buildHomeSummary(streak(0, 0), [], NOW).hasActivity).toBe(false);
    expect(homeStatLines(s)).toEqual([]);
  });

  it('a failed post alone does not end day one', () => {
    expect(buildHomeSummary(null, [post('f', 'failed', new Date(2026, 11, 9))], NOW).hasActivity).toBe(false);
  });

  it('counts real streak, published, scheduled and drafts', () => {
    const posts = [
      post('a', 'scheduled', new Date(2026, 11, 11, 9, 0)),
      post('b', 'scheduled', new Date(2026, 11, 14, 9, 0)),
      post('old', 'scheduled', new Date(2026, 11, 9, 9, 0)), // overdue: not "upcoming"
      post('d', 'draft', new Date(2026, 11, 9)),
      post('p', 'posted', new Date(2026, 11, 8)),
    ];
    const s = buildHomeSummary(streak(3, 12), posts, NOW);
    expect(s).toMatchObject({ hasActivity: true, streakDays: 3, publishedCount: 12, upcomingCount: 2, draftCount: 1 });
    expect(s.nextPostLabel).toMatch(/^Tomorrow · /);
    expect(homeStatLines(s)).toEqual(['3-day streak', '12 posts published', '2 posts scheduled', '1 draft to review']);
    expect(scheduleRowBody(s)).toMatch(/^2 posts scheduled · next Tomorrow/);
  });

  it('uses the queue when the streak row is missing', () => {
    const s = buildHomeSummary(null, [post('p', 'posted', new Date(2026, 11, 8))], NOW);
    expect(s.publishedCount).toBe(1);
    expect(homeStatLines(s)).toEqual(['1 post published']);
    expect(scheduleRowBody(s)).toBe('Nothing scheduled yet. Posts you plan will line up here.');
  });

  it('mentions waiting drafts when nothing is scheduled', () => {
    const s = buildHomeSummary(null, [post('d', 'draft', NOW), post('e', 'draft', NOW)], NOW);
    expect(scheduleRowBody(s)).toBe('Nothing scheduled yet · 2 drafts waiting');
  });
});
