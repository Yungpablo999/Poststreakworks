import React from 'react';
import { act } from 'react-test-renderer';
import { mount, visibleText } from './helpers/renderText';

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => ({ ...require('react-native-reanimated/mock'), useReducedMotion: () => true }));
jest.mock('expo-font', () => ({ useFonts: () => [true, null], loadAsync: async () => undefined, isLoaded: () => true }));

const mockGet = jest.fn();
jest.mock('../api/authFetch', () => ({ api: { get: (path: string) => mockGet(path) } }));
let mockSignOut: (() => void) | null = null;
jest.mock('../auth/session', () => ({ onAuthChange: (fn: (s: null, e: string) => void) => { mockSignOut = () => fn(null, 'SIGNED_OUT'); return () => {}; } }));

import { percent, refreshUsage, resetLabel, resetUsage, toUsage } from '../api/usage';
import { UsageRing } from '../components/usage/UsageRing';

const MONDAY = new Date(Date.now() + 3 * 86_400_000).toISOString();
const me = (credits: object, limits: object | null = null) => ({ plan: 'free', credits, limits });
const weekly = (used: number, enforced = true) => ({ enforced, used, allowance: 25, resetsAt: MONDAY, period: 'week' });

describe('usage, from what the backend counts', () => {
  it('is nothing when the backend is older, or not counting', () => {
    const none = { ai: null, scheduled: null, repurpose: null };
    expect(toUsage(null)).toEqual(none);
    expect(toUsage(me(weekly(5, false)))).toEqual(none);
    expect(toUsage(me({ enforced: true, used: 5, allowance: 0, resetsAt: MONDAY }))).toEqual(none);
    expect(toUsage(me({ enforced: true, used: 5, allowance: 25, resetsAt: 'soon' }))).toEqual(none);
  });
  it('never rounds to full while something is left, or to empty once something is used', () => {
    const of = (used: number, limit: number) => percent({ used, limit, resetsAt: MONDAY });
    expect([of(0, 1500), of(1, 1500), of(1499, 1500), of(1500, 1500), of(12, 25)]).toEqual([0, 1, 99, 100, 48]);
  });
  it('names the day within a week, else the date', () => {
    const now = new Date('2027-01-06T12:00:00');
    expect(resetLabel('2027-01-11T00:00:00', now, 'en-GB')).toBe('Resets Monday at 00:00');
    expect(resetLabel('2027-02-01T00:00:00', now, 'en-GB')).toBe('Resets 1 February');
  });
});

describe('the ring on Create', () => {
  beforeEach(() => {
    act(() => resetUsage());
    mockGet.mockReset();
  });
  const show = async () => {
    const r = await mount(React.createElement(UsageRing));
    await act(async () => { await refreshUsage(); });
    return r;
  };

  it('is not there while nothing is counted, or when it cannot load', async () => {
    mockGet.mockResolvedValue(me(weekly(5, false)));
    expect(visibleText(await show())).toBe('');
    mockGet.mockRejectedValue(new Error('offline'));
    expect(visibleText(await show())).toBe('');
  });
  it('shows the share used, and the details with the reset times on a tap', async () => {
    mockGet.mockResolvedValue(me(weekly(12), { scheduled: { used: 7, limit: 30, resetsAt: MONDAY }, repurpose: { used: 3, limit: 3, resetsAt: MONDAY } }));
    const r = await show();
    expect(visibleText(r)).toBe('48 %');
    await act(async () => { r.root.findAll((n) => n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function')[0].props.onPress(); });
    const text = visibleText(r);
    expect(text).toMatch(/AI this week 48% used/);
    expect(text).toMatch(/Scheduled posts this month 7 of 30/);
    expect(text).toMatch(/Repurposes this week 3 of 3/);
    expect(text).toMatch(/Resets/);
    expect(text).not.toMatch(/credit|unlimited/i);
  });
  it('is cleared at sign-out, and a late answer for the last creator is dropped', async () => {
    mockGet.mockResolvedValue(me(weekly(12)));
    const r = await show();
    let answer: (v: unknown) => void = () => {};
    mockGet.mockReturnValue(new Promise((ok) => { answer = ok; }));
    const late = refreshUsage();
    await act(async () => { mockSignOut?.(); });
    expect(visibleText(r)).toBe('');
    await act(async () => { answer(me(weekly(20))); await late; });
    expect(visibleText(r)).toBe('');
  });
});
