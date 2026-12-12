import { ApiError, type AuthFetch } from '../createAuthFetch';
import { AI_MESSAGES, AiEmptyError, AiInputError } from '../ai';
import { describeScriptError, readScript, rewriteScriptPart, writeScript } from '../aiScript';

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
    expect(await writeScript('  my idea ', undefined, deps)).toEqual(SCRIPT);
    expect(calls).toHaveLength(1);
    expect(calls[0].path).toBe('/api/ai/script');
    expect(calls[0].options).toEqual({ method: 'POST', body: { topic: 'my idea' } });
  });

  it('sends the platform when there is one', async () => {
    const { deps, calls } = fake(() => json(SCRIPT));
    await writeScript('idea', 'tiktok', deps);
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
    await expect(writeScript('   ', undefined, deps)).rejects.toBeInstanceOf(AiInputError);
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
    await expect(writeScript('idea', undefined, deps)).rejects.toBeInstanceOf(AiEmptyError);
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
