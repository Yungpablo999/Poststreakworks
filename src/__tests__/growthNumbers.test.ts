// The Growth screen: only real numbers, "not known" never shown as 0, and no made-up measure (YouTube's rules).
import React from 'react';
import { Linking } from 'react-native';
import { act, type ReactTestRenderer } from 'react-test-renderer';
import { FREE_CREATOR, mount, visibleText } from './helpers/renderText';

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useReducedMotion: () => true,
  ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
}));
jest.mock('expo-font', () => ({ useFonts: () => [true, null], loadAsync: async () => undefined, isLoaded: () => true }));
const mockFetch = jest.fn();
jest.mock('../api/authFetch', () => ({ ...jest.requireActual('../api/authFetch'), authFetch: (...a: unknown[]) => mockFetch(...a) }));

(global as { fetch?: unknown }).fetch = jest.fn(() => Promise.reject(new Error('offline in tests')));
jest.setTimeout(120000);
jest.useFakeTimers({ advanceTimers: true, doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
afterAll(() => jest.clearAllTimers());

const { GrowthNumbersScreen } = require('../screens/GrowthNumbersScreen');
const { loadGrowth, readGrowth } = require('../api/growth') as typeof import('../api/growth');

const answer = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as unknown as Response;
const open = async (body: unknown, status = 200) => {
  mockFetch.mockResolvedValue(answer(body, status));
  const r = await mount(React.createElement(GrowthNumbersScreen, { onBack: () => undefined, userProfile: FREE_CREATOR }));
  await act(async () => undefined);
  return r;
};
const find = (r: ReactTestRenderer, label: RegExp) => r.root.findAll((n) => typeof n.props.onPress === 'function' && label.test(String(n.props.accessibilityLabel ?? '')))[0];

const post = (id: string, over = {}) => ({ id, text: `Post ${id}`, postedAt: '2027-02-08T10:00:00Z', link: `https://www.youtube.com/watch?v=${id}`, views: 340, likes: 12, comments: 1, ...over });
const youtube = {
  platform: 'youtube', checkedAt: '2027-02-10T09:00:00Z', pending: 0,
  thisWeek: { posts: 3, views: 540, likes: 20, comments: 4 }, lastWeek: { posts: 2, views: 1410, likes: 9, comments: 0 },
  best: { id: 'a', measure: 'views', value: 340, next: 120, different: 'It opens with a question.' }, posts: [post('a'), post('b')],
};
const instagram = {
  platform: 'instagram', checkedAt: '2027-02-10T09:00:00Z', pending: 2, best: null, posts: [post('i', { link: 'https://www.instagram.com/p/x/', views: null, likes: 1, comments: null })],
  thisWeek: { posts: 1, views: null, likes: 1, comments: null }, lastWeek: { posts: 0, views: null, likes: null, comments: null },
};
const ON = { on: true, platforms: [youtube, instagram], waiting: ['tiktok', 'linkedin'] };

describe('the Growth screen', () => {
  it('shows each platform’s own numbers, the two weeks, and the best post', async () => {
    const r = await open(ON);
    const text = visibleText(r);
    for (const part of ['YouTube', 'Numbers from YouTube', 'Last 7 days', '7 days before', '540', '1,410', '340 views · 12 likes · 1 comment', 'Your most viewed post in the last 30 days', '340 views. The next one has 120.', 'It opens with a question. It’s the only one here like that, which may be part of it.']) expect(text).toContain(part);
    expect(text).toContain('We can’t read numbers from TikTok and LinkedIn yet.');
    expect(text).toContain('2 posts are waiting for their first numbers.');
    act(() => r.unmount());
  });
  it('has no percentage, score or sum of two platforms', async () => {
    const r = await open(ON);
    const text = visibleText(r);
    expect(text).not.toMatch(/%|\bscore\b|times (your|more)|\bx\b/i);
    expect(text).not.toContain('541');
    act(() => r.unmount());
  });
  it('leaves out what the platform does not tell us, never 0', async () => {
    const r = await open({ ...ON, platforms: [instagram] });
    const text = visibleText(r);
    expect(text).not.toContain('Views');
    expect(text).not.toMatch(/0 (views|comments)/);
    expect(text).toMatch(/Likes 1 –/);
    act(() => r.unmount());
  });
  it('opens a post on its platform', async () => {
    const go = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
    const r = await open(ON);
    await act(async () => find(r, /^Post b.*Opens on YouTube$/).props.onPress());
    expect(go).toHaveBeenCalledWith('https://www.youtube.com/watch?v=b');
    act(() => r.unmount());
  });
  it('shows five posts, then all', async () => {
    const r = await open({ ...ON, platforms: [{ ...youtube, best: null, posts: 'abcdefg'.split('').map((id) => post(id)) }] });
    expect(visibleText(r)).not.toContain('Post g');
    await act(async () => find(r, /^Show all 7 posts$/).props.onPress());
    expect(visibleText(r)).toContain('Post g');
    act(() => r.unmount());
  });
  it('says plainly when it is off, paid, empty or broken, and tries again', async () => {
    for (const [body, words] of [
      [{ on: false, reason: 'off' }, /isn’t ready yet/], [{ on: false, reason: 'paid' }, /part of the paid plans/], [{ on: true, platforms: [], waiting: [] }, /Connect one in your profile/],
      [{ on: true, waiting: [], platforms: [{ ...youtube, posts: [], best: null }] }, /Nothing to show yet/],
    ] as const) {
      const r = await open(body);
      expect(visibleText(r)).toMatch(words);
      act(() => r.unmount());
    }
    const r = await open({ error: 'x' }, 503);
    expect(visibleText(r)).toMatch(/couldn’t load your numbers/);
    mockFetch.mockResolvedValue(answer(ON));
    await act(async () => find(r, /^Try again$/).props.onPress());
    expect(visibleText(r)).toContain('540');
    act(() => r.unmount());
  });
});

describe('reading the backend’s answer', () => {
  it('treats an older backend as not on yet, and a strange answer as an error', async () => {
    expect(await loadGrowth(async () => answer({}, 404))).toEqual({ on: false, reason: 'off' });
    for (const bad of [null, {}, 'x', { on: 'yes' }]) await expect(loadGrowth(async () => answer(bad))).rejects.toThrow();
  });
  it('keeps out broken rows, wrong links and a best post that is not in the list', () => {
    const g = readGrowth({ on: true, waiting: [1, 'tiktok'], platforms: [{ platform: 'myspace' }, null, {
      ...youtube, best: { ...youtube.best, id: 'zzz' },
      posts: [post('a', { link: 'https://evil.com/x', views: '12', likes: -1 }), post('b', { postedAt: 'soon' }), null, post('c', { link: 'javascript:alert(1)' })],
    }] });
    if (!g.on) throw new Error('should be on');
    expect(g.waiting).toEqual(['tiktok']);
    expect(g.platforms).toHaveLength(1);
    expect(g.platforms[0].best).toBeNull();
    expect(g.platforms[0].posts.map((p) => [p.id, p.link, p.views, p.likes])).toEqual([['a', null, null, null], ['c', null, 340, 12]]);
  });
});
