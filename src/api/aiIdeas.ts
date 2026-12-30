import { ApiError } from './authFetch';
import { aiAuthFetch as realAuthFetch } from './aiFetch';
import { CreatorChangedError } from './createAuthFetch';
import { activeCreator } from '../creators/activeCreator';
import { AI_MESSAGES, AiEmptyError, AiInputError, describeAiError, type AiDeps } from './ai';

// Post ideas from Jarvis on the real backend (no UI in here). Same Bearer auth as the other AI calls.
//
//   POST /api/ai/ideas  { niche?, topic?, count?: 1-5 }  -> { ideas: [{ title, angle, hook, trend? }] }
//
// At least one of niche / topic is sent. The server keeps the daily limit and answers 429 with its own
// sentence when it is reached; that sentence is what the creator sees.

/** Something our research found in the niche this week, with the page it was found on */
export interface IdeaTrend {
  topic: string;
  whyNow: string;
  sourceUrl: string;
}

export interface AiIdea {
  title: string;
  /** Why this works / the take on it, one or two sentences */
  angle: string;
  /** The opening line */
  hook: string;
  /** Only when the idea is built on something trending in the niche right now */
  trend?: IdeaTrend;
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

/** A trend is shown only with a source people can open */
function readTrend(raw: unknown): IdeaTrend | undefined {
  const o = (raw ?? {}) as Record<string, unknown>;
  const trend = { topic: str(o.topic), whyNow: str(o.whyNow), sourceUrl: str(o.sourceUrl) };
  return trend.topic && /^https?:\/\/\S+$/i.test(trend.sourceUrl) ? trend : undefined;
}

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
    const trend = readTrend(o.trend);
    out.push({ title, angle: str(o.angle), hook: str(o.hook).replace(/^["“]+|["”]+$/g, '').trim(), ...(trend ? { trend } : {}) });
  }
  return out;
}

// What Jarvis said about the ideas it gave, by title, so a script for one starts from its angle, opening line and
// trend and not from the title alone. In memory only; the last 60 are plenty.
const said = new Map<string, AiIdea>();
const keyOf = (title: string) => title.trim().toLowerCase();
function remember(ideas: AiIdea[]): void {
  for (const idea of ideas) {
    said.delete(keyOf(idea.title));
    said.set(keyOf(idea.title), idea);
  }
  for (const key of [...said.keys()].slice(0, Math.max(0, said.size - 60))) said.delete(key);
}
/** Sign-out, or moving to another creator */
export const forgetIdeas = (): void => said.clear();
export const ideaBehind = (title: string): AiIdea | undefined => said.get(keyOf(title));

export async function generateIdeas(req: IdeasRequest, deps: AiDeps = defaults()): Promise<AiIdea[]> {
  const niche = str(req.niche);
  const topic = str(req.topic);
  if (!niche && !topic) throw new AiInputError(IDEAS_MESSAGES.noNiche);
  const body: IdeasRequest = {};
  if (niche) body.niche = niche;
  if (topic) body.topic = topic;
  if (req.count !== undefined) body.count = Math.min(IDEAS_MAX, Math.max(IDEAS_MIN, Math.round(req.count)));

  const turn = activeCreator.turn();
  const res = await deps.authFetch('/api/ai/ideas', { method: 'POST', body });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  const ideas = cleanIdeas((data as { ideas?: unknown } | null)?.ideas);
  if (ideas.length === 0) throw new AiEmptyError();
  if (turn !== activeCreator.turn()) throw new CreatorChangedError(); // nor may a screen keep them
  remember(ideas);
  return ideas;
}

/**
 * One short sentence for a toast. A 429 or 503 shows the server's own words (the limit, or "your credit is back");
 * everything else is worded like the other AI screens.
 */
export function describeIdeasError(e: unknown): string {
  if (e instanceof ApiError && (e.status === 429 || e.status === 503)) {
    const msg = str((e.body as { error?: unknown } | null)?.error);
    return msg || (e.status === 429 ? AI_MESSAGES.tooMany : AI_MESSAGES.generic);
  }
  return describeAiError(e);
}
