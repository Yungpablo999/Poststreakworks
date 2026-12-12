// App Review: with no account connected the composer must not look broken. It starts on
// "Save draft", says how to connect (not "select a platform"), and the caption can be copied.
import React from 'react';
import { act, type ReactTestRenderer } from 'react-test-renderer';
import { FREE_CREATOR, mount, visibleText } from './helpers/renderText';

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useReducedMotion: () => true,
  ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
}));
jest.mock('expo-font', () => ({ useFonts: () => [true, null], loadAsync: async () => undefined, isLoaded: () => true }));

const mockSetString = jest.fn(async (_text: string) => true);
jest.mock('expo-clipboard', () => ({ setStringAsync: (t: string) => mockSetString(t) }));

jest.mock('../api/platforms', () => ({
  ...jest.requireActual('../api/platforms'),
  platformsApi: { list: jest.fn(async () => []), disconnect: jest.fn(async () => undefined) },
}));

// Signed in: Supabase's initial "no session" event in tests would otherwise clear the platform list
jest.mock('../auth/session', () => ({ ...jest.requireActual('../auth/session'), onAuthChange: () => () => {} }));

(global as { fetch?: unknown }).fetch = jest.fn(() => Promise.reject(new Error('offline in tests')));
jest.setTimeout(120000);
jest.useFakeTimers({ advanceTimers: true, doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
afterAll(() => jest.clearAllTimers());

const settle = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 50));
  });
const button = (r: ReactTestRenderer, title: string) =>
  r.root.findAll((n) => n.props.title === title && typeof n.props.onPress === 'function')[0];
const modeSwitch = (r: ReactTestRenderer) =>
  r.root.findAll((n) => typeof n.props.mode === 'string' && typeof n.props.onChange === 'function')[0];

describe('Composer with no connected account', () => {
  it('starts on draft, explains how to connect, and copies the caption', async () => {
    const { PostComposerScreen } = require('../screens/PostComposerScreen');
    const r = await mount(React.createElement(PostComposerScreen, { ideaTitle: 'My first post', initialFormat: 'text', userProfile: FREE_CREATOR, onBack: () => {} }));
    await settle();
    await settle();

    expect(modeSwitch(r).props.mode).toBe('draft');
    expect(button(r, 'Save draft')).toBeDefined();
    expect(visibleText(r)).toContain('No account connected yet');

    // Switching to "Post now" with nothing connected says what to do
    await act(async () => {
      modeSwitch(r).props.onChange('now');
    });
    await act(async () => {
      await button(r, 'Post now').props.onPress();
    });
    expect(visibleText(r)).toContain('Connect an account in Settings, or save this as a draft');
    expect(visibleText(r)).not.toContain('Select at least one platform before scheduling');

    const caption = r.root.findAll((n) => typeof n.props.onChangeText === 'function' && typeof n.type !== 'string' && n.props.multiline)[0];
    await act(async () => {
      caption.props.onChangeText('Posting this one myself.');
    });
    await act(async () => {
      await button(r, 'Copy caption').props.onPress();
    });
    expect(mockSetString).toHaveBeenCalledWith('Posting this one myself.');
    act(() => r.unmount());
  });
});
