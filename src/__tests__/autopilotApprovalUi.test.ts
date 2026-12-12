// Autopilot never posts what the creator has not seen: "Schedule after I approve" posts wait in
// "Waiting for your OK" (never shown as scheduled) until approved; that mode needs a connected
// account; and the connect screen claims only what PostStreak does (publish your own posts).
import React from 'react';
import { act, type ReactTestRenderer } from 'react-test-renderer';
import { FREE_CREATOR, mount, renderText, visibleText } from './helpers/renderText';

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useReducedMotion: () => true,
  ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
}));
jest.mock('expo-font', () => ({ useFonts: () => [true, null], loadAsync: async () => undefined, isLoaded: () => true }));

// The queue reads `posts` through Supabase; approve / reject go through api.post
const mockRows = { data: [] as unknown[] };
jest.mock('../auth/supabase', () => ({
  getSupabase: () => ({
    from: () => ({ select: () => ({ or: () => ({ order: () => ({ limit: async () => ({ data: mockRows.data, error: null }) }) }) }) }),
    auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) },
  }),
}));
const mockPost = jest.fn();
jest.mock('../api/authFetch', () => ({
  ...jest.requireActual('../api/createAuthFetch'),
  authFetch: jest.fn(),
  api: { get: jest.fn(async () => ({})), post: (...a: unknown[]) => mockPost(...a), patch: jest.fn(), delete: jest.fn() },
}));

// Connected accounts, as the backend lists them
const mockConnected = { list: [] as { platform: string }[] };
jest.mock('../api/platforms', () => ({
  ...jest.requireActual('../api/platforms'),
  platformsApi: { list: jest.fn(async () => mockConnected.list), disconnect: jest.fn(async () => undefined) },
}));

const mockSaveConfig = jest.fn();
const mockConfig = { current: {} as Record<string, unknown> };
jest.mock('../api/autopilot', () => ({
  ...jest.requireActual('../api/autopilot'),
  autopilotApi: {
    getConfig: jest.fn(async () => ({ ...mockConfig.current })),
    saveConfig: (c: unknown) => mockSaveConfig(c),
    run: jest.fn(),
  },
}));

(global as { fetch?: unknown }).fetch = jest.fn(() => Promise.reject(new Error('offline in tests')));
jest.setTimeout(120000);
jest.useFakeTimers({ advanceTimers: true, doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
afterAll(() => jest.clearAllTimers());

const settle = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 50));
  });
const byLabel = (r: ReactTestRenderer, label: string) =>
  r.root.findAll((n) => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function')[0];
const byTitle = (r: ReactTestRenderer, title: string) =>
  r.root.findAll((n) => n.props.title === title && typeof n.props.onPress === 'function')[0];

const future = new Date(Date.now() + 2 * 86400000).toISOString();
const WAITING = {
  id: 'w1',
  content: 'Shipping in public taught me one thing.\nThe second line is part of the full text.',
  platform: 'threads',
  status: 'awaiting_approval',
  scheduled_at: future,
  posted_at: null,
  error: null,
  created_at: new Date().toISOString(),
};

async function loadQueue(rows: unknown[]) {
  const q = require('../api/queue');
  q.resetQueue();
  mockRows.data = rows;
  await q.refreshQueue();
}

describe('Waiting for your OK', () => {
  const { AwaitingApprovalSection } = require('../components/schedule/AwaitingApprovalSection');
  beforeEach(async () => {
    mockPost.mockReset();
    await loadQueue([WAITING]);
  });

  it('shows the full text and platform, and never as scheduled', async () => {
    const text = await renderText(React.createElement(AwaitingApprovalSection));
    expect(text).toContain('Waiting for your OK');
    expect(text).toContain('Shipping in public taught me one thing. The second line is part of the full text.');
    expect(text).toContain('THREADS · NOT SCHEDULED YET');
    expect(text).toContain('only after you approve it');
    const q = require('../api/queue');
    expect(q.getQueueState().posts).toEqual([]);
    expect(q.buildScheduleSummary(q.getQueueState().posts).scheduledCount).toBe(0);
  });

  it('shows nothing when nothing is waiting', async () => {
    await loadQueue([]);
    expect(await renderText(React.createElement(AwaitingApprovalSection))).toBe('');
  });

  it('Approve schedules it and removes the card', async () => {
    mockPost.mockResolvedValue({ post: { id: 'w1', status: 'scheduled', scheduled_for: future } });
    const onToast = jest.fn();
    const r = await mount(React.createElement(AwaitingApprovalSection, { onToast }));
    await act(async () => {
      byLabel(r, 'Approve this post').props.onPress();
    });
    await settle();
    expect(mockPost).toHaveBeenCalledWith('/api/autopilot/approve', { postId: 'w1' });
    expect(visibleText(r)).not.toContain('Waiting for your OK');
    expect(onToast).toHaveBeenCalledWith(expect.stringMatching(/Approved/));
    expect(require('../api/queue').getQueueState().posts.map((p: { id: string; status: string }) => [p.id, p.status])).toEqual([['w1', 'scheduled']]);
    act(() => r.unmount());
  });

  it('Approve puts the card back and says why when the server refuses', async () => {
    const { ApiError } = jest.requireActual('../api/createAuthFetch');
    mockPost.mockRejectedValue(new ApiError(401, {}));
    const onToast = jest.fn();
    const r = await mount(React.createElement(AwaitingApprovalSection, { onToast }));
    await act(async () => {
      byLabel(r, 'Approve this post').props.onPress();
    });
    await settle();
    expect(visibleText(r)).toContain('Waiting for your OK');
    expect(onToast).toHaveBeenCalledWith('Your session has expired. Sign in again.');
    expect(require('../api/queue').getQueueState().posts).toEqual([]);
    act(() => r.unmount());
  });

  it('Discard asks first, then discards', async () => {
    mockPost.mockResolvedValue({ ok: true });
    const r = await mount(React.createElement(AwaitingApprovalSection));
    await act(async () => {
      byLabel(r, 'Discard this post').props.onPress();
    });
    expect(mockPost).not.toHaveBeenCalled();
    expect(visibleText(r)).toContain('Discard this post? It won’t be posted.');
    await act(async () => {
      byLabel(r, 'Yes, discard this post').props.onPress();
    });
    await settle();
    expect(mockPost).toHaveBeenCalledWith('/api/autopilot/reject', { postId: 'w1' });
    expect(visibleText(r)).not.toContain('NOT SCHEDULED YET');
    expect(visibleText(r)).toContain('Discarded');
    act(() => r.unmount());
  });

  it('Discard rolls back on a network error', async () => {
    mockPost.mockRejectedValue(new TypeError('Failed to fetch'));
    const r = await mount(React.createElement(AwaitingApprovalSection));
    await act(async () => {
      byLabel(r, 'Discard this post').props.onPress();
    });
    await act(async () => {
      byLabel(r, 'Yes, discard this post').props.onPress();
    });
    await settle();
    expect(visibleText(r)).toContain('NOT SCHEDULED YET');
    expect(visibleText(r)).toMatch(/Couldn.t reach PostStreak/);
    act(() => r.unmount());
  });

  it('appears on the Schedule screen, apart from the week', async () => {
    const text = await renderText(
      React.createElement(require('../screens/ScheduleScreen').ScheduleScreen, { tier: 'free', userPersona: 'new', userProfile: FREE_CREATOR }),
    );
    expect(text).toContain('Waiting for your OK');
    expect(text).toContain('The second line is part of the full text.');
  });
});

describe('Autopilot: Schedule after I approve', () => {
  const screen = () => React.createElement(require('../screens/AutopilotScreen').AutopilotScreen, { onBack: () => {} });
  beforeEach(() => {
    mockSaveConfig.mockReset();
    mockSaveConfig.mockImplementation(async (c: object) => c);
    mockConfig.current = { topics: ['building in public'], platforms: ['linkedin'], frequency: 1, mode: 'auto', enabled: false, last_run_at: null };
  });

  async function openAuto(connected: string[]) {
    mockConnected.list = connected.map((platform) => ({ platform, connected_at: null, username: null }));
    const { platformsStore } = require('../hooks/usePlatforms');
    platformsStore.reset();
    await platformsStore.refresh();
    const r = await mount(screen());
    await settle();
    return r;
  }

  it('says Jarvis writes posts and schedules each only after you approve it', async () => {
    const r = await openAuto(['linkedin']);
    const text = visibleText(r);
    act(() => r.unmount());
    expect(text).toContain('Schedule after I approve');
    expect(text).toContain('It is scheduled only after you approve it. Nothing is posted before you see it.');
    expect(text).not.toMatch(/Post for me|scheduled a few minutes after/);
  });

  it('blocks saving with no connected account and points to Settings or Review first', async () => {
    const r = await openAuto([]);
    // make a change so Save is enabled
    await act(async () => {
      byTitle(r, 'Save'); // exists
      r.root.findAll((n) => n.props.accessibilityLabel === 'Remove building in public' && typeof n.props.onPress === 'function')[0].props.onPress();
    });
    await act(async () => {
      byTitle(r, 'Save').props.onPress();
    });
    await settle();
    const text = visibleText(r);
    act(() => r.unmount());
    expect(mockSaveConfig).not.toHaveBeenCalled();
    expect(text).toContain('None of these accounts is connected');
    expect(text).toMatch(/Connect one of these accounts in Settings, or use Review first/);
  });

  it('blocks turning it on with no connected account', async () => {
    const r = await openAuto([]);
    await act(async () => {
      r.root.findByType(require('../components/PurpleGoldSwitch').PurpleGoldSwitch).props.onValueChange(true);
    });
    act(() => r.unmount());
    expect(mockSaveConfig).not.toHaveBeenCalled();
  });

  it('saves once a chosen platform is connected', async () => {
    const r = await openAuto(['linkedin']);
    await act(async () => {
      r.root.findByType(require('../components/PurpleGoldSwitch').PurpleGoldSwitch).props.onValueChange(true);
    });
    act(() => r.unmount());
    expect(mockSaveConfig).toHaveBeenCalledWith(expect.objectContaining({ mode: 'auto', enabled: true }));
  });
});

describe('Connect screen', () => {
  it('claims only publishing to your own account or Page', async () => {
    const { PLATFORMS } = require('../screens/PlatformConnectScreen');
    const all = PLATFORMS.map((p: { description: string }) => p.description).join(' | ');
    expect(all).not.toMatch(/group|repl|analytic|insight|growth|grow|follower|audience|reach/i);
    expect(PLATFORMS.find((p: { id: string }) => p.id === 'facebook').description).toMatch(/Page/);
    expect(PLATFORMS.find((p: { id: string }) => p.id === 'instagram').description).toMatch(/Professional/);
    const text = await renderText(React.createElement(require('../screens/PlatformConnectScreen').PlatformConnectScreen, { onBack: () => {}, onContinue: () => {}, onSkipLater: () => {} }));
    expect(text).not.toMatch(/Pages and groups|replies|post for you|analytics|growth/i);
    expect(text).toContain('publish the posts you write or approve');
  });
});
