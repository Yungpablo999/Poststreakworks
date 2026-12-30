import { ApiError } from './authFetch';
import { CreatorChangedError } from './createAuthFetch';

// Video checks (Viral Coach and video Repurpose) that the backend does in the background, so the creator can leave the
// screen. The app asks for it with { background: true }. A backend that can answers 202 { jobId }, and the result is
// fetched here; an older one just answers with the result, as before.
//
//   GET /api/ai/jobs/:id        -> { job: { id, kind, status, createdAt, finishedAt, result?, error? } }
//   GET /api/ai/jobs?kind=...   -> { jobs: [...] }, newest first, kept for 90 days

export type JobKind = 'viral_coach' | 'repurpose_video';
export interface AiJob {
  id: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  createdAt: string;
  result?: unknown;
  error?: string;
}

type Fetch = (path: string) => Promise<Response>;
export interface JobDeps {
  authFetch: Fetch;
  /** The backend took it: the creator may leave */
  onBackground?: () => void;
  wait?: (ms: number) => Promise<void>;
  now?: () => number;
}

const ASK_EVERY_MS = 3_000;
/** The backend gives up after 15 minutes and returns the credits; this is a little longer, so it hears that */
const ASK_FOR_MS = 17 * 60_000;

export const STILL_CHECKING = 'This one is taking longer than usual. You’ll find it under Past checks when it’s ready.';
export class StillCheckingError extends Error {
  constructor() {
    super(STILL_CHECKING);
    this.name = 'StillCheckingError';
  }
}

/** The result of a video check: `data` itself, or what the background job ends with */
export async function videoCheckResult(res: Response, data: unknown, deps: JobDeps): Promise<unknown> {
  const id = (data as { jobId?: unknown } | null)?.jobId;
  if (res.status !== 202 || typeof id !== 'string') return data;
  deps.onBackground?.();
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = deps.now ?? Date.now;
  const end = now() + ASK_FOR_MS;
  while (now() < end) {
    await wait(ASK_EVERY_MS);
    let answer: Response;
    try {
      answer = await deps.authFetch(`/api/ai/jobs/${encodeURIComponent(id)}`);
    } catch (e) {
      if (e instanceof CreatorChangedError) throw e;
      continue; // no signal for a moment: the work goes on without us
    }
    const body = (await answer.json().catch(() => null)) as { job?: AiJob } | null;
    if (!answer.ok) {
      if (answer.status === 401 || answer.status === 403 || answer.status === 404) throw new ApiError(answer.status, body);
      continue;
    }
    if (body?.job?.status === 'done') return body.job.result;
    if (body?.job?.status === 'failed') throw new ApiError(503, { error: body.job.error });
  }
  throw new StillCheckingError();
}

const STATUSES = ['queued', 'running', 'done', 'failed'];

/** The creator's latest checks. [] with an older backend, or when they can't be read: the list then just isn't shown. */
export async function pastChecks(kind: JobKind, authFetch: Fetch = plainFetch): Promise<AiJob[]> {
  try {
    const res = await authFetch(`/api/ai/jobs?kind=${kind}`);
    if (!res.ok) return [];
    const jobs = ((await res.json()) as { jobs?: unknown }).jobs;
    return (Array.isArray(jobs) ? jobs : []).filter(
      (j): j is AiJob => typeof j?.id === 'string' && STATUSES.includes(j.status) && !Number.isNaN(Date.parse(j.createdAt)),
    );
  } catch {
    return [];
  }
}

/** Reading saved results sends nothing to AI, so it never asks the AI question */
const plainFetch: Fetch = (path) => {
  const { authFetch } = require('./authFetch') as typeof import('./authFetch');
  return authFetch(path);
};
