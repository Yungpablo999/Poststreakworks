import { api } from './authFetch';
import { getSupabase } from '../auth/supabase';
import { activeCreator } from '../creators/activeCreator';
import { mapAwaitingRows, mapRows, rowToPost, QUEUE_COLUMNS, type AwaitingPost, type QueuePost, type QueueRow } from './queueMapping';
import { approvePost, describeApprovalError, isStaleApprovalError, rejectPost } from './autopilotApproval';

export * from './queueMapping';

// The creator's real post queue: one shared store (so every screen and the
// calendar sheet see the same posts, and a cancel shows up everywhere at once).
// Reads `posts` with the app's Supabase client; Row Level Security limits it to
// the signed-in user. An owner working on one of their creators gets that creator's posts from the
// backend instead (GET /api/posts). Cancelling goes through the backend (POST /api/post/cancel).

/** Window: posts dated in the last 90 days or later (plus undated-by-schedule rows via posted_at). */
const WINDOW_DAYS = 90;
const ROW_LIMIT = 500;

export interface QueueState {
  posts: QueuePost[];
  /** Autopilot posts waiting for the creator's OK. Never part of `posts`, never shown as scheduled. */
  awaiting: AwaitingPost[];
  loading: boolean;
  loaded: boolean;
  error: string | null;
}

let state: QueueState = { posts: [], awaiting: [], loading: false, loaded: false, error: null };
const listeners = new Set<() => void>();
let inFlight: Promise<void> | null = null;
/** Bumps on sign-out and when the owner moves to another creator, so an answer for the last one is dropped */
let run = 0;

const setState = (patch: Partial<QueueState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

export const getQueueState = () => state;
export function subscribeToQueue(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Sign-out, moving to another creator, test helper: forget everything. */
export function resetQueue() {
  run++;
  inFlight = null;
  setState({ posts: [], awaiting: [], loading: false, loaded: false, error: null });
}

export async function fetchQueueRows(now: Date = new Date()): Promise<QueueRow[]> {
  if (await activeCreator.current()) return (await api.get<{ posts?: QueueRow[] }>('/api/posts')).posts ?? [];
  const since = new Date(now.getTime() - WINDOW_DAYS * 86400000).toISOString();
  // Waiting-for-approval rows are always read, whatever their proposed date
  const { data, error } = await getSupabase()
    .from('posts')
    .select(QUEUE_COLUMNS)
    .or(`scheduled_at.gte.${since},posted_at.gte.${since},status.eq.awaiting_approval`)
    .order('scheduled_at', { ascending: true, nullsFirst: false })
    .limit(ROW_LIMIT);
  if (error) throw new Error(error.message);
  return (data ?? []) as QueueRow[];
}

export function refreshQueue(): Promise<void> {
  if (inFlight) return inFlight;
  const mine = run;
  setState({ loading: true });
  inFlight = (async () => {
    try {
      const rows = await fetchQueueRows();
      if (mine === run) setState({ posts: mapRows(rows), awaiting: mapAwaitingRows(rows), loaded: true, loading: false, error: null });
    } catch (e) {
      if (mine === run) setState({ loading: false, loaded: true, error: e instanceof Error ? e.message : 'Could not load your queue' });
    } finally {
      if (mine === run) inFlight = null;
    }
  })();
  return inFlight;
}

export type CancelResult = { ok: true } | { ok: false; error: string };

/** Cancels a scheduled post. Only `scheduled` posts can be cancelled; the server deletes the row. */
export async function cancelQueuePost(id: string): Promise<CancelResult> {
  const post = state.posts.find((p) => p.id === id);
  if (post && !post.cancellable) return { ok: false, error: 'Only scheduled posts can be cancelled' };
  try {
    const res = await api.post<{ success?: boolean }>('/api/post/cancel', { postId: id });
    if (res && res.success === false) return { ok: false, error: 'Could not cancel this post' };
    setState({ posts: state.posts.filter((p) => p.id !== id) });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Could not cancel this post' };
  }
}

export type ApprovalResult = { ok: true } | { ok: false; error: string };

/**
 * Approves a waiting post. It leaves the waiting list at once (optimistic); on success it joins
 * the queue as scheduled at the server's time; on failure it goes back and the error is returned.
 */
export async function approveAwaitingPost(id: string): Promise<ApprovalResult> {
  const item = state.awaiting.find((p) => p.id === id);
  if (!item) return { ok: false, error: 'This post is no longer waiting for your OK.' };
  const index = state.awaiting.indexOf(item);
  const mine = run;
  setState({ awaiting: state.awaiting.filter((p) => p.id !== id) });
  try {
    const approved = await approvePost(id);
    if (mine !== run) return { ok: true };
    const scheduledAt = approved.scheduled_for ?? (item.at != null ? new Date(item.at).toISOString() : null);
    const post = rowToPost({
      id: approved.id,
      content: item.content,
      platform: item.platform,
      status: 'scheduled',
      scheduled_at: scheduledAt,
      posted_at: null,
      error: null,
      created_at: new Date(item.createdAt || Date.now()).toISOString(),
    });
    if (post) setState({ posts: [...state.posts.filter((p) => p.id !== post.id), post].sort((a, b) => a.at - b.at) });
    return { ok: true };
  } catch (e) {
    if (mine !== run) return { ok: false, error: describeApprovalError(e) };
    restoreAwaiting(item, index);
    if (isStaleApprovalError(e)) void refreshQueue();
    return { ok: false, error: describeApprovalError(e) };
  }
}

/** Discards a waiting post (it is never published). Optimistic, with rollback on failure. */
export async function discardAwaitingPost(id: string): Promise<ApprovalResult> {
  const item = state.awaiting.find((p) => p.id === id);
  if (!item) return { ok: false, error: 'This post is no longer waiting for your OK.' };
  const index = state.awaiting.indexOf(item);
  const mine = run;
  setState({ awaiting: state.awaiting.filter((p) => p.id !== id) });
  try {
    await rejectPost(id);
    return { ok: true };
  } catch (e) {
    if (mine !== run) return { ok: false, error: describeApprovalError(e) };
    restoreAwaiting(item, index);
    if (isStaleApprovalError(e)) void refreshQueue();
    return { ok: false, error: describeApprovalError(e) };
  }
}

function restoreAwaiting(item: AwaitingPost, index: number) {
  if (state.awaiting.some((p) => p.id === item.id)) return;
  const next = [...state.awaiting];
  next.splice(Math.min(index, next.length), 0, item);
  setState({ awaiting: next });
}
