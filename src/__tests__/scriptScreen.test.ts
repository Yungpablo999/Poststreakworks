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

(global as { fetch?: unknown }).fetch = jest.fn(() => Promise.reject(new Error('offline in tests')));
jest.setTimeout(120000);
jest.useFakeTimers({ advanceTimers: true, doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
afterAll(() => jest.clearAllTimers());

const json = (body: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;
const FIRST = { hook: 'Jarvis hook one', body: 'Jarvis body one', cta: 'Jarvis ask one' };

const settle = () => act(async () => {
  await new Promise((done) => setTimeout(done, 50));
});

async function openScript(onOpenJarvisPro = jest.fn()) {
  const { ScriptScreen } = require('../screens/ScriptScreen');
  const r = await mount(
    React.createElement(ScriptScreen, { tier: 'free', userProfile: FREE_CREATOR, ideaTitle: 'Posting every day', onBack: () => {}, onOpenJarvisPro }),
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
    expect(mockAuthFetch).toHaveBeenCalledWith('/api/ai/script', { method: 'POST', body: { topic: 'Posting every day' } });
    expect(inputValues(r)).toEqual(expect.arrayContaining(['Jarvis hook one', 'Jarvis body one', 'Jarvis ask one']));
    act(() => r.unmount());
  });

  it('a rewrite calls the API with the part and shows the new text', async () => {
    mockAuthFetch.mockResolvedValueOnce(json(FIRST)).mockResolvedValueOnce(json({ ...FIRST, hook: 'A sharper hook from Jarvis' }));
    const r = await openScript();
    await act(async () => {
      rewriteButton(r, 'hook').props.onPress();
    });
    await settle();
    expect(mockAuthFetch).toHaveBeenLastCalledWith('/api/ai/script', {
      method: 'POST',
      body: { topic: 'Posting every day', part: 'hook', current: FIRST },
    });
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
