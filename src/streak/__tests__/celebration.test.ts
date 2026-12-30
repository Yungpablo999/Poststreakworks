const mockStore = new Map<string, string>();
let mockUser = 'u1';
let mockState: { snapshot: unknown } = { snapshot: null };
let mockNotify: () => void = () => {};

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (k: string) => mockStore.get(k) ?? null),
    setItem: jest.fn(async (k: string, v: string) => void mockStore.set(k, v)),
  },
}));
jest.mock('../../auth/supabase', () => ({
  getSupabase: () => ({ auth: { getSession: async () => ({ data: { session: { user: { id: mockUser } } } }) } }),
}));
jest.mock('../../api/streak', () => ({
  getStreakState: () => mockState,
  subscribeToStreak: (l: () => void) => {
    mockNotify = l;
    return () => { mockNotify = () => {}; };
  },
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { checkForCelebration, clearCelebration, getPendingCelebration, markCelebrationShown, watchStreakCelebrations } from '../celebration';
import { anyPopupOpen, popupOpened } from '../popups';

const streak = (currentDays: number) => { mockState = { snapshot: { currentDays, countedToday: true, today: '2026-12-22' } }; };
const settle = () => new Promise((r) => setImmediate(r));

beforeEach(() => {
  mockStore.clear();
  mockUser = 'u1';
  mockState = { snapshot: null };
  clearCelebration();
  jest.clearAllMocks();
});

it('queues a milestone, and never again once it has been shown', async () => {
  streak(7);
  await checkForCelebration();
  expect(getPendingCelebration()).toEqual({ day: 7, currentDays: 7 });
  markCelebrationShown();
  clearCelebration();
  await settle();
  await checkForCelebration();
  expect(getPendingCelebration()).toBeNull();
});

it('keeps each creator separate on a shared phone', async () => {
  streak(7);
  await checkForCelebration();
  markCelebrationShown();
  clearCelebration();
  await settle();
  mockUser = 'u2';
  await checkForCelebration();
  expect(getPendingCelebration()?.day).toBe(7);
});

it('does nothing on an ordinary day', async () => {
  streak(5);
  await checkForCelebration();
  expect(getPendingCelebration()).toBeNull();
  expect(AsyncStorage.getItem).not.toHaveBeenCalled();
});

it('skips it if storage cannot be read, rather than repeating it on every open', async () => {
  const read = AsyncStorage.getItem as jest.Mock;
  const works = read.getMockImplementation();
  read.mockImplementation(async () => { throw new Error('no storage'); });
  streak(7);
  await checkForCelebration();
  expect(getPendingCelebration()).toBeNull();
  read.mockImplementation(works);
});

it('reacts when the streak changes, and clears on sign-out', async () => {
  const stop = watchStreakCelebrations();
  await settle();
  expect(getPendingCelebration()).toBeNull();
  streak(3);
  mockNotify();
  await settle();
  expect(getPendingCelebration()?.day).toBe(3);
  mockState = { snapshot: null };
  mockNotify();
  await settle();
  expect(getPendingCelebration()).toBeNull();
  stop();
});

it('counts open pop-ups, and closing one twice is harmless', () => {
  const a = popupOpened();
  const b = popupOpened();
  a();
  a();
  expect(anyPopupOpen()).toBe(true);
  b();
  expect(anyPopupOpen()).toBe(false);
});
