// The full-screen streak moment: waits its turn, says the right day, and closes.
import React from 'react';
import { act } from 'react-test-renderer';
import { mount, visibleText } from '../../../__tests__/helpers/renderText';

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => ({ ...require('react-native-reanimated/mock'), useReducedMotion: () => true }));
jest.mock('expo-font', () => ({ useFonts: () => [true, null], loadAsync: async () => undefined, isLoaded: () => true }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));

let mockPending: { day: number; currentDays: number } | null = null;
const mockListeners = new Set<() => void>();
const mockShown = jest.fn();
jest.mock('../../../streak/celebration', () => ({
  getPendingCelebration: () => mockPending,
  subscribeToCelebration: (l: () => void) => { mockListeners.add(l); return () => mockListeners.delete(l); },
  watchStreakCelebrations: () => () => {},
  markCelebrationShown: () => mockShown(),
  clearCelebration: () => { mockPending = null; mockListeners.forEach((l) => l()); },
}));

jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
afterAll(() => jest.clearAllTimers());

const { StreakCelebration } = require('../StreakCelebration');
const { popupOpened } = require('../../../streak/popups');
const wait = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });

beforeEach(() => { mockShown.mockClear(); mockPending = null; });

it('shows the day, the words and the way to the next one, then closes', async () => {
  mockPending = { day: 7, currentDays: 8 };
  const r = await mount(React.createElement(StreakCelebration, { ready: true }));
  expect(visibleText(r)).toBe('');
  await wait(800);
  expect(mockShown).toHaveBeenCalledTimes(1);
  const text = visibleText(r);
  expect(text).toContain('A whole week!');
  expect(text).toContain('6 more days');
  expect(text).toContain('Share my streak');
  const go = r.root.findAll((n) => n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function')[0];
  await act(async () => go.props.onPress());
  expect(visibleText(r)).toBe('');
  act(() => r.unmount());
});

it('waits for the "posted!" pop-up to close', async () => {
  const close = popupOpened();
  mockPending = { day: 3, currentDays: 3 };
  const r = await mount(React.createElement(StreakCelebration, { ready: true }));
  await wait(3000);
  expect(visibleText(r)).toBe('');
  expect(mockShown).not.toHaveBeenCalled();
  await act(async () => close());
  await wait(800);
  expect(visibleText(r)).toContain('Three in a row!');
  act(() => r.unmount());
});

it('stays away outside the app (welcome, sign-in, splash)', async () => {
  mockPending = { day: 1, currentDays: 1 };
  const r = await mount(React.createElement(StreakCelebration, { ready: false }));
  await wait(3000);
  expect(visibleText(r)).toBe('');
  expect(mockShown).not.toHaveBeenCalled();
  act(() => r.unmount());
});
