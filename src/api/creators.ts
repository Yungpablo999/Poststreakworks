import { useSyncExternalStore } from 'react';
import { ApiError, api } from './authFetch';
import { activeCreator } from '../creators/activeCreator';
import { SWITCH_MESSAGES, leaveCreator } from '../creators/switchCreator';
import { cancelFilmReminders } from '../config/reminders';
import { mapAwaitingRows, mapRows, titleFromContent, type QueueRow } from './queueMapping';
import type { ConnectedPlatform } from './platforms';

// The creators a Studio owner manages under one login.
//
//   GET    /api/creators       -> { allowed, limit, creators: [{ id, name, createdAt }] }  the owner's own profile not listed
//   POST   /api/creators       { name }               -> { creator }
//   PATCH  /api/creators/:id   { name }               -> { creator }
//   DELETE /api/creators/:id   { confirm: 'DELETE' }  -> { removed: true }
//
// `allowed` is whether Studio is active. `limit` counts the owner too. A backend without the route answers 404: then
// there is nothing to show. After Studio ends the list still comes, so the owner can see what is queued and stop it.

export interface Creator {
  id: string;
  name: string;
}

export interface CreatorsState {
  /** The backend has answered since sign-in */
  known: boolean;
  allowed: boolean;
  limit: number;
  creators: Creator[];
  loading: boolean;
  error: string | null;
}

export const CREATOR_NAME_MAX = 60;
export const CREATOR_MESSAGES = {
  signedOut: 'Your session has expired. Sign in again.',
  network: "Couldn't reach PostStreak. Check your connection and try again.",
  tooMany: 'Too many tries. Wait a minute and try again.',
  generic: "Couldn't do that. Try again in a moment.",
} as const;

/** One short sentence. The backend words its refusals for people (the limit, the plan, a name that is too long). */
export function describeCreatorsError(e: unknown): string {
  if (!(e instanceof ApiError)) return CREATOR_MESSAGES.network;
  if (e.status === 401) return CREATOR_MESSAGES.signedOut;
  if (e.status === 429) return CREATOR_MESSAGES.tooMany;
  const body = e.body as { error?: unknown } | null;
  return typeof body?.error === 'string' && body.error.trim() ? body.error.trim() : CREATOR_MESSAGES.generic;
}

const toCreator = (raw: unknown): Creator | null => {
  const r = raw as { id?: unknown; name?: unknown } | null;
  return typeof r?.id === 'string' && r.id && typeof r.name === 'string' ? { id: r.id, name: r.name } : null;
};

/** The backend's answer, made safe to draw */
export function toCreatorList(raw: unknown): Pick<CreatorsState, 'allowed' | 'limit' | 'creators'> {
  const r = (raw && typeof raw === 'object' ? raw : {}) as { allowed?: unknown; limit?: unknown; creators?: unknown };
  return {
    allowed: r.allowed === true,
    limit: typeof r.limit === 'number' && r.limit > 0 ? r.limit : 0,
    creators: Array.isArray(r.creators) ? r.creators.map(toCreator).filter((c): c is Creator => c !== null) : [],
  };
}

/**
 * What the Creators section shows. It is part of the Studio plan, so nobody else sees it, not even while it loads:
 * loading and errors show only to someone already known to have creators or Studio.
 */
export function creatorsView(s: CreatorsState, workingAs: boolean): 'hidden' | 'loading' | 'error' | 'ready' | 'ended' {
  if (s.known) return s.allowed ? 'ready' : s.creators.length ? 'ended' : 'hidden';
  if (!workingAs) return 'hidden';
  return s.error ? 'error' : 'loading';
}

const NONE: CreatorsState = { known: false, allowed: false, limit: 0, creators: [], loading: false, error: null };
let state = NONE;
/** Bumps at sign-out, so a late answer for the last account is dropped */
let run = 0;
let inFlight: Promise<void> | null = null;
const listeners = new Set<() => void>();
const set = (patch: Partial<CreatorsState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const getCreators = () => state;
export const useCreators = () => useSyncExternalStore(subscribe, getCreators, getCreators);

/** Loads the list, and checks that the creator the owner is on is still theirs to work on */
export function refreshCreators(): Promise<void> {
  if (inFlight) return inFlight;
  const mine = run;
  set({ loading: true, error: null });
  inFlight = api
    .get<unknown>('/api/creators')
    .then((raw) => {
      if (mine !== run) return;
      const list = toCreatorList(raw);
      set({ ...list, known: true, loading: false });
      const active = activeCreator.peek();
      if (!active) return;
      const listed = list.creators.find((c) => c.id === active.id);
      if (!listed) leaveCreator(SWITCH_MESSAGES.gone);
      else if (!list.allowed) leaveCreator(SWITCH_MESSAGES.ended);
      else if (listed.name !== active.name) activeCreator.set(listed); // renamed on another phone
    })
    .catch((e) => {
      if (mine !== run) return;
      if (e instanceof ApiError && e.status === 404) {
        // This backend knows nothing of creators: it would take everything as the owner's own
        set({ ...NONE, known: true });
        leaveCreator(SWITCH_MESSAGES.gone);
      } else set({ loading: false, error: describeCreatorsError(e) });
    })
    .finally(() => {
      if (mine === run) inFlight = null;
    });
  return inFlight;
}

/** Sign-out. Moving between creators keeps the list: it belongs to the account. */
export function resetCreators() {
  run++;
  inFlight = null;
  set(NONE);
}

export type CreatorResult = { ok: true } | { ok: false; message: string };

/** Runs a change, and looks again when the backend knows better than this phone (removed elsewhere, plan ended) */
async function change(work: () => Promise<void>): Promise<CreatorResult> {
  try {
    await work();
    return { ok: true };
  } catch (e) {
    if (e instanceof ApiError && [403, 404, 409].includes(e.status)) void refreshCreators();
    return { ok: false, message: describeCreatorsError(e) };
  }
}

export const addCreator = (name: string) =>
  change(async () => {
    const mine = run;
    const made = toCreator((await api.post<{ creator?: unknown }>('/api/creators', { name: name.trim() }))?.creator);
    if (mine === run && made) set({ creators: [...state.creators.filter((c) => c.id !== made.id), made] });
  });

const path = (id: string) => `/api/creators/${encodeURIComponent(id)}`;

export const renameCreator = (id: string, name: string) =>
  change(async () => {
    const mine = run;
    const saved = toCreator((await api.patch<{ creator?: unknown }>(path(id), { name: name.trim() }))?.creator);
    if (mine !== run || !saved) return;
    set({ creators: state.creators.map((c) => (c.id === id ? saved : c)) });
    if (activeCreator.peek()?.id === id) activeCreator.set(saved);
  });

/** Permanent: the creator and everything they own. The owner is taken back to their own profile if they were on it. */
export const removeCreator = (creator: Creator) =>
  change(async () => {
    const mine = run;
    await api.delete(path(creator.id), { body: { confirm: 'DELETE' } });
    if (mine !== run) return;
    set({ creators: state.creators.filter((c) => c.id !== creator.id) });
    void cancelFilmReminders(creator.id);
    if (activeCreator.peek()?.id === creator.id) leaveCreator(SWITCH_MESSAGES.removed(creator.name));
  });

// ─── After Studio ended: what is still queued and connected for a creator, and stopping it ──────────────────────────
// Each call names the creator itself; the owner stays on their own profile.

export interface CreatorLeftovers {
  posts: { id: string; platform: string; title: string; at: number | null }[];
  platforms: string[];
}

export const leftoversApi = {
  async load(creatorId: string): Promise<CreatorLeftovers> {
    const [queue, accounts] = await Promise.all([
      api.get<{ posts?: QueueRow[] }>('/api/posts', { creatorId }),
      api.get<{ platforms?: ConnectedPlatform[] }>('/api/platforms', { creatorId }),
    ]);
    const rows = queue.posts ?? [];
    return {
      posts: [
        ...mapRows(rows).filter((p) => p.cancellable).map(({ id, platform, title, at }) => ({ id, platform, title, at })),
        ...mapAwaitingRows(rows).map(({ id, platform, content, at }) => ({ id, platform, title: titleFromContent(content), at })),
      ],
      platforms: (accounts.platforms ?? []).map((p) => p.platform),
    };
  },
  async cancelPost(creatorId: string, postId: string): Promise<void> {
    await api.post('/api/post/cancel', { postId }, { creatorId });
  },
  async disconnect(creatorId: string, platform: string): Promise<void> {
    await api.post('/api/auth/disconnect', { platform }, { creatorId });
  },
};
