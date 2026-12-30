import { resetQueue } from '../api/queue';
import { resetStreak } from '../api/streak';
import { resetUsage } from '../api/usage';
import { forgetIdeas } from '../api/aiIdeas';
import { forgetSaved } from '../data';
import { draftsStore } from '../hooks/useDrafts';
import { platformsStore } from '../hooks/usePlatforms';
import { clearSessionIdeas } from '../hooks/useIdeaBuffer';
import { forgetJarvis } from '../jarvis/chat';
import { clearCelebration } from '../streak/celebration';

/**
 * Forgets everything the app keeps in memory about the person on screen. Used by both sign-out and moving to another
 * creator, so the two can never drift apart: a new store that holds someone's data belongs in this list.
 * (The Creator Brain and the yes to AI are kept on the phone too; brainSync.ts and consent.ts look after those.)
 */
export function clearPersonState(): void {
  resetStreak();
  resetQueue();
  resetUsage();
  forgetJarvis();
  draftsStore.reset();
  platformsStore.reset();
  clearSessionIdeas();
  forgetIdeas();
  forgetSaved();
  clearCelebration();
}
