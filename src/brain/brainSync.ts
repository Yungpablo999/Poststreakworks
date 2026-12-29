// Creator Brain on the device, kept in step with the backend (PostIT-web /api/brain).
//
// The answers are given before there is an account, so they wait on the device and are sent once
// the creator is signed in AND has agreed to AI (saving them makes the backend build a profile with
// AI). The rules this file keeps:
//   - Answers from before sign-up never replace answers the account already has.
//   - A change made while signed in keeps the answers this app has no question for.
//   - Signing out clears everything: the next person on this device starts empty.
//   - "Don't learn from my posts" is always sent, even with AI switched off.
//   - Failing is quiet: a change that could not be sent is kept and tried again.
//
// No app imports beyond the lists, so it can be tested with fakes. src/config/creatorBrain.ts wires it up.

import { ApiError } from '../api/createAuthFetch';
import { MAX_NICHES, nicheId, nicheLabel } from '../config/niches';
import { GOALS, MAX_TOPICS, MAX_VOICES, VOICES, type Goal, type Voice } from '../config/brainQuestions';

/** What the backend stores (BrainAnswers in PostIT-web src/lib/brain/types.ts) */
export interface ServerAnswers {
  niches: string[];
  audience?: string;
  goal?: string;
  pillars?: string[];
  tone?: string;
  avoid?: string;
  english: 'uk' | 'us';
  samples?: string[];
}
export interface BrainView {
  /** null: this creator has not answered yet */
  answers: ServerAnswers | null;
  learnFromPosts: boolean;
}
export interface BrainApi {
  get: () => Promise<BrainView>;
  put: (body: { answers: ServerAnswers; learnFromPosts?: boolean }) => Promise<unknown>;
}

export interface CreatorBrain {
  /** Niche ids, or the creator's own words */
  niches: string[];
  topics: string[];
  goal: Goal | null;
  voices: Voice[];
  /** Learn from my posts; null: never chosen (the backend's default is on) */
  learn: boolean | null;
}
export interface BrainState extends CreatorBrain {
  loaded: boolean;
  /** The account these answers belong to; null: given before signing in */
  owner: string | null;
  /** 'new': from before sign-up. 'edit': changed while signed in. 'none': nothing to send */
  pending: 'none' | 'new' | 'edit';
  /** The backend has been asked since sign-in */
  known: boolean;
}

const EMPTY: CreatorBrain & Pick<BrainState, 'owner' | 'pending' | 'known'> = {
  niches: [], topics: [], goal: null, voices: [], learn: null, owner: null, pending: 'none', known: false,
};

// The backend refuses longer answers (BRAIN_LIMITS in PostIT-web src/lib/brain/types.ts)
const NICHE_CHARS = 40;
const TOPIC_CHARS = 60;
/** Never cuts an emoji in half */
const cut = (text: string, max: number) => text.trim().slice(0, max).replace(/[\uD800-\uDBFF]$/, '').trim();
const list = (items: string[], max: number, chars: number) =>
  Array.from(new Set(items.map((i) => cut(i, chars)).filter(Boolean))).slice(0, max);

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

function toServer(brain: CreatorBrain, server: ServerAnswers | null, english: 'uk' | 'us'): ServerAnswers {
  const niches = list(brain.niches.map(nicheLabel), MAX_NICHES, NICHE_CHARS);
  const topics = list(brain.topics, MAX_TOPICS, TOPIC_CHARS);
  const goal = GOALS.find((g) => g.id === brain.goal)?.title;
  const tone = brain.voices.map((v) => VOICES.find((x) => x.id === v)?.title).filter(Boolean).join(', ');
  return {
    english,
    ...server,
    niches: niches.length ? niches : (server?.niches ?? []),
    ...(topics.length ? { pillars: topics } : {}),
    ...(goal ? { goal } : {}),
    ...(tone ? { tone } : {}),
  };
}

function fromServer({ answers, learnFromPosts }: { answers: ServerAnswers; learnFromPosts: boolean }): CreatorBrain {
  const tones = (answers.tone ?? '').split(',').map((t) => t.trim().toLowerCase());
  return {
    niches: strings(answers.niches).map(nicheId).slice(0, MAX_NICHES),
    topics: strings(answers.pillars).slice(0, MAX_TOPICS),
    goal: GOALS.find((g) => g.title === answers.goal)?.id ?? null,
    voices: VOICES.filter((v) => tones.includes(v.title.toLowerCase())).map((v) => v.id).slice(0, MAX_VOICES),
    learn: learnFromPosts,
  };
}

export function createBrainSync(deps: {
  api: BrainApi;
  storage: { read: () => Promise<string | null>; write: (value: string) => Promise<void> };
  aiAllowed: () => boolean;
  english: () => 'uk' | 'us';
}) {
  let state: BrainState = { ...EMPTY, loaded: false };
  const listeners = new Set<() => void>();
  /** Bumps when the answers are cleared, so a reply for the last person is dropped */
  let person = 0;
  /** Bumps on every change, so one made while sending is sent too */
  let edits = 0;
  let writes: Promise<void> = Promise.resolve();

  const set = (patch: Partial<BrainState>) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
    if (!state.loaded) return;
    const { loaded: _loaded, known: _known, ...keep } = state;
    writes = writes.then(() => deps.storage.write(JSON.stringify(keep))).catch(() => {});
  };

  const loading: Promise<void> = deps.storage
    .read()
    .then((raw) => {
      const saved = (raw ? JSON.parse(raw) : {}) as Partial<BrainState>;
      const owner = typeof saved.owner === 'string' ? saved.owner : null;
      const fromDisk: Partial<BrainState> = {
        niches: strings(saved.niches).slice(0, MAX_NICHES),
        topics: strings(saved.topics).slice(0, MAX_TOPICS),
        goal: saved.goal ?? null,
        voices: strings(saved.voices).slice(0, MAX_VOICES) as Voice[],
        learn: typeof saved.learn === 'boolean' ? saved.learn : null,
        pending: saved.pending === 'new' || saved.pending === 'edit' ? saved.pending : 'none',
      };
      // Answers given while the file was being read win over it
      set({ ...(edits ? {} : fromDisk), owner, loaded: true, ...(edits && owner ? { pending: 'edit' } : {}) });
    })
    .catch(() => set({ loaded: true }));
  const whenLoaded = (fn: () => void) => void (state.loaded ? fn() : loading.then(fn));

  const clear = () => {
    person++;
    set(EMPTY);
  };

  async function pass() {
    if (!state.owner || (state.known && state.pending === 'none')) return;
    const mine = person;
    try {
      const view = await deps.api.get();
      if (mine !== person) return;
      const server = view.answers;
      if (server && state.pending !== 'edit') {
        set({ ...fromServer({ answers: server, learnFromPosts: view.learnFromPosts }), pending: 'none', known: true });
        return;
      }
      set({ known: true });
      if (state.pending === 'none') return;

      const learn = state.learn !== null && state.learn !== view.learnFromPosts ? { learnFromPosts: state.learn } : {};
      if (!deps.aiAllowed()) {
        // Nothing new goes to AI without a yes, but opting out of learning always goes through
        if (server && learn.learnFromPosts === false) await deps.api.put({ answers: server, ...learn });
        return;
      }
      const answers = toServer(state, server, deps.english());
      if (!answers.niches.length) return; // the backend needs one: wait for it
      const sent = edits;
      await deps.api.put({ answers, ...learn });
      if (mine === person && sent === edits) set({ pending: 'none' });
    } catch (e) {
      // Refused as it is: sending the same thing again would not help
      if (e instanceof ApiError && e.status === 400 && mine === person) {
        console.warn('[brain] answers refused:', e.message);
        set({ pending: 'none' });
      }
    }
  }

  let running: Promise<void> | null = null;
  let again = false;
  /** Sends what is waiting and loads what the account has. Never throws; one at a time. */
  function sync() {
    again = true;
    if (running) return;
    running = (async () => {
      await loading;
      while (again) {
        again = false;
        await pass();
      }
      running = null;
    })();
  }

  return {
    get: () => state,
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    sync,
    /** `later`: more answers are coming, so don't send yet (each send rebuilds the profile, 5 a day) */
    save(change: Partial<CreatorBrain>, { later = false } = {}) {
      edits++;
      set({ ...change, pending: state.owner ? 'edit' : 'new' });
      if (!later) sync();
    },
    signedIn(userId: string) {
      whenLoaded(() => {
        if (state.owner && state.owner !== userId) clear();
        if (!state.owner) set({ owner: userId });
        sync();
      });
    },
    /** Also called when the app starts signed out: answers still waiting for an account are kept */
    signedOut() {
      whenLoaded(() => {
        if (state.owner) clear();
      });
    },
    /** Signed in, and the backend said there are no answers yet */
    needsSetup: () => !!state.owner && state.known && state.niches.length === 0,
    /** For tests: everything asked for so far has finished */
    async settled() {
      await loading;
      await Promise.resolve();
      while (running) await running;
      await writes;
    },
  };
}
