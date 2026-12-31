const mockMaybeSingle = jest.fn();
const mockEq = jest.fn();
const mockSelect = jest.fn();
const mockFrom = jest.fn();
const mockGetSession = jest.fn();
const mockPost = jest.fn();
const mockGet = jest.fn();

jest.mock('../../auth/supabase', () => ({
  getSupabase: () => ({ from: mockFrom, auth: { getSession: mockGetSession } }),
}));
jest.mock('../authFetch', () => ({
  api: { post: (...args: unknown[]) => mockPost(...args), get: (...args: unknown[]) => mockGet(...args) },
}));
const mockSyncZone = jest.fn(async () => undefined);
jest.mock('../accountZone', () => ({ syncDayZone: () => mockSyncZone(), forgetDayZone: jest.fn() }));
jest.mock('../../mascot/mascot', () => ({ react: jest.fn() }));

import { getCheckInStreak, checkInToday, hasRealCheckInStreak } from '../../data';
import { checkInAndSync, checkInSaved, getStreakState, isStreakFromAnotherDay, sendCheckIn, refreshStreak, refreshStreakIfStale, resetStreak } from '../streak';
import { dayIn, setDayZone } from '../../utils/dayZone';

function mockRow(data: unknown, error: { message: string } | null = null) {
  mockMaybeSingle.mockResolvedValue({ data, error });
  mockEq.mockReturnValue({ maybeSingle: mockMaybeSingle });
  mockSelect.mockReturnValue({ eq: mockEq });
  mockFrom.mockReturnValue({ select: mockSelect });
}
const todayRow = (cur: number) => ({ current_streak: cur, longest_streak: cur, last_post_date: dayIn(new Date()), total_posts: cur });
const yesterdayRow = (cur: number) => ({
  current_streak: cur,
  longest_streak: cur,
  last_post_date: dayIn(new Date(Date.now() - 86400000)),
  total_posts: cur,
});

const daysAgo = (n: number) => dayIn(new Date(Date.now() - n * 86400000));
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

beforeEach(() => {
  jest.clearAllMocks();
  resetStreak();
  mockGet.mockResolvedValue({ success: true, dates: [] });
  mockGetSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } } });
});

describe('refreshStreak', () => {
  it('reads only the signed-in creator\'s own row and shows it on the check-in card', async () => {
    mockRow(todayRow(4));
    await refreshStreak();
    expect(mockFrom).toHaveBeenCalledWith('user_streaks');
    expect(mockEq).toHaveBeenCalledWith('user_id', 'u1');
    expect(getStreakState()).toMatchObject({ loaded: true, loading: false, error: null });
    expect(hasRealCheckInStreak()).toBe(true);
    const s = getCheckInStreak('new');
    expect(s.currentDays).toBe(4);
    expect(s.checkedInToday).toBe(true);
  });

  it('a creator with no row yet starts at zero (not the sample 17 days)', async () => {
    mockRow(null);
    await refreshStreak();
    expect(getCheckInStreak('returning').currentDays).toBe(0);
  });

  it('keeps the sample check-in and reports an error when the read fails', async () => {
    mockRow(null, { message: 'permission denied' });
    await refreshStreak();
    expect(getStreakState().error).toBe('permission denied');
    expect(hasRealCheckInStreak()).toBe(false);
  });

  it('does not read when signed out', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    await refreshStreak();
    expect(mockFrom).not.toHaveBeenCalled();
    expect(getStreakState().error).toMatch(/sign in/i);
  });

  it('resetStreak (sign-out) forgets the previous creator', async () => {
    mockRow(todayRow(6));
    await refreshStreak();
    resetStreak();
    expect(hasRealCheckInStreak()).toBe(false);
    expect(getStreakState().snapshot).toBeNull();
  });

  it('refreshStreakIfStale skips a fresh load', async () => {
    mockRow(todayRow(1));
    await refreshStreak();
    await refreshStreakIfStale(60_000);
    expect(mockFrom).toHaveBeenCalledTimes(1);
  });
});

describe('check-in without a post', () => {
  it('counts today on the check-in card, and leaves the posting streak alone', async () => {
    mockRow(yesterdayRow(5));
    await refreshStreak();
    expect(getCheckInStreak('new')).toMatchObject({ currentDays: 5, checkedInToday: false });
    const after = checkInToday('new');
    expect(after.checkedInToday).toBe(true);
    expect(after.currentDays).toBe(6);
    expect(getStreakState().snapshot).toMatchObject({ currentDays: 5, checkedInToday: false });
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('a real post later the same day takes over from the local tap', async () => {
    mockRow(yesterdayRow(5));
    await refreshStreak();
    checkInToday('new');
    mockRow(todayRow(6));
    await refreshStreak();
    const s = getCheckInStreak('new');
    expect(s.currentDays).toBe(6);
    expect(s.countedToday).toBe(true);
  });
});

describe('check-in (separate from a post day)', () => {
  it('sendCheckIn posts to /api/checkin and never to /api/streak/update', async () => {
    mockPost.mockResolvedValue({ success: true });
    expect(await sendCheckIn()).toEqual({ ok: true });
    expect(mockPost).toHaveBeenCalledWith('/api/checkin', {});
    expect(mockPost).not.toHaveBeenCalledWith('/api/streak/update', expect.anything());
  });

  it('sendCheckIn never throws: an older backend (404) or an offline phone keeps the local cheer', async () => {
    mockPost.mockRejectedValue(new Error('Request failed with status 404'));
    expect(await sendCheckIn()).toEqual({ ok: false, error: 'Request failed with status 404' });
  });

  it('a signed-in tap shows at once, is sent once, and adds no posting day', async () => {
    mockRow(yesterdayRow(5));
    await refreshStreak();
    mockPost.mockResolvedValue({ success: true });
    checkInAndSync('new');
    checkInAndSync('new'); // second tap the same day: nothing more is sent
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost).toHaveBeenCalledWith('/api/checkin', {});
    const s = getCheckInStreak('new');
    expect(s.checkedInToday).toBe(true);
    expect(s.currentDays).toBe(6);
    expect(getStreakState().snapshot?.currentDays).toBe(5);
  });

  it('signed out or demo mode stays fully local', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    checkInAndSync('new');
    await flush();
    expect(mockPost).not.toHaveBeenCalled();
    expect(getCheckInStreak('new').checkedInToday).toBe(true);
  });

  it('a failed backend call does not throw at the tap', async () => {
    mockRow(yesterdayRow(2));
    await refreshStreak();
    mockPost.mockRejectedValue(new Error('offline'));
    expect(() => checkInAndSync('new')).not.toThrow();
    await Promise.resolve();
  });
});

describe('check-ins are kept', () => {
  it('a check-in from before the app was closed is still ticked, with no post at all', async () => {
    mockRow(null);
    mockGet.mockResolvedValue({ dates: [daysAgo(0), daysAgo(1), daysAgo(2)] });
    await refreshStreak();
    expect(mockGet).toHaveBeenCalledWith('/api/checkin');
    expect(getCheckInStreak('new')).toMatchObject({ checkedInToday: true, currentDays: 3 });
    expect(getStreakState().snapshot?.currentDays).toBe(0);
  });

  it('check-in days and posting days join into one run on the card', async () => {
    mockRow({ current_streak: 2, longest_streak: 2, last_post_date: daysAgo(1), total_posts: 2 }); // yesterday and the day before
    mockGet.mockResolvedValue({ dates: [daysAgo(0), daysAgo(3)] });
    await refreshStreak();
    expect(getCheckInStreak('new').currentDays).toBe(4);
  });

  it('a gap ends the run', async () => {
    mockRow(null);
    mockGet.mockResolvedValue({ dates: [daysAgo(0), daysAgo(2)] });
    await refreshStreak();
    expect(getCheckInStreak('new').currentDays).toBe(1);
  });

  it('keeps the check-ins it already had when reading them fails', async () => {
    mockRow(null);
    mockGet.mockResolvedValue({ dates: [daysAgo(0)] });
    await refreshStreak();
    mockGet.mockRejectedValue(new Error('offline'));
    await refreshStreak();
    expect(getCheckInStreak('new').checkedInToday).toBe(true);
  });

  it('a tap before the streak has loaded is still sent for a signed-in creator', async () => {
    mockRow(null);
    mockPost.mockResolvedValue({ success: true });
    checkInAndSync('new');
    await flush();
    expect(mockPost).toHaveBeenCalledWith('/api/checkin', {});
  });

  it('counts days in the zone the backend answers with, and tells it the zone before a first check-in', async () => {
    const order: string[] = [];
    mockSyncZone.mockImplementation(async () => { order.push('zone'); setDayZone({ timezone: 'Pacific/Kiritimati' }); return undefined; });
    mockPost.mockImplementation(async (path: string) => { order.push(path); return {}; });
    mockRow(null);
    try {
      checkInAndSync('new');
      await flush();
      expect(order.slice(0, 2)).toEqual(['zone', '/api/checkin']);
      await refreshStreak();
      expect(getStreakState().snapshot?.today).toBe(new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Kiritimati' }).format(new Date()));
    } finally {
      setDayZone(null);
      mockSyncZone.mockImplementation(async () => undefined);
    }
  });

  it('a tap while the first load is on its way keeps its tick, even when that load read the days before it', async () => {
    let row!: (v: unknown) => void;
    mockRow(null);
    mockMaybeSingle.mockReturnValue(new Promise((r) => (row = r)));
    mockPost.mockResolvedValue({ success: true });
    const loading = refreshStreak();
    checkInAndSync('new');
    row({ data: null, error: null });
    await loading;
    expect(getCheckInStreak('new').checkedInToday).toBe(true);
  });

  it('yesterday\'s tick is not today\'s: the days are read again after midnight', async () => {
    mockRow(null);
    await refreshStreak();
    expect(isStreakFromAnotherDay()).toBe(false);
    expect(isStreakFromAnotherDay(new Date(Date.now() + 86400000))).toBe(true);
  });

  it('whoever offered the tap can learn whether it saved', async () => {
    mockRow(null);
    await refreshStreak();
    mockPost.mockResolvedValue({ success: true });
    checkInAndSync('new');
    expect(await checkInSaved()).toEqual({ ok: true });
  });

  it('tries again once, then takes the tick back and says so', async () => {
    jest.useFakeTimers();
    try {
      mockRow(null);
      await refreshStreak();
      mockPost.mockRejectedValue(new Error('offline'));
      checkInAndSync('new');
      await flush();
      expect(getCheckInStreak('new').checkedInToday).toBe(true);
      jest.runAllTimers();
      await flush();
      expect(mockPost).toHaveBeenCalledTimes(2);
      expect(getCheckInStreak('new').checkedInToday).toBe(false);
      expect(getStreakState().checkInError).toMatch(/didn't save/i);
      mockPost.mockResolvedValue({ success: true });
      checkInAndSync('new');
      await flush();
      expect(getStreakState().checkInError).toBeNull();
      expect(getCheckInStreak('new').checkedInToday).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it('an answer for the last creator never lands on the next one', async () => {
    mockRow(todayRow(9));
    const loading = refreshStreak();
    resetStreak();
    await loading;
    expect(hasRealCheckInStreak()).toBe(false);
  });
});
