import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createBrainSync, type BrainView, type CreatorBrain } from '../brain/brainSync';
import { aiConsentGranted, forgetAIConsent, subscribeConsent } from './consent';

// Creator Brain: what the AI needs to sound like each creator (niches, topics, goal, voice).
// The backend adds it to every AI answer: ideas, scripts, captions, hooks and Jarvis.
// How it is kept and sent: src/brain/brainSync.ts.

export * from './brainQuestions';
export type { CreatorBrain } from '../brain/brainSync';

const KEY = 'poststreak-creator-brain-v1';

/** American spelling on a US device, British everywhere else */
function deviceEnglish(): 'uk' | 'us' {
  try {
    return /^en-US\b/i.test(Intl.DateTimeFormat().resolvedOptions().locale) ? 'us' : 'uk';
  } catch {
    return 'uk';
  }
}

// Loaded lazily so screens can use this file in tests without a session
const backend = () => (require('../api/authFetch') as typeof import('../api/authFetch')).api;

export const creatorBrain = createBrainSync({
  api: {
    get: () => backend().get<BrainView>('/api/brain'),
    put: (body) => backend().put('/api/brain/answers', body),
  },
  storage: { read: () => AsyncStorage.getItem(KEY), write: (value) => AsyncStorage.setItem(KEY, value) },
  aiAllowed: aiConsentGranted,
  english: deviceEnglish,
  onForget: forgetAIConsent,
});

// Answers waiting for a yes to AI go as soon as it is given
let agreed = aiConsentGranted();
subscribeConsent(() => {
  const now = aiConsentGranted();
  if (now && !agreed) creatorBrain.sync();
  agreed = now;
});

export function useCreatorBrain() {
  return useSyncExternalStore(creatorBrain.subscribe, creatorBrain.get, creatorBrain.get);
}

export const saveCreatorBrain = (change: Partial<CreatorBrain>, when?: { later?: boolean }) => creatorBrain.save(change, when);
