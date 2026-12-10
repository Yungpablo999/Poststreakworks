import { ApiError, type AuthFetch } from '../createAuthFetch';
import { AI_MESSAGES, AiEmptyError, AiInputError } from '../ai';
import {
  cleanVersions,
  describeRepurposeError,
  isLink,
  isUnreadableLinkError,
  REPURPOSE_MESSAGES,
  repurpose,
  toRepurposePlatforms,
} from '../aiRepurpose';

function json(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response;
}
function fake(reply: () => Response | Promise<Response>) {
  const calls: { path: string; options: Parameters<AuthFetch>[1] }[] = [];
  const authFetch: AuthFetch = async (path, options) => {
    calls.push({ path, options });
    return reply();
  };
  return { deps: { authFetch }, calls };
}

describe('repurpose wire contract', () => {
  it('POST /api/ai/repurpose { source, platforms } -> versions, in the order picked', async () => {
    const { deps, calls } = fake(() =>
      json({ versions: [{ platform: 'threads', content: ' Threads post ' }, { platform: 'tiktok', content: 'TikTok caption' }] }),
    );
    const out = await repurpose('  my post text  ', ['tiktok', 'threads'], deps);
    expect(calls).toHaveLength(1);
    expect(calls[0].path).toBe('/api/ai/repurpose');
    expect(calls[0].options).toEqual({ method: 'POST', body: { source: 'my post text', platforms: ['tiktok', 'threads'] } });
    expect(out).toEqual([
      { platform: 'tiktok', content: 'TikTok caption' },
      { platform: 'threads', content: 'Threads post' },
    ]);
  });

  it('sends a link as the source, as is', async () => {
    const { deps, calls } = fake(() => json({ versions: [{ platform: 'linkedin', content: 'Post' }] }));
    await repurpose('https://example.com/blog/post', ['linkedin'], deps);
    expect((calls[0].options as { body: { source: string } }).body.source).toBe('https://example.com/blog/post');
  });

  it('checks input before calling', async () => {
    const { deps, calls } = fake(() => json({}));
    await expect(repurpose('   ', ['tiktok'], deps)).rejects.toThrow(REPURPOSE_MESSAGES.noSource);
    await expect(repurpose('text', [], deps)).rejects.toBeInstanceOf(AiInputError);
    await expect(repurpose('text', ['myspace'], deps)).rejects.toThrow(REPURPOSE_MESSAGES.noPlatform);
    await expect(repurpose('text', ['tiktok', 'instagram', 'youtube', 'linkedin', 'facebook', 'threads', 'x'], deps)).rejects.toThrow(
      REPURPOSE_MESSAGES.tooManyPlatforms,
    );
    expect(calls).toHaveLength(0);
  });

  it('an answer with no usable versions is an empty answer', async () => {
    for (const body of [null, {}, { versions: 'nope' }, { versions: [{ platform: 'tiktok', content: '  ' }] }, { versions: [{ platform: 'instagram', content: 'not asked for' }] }]) {
      const { deps } = fake(() => json(body));
      await expect(repurpose('text', ['tiktok'], deps)).rejects.toBeInstanceOf(AiEmptyError);
    }
  });

  it.each([401, 400, 422, 429, 502])('a %i becomes an ApiError with the body', async (status) => {
    const { deps } = fake(() => json({ error: 'Server says no' }, status));
    const err = await repurpose('text', ['tiktok'], deps).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(status);
    expect(err.body).toEqual({ error: 'Server says no' });
  });
});

describe('helpers', () => {
  it('cleanVersions keeps one well-formed version per asked platform', () => {
    expect(
      cleanVersions(
        { versions: [{ platform: 'TikTok', content: 'a' }, { platform: 'tiktok', content: 'dupe' }, { platform: 7, content: 'b' }, 'junk', null, { platform: 'x', content: 'c' }] },
        ['x', 'tiktok'],
      ),
    ).toEqual([
      { platform: 'x', content: 'c' },
      { platform: 'tiktok', content: 'a' },
    ]);
  });

  it('toRepurposePlatforms keeps contract ids only, once each', () => {
    expect(toRepurposePlatforms(['TikTok', 'tiktok', 'pinterest', ' x ', 'linkedin'])).toEqual(['tiktok', 'x', 'linkedin']);
  });

  it('isLink is true only for one whole http(s) link', () => {
    expect(isLink('https://example.com/a?b=1')).toBe(true);
    expect(isLink('  http://site.org  ')).toBe(true);
    expect(isLink('read this https://example.com')).toBe(false);
    expect(isLink('example.com')).toBe(false);
    expect(isLink('ftp://example.com')).toBe(false);
  });
});

describe('describeRepurposeError', () => {
  it('shows the server’s own words for an unreadable link and for the limit', () => {
    const msg = "We couldn't read that link. Paste the text or transcript instead.";
    expect(describeRepurposeError(new ApiError(422, { error: msg }))).toBe(msg);
    expect(describeRepurposeError(new ApiError(422, null))).toBe(REPURPOSE_MESSAGES.badLink);
    expect(describeRepurposeError(new ApiError(429, { error: 'You’ve used this week’s repurposes.' }))).toBe('You’ve used this week’s repurposes.');
    expect(describeRepurposeError(new ApiError(429, null))).toBe(AI_MESSAGES.tooMany);
  });

  it('falls back to the shared AI messages', () => {
    expect(describeRepurposeError(new ApiError(401, null))).toBe(AI_MESSAGES.signedOut);
    expect(describeRepurposeError(new ApiError(400, { error: 'Source required' }))).toBe('Source required');
    expect(describeRepurposeError(new ApiError(502, { error: 'upstream' }))).toBe(AI_MESSAGES.generic);
    expect(describeRepurposeError(new TypeError('Network request failed'))).toBe(AI_MESSAGES.network);
    expect(describeRepurposeError(new AiEmptyError())).toBe(AI_MESSAGES.empty);
  });

  it('isUnreadableLinkError is only the 422', () => {
    expect(isUnreadableLinkError(new ApiError(422, null))).toBe(true);
    expect(isUnreadableLinkError(new ApiError(400, null))).toBe(false);
    expect(isUnreadableLinkError(new Error('x'))).toBe(false);
  });
});
