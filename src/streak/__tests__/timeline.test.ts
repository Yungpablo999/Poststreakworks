jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Soft: 'soft', Light: 'light', Medium: 'medium', Heavy: 'heavy', Rigid: 'rigid' },
  NotificationFeedbackType: { Success: 'success' },
}));
import * as Haptics from 'expo-haptics';
import { playPulses } from '../feel';
import { MILESTONE_DAYS } from '../milestones';
import { BURST, CHARGE, ENTRY, beatsFor, pulsesFor } from '../timeline';

const entries = [...new Set(MILESTONE_DAYS.map((d) => ENTRY[d]))];

it.each(entries)('%s: the beats run in order and the buttons are in within four seconds', (entry) => {
  const b = beatsFor(entry);
  const order = [CHARGE, BURST, b.impact, b.roll, b.land, b.words, b.actions, b.ready, b.end];
  expect(order).toEqual([...order].sort((x, y) => x - y));
  expect(b.ready).toBeLessThan(4000);
});

it.each(entries)('%s: the vibration speeds up, then hits exactly with the picture', (entry) => {
  const b = beatsFor(entry);
  const pulses = pulsesFor(entry);
  const charge = pulses.filter((p) => p.at >= CHARGE && p.at < BURST).map((p) => p.at);
  const gaps = charge.slice(1).map((at, i) => at - charge[i]);
  expect(charge.length).toBeGreaterThan(6);
  gaps.slice(1).forEach((g, i) => expect(g).toBeLessThanOrEqual(gaps[i] + 1));
  expect(pulses.find((p) => p.feel === 'heavy')?.at).toBe(b.impact);
  expect(pulses.find((p) => p.feel === 'success')?.at).toBe(b.land);
  // Closer than this and a phone runs two taps into one
  const all = pulses.map((p) => p.at).sort((x, y) => x - y);
  all.slice(1).forEach((at, i) => expect(at - all[i]).toBeGreaterThanOrEqual(50));
});

it('skipping ahead drops the pulses already passed, and stopping silences the rest', () => {
  jest.useFakeTimers();
  const stop = playPulses(pulsesFor('pop'), BURST);
  jest.advanceTimersByTime(1);
  expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
  expect(Haptics.impactAsync).toHaveBeenCalledWith('heavy');
  stop();
  jest.advanceTimersByTime(10000);
  expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
  expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  jest.useRealTimers();
});
