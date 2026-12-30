// Creator Brain on the device, kept in step with the backend (PostIT-web /api/brain).
//
// The answers are given before there is an account, so they wait on the device and are sent once
// the creator is signed in AND has agreed to AI (saving them makes the backend build a profile with
// AI). The rules this file keeps:
//   - Answers from before sign-up never replace answers the account already has.
//   - Only what was changed here while signed in is changed there; everything else is the account's.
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
  /** AI is off for this creator on the server too; missing from a backend that can't keep it yet */
  aiPaused?: boolean;
}
export interface BrainApi {
  get: () => Promise<BrainView>;
  put: (body: { answers: ServerAnswers; learnFromPosts?: boolean }) => Promise<unknown>;
  /** The switches on their own. Never makes the backend call AI. */
  patch: (body: { learnFromPosts?: boolean; aiPaused?: boolean }) => Promise<unknown>;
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
type Field = keyof CreatorBrain;
const FIELDS: Field[] = ['niches', 'topics', 'goal', 'voices', 'learn'];

export interface BrainState extends CreatorBrain {
  loaded: boolean;
  /** The account these answers belong to; null: given before signing in */
  owner: string | null;
  /** Answers from before sign-up that no account has yet */
  fresh: boolean;
  /** What was changed while signed in and not sent yet */
  edited: Field[];
  /** AI switched off (true) or on (false) here, and the backend doesn't know yet */
  aiPaused: boolean | null;
  /** The backend has been asked since sign-in */
  known: boolean;
}

const EMPTY: CreatorBrain & Pick<BrainState, 'owner' | 'fresh' | 'edited' | 'aiPaused' | 'known'> = {
  niches: [], topics: [], goal: null, voices: [], learn: null, owner: null, fresh: false, edited: [], aiPaused: null, known: false,
};

// The backend refuses longer answers (BRAIN_LIMITS in PostIT-web src/lib/brain/types.ts)
const NICHE_CHARS = 40;
const TOPIC_CHARS = 60;
/** Never cuts an emoji in half */
const cut = (text: string, max: number) => text.trim().slice(0, max).replace(/[\uD800-\uDBFF]$/, '').trim();
const list = (items: string[], max: number, chars: number) =>
  Array.from(new Set(items.map((i) => cut(i, chars)).filter(Boolean))).slice(0, max);

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

function toServer(brain: Partial<CreatorBrain>, server: ServerAnswers | null, english: 'uk' | 'us'): ServerAnswers {
  const niches = list((brain.niches ?? []).map(nicheLabel), MAX_NICHES, NICHE_CHARS);
  const topics = list(brain.topics ?? [], MAX_TOPICS, TOPIC_CHARS);
  const goal = GOALS.find((g) => g.id === brain.goal)?.title;
  const tone = (brain.voices ?? []).map((v) => VOICES.find((x) => x.id === v)?.title).filter(Boolean).join(', ');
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
  /** The last person's answers were cleared: forget the rest that was theirs */
  onForget?: () => void;
}) {
  let state: BrainState = { ...EMPTY, loaded: false };
  const listeners = new Set<() => void>();
  /** Bumps when the answers are cleared, so a reply for the last person is dropped */
  let person = 0;
  /** Bumps on every change, so one made while sending is sent too */
  let edits = 0;
  /** Every field changed since the app opened (only needed until the file has been read) */
  let changed: Field[] = [];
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
        fresh: saved.fresh === true,
        edited: FIELDS.filter((f) => strings(saved.edited).includes(f)),
        aiPaused: typeof saved.aiPaused === 'boolean' ? saved.aiPaused : null,
      };
      // Answers given while the file was being read win over it
      set({ ...(edits ? {} : fromDisk), owner, loaded: true, ...(edits && owner ? { fresh: false, edited: changed } : {}) });
    })
    .catch(() => set({ loaded: true }));
  const whenLoaded = (fn: () => void) => void (state.loaded ? fn() : loading.then(fn));

  const clear = () => {
    person++;
    set(EMPTY);
    deps.onForget?.();
  };

  async function pass() {
    if (!state.owner || (state.known && !state.fresh && !state.edited.length && state.aiPaused === null)) return;
    const mine = person;
    try {
      const view = await deps.api.get();
      if (mine !== person) return;
      const server = view.answers;
      const mineOnly = Object.fromEntries(state.edited.map((f) => [f, state[f]])) as Partial<CreatorBrain>;
      if (server) set({ ...fromServer({ answers: server, learnFromPosts: view.learnFromPosts }), ...mineOnly, fresh: false, known: true });
      else set({ known: true });

      // The creator's yes or no to AI, for work the server does on its own. Only a tap here is ever sent:
      // what this device happens to remember must not undo a newer choice made on another one.
      const choice = state.aiPaused;
      if (choice !== null && (!server || choice === view.aiPaused)) set({ aiPaused: null });
      else if (choice !== null && view.aiPaused !== undefined) {
        const sent = await deps.api.patch({ aiPaused: choice }).then(() => true, () => false);
        if (mine !== person) return;
        // Failing holds nothing back; it is sent again at the next chance
        if (sent && state.aiPaused === choice) set({ aiPaused: null });
      }
      if (!state.fresh && !state.edited.length) return;

      const sent = edits;
      const learn = state.learn !== null && state.learn !== view.learnFromPosts ? { learnFromPosts: state.learn } : {};
      const learnOnly = server !== null && state.edited.every((f) => f === 'learn');
      if (learnOnly && learn.learnFromPosts === undefined) {
        set({ edited: [] }); // switched and switched back
        return;
      }
      if (learnOnly && view.aiPaused !== undefined) {
        await deps.api.patch(learn);
        if (mine === person && sent === edits) set({ edited: [] });
        return;
      }
      if (!deps.aiAllowed()) {
        // Nothing new goes to AI without a yes, but opting out of learning always goes through
        if (server && learn.learnFromPosts === false) {
          // Saving answers would make the backend build a profile, so only an older one gets it that way
          if (view.aiPaused !== undefined) await deps.api.patch(learn);
          else await deps.api.put({ answers: server, ...learn });
          if (mine === person && sent === edits) set({ edited: state.edited.filter((f) => f !== 'learn') });
        }
        return;
      }
      const answers = toServer(server ? mineOnly : state, server, deps.english());
      if (!answers.niches.length) return; // the backend needs one: wait for it
      await deps.api.put({ answers, ...learn });
      if (mine === person && sent === edits) set({ fresh: false, edited: [] });
    } catch (e) {
      // Refused as it is: sending the same thing again would not help
      if (e instanceof ApiError && e.status === 400 && mine === person) {
        console.warn('[brain] answers refused:', e.message);
        set({ fresh: false, edited: [] });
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
    /** The creator switched AI on or off: tell the backend, and send what was waiting for a yes */
    aiChosen(allowed: boolean) {
      whenLoaded(() => {
        if (state.owner) set({ aiPaused: !allowed });
        sync();
      });
    },
    /** Before signing out: gives a "no" to AI that is still on its way a moment to arrive */
    async finishAiChoice(waitMs = 2500) {
      if (state.aiPaused === null) return;
      sync();
      await Promise.race([running ?? Promise.resolve(), new Promise((r) => setTimeout(r, waitMs))]);
    },
    get: () => state,
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    sync,
    /** `later`: more answers are coming, so don't send yet (each send rebuilds the profile, 5 a day) */
    save(change: Partial<CreatorBrain>, { later = false } = {}) {
      edits++;
      changed = FIELDS.filter((f) => f in change || changed.includes(f));
      set({ ...change, ...(state.owner ? { edited: FIELDS.filter((f) => f in change || state.edited.includes(f)) } : { fresh: true }) });
      if (!later) sync();
    },
    signedIn(userId: string) {
      whenLoaded(() => {
        if (state.owner && state.owner !== userId) clear();
        if (!state.owner) set({ owner: userId });
        sync();
      });
    },
    /**
     * A Studio owner moved to another of their creators. Clears the last one's answers and loads this one's, like a
     * sign-out and sign-in, except that what else is kept per person (the yes to AI) is not forgotten.
     */
    switchTo(userId: string) {
      whenLoaded(() => {
        if (state.owner === userId) return;
        person++;
        set({ ...EMPTY, owner: userId });
        sync();
      });
    },
    /**
     * A real sign-out, or someone starting a new sign-up. Not for "no session": the app opened offline
     * has none either, and unsent answers must survive that. Answers still waiting for an account are kept.
     */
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
