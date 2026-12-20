// The Caption screen shows only captions Jarvis wrote (POST /api/ai/compose, one call per option).
// Until they arrive it shows a loading state; if Jarvis can't be reached it shows the error and a
// "Try again" button, never the ready-made captions from getCaptionOptions.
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

const TOPIC = 'Posting every day';
const json = (body: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;
const settle = () => act(async () => {
  await new Promise((done) => setTimeout(done, 50));
});

// The canned captions the screen used to show first (default goal and tones)
const { getCaptionOptions } = require('../data');
const { AI_MESSAGES } = require('../api/ai');
const canned: { body: string }[] = getCaptionOptions(TOPIC, 'comments', ['Helpful', 'Honest'], 0);
const snippet = (body: string) => body.slice(0, 40);

async function openCaption() {
  const { CaptionScreen } = require('../screens/CaptionScreen');
  return mount(React.createElement(CaptionScreen, { tier: 'free', userProfile: FREE_CREATOR, ideaTitle: TOPIC, onBack: () => {} }));
}
const inputValues = (r: Awaited<ReturnType<typeof openCaption>>) =>
  r.root.findAll((n) => typeof n.props.onChangeText === 'function' && typeof n.type !== 'string').map((n) => n.props.value);

beforeEach(() => mockAuthFetch.mockReset());

describe('Caption screen', () => {
  it('shows a loading state, not canned captions, while Jarvis writes', async () => {
    mockAuthFetch.mockImplementation(() => new Promise(() => {}));
    const r = await openCaption();
    const text = visibleText(r);
    expect(text).toContain('Jarvis is writing your captions');
    canned.forEach((o) => expect(text).not.toContain(snippet(o.body)));
    expect(inputValues(r)).not.toEqual(expect.arrayContaining([canned[0].body]));
    act(() => r.unmount());
  });

  it('shows the captions Jarvis wrote once they arrive', async () => {
    mockAuthFetch.mockResolvedValue(json({ content: 'A caption Jarvis wrote' }));
    const r = await openCaption();
    await settle();
    expect(mockAuthFetch).toHaveBeenCalledWith('/api/ai/compose', expect.objectContaining({ method: 'POST' }));
    expect(visibleText(r)).toContain('A caption Jarvis wrote');
    expect(inputValues(r)).toEqual(expect.arrayContaining(['A caption Jarvis wrote']));
    canned.forEach((o) => expect(visibleText(r)).not.toContain(snippet(o.body)));
    act(() => r.unmount());
  });

  it('on failure shows the error and a retry, never canned captions', async () => {
    mockAuthFetch.mockRejectedValue(new TypeError('Network request failed'));
    const r = await openCaption();
    await settle();
    const text = visibleText(r);
    expect(text).toContain(AI_MESSAGES.network); // the existing error toast
    expect(text).toContain("Jarvis couldn't write captions this time.");
    canned.forEach((o) => expect(text).not.toContain(snippet(o.body)));
    expect(inputValues(r)).not.toEqual(expect.arrayContaining([canned[0].body]));

    // Try again asks Jarvis once more and shows what it writes
    mockAuthFetch.mockReset();
    mockAuthFetch.mockResolvedValue(json({ content: 'Second try from Jarvis' }));
    const retry = r.root.findAll((n) => typeof n.props.onPress === 'function' && n.props.accessibilityLabel === 'Try writing captions again')[0];
    await act(async () => {
      retry.props.onPress();
    });
    await settle();
    expect(mockAuthFetch).toHaveBeenCalled();
    expect(visibleText(r)).toContain('Second try from Jarvis');
    act(() => r.unmount());
  });
});
