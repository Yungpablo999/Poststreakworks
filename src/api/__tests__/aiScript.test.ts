import { ApiError, type AuthFetch } from '../createAuthFetch';
import { AI_MESSAGES, AiEmptyError, AiInputError } from '../ai';
import { generateIdeas } from '../aiIdeas';
import { MAX_DRAFT_CHARS, defaultLength, describeScriptError, draftFormat, readScript, rewriteScriptPart, scriptDraft, scriptFromDraft, scriptToText, writeScript } from '../aiScript';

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

const SCRIPT = { hook: 'A hook', body: 'A body', cta: 'An ask' };

describe('wire contract', () => {
  it('full script: POST /api/ai/script { topic } -> { hook, body, cta }', async () => {
    const { deps, calls } = fake(() => json({ hook: ' A hook ', body: 'A body', cta: 'An ask' }));
    expect(await writeScript('  my idea ', {}, deps)).toEqual(SCRIPT);
    expect(calls).toHaveLength(1);
    expect(calls[0].path).toBe('/api/ai/script');
    expect(calls[0].options).toEqual({ method: 'POST', body: { topic: 'my idea' } });
  });

  it('sends the platform when there is one', async () => {
    const { deps, calls } = fake(() => json(SCRIPT));
    await writeScript('idea', { platform: 'tiktok' }, deps);
    expect(calls[0].options).toEqual({ method: 'POST', body: { topic: 'idea', platform: 'tiktok' } });
  });

  it('part rewrite: sends part + the current script, returns the new script', async () => {
    const { deps, calls } = fake(() => json({ ...SCRIPT, hook: 'A sharper hook' }));
    const out = await rewriteScriptPart('idea', 'hook', SCRIPT, undefined, deps);
    expect(out.hook).toBe('A sharper hook');
    expect(calls[0].path).toBe('/api/ai/script');
    expect(calls[0].options).toEqual({ method: 'POST', body: { topic: 'idea', part: 'hook', current: SCRIPT } });
  });

  it('asks for a topic before calling', async () => {
    const { deps, calls } = fake(() => json(SCRIPT));
    await expect(writeScript('   ', {}, deps)).rejects.toBeInstanceOf(AiInputError);
    await expect(rewriteScriptPart('', 'cta', SCRIPT, undefined, deps)).rejects.toBeInstanceOf(AiInputError);
    expect(calls).toHaveLength(0);
  });
});

describe('bad answers', () => {
  it.each([
    ['null', null],
    ['a missing part', { hook: 'h', body: 'b' }],
    ['an empty part', { hook: 'h', body: '  ', cta: 'c' }],
    ['a non-string part', { hook: 'h', body: 3, cta: 'c' }],
    ['a different shape', { content: 'a post' }],
  ])('%s is an empty answer', async (_what, body) => {
    const { deps } = fake(() => json(body));
    await expect(writeScript('idea', {}, deps)).rejects.toBeInstanceOf(AiEmptyError);
    expect(readScript(body)).toBeNull();
  });
});

describe('errors', () => {
  const failWith = async (status: number, body: unknown) => {
    const { deps } = fake(() => json(body, status));
    try {
      await rewriteScriptPart('idea', 'body', SCRIPT, undefined, deps);
    } catch (e) {
      return e;
    }
    throw new Error('expected a failure');
  };

  it('a non-2xx reply is an ApiError with the status and body', async () => {
    const e = await failWith(502, { error: 'Jarvis is down' });
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).status).toBe(502);
  });

  it('maps each failure to one sentence', async () => {
    expect(describeScriptError(await failWith(401, { error: 'Unauthorized' }))).toBe(AI_MESSAGES.signedOut);
    expect(describeScriptError(await failWith(400, { error: 'Topic required' }))).toBe('Topic required');
    expect(describeScriptError(await failWith(429, { error: 'You have used today’s 10 rewrites.' }))).toBe('You have used today’s 10 rewrites.');
    expect(describeScriptError(await failWith(429, null))).toBe(AI_MESSAGES.tooMany);
    expect(describeScriptError(await failWith(502, { error: 'Jarvis could not write that.' }))).toBe('Jarvis could not write that.');
    expect(describeScriptError(await failWith(502, {}))).toBe(AI_MESSAGES.generic);
    expect(describeScriptError(new AiEmptyError())).toBe(AI_MESSAGES.empty);
    expect(describeScriptError(new TypeError('Network request failed'))).toBe(AI_MESSAGES.network);
  });
});

describe('a script that fits the video', () => {
  const SHOTS = [{ from: 0, to: 3, show: 'Open the fridge', text: 'Day 1' }];

  it('asks for the length the creator picked', async () => {
    const { deps, calls } = fake(() => json(SCRIPT));
    await writeScript('idea', { platform: 'tiktok', seconds: 60 }, deps);
    expect(calls[0].options).toEqual({ method: 'POST', body: { topic: 'idea', platform: 'tiktok', seconds: 60 } });
    expect(defaultLength('long_video')).toBe(300);
    expect(defaultLength('short_video')).toBe(30);
    expect(defaultLength(undefined)).toBe(30);
  });

  it('reads what to film and drops broken shots; an older server without shots still works', () => {
    expect(readScript({ ...SCRIPT, shots: [...SHOTS, { from: 5, to: 4, show: 'x' }, { from: 1, to: 2 }, null] })?.shots).toEqual(SHOTS);
    expect(readScript({ ...SCRIPT, shots: 'none' })).toEqual(SCRIPT);
  });

  it('a saved or copied script is the whole script', () => {
    const text = scriptToText({ ...SCRIPT, lesson: 'One line', shots: SHOTS });
    for (const part of ['A hook', 'A body', 'One line', 'An ask', '0-3s: Open the fridge (on screen: Day 1)']) expect(text).toContain(part);
    expect(scriptToText(SCRIPT)).not.toContain('KEY LESSON');
  });

  it('a draft is one the server takes: a known format, and never over its limit because of the shots', () => {
    expect(draftFormat('long_video')).toBe('long_video');
    expect(draftFormat('30-second Reel')).toBe('short_video');
    expect(scriptDraft('Idea', { ...SCRIPT, shots: SHOTS })).toContain('WHAT TO FILM');
    const long = scriptDraft('Idea', { ...SCRIPT, body: 'x'.repeat(MAX_DRAFT_CHARS - 100), shots: SHOTS });
    expect(long).not.toContain('WHAT TO FILM');
    expect(long.length).toBeLessThanOrEqual(MAX_DRAFT_CHARS);
  });

  it('a saved script reads back exactly as it was; any other draft is not a script', () => {
    const script = { hook: 'A hook', body: 'Para one\n\nPara two', lesson: 'One line', cta: 'An ask', shots: SHOTS };
    expect(scriptFromDraft(scriptDraft('My idea', script))).toEqual({ title: 'My idea', ...script });
    expect(scriptFromDraft(scriptDraft('My idea', SCRIPT))).toEqual({ title: 'My idea', lesson: '', ...SCRIPT });
    expect(scriptFromDraft('Just a caption\n\nwith two paragraphs')).toBeNull();
  });

  it("starts from the idea's angle, trend and opening line, when the idea came from Jarvis", async () => {
    const trend = { topic: 'Hybrid training', whyNow: 'People mix running and lifting', sourceUrl: 'https://a.example/x' };
    await generateIdeas({ niche: 'Fitness' }, fake(() => json({ ideas: [{ title: 'Run and lift', angle: 'For busy parents', hook: 'You can do both.', trend }] })).deps);
    const { deps, calls } = fake(() => json(SCRIPT));
    await writeScript('run and lift', { seconds: 30 }, deps);
    expect(calls[0].options?.body).toEqual({
      topic: 'run and lift',
      seconds: 30,
      angle: 'For busy parents This week: Hybrid training. People mix running and lifting',
      openWith: 'You can do both.',
    });
  });

  it('says when the credit came back', () => {
    expect(describeScriptError(new ApiError(503, { error: "Couldn't write that script just now. Your credit is back." }))).toContain('Your credit is back');
  });
});
