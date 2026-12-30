// The Script screen asks Jarvis (POST /api/ai/script) for the script and for each rewrite.
import React from 'react';
import { act } from 'react-test-renderer';
import { FREE_CREATOR, mount, visibleText } from './helpers/renderText';

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useReducedMotion: () => true,
  ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
}));
jest.mock('expo-font', () => ({ useFonts: () => [true, null], loadAsync: async () => undefined, isLoaded: () => true }));

const mockAuthFetch = jest.fn();
jest.mock('../api/authFetch', () => ({ ...jest.requireActual('../api/authFetch'), authFetch: (...args: unknown[]) => mockAuthFetch(...args) }));

const mockDrafts = { create: jest.fn(), update: jest.fn(), list: jest.fn(async () => []), remove: jest.fn() };
jest.mock('../api/drafts', () => ({ ...jest.requireActual('../api/drafts'), draftsApi: mockDrafts }));

(global as { fetch?: unknown }).fetch = jest.fn(() => Promise.reject(new Error('offline in tests')));
jest.setTimeout(120000);
jest.useFakeTimers({ advanceTimers: true, doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
afterAll(() => jest.clearAllTimers());

const json = (body: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;
const FIRST = { hook: 'Jarvis hook one', body: 'Jarvis body one', cta: 'Jarvis ask one' };

const settle = () => act(async () => {
  await new Promise((done) => setTimeout(done, 50));
});

async function openScript(onOpenJarvisPro = jest.fn(), extra: object = {}) {
  const { ScriptScreen } = require('../screens/ScriptScreen');
  const r = await mount(
    React.createElement(ScriptScreen, { tier: 'free', userProfile: FREE_CREATOR, ideaTitle: 'Posting every day', onBack: () => {}, onOpenJarvisPro, ...extra }),
  );
  await settle();
  return r;
}
const rewriteButton = (r: Awaited<ReturnType<typeof openScript>>, part: string) =>
  r.root.findAll((n) => typeof n.props.onPress === 'function' && n.props.accessibilityLabel === `Rewrite the ${part} with Jarvis`)[0];
const inputValues = (r: Awaited<ReturnType<typeof openScript>>) =>
  r.root.findAll((n) => typeof n.props.onChangeText === 'function' && typeof n.type !== 'string').map((n) => n.props.value);

beforeEach(() => mockAuthFetch.mockReset());

describe('Script screen', () => {
  it('writes the script with Jarvis when it opens', async () => {
    mockAuthFetch.mockResolvedValueOnce(json(FIRST));
    const r = await openScript();
    expect(mockAuthFetch).toHaveBeenCalledWith('/api/ai/script', expect.objectContaining({ method: 'POST', body: { topic: 'Posting every day', seconds: 30 } }));
    expect(inputValues(r)).toEqual(expect.arrayContaining(['Jarvis hook one', 'Jarvis body one', 'Jarvis ask one']));
    act(() => r.unmount());
  });

  it('a new length writes the script again for that length, only when asked', async () => {
    const SHOTS = [{ from: 0, to: 4, show: 'Film the calendar', text: 'Day 1' }];
    mockAuthFetch.mockResolvedValueOnce(json(FIRST)).mockResolvedValueOnce(json({ ...FIRST, body: 'A longer body', shots: SHOTS }));
    const r = await openScript();
    const press = (match: (n: { props: Record<string, unknown> }) => boolean) =>
      act(async () => (r.root.findAll((n) => typeof n.props.onPress === 'function' && match(n as never))[0].props.onPress as () => void)());
    await press((n) => n.props.accessibilityLabel === '3 min');
    expect(mockAuthFetch).toHaveBeenCalledTimes(1);
    await press((n) => n.props.title === 'Write it for 3 min');
    await settle();
    expect(mockAuthFetch).toHaveBeenLastCalledWith('/api/ai/script', expect.objectContaining({ method: 'POST', body: { topic: 'Posting every day', seconds: 180 } }));
    expect(visibleText(r)).toContain('Film the calendar');
    act(() => r.unmount());
  });

  it('Save draft keeps the whole script on the server, and saving again updates it', async () => {
    mockDrafts.create.mockResolvedValue({ id: 'd1' });
    mockDrafts.update.mockResolvedValue({ id: 'd1' });
    mockAuthFetch.mockResolvedValueOnce(json(FIRST));
    const r = await openScript();
    const save = () => act(async () => (r.root.findAll((n) => typeof n.props.onPress === 'function' && /Save draft|Saved to drafts/.test(String(n.props.title)))[0].props.onPress as () => void)());
    const whole = { content: expect.stringContaining('Jarvis body one'), format: 'short_video' };
    await save();
    await settle();
    expect(mockDrafts.create).toHaveBeenCalledWith(whole);
    await save();
    await settle();
    expect(mockDrafts.create).toHaveBeenCalledTimes(1);
    expect(mockDrafts.update).toHaveBeenCalledWith('d1', whole);
    act(() => r.unmount());
  });

  it('a script opened from drafts is shown as saved, without writing or charging again', async () => {
    mockDrafts.update.mockResolvedValue({ id: 'd9' });
    const saved = { draftId: 'd9', title: 'Posting every day', hook: 'Kept hook', body: 'Kept body', lesson: 'Kept lesson', cta: 'Kept ask' };
    const r = await openScript(undefined, { saved });
    expect(mockAuthFetch).not.toHaveBeenCalled();
    expect(inputValues(r)).toEqual(expect.arrayContaining(['Kept hook', 'Kept body', 'Kept lesson', 'Kept ask']));
    await act(async () => (r.root.findAll((n) => typeof n.props.onPress === 'function' && n.props.title === 'Save draft')[0].props.onPress as () => void)());
    await settle();
    expect(mockDrafts.update).toHaveBeenLastCalledWith('d9', expect.objectContaining({ content: expect.stringContaining('Kept body') }));
    act(() => r.unmount());
  });

  it('a rewrite calls the API with the part and shows the new text', async () => {
    mockAuthFetch.mockResolvedValueOnce(json(FIRST)).mockResolvedValueOnce(json({ ...FIRST, hook: 'A sharper hook from Jarvis' }));
    const r = await openScript();
    await act(async () => {
      rewriteButton(r, 'hook').props.onPress();
    });
    await settle();
    expect(mockAuthFetch).toHaveBeenLastCalledWith('/api/ai/script', expect.objectContaining({
      method: 'POST',
      body: { topic: 'Posting every day', part: 'hook', current: FIRST },
    }));
    const values = inputValues(r);
    expect(values).toContain('A sharper hook from Jarvis');
    expect(values).not.toContain('Jarvis hook one');
    expect(values).toContain('Jarvis body one');
    act(() => r.unmount());
  });

  it('out of rewrites (429) shows the server’s message and keeps the script, with no Pro page', async () => {
    const onOpenJarvisPro = jest.fn();
    mockAuthFetch.mockResolvedValueOnce(json(FIRST)).mockResolvedValueOnce(json({ error: 'You have used all your rewrites for today.' }, 429));
    const r = await openScript(onOpenJarvisPro);
    await act(async () => {
      rewriteButton(r, 'body').props.onPress();
    });
    await settle();
    expect(visibleText(r)).toContain('You have used all your rewrites for today.');
    expect(inputValues(r)).toContain('Jarvis body one');
    expect(onOpenJarvisPro).not.toHaveBeenCalled();
    act(() => r.unmount());
  });

  it('signed out (401) says to sign in again', async () => {
    mockAuthFetch.mockResolvedValueOnce(json({ error: 'Unauthorized' }, 401));
    const r = await openScript();
    expect(visibleText(r)).toContain('Your session has expired. Sign in again.');
    act(() => r.unmount());
  });

  it('shows no canned script text and no rewrite counter', async () => {
    mockAuthFetch.mockResolvedValueOnce(json(FIRST));
    const r = await openScript();
    const text = visibleText(r);
    expect(text).not.toMatch(/rewrites? left|\d+ left|Swap in, free/);
    expect(inputValues(r).join(' ')).not.toMatch(/consistent as a creator|massive content plan/);
    act(() => r.unmount());
  });
});
