import { ApiError, type AuthFetch } from '../createAuthFetch';
import { AI_MESSAGES, AiEmptyError, AiInputError } from '../ai';
import { IDEAS_MESSAGES, cleanIdeas, describeIdeasError, generateIdeas } from '../aiIdeas';

type Call = { path: string; options: Parameters<AuthFetch>[1] };

function json(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response;
}
function fake(reply: () => Response) {
  const calls: Call[] = [];
  const authFetch: AuthFetch = async (path, options) => {
    calls.push({ path, options });
    return reply();
  };
  return { deps: { authFetch }, calls };
}

const IDEA = { title: 'My 5-minute reset', angle: 'Quick wins get saved.', hook: 'I stopped scrolling first thing.' };

describe('generateIdeas wire contract', () => {
  it('POST /api/ai/ideas { niche, count } -> { ideas }', async () => {
    const { deps, calls } = fake(() => json({ ideas: [IDEA] }));
    expect(await generateIdeas({ niche: ' Lifestyle ', count: 5 }, deps)).toEqual([IDEA]);
    expect(calls).toHaveLength(1);
    expect(calls[0].path).toBe('/api/ai/ideas');
    expect(calls[0].options).toEqual({ method: 'POST', body: { niche: 'Lifestyle', count: 5 } });
  });

  it('sends a topic, and leaves out what is empty', async () => {
    const { deps, calls } = fake(() => json({ ideas: [IDEA] }));
    await generateIdeas({ niche: '', topic: 'meal prep' }, deps);
    expect(calls[0].options?.body).toEqual({ topic: 'meal prep' });
  });

  it('keeps count within 1-5', async () => {
    const { deps, calls } = fake(() => json({ ideas: [IDEA] }));
    await generateIdeas({ niche: 'Food', count: 12 }, deps);
    await generateIdeas({ niche: 'Food', count: 0 }, deps);
    expect(calls.map((c) => (c.options?.body as { count: number }).count)).toEqual([5, 1]);
  });

  it('needs a niche or a topic, without calling the server', async () => {
    const { deps, calls } = fake(() => json({ ideas: [IDEA] }));
    await expect(generateIdeas({ niche: '  ', topic: '' }, deps)).rejects.toBeInstanceOf(AiInputError);
    await expect(generateIdeas({}, deps)).rejects.toThrow(IDEAS_MESSAGES.noNiche);
    expect(calls).toHaveLength(0);
  });

  it('rejects a reply with no usable ideas', async () => {
    for (const body of [{ ideas: [] }, { ideas: 'nope' }, {}, null, { ideas: [{ angle: 'no title' }, 7] }]) {
      const { deps } = fake(() => json(body));
      await expect(generateIdeas({ niche: 'Food' }, deps)).rejects.toBeInstanceOf(AiEmptyError);
    }
  });

  it.each([401, 400, 429, 502])('a %i becomes an ApiError with the body', async (status) => {
    const { deps } = fake(() => json({ error: 'nope' }, status));
    const err = await generateIdeas({ niche: 'Food' }, deps).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(status);
    expect(err.body).toEqual({ error: 'nope' });
  });
});

describe('cleanIdeas', () => {
  it('trims, unquotes, fills missing fields with "" and drops repeats and junk', () => {
    expect(
      cleanIdeas([
        { title: ' "Batch cook Sunday" ', angle: ' saves time ', hook: '“Do this once.”' },
        { title: 'batch cook sunday', angle: 'dupe', hook: 'dupe' },
        { title: 'No hook' },
        { title: '' },
        'string',
        null,
      ]),
    ).toEqual([
      { title: 'Batch cook Sunday', angle: 'saves time', hook: 'Do this once.' },
      { title: 'No hook', angle: '', hook: '' },
    ]);
  });
});

describe('describeIdeasError', () => {
  it('shows the server sentence on a 429 (the daily limit)', () => {
    expect(describeIdeasError(new ApiError(429, { error: "You've used today's 5 ideas. More tomorrow." }))).toBe(
      "You've used today's 5 ideas. More tomorrow.",
    );
    expect(describeIdeasError(new ApiError(429, null))).toBe(AI_MESSAGES.tooMany);
  });
  it('words the rest like the other AI screens', () => {
    expect(describeIdeasError(new ApiError(401, { error: 'Unauthorized' }))).toBe(AI_MESSAGES.signedOut);
    expect(describeIdeasError(new ApiError(400, { error: 'Niche or topic required' }))).toBe('Niche or topic required');
    expect(describeIdeasError(new ApiError(502, { error: 'upstream exploded' }))).toBe(AI_MESSAGES.generic);
    expect(describeIdeasError(new TypeError('Network request failed'))).toBe(AI_MESSAGES.network);
    expect(describeIdeasError(new AiEmptyError())).toBe(AI_MESSAGES.empty);
  });
});

describe('what is trending', () => {
  const trend = { topic: 'Hybrid training', whyNow: 'People ask how to run and lift', sourceUrl: 'https://news.example/x' };
  it('keeps a trend with a source people can open, and only then', () => {
    const idea = { title: 'T', angle: 'A', hook: 'H' };
    expect(cleanIdeas([{ ...idea, trend }])[0].trend).toEqual(trend);
    for (const bad of [null, 'x', { ...trend, sourceUrl: 'javascript:alert(1)' }, { ...trend, topic: '' }]) {
      expect(cleanIdeas([{ ...idea, trend: bad }])[0]).toEqual(idea);
    }
  });
});
