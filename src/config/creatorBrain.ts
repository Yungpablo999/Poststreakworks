import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Creator Brain: what the AI needs to sound like each creator. Niche and
// platforms come from their own sign-up steps; this holds the rest, collected
// on the "About you" step. Saved on the device for now.
// TODO (Ayo, board step b2a): store it on the server with the account and pass
// it to every AI call (ideas, scripts, captions, hooks, Jarvis).

export type Goal = 'grow' | 'engage' | 'consistent' | 'earn';
export type Voice = 'calm' | 'funny' | 'bold' | 'teacher' | 'real' | 'hype';

export type CreatorBrain = { topics: string[]; goal: Goal | null; voices: Voice[] };

export const MAX_TOPICS = 5;
export const MAX_VOICES = 2;

export const GOALS: { id: Goal; title: string; body: string }[] = [
  { id: 'grow', title: 'Grow my followers', body: 'Reach new people' },
  { id: 'engage', title: 'Get more saves and comments', body: 'Build a closer audience' },
  { id: 'consistent', title: 'Post more often', body: 'Make it a habit' },
  { id: 'earn', title: 'Earn from my content', body: 'Brand deals and more' },
];

export const VOICES: { id: Voice; title: string; example: string }[] = [
  { id: 'calm', title: 'Calm', example: '“Here’s a slower way to start your morning.”' },
  { id: 'funny', title: 'Funny', example: '“I tried it so you don’t have to.”' },
  { id: 'bold', title: 'Bold', example: '“Stop doing this. Seriously.”' },
  { id: 'teacher', title: 'Teacher', example: '“3 steps, 60 seconds. Let’s go.”' },
  { id: 'real', title: 'Real talk', example: '“Honestly? This took me years to learn.”' },
  { id: 'hype', title: 'Hype', example: '“This changed EVERYTHING for me.”' },
];

/** Topic ideas to tap, by niche id from the Niche step */
export const TOPIC_SUGGESTIONS: Record<string, string[]> = {
  lifestyle: ['Morning routines', 'Home and decor', 'Self-care', 'Day in my life', 'Organising', 'Slow living'],
  comedy: ['Skits', 'Reactions', 'Relatable moments', 'Parodies', 'Pranks', 'Storytime'],
  education: ['Study tips', 'How-tos', 'Explainers', 'Languages', 'Science', 'History'],
  beauty: ['Makeup looks', 'Skincare', 'Hair', 'Outfit ideas', 'Get ready with me', 'Budget finds'],
  food: ['Quick recipes', 'Budget meals', 'Meal prep', 'Baking', 'Restaurant reviews', 'Healthy eating'],
  fitness: ['Home workouts', 'Gym tips', 'Running', 'Healthy habits', 'Transformations', 'Yoga'],
  tech: ['Productivity', 'Side hustles', 'Money tips', 'Apps and gadgets', 'Career advice', 'Startups'],
  music: ['Dance tutorials', 'Covers', 'Original songs', 'Behind the scenes', 'Gear and setup', 'Trends'],
};
const FALLBACK_TOPICS = ['Tips and how-tos', 'Behind the scenes', 'Storytime', 'Day in my life', 'Reviews', 'Trends'];

/** Up to 8 suggestions drawn from the creator's niches */
export function topicSuggestions(niches: string[]) {
  const out: string[] = [];
  const lists = niches.map((n) => TOPIC_SUGGESTIONS[n]).filter(Boolean) as string[][];
  if (lists.length === 0) return FALLBACK_TOPICS;
  // Take turns across niches so each gets a fair share
  for (let i = 0; out.length < 8 && i < 6; i++) {
    for (const list of lists) if (list[i] && !out.includes(list[i]) && out.length < 8) out.push(list[i]);
  }
  return out;
}

type State = CreatorBrain & { loaded: boolean };
const KEY = 'poststreak-creator-brain-v1';
let state: State = { loaded: false, topics: [], goal: null, voices: [] };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const get = () => state;

export function useCreatorBrain() {
  return useSyncExternalStore(subscribe, get, get);
}

AsyncStorage.getItem(KEY)
  .then((raw) => {
    if (!raw) return set({ loaded: true });
    const saved = JSON.parse(raw) as Partial<CreatorBrain>;
    set({
      loaded: true,
      topics: Array.isArray(saved.topics) ? saved.topics.slice(0, MAX_TOPICS) : [],
      goal: saved.goal ?? null,
      voices: Array.isArray(saved.voices) ? saved.voices.slice(0, MAX_VOICES) : [],
    });
  })
  .catch(() => set({ loaded: true }));

export function saveCreatorBrain(brain: CreatorBrain) {
  set(brain);
  AsyncStorage.setItem(KEY, JSON.stringify(brain)).catch(() => {});
}
