import { ApiError } from './authFetch';
import { aiAuthFetch as realAuthFetch } from './aiFetch';
import { AI_MESSAGES, AiEmptyError, AiInputError, describeAiError, type AiDeps } from './ai';

// Post ideas from Jarvis on the real backend (no UI in here). Same Bearer auth as the other AI calls.
//
//   POST /api/ai/ideas  { niche?, topic?, count?: 1-5 }  -> { ideas: [{ title, angle, hook }] }
//
// At least one of niche / topic is sent. The server keeps the daily limit and answers 429 with its own
// sentence when it is reached; that sentence is what the creator sees.

export interface AiIdea {
  title: string;
  /** Why this works / the take on it, one or two sentences */
  angle: string;
  /** The opening line */
  hook: string;
}

export interface IdeasRequest {
  niche?: string;
  topic?: string;
  count?: number;
}

export const IDEAS_MAX = 5;
export const IDEAS_MIN = 1;

export const IDEAS_MESSAGES = {
  noNiche: 'Pick a niche or type a topic first.',
} as const;

const defaults = (): AiDeps => ({ authFetch: realAuthFetch });

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** Keeps only well-formed ideas (a title at least), tidied and without repeats */
export function cleanIdeas(raw: unknown): AiIdea[] {
  if (!Array.isArray(raw)) return [];
  const out: AiIdea[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const title = str(o.title).replace(/^["“]+|["”]+$/g, '').trim();
    if (!title) continue;
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ title, angle: str(o.angle), hook: str(o.hook).replace(/^["“]+|["”]+$/g, '').trim() });
  }
  return out;
}

export async function generateIdeas(req: IdeasRequest, deps: AiDeps = defaults()): Promise<AiIdea[]> {
  const niche = str(req.niche);
  const topic = str(req.topic);
  if (!niche && !topic) throw new AiInputError(IDEAS_MESSAGES.noNiche);
  const body: IdeasRequest = {};
  if (niche) body.niche = niche;
  if (topic) body.topic = topic;
  if (req.count !== undefined) body.count = Math.min(IDEAS_MAX, Math.max(IDEAS_MIN, Math.round(req.count)));

  const res = await deps.authFetch('/api/ai/ideas', { method: 'POST', body });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  const ideas = cleanIdeas((data as { ideas?: unknown } | null)?.ideas);
  if (ideas.length === 0) throw new AiEmptyError();
  return ideas;
}

/**
 * One short sentence for a toast. A 429 shows the server's own words (it knows the creator's limit);
 * everything else is worded like the other AI screens.
 */
export function describeIdeasError(e: unknown): string {
  if (e instanceof ApiError && e.status === 429) {
    const msg = str((e.body as { error?: unknown } | null)?.error);
    return msg || AI_MESSAGES.tooMany;
  }
  return describeAiError(e);
}
