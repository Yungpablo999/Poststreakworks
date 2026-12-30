import { creatorBrain } from '../config/creatorBrain';
import { aiConsentFor } from '../config/consent';
import { kept, redrawApp } from '../theme/appearance';
import { activeCreator, type ActiveCreator } from './activeCreator';
import { clearPersonState } from './clearPerson';

// Moving a Studio owner to one of their creators, or back to themselves. One step with nothing waited for in the
// middle: from the first line on, calls caught on their way are dropped (createAuthFetch.ts), then everything in memory
// is cleared as at sign-out, and the app is drawn again from Home, which loads the new person's things.

let notice: string | null = null;
/** What to tell the owner after the redraw. Said once. */
export function takeSwitchNotice(): string | null {
  const text = notice;
  notice = null;
  return text;
}

export const SWITCH_MESSAGES = {
  gone: "That creator is no longer on your account, so you're back on your own profile.",
  ended: "Your Studio plan has ended, so you're back on your own profile. Nothing was deleted.",
  removed: (name: string) => `${name} was removed. You're back on your own profile.`,
} as const;

function moveTo(next: ActiveCreator | null, say: string | null) {
  const account = activeCreator.account();
  if (!account) return;
  activeCreator.set(next);
  creatorBrain.switchTo(next?.id ?? account);
  aiConsentFor(next?.id ?? null);
  clearPersonState();
  notice = say;
  // What the redraw starts from (App.tsx): Home and an empty profile. Only the plan stays, which is the account's
  const movedTo = { name: next?.name ?? '', tier: kept.userProfile?.tier ?? 'free' };
  Object.assign(kept, { currentScreen: 'dashboard', previousScreen: 'dashboard', teaching: false, connectedPlatforms: [], userProfile: undefined, movedTo });
  redrawApp();
}

/** The owner picked someone to work as (null: themselves) */
export async function switchCreator(next: ActiveCreator | null): Promise<void> {
  const now = await activeCreator.current();
  if (now?.id === next?.id) return;
  await creatorBrain.finishAiChoice(); // a "no" to AI for the one being left still has to arrive
  if (activeCreator.peek()?.id !== now?.id) return; // moved meanwhile
  moveTo(next, null);
}

/** Back to the owner without being asked to, and says why. Does nothing when they are already there. */
export function leaveCreator(why: string): void {
  if (activeCreator.peek()) moveTo(null, why);
}

activeCreator.setRefusedHandler((code) => leaveCreator(code === 'studio_plan_required' ? SWITCH_MESSAGES.ended : SWITCH_MESSAGES.gone));
