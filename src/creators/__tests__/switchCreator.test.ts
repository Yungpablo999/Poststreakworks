// The real stores behind a switch: what is cleared, what is loaded, and what must never cross over.
import AsyncStorage from '@react-native-async-storage/async-storage';

const mockFetch = jest.fn();
const mockFrom = jest.fn();
let mockUser: { id: string } | null = { id: 'owner' };
const mockScheduled: { identifier: string; content: { body: string } }[] = [];
jest.mock('../../auth/supabase', () => ({
  getSupabase: () => ({
    from: (t: string) => mockFrom(t),
    auth: {
      getSession: async () => ({ data: { session: mockUser ? { access_token: 't', user: mockUser } : null } }),
      refreshSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  }),
}));
jest.mock('../../config/env', () => ({ ...jest.requireActual('../../config/env'), getApiUrl: () => 'https://api.test' }));
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: async () => ({ granted: true }),
  getAllScheduledNotificationsAsync: async () => [...mockScheduled],
  scheduleNotificationAsync: async (n: never) => void mockScheduled.push(n),
  cancelScheduledNotificationAsync: async (id: string) => void mockScheduled.splice(mockScheduled.findIndex((n) => n.identifier === id), 1),
  SchedulableTriggerInputTypes: { DATE: 'date' },
}));

import { creatorBrain } from '../../config/creatorBrain';
import { aiConsentGranted, forgetAIConsent, setAIConsent } from '../../config/consent';
import { scheduleFilmReminder } from '../../config/reminders';
import { getDrafts, getSavedHooks, saveDraft, toggleSavedHook } from '../../data';
import { draftsStore } from '../../hooks/useDrafts';
import { platformsStore } from '../../hooks/usePlatforms';
import { cachedIdeas, loadSessionIdeas } from '../../hooks/useIdeaBuffer';
import { ideaBehind } from '../../api/aiIdeas';
import { getQueueState, refreshQueue } from '../../api/queue';
import { getStreakState, refreshStreak } from '../../api/streak';
import { publishNow } from '../../api/posts';
import { getDrawing, kept } from '../../theme/appearance';
import { addCreator, creatorsView, getCreators, leftoversApi, refreshCreators, removeCreator, renameCreator, resetCreators } from '../../api/creators';
import { activeCreator } from '../activeCreator';
import { clearPersonState } from '../clearPerson';
import { SWITCH_MESSAGES, switchCreator, takeSwitchNotice } from '../switchCreator';

const ADA = { id: '11111111-1111-4111-8111-111111111111', name: 'Ada' };
const BEN = { id: '22222222-2222-4222-8222-222222222222', name: 'Ben' };
type Sent = { path: string; method: string; creator: string | undefined; body: unknown };
let sent: Sent[] = [];
/** The fake backend: every creator has one post, draft, account and idea with their own name on it */
let special: (s: Sent) => { status?: number; body: unknown } | Promise<{ status?: number; body: unknown }> | undefined = () => undefined;
const nameOf = (id?: string) => (id === ADA.id ? 'Ada' : id === BEN.id ? 'Ben' : 'Owner');
const post = (who: string) => ({ id: who, content: `${who} post`, platform: 'linkedin', status: 'scheduled', scheduled_at: new Date(Date.now() + 9e6).toISOString(), posted_at: null, error: null, created_at: null });
const list = (creators = [ADA, BEN], allowed = true) => ({ body: { allowed, limit: 8, creators } });
const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };

mockFetch.mockImplementation(async (url: string, init: RequestInit) => {
  const s: Sent = { path: url.replace('https://api.test', ''), method: init.method ?? 'GET', creator: (init.headers as Record<string, string>)['X-PostStreak-Creator'], body: init.body ? JSON.parse(String(init.body)) : undefined };
  sent.push(s);
  const who = nameOf(s.creator);
  const r = (await special(s)) ?? {
    body: s.path === '/api/posts' ? { posts: [post(who)] }
      : s.path === '/api/streak' ? { streak: { current_streak: who.length, longest_streak: 9, last_post_date: null, total_posts: who.length } }
      : s.path === '/api/drafts' ? { drafts: [{ id: who, content: who, platforms: [] }] }
      : s.path === '/api/platforms' ? { platforms: [{ platform: 'linkedin', expires_at: null }] }
      : s.path === '/api/ai/ideas' ? { ideas: [{ title: `${who} idea`, angle: '', hook: '' }] }
      : s.path === '/api/brain' ? { answers: null, learnFromPosts: true, aiPaused: false }
      : s.path === '/api/creators' ? list().body
      : {},
  };
  const status = r.status ?? 200;
  return { ok: status < 300, status, json: async () => r.body };
});
(global as { fetch?: unknown }).fetch = mockFetch;
const direct = () => {
  const rows = { data: [post('Owner')], error: null };
  const chain: Record<string, unknown> = { or: () => chain, order: () => chain, eq: () => chain, limit: async () => rows, maybeSingle: async () => ({ data: null, error: null }) };
  return { select: () => chain };
};

beforeEach(async () => {
  special = () => undefined;
  mockUser = { id: 'owner' };
  mockFrom.mockImplementation(direct);
  await activeCreator.current();
  await switchCreator(null);
  clearPersonState();
  resetCreators();
  forgetAIConsent();
  creatorBrain.signedIn('owner');
  await flush();
  takeSwitchNotice();
  mockScheduled.length = 0;
  sent = [];
  mockFrom.mockClear();
});

it('the owner reads straight from the database as before; a creator’s posts and streak come from the backend', async () => {
  await Promise.all([refreshQueue(), refreshStreak()]);
  expect(getQueueState().posts.map((p) => p.id)).toEqual(['Owner']);
  expect(sent.some((s) => s.path === '/api/posts' || s.path === '/api/streak')).toBe(false);
  await switchCreator(ADA);
  mockFrom.mockClear();
  await Promise.all([refreshQueue(), refreshStreak()]);
  expect(getQueueState().posts.map((p) => p.id)).toEqual(['Ada']);
  expect(getStreakState().snapshot?.totalPosts).toBe(3);
  expect(mockFrom).not.toHaveBeenCalled();
  expect(sent.filter((s) => s.path === '/api/posts').map((s) => s.creator)).toEqual([ADA.id]);
});

it('a switch clears everything the last person left in memory, exactly what sign-out clears, and redraws from Home', async () => {
  await switchCreator(ADA);
  const fill = async () => {
    await Promise.all([refreshQueue(), refreshStreak(), draftsStore.refresh(), platformsStore.refresh(), loadSessionIdeas('Food')]);
    saveDraft({ id: 'x', title: 'x', kind: 'post', format: 'Post' });
    toggleSavedHook({ line: 'hook', style: 'talking', idea: 'x' });
  };
  const left = () => [getQueueState().posts.length, getStreakState().snapshot, draftsStore.getSnapshot().drafts.length, platformsStore.getSnapshot().platforms.length, cachedIdeas('Food'), ideaBehind('Ada idea'), getDrafts().length, getSavedHooks().length];
  const empty = [0, null, 0, 0, undefined, undefined, 0, 0];
  await fill();
  expect(left()).not.toEqual(empty);
  Object.assign(kept, { currentScreen: 'composer', userProfile: { name: 'Ada', bio: 'Ada bio', tier: 'pro' } });
  const before = getDrawing();
  await switchCreator(BEN);
  expect(left()).toEqual(empty);
  expect(getDrawing()).toBe(before + 1);
  expect(kept).toMatchObject({ currentScreen: 'dashboard', userProfile: undefined, movedTo: { name: 'Ben', tier: 'pro' } });
  await fill();
  clearPersonState(); // sign-out
  expect(left()).toEqual(empty);
});

it('answers still on their way for the last person never land, and the next one’s load at once', async () => {
  await switchCreator(ADA);
  const waiting: (() => void)[] = [];
  special = (s) => (s.creator === ADA.id ? new Promise((ok) => waiting.push(() => ok(undefined as never))) : undefined);
  const late = Promise.allSettled([refreshQueue(), refreshStreak(), draftsStore.refresh(), platformsStore.refresh(), loadSessionIdeas('Food')]);
  await flush();
  await switchCreator(BEN);
  await Promise.all([refreshQueue(), draftsStore.refresh(), platformsStore.refresh()]);
  waiting.forEach((go) => go());
  await late;
  await flush();
  expect(getQueueState().posts.map((p) => p.id)).toEqual(['Ben']);
  expect(draftsStore.getSnapshot().drafts.map((d) => d.id)).toEqual(['Ben']);
  expect(cachedIdeas('Food')).toBeUndefined();
  expect(ideaBehind('Ada idea')).toBeUndefined();
});

it('posting to several platforms stops at a switch: the rest never go out as someone else', async () => {
  await switchCreator(ADA);
  let release: () => void = () => {};
  special = (s) => (s.path === '/api/post/now' ? new Promise((ok) => { release = () => ok({ body: { postId: '1' } }); }) : undefined);
  const posting = publishNow({ content: 'Hi', platforms: ['linkedin', 'threads'] });
  await flush();
  await switchCreator(BEN);
  release();
  expect((await posting).anyOk).toBe(false);
  expect(sent.filter((s) => s.path === '/api/post/now').map((s) => s.creator)).toEqual([ADA.id]);
});

it('each creator has their own answers and their own yes to AI, until sign-out', async () => {
  setAIConsent(true);
  await switchCreator(ADA);
  expect(creatorBrain.get()).toMatchObject({ owner: ADA.id, niches: [] });
  expect(aiConsentGranted()).toBe(false);
  await switchCreator(null);
  expect(creatorBrain.get().owner).toBe('owner');
  expect(aiConsentGranted()).toBe(true);
  forgetAIConsent();
  expect(aiConsentGranted()).toBe(false);
});

it('a film reminder set for a creator says whose it is, and goes with them', async () => {
  const at = new Date(Date.now() + 9e6);
  await scheduleFilmReminder(at, 'mine');
  await switchCreator(ADA);
  await scheduleFilmReminder(at, 'hers');
  await switchCreator(null);
  expect(mockScheduled.map((n) => n.content.body)).toEqual(['You planned to film “mine”.', 'For Ada: you planned to film “hers”.']);
  await refreshCreators();
  expect(await removeCreator(ADA)).toEqual({ ok: true });
  await flush();
  expect(mockScheduled.map((n) => n.content.body)).toEqual(['You planned to film “mine”.']);
});

describe('being taken back to the owner', () => {
  it.each([['creator_not_found', SWITCH_MESSAGES.gone], ['studio_plan_required', SWITCH_MESSAGES.ended]])('when the backend answers %s, once, saying why', async (code, why) => {
    await switchCreator(ADA);
    special = (s) => (s.creator ? { status: 403, body: { error: 'no', code } } : undefined);
    await Promise.allSettled([refreshQueue(), draftsStore.refresh()]);
    expect(activeCreator.peek()).toBeNull();
    expect(takeSwitchNotice()).toBe(why);
    expect(takeSwitchNotice()).toBeNull();
    expect(draftsStore.getSnapshot().error).toBeNull();
    expect(await AsyncStorage.getItem('poststreak-active-creator-v1')).toBeNull();
  });
  it('when the list no longer has them, Studio has ended, or the backend has no creators', async () => {
    for (const [answer, why] of [[list([BEN]), SWITCH_MESSAGES.gone], [list([ADA], false), SWITCH_MESSAGES.ended], [{ status: 404, body: null }, SWITCH_MESSAGES.gone]] as const) {
      special = (s) => (s.path === '/api/creators' ? answer : undefined);
      await switchCreator(ADA);
      await refreshCreators();
      expect(activeCreator.peek()).toBeNull();
      expect(takeSwitchNotice()).toBe(why);
    }
  });
  it('not when the connection is bad or the backend cannot check just now', async () => {
    await switchCreator(ADA);
    special = () => ({ status: 503, body: { code: 'creators_unavailable', error: 'Later' } });
    await Promise.allSettled([refreshQueue(), refreshCreators()]);
    expect(activeCreator.peek()).toEqual(ADA);
  });
});

describe('the list of creators', () => {
  it('shows to Studio, to nobody else, and not at all on an older backend', async () => {
    expect(creatorsView(getCreators(), false)).toBe('hidden'); // not known yet
    expect(creatorsView(getCreators(), true)).toBe('loading');
    const seen: string[] = [];
    for (const answer of [list([]), list([], false), list([ADA], false), { status: 404, body: null }]) {
      special = (s) => (s.path === '/api/creators' ? answer : undefined);
      await refreshCreators();
      seen.push(creatorsView(getCreators(), false));
    }
    expect(seen).toEqual(['ready', 'hidden', 'ended', 'hidden']);
  });
  it('adds, renames and removes; the calls are about the account, and removing the active one goes back to the owner', async () => {
    special = (s) => {
      if (s.path === '/api/creators' && s.method === 'POST') return { status: 201, body: { creator: { ...ADA, createdAt: 'x' } } };
      if (s.method === 'PATCH') return { body: { creator: { ...ADA, name: 'Ada B' } } };
      if (s.method === 'DELETE') return { body: { removed: true } };
      return s.path === '/api/creators' ? list([]) : undefined;
    };
    await refreshCreators();
    expect(await addCreator(' Ada ')).toEqual({ ok: true });
    expect(getCreators().creators).toEqual([ADA]);
    await switchCreator(ADA);
    await renameCreator(ADA.id, 'Ada B');
    expect(activeCreator.peek()).toEqual({ ...ADA, name: 'Ada B' });
    await removeCreator({ ...ADA, name: 'Ada B' });
    expect([getCreators().creators, activeCreator.peek(), takeSwitchNotice()]).toEqual([[], null, SWITCH_MESSAGES.removed('Ada B')]);
    const calls = sent.filter((s) => s.path.startsWith('/api/creators') && s.method !== 'GET');
    expect(calls.map((s) => [s.method, s.creator, s.body])).toEqual([['POST', undefined, { name: 'Ada' }], ['PATCH', undefined, { name: 'Ada B' }], ['DELETE', undefined, { confirm: 'DELETE' }]]);
  });
  it('keeps the creator when removing did not finish, and says the backend’s words', async () => {
    await refreshCreators();
    special = (s) => (s.method === 'DELETE' ? { status: 500, body: { error: 'We could not finish removing this creator.' } } : undefined);
    expect(await removeCreator(ADA)).toEqual({ ok: false, message: 'We could not finish removing this creator.' });
    expect(getCreators().creators).toEqual([ADA, BEN]);
  });
  it('after Studio ended, a creator’s queue is read and stopped by name while the owner stays themselves', async () => {
    expect(await leftoversApi.load(ADA.id)).toMatchObject({ posts: [{ id: 'Ada', title: 'Ada post' }], platforms: ['linkedin'] });
    await leftoversApi.cancelPost(ADA.id, 'Ada');
    await leftoversApi.disconnect(ADA.id, 'linkedin');
    expect(sent.map((s) => `${s.method} ${s.path}`)).toEqual(['GET /api/posts', 'GET /api/platforms', 'POST /api/post/cancel', 'POST /api/auth/disconnect']);
    expect(sent.every((s) => s.creator === ADA.id)).toBe(true);
    expect(activeCreator.peek()).toBeNull();
  });
});
