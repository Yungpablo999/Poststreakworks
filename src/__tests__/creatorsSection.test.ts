// The Creators section of the profile, the bar that says who you are working as, and what the profile hides meanwhile.
import React from 'react';
import { act, type ReactTestRenderer } from 'react-test-renderer';
import { FREE_CREATOR, mount, visibleText } from './helpers/renderText';

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => ({ ...require('react-native-reanimated/mock'), useReducedMotion: () => true, ReduceMotion: { System: 'system', Always: 'always', Never: 'never' } }));
jest.mock('expo-font', () => ({ useFonts: () => [true, null], loadAsync: async () => undefined, isLoaded: () => true }));
jest.mock('../auth/supabase', () => ({
  getSupabase: () => ({ auth: { getSession: async () => ({ data: { session: { access_token: 't', user: { id: 'owner' } } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } }),
}));

import { activeCreator } from '../creators/activeCreator';
import { switchCreator } from '../creators/switchCreator';
import { refreshCreators, resetCreators } from '../api/creators';
import { CreatorsSection } from '../components/creators/CreatorsSection';
import { CreatorFrame } from '../components/creators/CreatorFrame';

const ADA = { id: '11111111-1111-4111-8111-111111111111', name: 'Ada' };
const BEN = { id: '22222222-2222-4222-8222-222222222222', name: 'Ben' };
type Reply = { status?: number; body: unknown };
let reply: (method: string, path: string, body: unknown) => Reply | Promise<Reply> = () => ({ body: {} });
const sent: string[] = [];
(global as { fetch?: unknown }).fetch = jest.fn(async (url: string, init: RequestInit) => {
  const path = url.replace(/^https?:\/\/[^/]+/, '');
  sent.push(`${init.method} ${path}`);
  const r = await reply(init.method!, path, init.body ? JSON.parse(String(init.body)) : undefined);
  return { ok: (r.status ?? 200) < 300, status: r.status ?? 200, json: async () => r.body };
});
const list = (creators: object[], allowed = true, limit = 8): Reply => ({ body: { allowed, limit, creators } });
const settle = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); });
const button = (r: ReactTestRenderer, label: string | RegExp) =>
  r.root.findAll((n) => typeof n.props.onPress === 'function' && (typeof label === 'string' ? n.props.accessibilityLabel === label : label.test(String(n.props.accessibilityLabel ?? ''))))[0];
const press = async (r: ReactTestRenderer, label: string | RegExp) => {
  const b = button(r, label);
  if (!b) throw new Error(`no button: ${label}`);
  await act(async () => { b.props.onPress(); });
  await settle();
};
const type = (r: ReactTestRenderer, text: string) => act(async () => { r.root.findAll((n) => typeof n.props.onChangeText === 'function')[0].props.onChangeText(text); });
const show = async () => {
  const r = await mount(React.createElement(CreatorsSection));
  await settle();
  return r;
};

beforeEach(async () => {
  await activeCreator.current();
  await act(async () => { await switchCreator(null); resetCreators(); });
  reply = (m, p) => (p === '/api/creators' && m === 'GET' ? list([ADA, BEN]) : p === '/api/platforms' ? { body: { platforms: [] } } : { body: {} });
  sent.length = 0;
});

it('is not there for other plans or an older backend', async () => {
  for (const answer of [list([], false), { status: 404, body: null }]) {
    reply = () => answer;
    const r = await show();
    expect(visibleText(r)).toBe('');
    act(() => r.unmount());
  }
});

it('lists them, marks who you are working as, and moves to the one you tap', async () => {
  const r = await show();
  expect(visibleText(r)).toMatch(/Creators .*3 of 8.* You .* Ada .* Ben/);
  expect(button(r, /^Work as yourself/).props.accessibilityState).toMatchObject({ checked: true });
  await press(r, 'Work as Ada');
  expect(activeCreator.peek()).toEqual(ADA);
  expect(button(r, 'Work as Ada').props.accessibilityState).toMatchObject({ checked: true });
});

it('starts empty, and adds one by name', async () => {
  reply = (m, p) => (m === 'POST' ? { status: 201, body: { creator: ADA } } : p === '/api/creators' ? list([]) : { body: {} });
  const r = await show();
  expect(visibleText(r)).toContain('No creators yet');
  await press(r, 'Add a creator');
  await press(r, 'Add'); // nothing typed
  expect(sent.some((s) => s.startsWith('POST'))).toBe(false);
  await type(r, 'Ada');
  await press(r, 'Add');
  expect(button(r, 'Work as Ada')).toBeDefined();
  expect(visibleText(r)).not.toContain('No creators yet');
});

it('says when the plan is full instead of offering another', async () => {
  reply = () => list([ADA], true, 2);
  const r = await show();
  expect(button(r, 'Add a creator')).toBeUndefined();
  expect(visibleText(r)).toMatch(/Remove one to add another/);
});

it('asks before removing, says what goes, and only then deletes', async () => {
  const r = await show();
  await press(r, 'Change Ada');
  await press(r, 'Remove Ada');
  expect(visibleText(r)).toMatch(/permanently deletes Ada’s .*posts.*drafts.*connected accounts.*cannot be undone/i);
  expect(sent.some((s) => s.startsWith('DELETE'))).toBe(false);
  await press(r, 'Yes, remove Ada');
  expect(sent.filter((s) => s.startsWith('DELETE'))).toEqual([`DELETE /api/creators/${ADA.id}`]);
  expect(button(r, 'Work as Ada')).toBeUndefined();
});

it('renames, and shows what went wrong when it cannot', async () => {
  const r = await show();
  await press(r, 'Change Ada');
  await type(r, 'Ada B');
  reply = (m) => (m === 'PATCH' ? { status: 500, body: { error: 'Something went wrong. Try again in a moment.' } } : list([ADA, BEN]));
  await press(r, 'Save name');
  expect(visibleText(r)).toContain('Something went wrong');
  reply = (m) => (m === 'PATCH' ? { body: { creator: { ...ADA, name: 'Ada B' } } } : list([ADA, BEN]));
  await press(r, 'Save name');
  expect(button(r, 'Work as Ada B')).toBeDefined();
});

it('shows an error with a way to try again to someone who is on a creator', async () => {
  await act(async () => { await switchCreator(ADA); });
  reply = () => { throw new Error('offline'); };
  const r = await show();
  expect(visibleText(r)).toMatch(/Couldn't reach PostStreak/);
  reply = (_m, p) => (p === '/api/creators' ? list([ADA]) : { body: {} });
  await press(r, 'Try again');
  expect(button(r, 'Work as Ada')).toBeDefined();
});

it('after Studio ended: nobody to switch to, only the queue and accounts to stop, or the creator to remove', async () => {
  const post = { id: 'p1', content: 'Big news', platform: 'linkedin', status: 'scheduled', scheduled_at: new Date(Date.now() + 9e7).toISOString() };
  reply = (_m, p) => (p === '/api/creators' ? list([ADA], false) : p === '/api/posts' ? { body: { posts: [post] } } : p === '/api/platforms' ? { body: { platforms: [{ platform: 'tiktok', expires_at: null }] } } : { body: { success: true } });
  const r = await show();
  expect(visibleText(r)).toMatch(/Studio plan has ended/);
  for (const gone of [/^Work as/, 'Add a creator', 'Change Ada']) expect(button(r, gone)).toBeUndefined();
  await press(r, 'See what is planned for Ada');
  expect(visibleText(r)).toMatch(/Big news .*LinkedIn/);
  await press(r, /^Cancel this post: Big news/);
  await press(r, /^Yes, cancel this post: Big news/);
  expect(visibleText(r)).not.toContain('Big news');
  await press(r, 'Disconnect TikTok');
  await press(r, 'Yes, disconnect TikTok');
  expect(sent.filter((s) => s.startsWith('POST'))).toEqual(['POST /api/post/cancel', 'POST /api/auth/disconnect']);
  expect(visibleText(r)).toMatch(/Nothing scheduled/);
  expect(button(r, 'Remove Ada')).toBeDefined();
  expect(activeCreator.peek()).toBeNull();
});

it('every button is at least 44 points tall', async () => {
  const { StyleSheet } = require('react-native');
  const r = await show();
  await press(r, 'Change Ada');
  const small = r.root
    .findAll((n) => typeof n.type === 'string' && n.props.accessibilityRole && ['button', 'radio'].includes(n.props.accessibilityRole))
    .filter((n) => { const s = StyleSheet.flatten(n.props.style) ?? {}; return (s.minHeight ?? s.height ?? 0) < 44; })
    .map((n) => n.props.accessibilityLabel);
  expect(small).toEqual([]);
});

describe('the bar over the app', () => {
  const page = () => React.createElement(CreatorFrame, { show: true, children: React.createElement(require('react-native').Text, null, 'page') });
  it('says who you are working as, on every page, with one tap back', async () => {
    const r = await mount(page());
    expect(visibleText(r)).toBe('page');
    await act(async () => { await switchCreator(ADA); });
    expect(visibleText(r)).toMatch(/You’re working as Ada Switch back page/);
    await press(r, 'Back to your own profile');
    expect(visibleText(r)).toBe('page');
    expect(activeCreator.peek()).toBeNull();
  });
});

describe('the profile while working as a creator', () => {
  const { UserProfileModal } = require('../components/UserProfileModal');
  const sheet = (tab: string) => React.createElement(UserProfileModal, { visible: true, onClose: () => {}, onLogout: () => {}, onDeleteAccount: async () => null, initialSubTab: tab, initialProfile: { ...FREE_CREATOR, name: 'Ada', handle: '' } });
  it('leaves out what is only the owner’s, or would be lost: photo and name fields, emails, the voice, deleting the account', async () => {
    await act(async () => { await refreshCreators(); await switchCreator(ADA); });
    let r = await mount(sheet('profile'));
    await settle();
    expect(visibleText(r)).toMatch(/Ada’s profile/);
    expect(visibleText(r)).not.toMatch(/Photo|Username|What you make|About you/);
    expect(visibleText(r)).toMatch(/Creators/);
    act(() => r.unmount());
    sent.length = 0;
    r = await mount(sheet('settings'));
    await settle();
    expect(visibleText(r)).not.toMatch(/Product emails|Delete account|Your voice/);
    expect(visibleText(r)).toMatch(/Switch back to your own profile to delete your account/);
    expect(visibleText(r)).toMatch(/Sign out/);
    expect(sent.some((s) => s.includes('email/preferences'))).toBe(false);
    act(() => r.unmount());
  });
  it('the owner’s profile is as it was, and says deleting takes the creators too', async () => {
    await act(async () => { await refreshCreators(); });
    const r = await mount(sheet('settings'));
    await settle();
    await press(r, 'Delete account');
    expect(visibleText(r)).toMatch(/every creator you added/);
    act(() => r.unmount());
  });
});
