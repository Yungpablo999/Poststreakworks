import { useCallback, useEffect, useRef, useState } from 'react';
import { generateIdeas, type AiIdea } from '../api/aiIdeas';
import { nicheId } from '../config/niches';
import { NICHE_LABELS, type IdeaGoal } from '../data';

// Real ideas from Jarvis (POST /api/ai/ideas) for the small idea spots around the app:
// the composer's "Another" button, the desktop "Ask Jarvis" card and the Home ideas row.
// Ideas come in batches, so a few taps can be answered without asking the server each time.

/** What each goal asks Jarvis for, sent with the niche */
export const GOAL_BRIEF: Record<IdeaGoal, string> = {
  followers: 'ideas people share, to reach new followers',
  saves: 'useful ideas people save for later',
  comments: 'ideas that end on a question people want to answer',
  often: 'quick ideas that are fast to film today',
};

/** "Lifestyle, Food (useful ideas people save for later)": the niche line the ideas route gets */
export function nicheBrief(niches: string[], goal: IdeaGoal): string {
  const labels = niches.map((n) => NICHE_LABELS[n] ?? n).filter(Boolean);
  return labels.length ? `${labels.join(', ')} (${GOAL_BRIEF[goal]})` : '';
}

/** The creator's niches from their profile, their own words included (Lifestyle if none) */
export function profileNiches(niches?: string[]): string[] {
  const n = Array.from(new Set((niches ?? []).map(nicheId).filter(Boolean)));
  return n.length ? n : ['lifestyle'];
}

export const IDEA_BATCH = 5;

/**
 * Hands out one idea at a time from a fetched batch; asks the server again only when the batch runs out.
 * `next()` throws the request error (show it with describeIdeasError). `loading` is true while asking.
 */
export function useIdeaBuffer(niche: string) {
  const buffer = useRef<AiIdea[]>([]);
  const bufferFor = useRef(niche);
  const inFlight = useRef<Promise<AiIdea[]> | null>(null);
  const [loading, setLoading] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const next = useCallback(
    async (opts: { topic?: string; skip?: string | null } = {}): Promise<AiIdea | null> => {
      const key = `${niche}|${opts.topic ?? ''}`;
      if (bufferFor.current !== key) {
        buffer.current = [];
        bufferFor.current = key;
      }
      const skip = opts.skip?.trim().toLowerCase();
      const take = () => {
        while (buffer.current.length) {
          const idea = buffer.current.shift()!;
          if (idea.title.toLowerCase() !== skip) return idea;
        }
        return null;
      };
      const ready = take();
      if (ready) return ready;
      if (inFlight.current) return null;

      setLoading(true);
      try {
        inFlight.current = generateIdeas({ niche: niche || undefined, topic: opts.topic, count: IDEA_BATCH });
        const ideas = await inFlight.current;
        if (bufferFor.current === key) buffer.current = ideas;
        return take();
      } finally {
        inFlight.current = null;
        if (alive.current) setLoading(false);
      }
    },
    [niche],
  );

  return { next, loading };
}

// ── Session cache for the Home ideas row: one request per niche line until the app reloads ──
const sessionIdeas = new Map<string, AiIdea[]>();

export function cachedIdeas(niche: string): AiIdea[] | undefined {
  return sessionIdeas.get(niche);
}

/** Fetches ideas for a niche line and keeps them for the session (`fresh` asks again and replaces them) */
export async function loadSessionIdeas(niche: string, fresh = false): Promise<AiIdea[]> {
  const have = sessionIdeas.get(niche);
  if (have && !fresh) return have;
  const ideas = await generateIdeas({ niche, count: IDEA_BATCH });
  sessionIdeas.set(niche, ideas);
  return ideas;
}

/** Sign-out, or moving to another creator */
export function clearSessionIdeas() {
  sessionIdeas.clear();
}
