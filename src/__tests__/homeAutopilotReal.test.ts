// Home and Autopilot show only real state: Home's counts come from the streak row and the queue,
// and Autopilot's on/off switch is saved to the server the moment it is flipped.
import React from 'react';
import { act } from 'react-test-renderer';
import { FREE_CREATOR, mount, renderText, visibleText } from './helpers/renderText';

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useReducedMotion: () => true,
  ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
}));
jest.mock('expo-font', () => ({ useFonts: () => [true, null], loadAsync: async () => undefined, isLoaded: () => true }));

// Controlled real-data stores (the screens read them through their usual hooks)
const mockQueue = { posts: [] as unknown[], loading: false, loaded: true, error: null };
const mockStreak = { loaded: true, loading: false, error: null, snapshot: null as unknown };
jest.mock('../api/queue', () => ({ ...jest.requireActual('../api/queue'), getQueueState: () => mockQueue, refreshQueue: jest.fn(async () => undefined) }));
jest.mock('../api/streak', () => ({ ...jest.requireActual('../api/streak'), getStreakState: () => mockStreak, refreshStreakIfStale: jest.fn(async () => undefined) }));

const mockSaveConfig = jest.fn();
jest.mock('../api/autopilot', () => {
  const actual = jest.requireActual('../api/autopilot');
  return {
    ...actual,
    autopilotApi: {
      getConfig: jest.fn(async () => ({ topics: ['building in public'], platforms: ['linkedin'], frequency: 1, mode: 'suggest', enabled: false, last_run_at: null })),
      saveConfig: (c: unknown) => mockSaveConfig(c),
      run: jest.fn(),
    },
  };
});

(global as { fetch?: unknown }).fetch = jest.fn(() => Promise.reject(new Error('offline in tests')));
jest.setTimeout(120000);
jest.useFakeTimers({ advanceTimers: true, doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
afterAll(() => jest.clearAllTimers());

const dashboard = (props: Record<string, unknown> = {}) =>
  React.createElement(require('../screens/DashboardScreen').DashboardScreen, { tier: 'free', userPersona: 'new', userProfile: FREE_CREATOR, ...props });

const queuePost = (id: string, status: string, at: Date) => ({ id, title: id, platform: 'linkedin', time: '', status, dayKey: '', at: at.getTime(), error: null, cancellable: status === 'scheduled' });

describe('Home', () => {
  beforeEach(() => {
    mockQueue.posts = [];
    mockStreak.snapshot = null;
  });

  it('is day one for a creator with nothing yet, with no "best time" claim', async () => {
    const text = await renderText(dashboard());
    expect(text).toContain('DAY 1');
    expect(text).toContain('Plan your first post');
    expect(text).not.toMatch(/best time/i);
  });

  it('shows the creator’s real streak and queue once they have posted', async () => {
    mockStreak.snapshot = { currentDays: 4, week: Array(7).fill(false), todayIndex: 0, checkedInToday: true, longestDays: 4, totalPosts: 9, today: '2026-12-10' };
    mockQueue.posts = [queuePost('s', 'scheduled', new Date(Date.now() + 2 * 86400000))];
    const text = await renderText(dashboard());
    expect(text).toContain('Welcome back');
    expect(text).toContain('4-day streak');
    expect(text).toContain('9 posts published');
    expect(text).toContain('1 post scheduled');
    expect(text).toContain('Plan your next post');
    expect(text).not.toContain('DAY 1');
    // none of the sample "returning" Home
    expect(text).not.toMatch(/followers|Level \d|7:30 PM|Today’s brief/);
  });

  it('never shows the sample returning Home while sample data is off, even for a "returning" persona', async () => {
    const text = await renderText(dashboard({ userPersona: 'returning' }));
    expect(text).toContain('Plan your first post');
    expect(text).not.toMatch(/24\.8K|Level 12|Post at 7:30 PM/);
  });
});

describe('Autopilot', () => {
  beforeEach(() => mockSaveConfig.mockReset());

  const screen = () => React.createElement(require('../screens/AutopilotScreen').AutopilotScreen, { onBack: () => {} });
  const switchOf = (r: Awaited<ReturnType<typeof mount>>) => r.root.findByType(require('../components/PurpleGoldSwitch').PurpleGoldSwitch);

  it('says what the scheduled run really does and that it has not run', async () => {
    const r = await mount(screen());
    const text = visibleText(r);
    act(() => r.unmount());
    expect(text).toContain('Off. Nothing is written until you turn it on');
    expect(text).toContain('Hasn’t run yet');
  });

  it('saves the on/off switch to the server at once', async () => {
    mockSaveConfig.mockImplementation(async (c: object) => ({ ...c, last_run_at: null }));
    const r = await mount(screen());
    await act(async () => {
      switchOf(r).props.onValueChange(true);
    });
    expect(mockSaveConfig).toHaveBeenCalledWith(expect.objectContaining({ enabled: true, topics: ['building in public'], platforms: ['linkedin'] }));
    const text = visibleText(r);
    act(() => r.unmount());
    expect(text).toContain('Autopilot is on');
    expect(text).toContain('Once a day, Jarvis writes one post on one of your topics, saved as drafts for you to review.');
  });

  it('puts the switch back when the save fails', async () => {
    mockSaveConfig.mockRejectedValue(new TypeError('Failed to fetch'));
    const r = await mount(screen());
    await act(async () => {
      switchOf(r).props.onValueChange(true);
    });
    expect(switchOf(r).props.value).toBe(false);
    const text = visibleText(r);
    act(() => r.unmount());
    expect(text).toContain('Autopilot is off');
    expect(text).toMatch(/Couldn.t reach PostStreak/);
  });
});
