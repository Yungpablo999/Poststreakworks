import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { File } from 'expo-file-system';

// "Your own voice" (board step v1b). Before a voice is cloned the creator:
// 1. agrees to how it's used (and confirms it's their own voice),
// 2. proves it's them by reading a random sentence aloud,
// 3. records a sample by reading a short script.
// Everything stays on the phone for now.
// TODO (Hizy/Ayo, v1a): upload the check clip and sample with the consent
// record (text version + time), check the check clip says the sentence and
// matches the sample's voice, then train the voice. Delete must remove the
// server copy and the trained voice too.

export const CONSENT_VERSION = 'voice-consent-2026-11';

export type MyVoice = {
  status: 'none' | 'preparing' | 'ready';
  consentAt: string | null;
  consentVersion: string | null;
  checkPhrase: string | null;
  checkUri: string | null;
  sampleUri: string | null;
  sampleSecs: number;
};

const EMPTY: MyVoice = {
  status: 'none',
  consentAt: null,
  consentVersion: null,
  checkPhrase: null,
  checkUri: null,
  sampleUri: null,
  sampleSecs: 0,
};

const KEY = 'poststreak-my-voice-v1';
let state: MyVoice & { loaded: boolean } = { ...EMPTY, loaded: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<MyVoice & { loaded: boolean }>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const get = () => state;
const save = () => {
  const { loaded: _l, ...rest } = state;
  AsyncStorage.setItem(KEY, JSON.stringify(rest)).catch(() => {});
};

export function useMyVoice() {
  return useSyncExternalStore(subscribe, get, get);
}

AsyncStorage.getItem(KEY)
  .then((raw) => set({ ...(raw ? (JSON.parse(raw) as Partial<MyVoice>) : {}), loaded: true }))
  .catch(() => set({ loaded: true }));

// Short sentences that are easy to say; two are picked at random each time
const WORDS = [
  'orange', 'river', 'pocket', 'window', 'thunder', 'garden', 'silver', 'pencil', 'rocket', 'meadow',
  'lantern', 'violin', 'harbour', 'compass', 'blanket', 'mirror', 'falcon', 'velvet', 'canyon', 'biscuit',
];
const pick = () => WORDS[Math.floor(Math.random() * WORDS.length)];

/** A fresh sentence so an old recording can't be reused */
export function newCheckPhrase() {
  let a = pick();
  let b = pick();
  while (b === a) b = pick();
  const n = 10 + Math.floor(Math.random() * 89);
  return `This is my own voice. My check words are ${a}, ${b} and ${n}.`;
}

export function agreeToVoiceConsent() {
  set({ consentAt: new Date().toISOString(), consentVersion: CONSENT_VERSION });
  save();
}

export function saveCheckClip(phrase: string, uri: string) {
  set({ checkPhrase: phrase, checkUri: uri });
  save();
}

/** The sample is in: the voice is "preparing" until the server trains it */
export function saveVoiceSample(uri: string, secs: number) {
  set({ sampleUri: uri, sampleSecs: secs, status: 'preparing' });
  save();
}

/** Delete my voice: recordings, consent and the voice itself */
export function deleteMyVoice() {
  // Remove the recordings from the phone too
  if (Platform.OS !== 'web') {
    for (const uri of [state.checkUri, state.sampleUri]) {
      if (!uri) continue;
      try {
        const f = new File(uri);
        if (f.exists) f.delete();
      } catch {
        // already gone
      }
    }
  }
  set({ ...EMPTY });
  save();
}
