import { api } from './authFetch';
import { ApiError } from './createAuthFetch';

// Autopilot "Schedule after I approve" writes posts with status `awaiting_approval`. They never go out
// until the creator approves each one.
//
//   POST /api/autopilot/approve { postId } -> 200 { post: { id, status: 'scheduled', scheduled_for } }
//   POST /api/autopilot/reject  { postId } -> 200 { ok: true }
//   401 signed out · 404 not found / not yours · 409 not waiting for approval any more

export const AWAITING_APPROVAL = 'awaiting_approval';

export interface ApprovedPost {
  id: string;
  status: 'scheduled';
  scheduled_for: string | null;
}

export const APPROVAL_MESSAGES = {
  signedOut: 'Your session has expired. Sign in again.',
  notFound: 'This post is gone. It may have been removed already.',
  notWaiting: 'This post is no longer waiting for your OK.',
  network: "Couldn't reach PostStreak. Check your connection and try again.",
  generic: "Couldn't do that. Try again in a moment.",
} as const;

/** One short sentence for a toast when approving or discarding fails */
export function describeApprovalError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 401) return APPROVAL_MESSAGES.signedOut;
    if (e.status === 404) return APPROVAL_MESSAGES.notFound;
    if (e.status === 409) return APPROVAL_MESSAGES.notWaiting;
    return APPROVAL_MESSAGES.generic;
  }
  return APPROVAL_MESSAGES.network;
}

/** True when the server says the post is gone or already handled, so the queue should reload */
export function isStaleApprovalError(e: unknown): boolean {
  return e instanceof ApiError && (e.status === 404 || e.status === 409);
}

/** Approves one waiting post: the server schedules it and returns its time */
export async function approvePost(postId: string): Promise<ApprovedPost> {
  const res = await api.post<{ post?: Partial<ApprovedPost> } | null>('/api/autopilot/approve', { postId });
  const post = res?.post;
  if (!post || typeof post.id !== 'string') throw new ApiError(500, { error: 'Unexpected response' });
  return { id: post.id, status: 'scheduled', scheduled_for: typeof post.scheduled_for === 'string' ? post.scheduled_for : null };
}

/** Discards one waiting post. It is never published. */
export async function rejectPost(postId: string): Promise<void> {
  const res = await api.post<{ ok?: boolean } | null>('/api/autopilot/reject', { postId });
  if (!res || res.ok !== true) throw new ApiError(500, { error: 'Unexpected response' });
}
