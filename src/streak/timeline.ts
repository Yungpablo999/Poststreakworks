import type { MilestoneDay } from './milestones';

// The beats of the streak celebration, in milliseconds from its first frame. The picture
// (StreakCelebration.tsx) and the vibration both read from here, so they always land together.

/** How the new ghost arrives after the burst */
export type Entry = 'pop' | 'slam' | 'launch' | 'spin';

export const ENTRY: Record<MilestoneDay, Entry> = {
  1: 'pop',
  3: 'pop',
  7: 'pop',
  14: 'slam', // lands with its weights
  30: 'pop',
  50: 'launch', // the rocket
  100: 'spin', // out of its own galaxy
  200: 'spin',
  365: 'slam', // the throne drops in
};

/** The last ghost hops in, */
export const HOP = 260;
/** charges up, */
export const CHARGE = 760;
/** and bursts into the new one. */
export const BURST = 1820;

export interface Beats {
  /** The new ghost hits its spot */
  impact: number;
  /** The number starts to roll, then lands */
  roll: number;
  land: number;
  words: number;
  actions: number;
  /** Everything can be used */
  ready: number;
  /** The last of the confetti */
  end: number;
}

const TRAVEL: Record<Entry, number> = { pop: 0, spin: 0, launch: 0, slam: 300 };

export function beatsFor(entry: Entry): Beats {
  const impact = BURST + TRAVEL[entry];
  const roll = impact + 420;
  const land = roll + 280;
  return { impact, roll, land, words: land + 160, actions: land + 420, ready: land + 700, end: impact + 3000 };
}

export type Feel = 'soft' | 'light' | 'medium' | 'heavy' | 'rigid' | 'success';
export interface Pulse {
  at: number;
  feel: Feel;
}

/** The vibration: a hop, a heartbeat that speeds up as it charges, the burst, then the number landing. */
export function pulsesFor(entry: Entry): Pulse[] {
  const b = beatsFor(entry);
  const pulses: Pulse[] = [{ at: HOP + 230, feel: 'soft' }];
  // Each gap is shorter than the last, and the taps get firmer
  let at = CHARGE;
  let gap = 190;
  while (at < BURST - 60) {
    const p = (at - CHARGE) / (BURST - CHARGE);
    pulses.push({ at: Math.round(at), feel: p < 0.4 ? 'soft' : p < 0.75 ? 'light' : 'medium' });
    at += gap;
    gap = Math.max(60, gap * 0.84);
  }
  pulses.push({ at: BURST, feel: entry === 'slam' ? 'medium' : 'heavy' });
  if (entry === 'slam') pulses.push({ at: b.impact, feel: 'heavy' }, { at: b.impact + 110, feel: 'rigid' });
  else if (entry === 'launch') [90, 170, 250].forEach((d) => pulses.push({ at: BURST + d, feel: 'medium' })); // engine rumble
  else if (entry === 'spin') [110, 230].forEach((d) => pulses.push({ at: BURST + d, feel: 'light' }));
  else pulses.push({ at: BURST + 210, feel: 'light' });
  pulses.push({ at: b.roll + 90, feel: 'light' }, { at: b.land, feel: 'success' });
  return pulses;
}
