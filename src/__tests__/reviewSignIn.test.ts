// App Review: Apple's reviewer can't receive the emailed code, so the one email named by
// EXPO_PUBLIC_REVIEW_EMAIL gets a password field on Sign in. Everyone else keeps the code.
import React from 'react';
import { act, type ReactTestRenderer } from 'react-test-renderer';
import { mount, visibleText } from './helpers/renderText';

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useReducedMotion: () => true,
  ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
}));
jest.mock('expo-font', () => ({ useFonts: () => [true, null], loadAsync: async () => undefined, isLoaded: () => true }));

(global as { fetch?: unknown }).fetch = jest.fn(() => Promise.reject(new Error('offline in tests')));
jest.setTimeout(120000);
jest.useFakeTimers({ advanceTimers: true, doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
afterAll(() => jest.clearAllTimers());

const REVIEW = 'review@poststreak.app';

type Props = {
  onSubmit?: jest.Mock;
  onPasswordSubmit?: jest.Mock;
  reviewEmail?: string | null;
};

async function open(props: Props) {
  const { SignInScreen } = require('../screens/SignInScreen');
  return mount(React.createElement(SignInScreen, { onCreateAccount: () => {}, ...props }));
}

const emailInput = (r: ReactTestRenderer) =>
  r.root.findAll((n) => n.props.accessibilityLabel === 'Email address' && typeof n.props.onChangeText === 'function')[0];
const passwordInput = (r: ReactTestRenderer) =>
  r.root.findAll((n) => n.props.testID === 'review-password' && typeof n.props.onChangeText === 'function')[0];
const button = (r: ReactTestRenderer, title: string) =>
  r.root.findAll((n) => n.props.title === title && typeof n.props.onPress === 'function')[0];

async function typeEmail(r: ReactTestRenderer, email: string) {
  await act(async () => {
    emailInput(r).props.onChangeText(email);
  });
}

describe('Sign in: App Review password path', () => {
  it('the review email gets a password field and signs in with it, no code is sent', async () => {
    const onSubmit = jest.fn();
    const onPasswordSubmit = jest.fn(async () => null);
    const r = await open({ onSubmit, onPasswordSubmit, reviewEmail: REVIEW });
    await typeEmail(r, 'Review@PostStreak.app');
    expect(passwordInput(r)).toBeDefined();
    expect(button(r, 'Send me a code')).toBeUndefined();
    await act(async () => {
      passwordInput(r).props.onChangeText('pw-123');
    });
    await act(async () => {
      button(r, 'Sign in').props.onPress();
    });
    expect(onPasswordSubmit).toHaveBeenCalledWith('Review@PostStreak.app', 'pw-123');
    expect(onSubmit).not.toHaveBeenCalled();
    act(() => r.unmount());
  });

  it('any other email never sees the password field and gets a code', async () => {
    const onSubmit = jest.fn();
    const onPasswordSubmit = jest.fn(async () => null);
    const r = await open({ onSubmit, onPasswordSubmit, reviewEmail: REVIEW });
    for (const email of ['ada@example.com', 'review@poststreak.app.co', 'xreview@poststreak.app']) {
      await typeEmail(r, email);
      expect(passwordInput(r)).toBeUndefined();
      expect(visibleText(r)).not.toMatch(/Password/);
    }
    await typeEmail(r, 'ada@example.com');
    await act(async () => {
      button(r, 'Send me a code').props.onPress();
    });
    expect(onSubmit).toHaveBeenCalledWith('ada@example.com');
    expect(onPasswordSubmit).not.toHaveBeenCalled();
    act(() => r.unmount());
  });

  it('with EXPO_PUBLIC_REVIEW_EMAIL unset, even that email gets a code', async () => {
    const onSubmit = jest.fn();
    const onPasswordSubmit = jest.fn(async () => null);
    const r = await open({ onSubmit, onPasswordSubmit, reviewEmail: null });
    await typeEmail(r, REVIEW);
    expect(passwordInput(r)).toBeUndefined();
    await act(async () => {
      button(r, 'Send me a code').props.onPress();
    });
    expect(onSubmit).toHaveBeenCalledWith(REVIEW);
    expect(onPasswordSubmit).not.toHaveBeenCalled();
    act(() => r.unmount());
  });

  it('defaults to the env var: unset means off', async () => {
    delete process.env.EXPO_PUBLIC_REVIEW_EMAIL;
    const onPasswordSubmit = jest.fn(async () => null);
    const r = await open({ onSubmit: jest.fn(), onPasswordSubmit });
    await typeEmail(r, REVIEW);
    expect(passwordInput(r)).toBeUndefined();
    act(() => r.unmount());
  });

  it('a wrong password shows the error and keeps the creator on Sign in', async () => {
    const onPasswordSubmit = jest.fn(async () => 'That email and password do not match.');
    const r = await open({ onSubmit: jest.fn(), onPasswordSubmit, reviewEmail: REVIEW });
    await typeEmail(r, REVIEW);
    await act(async () => {
      passwordInput(r).props.onChangeText('wrong');
    });
    await act(async () => {
      button(r, 'Sign in').props.onPress();
    });
    expect(visibleText(r)).toContain('That email and password do not match.');
    expect(passwordInput(r).props.value).toBe('');
    act(() => r.unmount());
  });
});
