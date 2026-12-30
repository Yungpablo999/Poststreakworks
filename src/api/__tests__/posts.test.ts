import { ApiError } from '../createAuthFetch';
import { MediaUploadError } from '../media';
import type { TikTokPostOptions } from '../tiktok';
import type { YouTubePostOptions } from '../youtube';
import {
  POST_MESSAGES,
  PostInputError,
  describePostError,
  describeSummary,
  followPosts,
  forgetBackgroundSeen,
  nextOccurrence,
  publishNow,
  schedulePost,
  textLengthFor,
  type LocalMedia,
  type PostDeps,
} from '../posts';

const NOW = new Date('2030-01-01T12:00:00Z');
const FUTURE = new Date('2030-01-02T12:00:00Z');
const video: LocalMedia = { uri: 'file:///v.mp4', kind: 'video', mimeType: 'video/mp4' };
const tiktok: TikTokPostOptions = {
  privacyLevel: 'PUBLIC_TO_EVERYONE',
  allowComment: false,
  allowDuet: false,
  allowStitch: false,
  yourBrand: false,
  brandedContent: false,
};
const youtube: YouTubePostOptions = { privacyStatus: 'unlisted', title: 'My first upload' };
const image: LocalMedia = { uri: 'file:///i.jpg', kind: 'image', mimeType: 'image/jpeg' };

function makeDeps(over: Partial<PostDeps> = {}) {
  let n = 0;
  const calls: Array<{ path: string; body: any }> = [];
  const deps: PostDeps = {
    post: jest.fn(async (path: string, body: unknown) => {
      calls.push({ path, body });
      return { success: true, postId: `p${++n}` } as never;
    }),
    readBlob: jest.fn(async () => new Blob(['x'], { type: 'video/mp4' })),
    upload: jest.fn(async () => ({ mediaKey: `key${++n}` })),
    now: () => NOW,
    newId: () => `tap${++n}`,
    wait: async () => {},
    ...over,
  };
  return { deps, calls };
}

const apiErr = (status: number, body: unknown) => new ApiError(status, body);

describe('publishNow', () => {
  it('posts to each platform and reports success', async () => {
    const { deps, calls } = makeDeps();
    const r = await publishNow({ content: ' hello ', platforms: ['linkedin', 'threads'] }, deps);
    expect(r.allOk).toBe(true);
    expect(r.succeeded).toEqual(['linkedin', 'threads']);
    expect(calls.map((c) => c.path)).toEqual(['/api/post/now', '/api/post/now']);
    expect(calls[0].body).toEqual({ content: 'hello', platform: 'linkedin', background: true, requestId: expect.any(String) });
    expect(calls[1].body.requestId).not.toBe(calls[0].body.requestId);
    expect(deps.upload).not.toHaveBeenCalled();
  });

  it('reports partial failure with the reason per platform', async () => {
    const { deps } = makeDeps({
      post: jest.fn(async (_p: string, body: any) => {
        if (body.platform === 'threads') throw apiErr(503, { code: 'provider_temporary_error', error: 'x' });
        return { postId: 'ok' } as never;
      }),
    });
    const r = await publishNow({ content: 'hi', platforms: ['linkedin', 'threads', 'facebook'] }, deps);
    expect(r.succeeded).toEqual(['linkedin', 'facebook']);
    expect(r.failed).toEqual([{ platform: 'threads', message: 'Threads is having trouble right now. Try again soon.' }]);
    expect(r.anyOk).toBe(true);
    expect(r.allOk).toBe(false);
    expect(describeSummary(r, 'Posted')).toBe('Posted on LinkedIn, Facebook. Threads: Threads is having trouble right now. Try again soon.');
  });

  it('stops calling after a 401 and flags signedOut', async () => {
    const post = jest.fn(async () => {
      throw apiErr(401, { error: 'Unauthorized', code: 'validation_error' });
    });
    const { deps } = makeDeps({ post: post as never });
    const r = await publishNow({ content: 'hi', platforms: ['linkedin', 'threads'] }, deps);
    expect(post).toHaveBeenCalledTimes(1);
    expect(r.signedOut).toBe(true);
    expect(r.failed.map((f) => f.message)).toEqual([POST_MESSAGES.signedOut, POST_MESSAGES.signedOut]);
  });

  it('a provider 401 is a reconnect message, not a sign-out', async () => {
    const { deps } = makeDeps({
      post: jest.fn(async () => {
        throw apiErr(401, { code: 'provider_auth_error', error: 'LinkedIn rejected' });
      }) as never,
    });
    const r = await publishNow({ content: 'hi', platforms: ['linkedin'] }, deps);
    expect(r.signedOut).toBe(false);
    expect(r.failed[0].message).toBe('LinkedIn needs to be reconnected.');
  });

  it('shows the backend validation message', async () => {
    const { deps } = makeDeps({
      post: jest.fn(async () => {
        throw apiErr(400, { code: 'validation_error', error: 'Missing content or platform.' });
      }) as never,
    });
    const r = await publishNow({ content: 'hi', platforms: ['linkedin'] }, deps);
    expect(r.failed[0].message).toBe('Missing content or platform.');
  });

  it('fails a media-only platform without media, without calling the backend', async () => {
    const { deps } = makeDeps();
    const r = await publishNow({ content: 'hi', platforms: ['instagram', 'linkedin'] }, deps);
    expect(r.failed).toEqual([{ platform: 'instagram', message: 'Instagram posts need a photo or video.' }]);
    expect(r.succeeded).toEqual(['linkedin']);
    expect(deps.post).toHaveBeenCalledTimes(1);
  });

  it('uploads once per media platform and sends its own mediaKey; a text platform gets no video', async () => {
    const { deps, calls } = makeDeps();
    const r = await publishNow({ content: 'hi', platforms: ['youtube', 'tiktok', 'linkedin'], media: video, tiktok, youtube }, deps);
    expect(r.allOk).toBe(true);
    expect(deps.readBlob).toHaveBeenCalledTimes(1);
    expect(deps.upload).toHaveBeenCalledTimes(2);
    const keys = calls.map((c) => c.body.mediaKey);
    expect(keys[0]).toBeDefined();
    expect(keys[1]).toBeDefined();
    expect(keys[0]).not.toBe(keys[1]);
    expect(keys[2]).toBeUndefined();
  });

  it('sends a photo to LinkedIn, Threads and Facebook (one upload each) but never a video', async () => {
    const { deps, calls } = makeDeps();
    const r = await publishNow({ content: 'hi', platforms: ['linkedin', 'threads', 'facebook'], media: image }, deps);
    expect(r.allOk).toBe(true);
    expect(deps.upload).toHaveBeenCalledTimes(3);
    expect(calls.every((c) => typeof c.body.mediaKey === 'string')).toBe(true);

    const second = makeDeps();
    const v = await publishNow({ content: 'hi', platforms: ['linkedin', 'threads', 'facebook'], media: video }, second.deps);
    expect(v.allOk).toBe(true);
    expect(second.deps.upload).not.toHaveBeenCalled();
    expect(second.calls.every((c) => c.body.mediaKey === undefined)).toBe(true);
  });

  it('refuses a WebP photo on a text platform before sending anything', async () => {
    const { deps } = makeDeps();
    const r = await publishNow(
      { content: 'hi', platforms: ['linkedin'], media: { uri: 'x', kind: 'image', mimeType: 'image/webp' } },
      deps,
    );
    expect(r.failed).toEqual([{ platform: 'linkedin', message: 'LinkedIn photos must be JPEG or PNG.' }]);
    expect(deps.post).not.toHaveBeenCalled();
  });

  it('sends publishOptions.tiktok on the TikTok call only, and publishOptions.youtube on the YouTube call only', async () => {
    const { deps, calls } = makeDeps();
    await publishNow({ content: 'hi', platforms: ['youtube', 'tiktok', 'linkedin'], media: video, tiktok, youtube }, deps);
    expect(calls[0].body.publishOptions).toEqual({ youtube: { privacyStatus: 'unlisted', title: 'My first upload' } });
    expect(calls[1].body.publishOptions).toEqual({ tiktok });
    expect(calls[2].body.publishOptions).toBeUndefined();
  });

  it('sends the YouTube title and visibility in exactly the backend contract shape', async () => {
    const { deps, calls } = makeDeps();
    await publishNow(
      { content: 'hi', platforms: ['youtube'], media: video, youtube: { privacyStatus: 'public', title: '  Spaced title  ' } },
      deps,
    );
    expect(calls[0].body.publishOptions).toStrictEqual({ youtube: { privacyStatus: 'public', title: 'Spaced title' } });
    expect(Object.keys(calls[0].body.publishOptions.youtube).sort()).toEqual(['privacyStatus', 'title']);
  });

  it('does not post to YouTube (or upload) without a valid title and visibility', async () => {
    for (const bad of [
      undefined,
      { privacyStatus: 'public', title: '' },
      { privacyStatus: 'public', title: 'x'.repeat(101) },
      { privacyStatus: 'public', title: 'a <b> title' },
      { privacyStatus: 'friends', title: 'ok' },
      { title: 'ok' },
    ]) {
      const { deps } = makeDeps();
      const r = await publishNow({ content: 'hi', platforms: ['youtube'], media: video, youtube: bad as never }, deps);
      expect(r.failed).toEqual([{ platform: 'youtube', message: POST_MESSAGES.youtubeSettings }]);
      expect(deps.post).not.toHaveBeenCalled();
      expect(deps.upload).not.toHaveBeenCalled();
    }
  });

  it('posts the caption exactly as written (only outer whitespace trimmed, nothing appended)', async () => {
    const { deps, calls } = makeDeps();
    const caption = 'My own words.\n\nNo tags here';
    await publishNow({ content: caption, platforms: ['linkedin'] }, deps);
    expect(calls[0].body.content).toBe(caption);
    expect(calls[0].body.content).not.toMatch(/#PostStreak/);
  });

  it('does not post to TikTok (or upload) without valid TikTok settings', async () => {
    const { deps, calls } = makeDeps();
    const r = await publishNow({ content: 'hi', platforms: ['youtube', 'tiktok'], media: video, youtube }, deps);
    expect(r.succeeded).toEqual(['youtube']);
    expect(r.failed).toEqual([{ platform: 'tiktok', message: POST_MESSAGES.tiktokSettings }]);
    expect(calls).toHaveLength(1);
    const bad = await publishNow(
      { content: 'hi', platforms: ['tiktok'], media: video, tiktok: { ...tiktok, privacyLevel: 'SELF_ONLY', brandedContent: true } },
      makeDeps().deps,
    );
    expect(bad.failed[0].message).toBe(POST_MESSAGES.tiktokSettings);
  });

  it('fails a video-only platform given an image', async () => {
    const { deps } = makeDeps();
    const r = await publishNow({ content: 'hi', platforms: ['youtube'], media: image }, deps);
    expect(r.failed[0].message).toBe("YouTube can't post a photo.");
    expect(deps.upload).not.toHaveBeenCalled();
  });

  it('reports an upload failure per platform and does not post', async () => {
    const { deps } = makeDeps({
      upload: jest.fn(async () => {
        throw new MediaUploadError("Couldn't upload that file. Check your connection and try again.");
      }),
    });
    const r = await publishNow({ content: 'hi', platforms: ['instagram'], media: image }, deps);
    expect(r.anyOk).toBe(false);
    expect(r.failed[0].message).toMatch(/Couldn't upload/);
    expect(deps.post).not.toHaveBeenCalled();
  });

  it('throws before sending when the file type is unsupported', async () => {
    const { deps } = makeDeps();
    await expect(
      publishNow({ content: 'hi', platforms: ['instagram'], media: { uri: 'x', kind: 'image', mimeType: 'image/gif' } }, deps),
    ).rejects.toBeInstanceOf(MediaUploadError);
    expect(deps.post).not.toHaveBeenCalled();
  });

  it('rejects empty caption and no platforms', async () => {
    const { deps } = makeDeps();
    await expect(publishNow({ content: '  ', platforms: ['linkedin'] }, deps)).rejects.toThrow(POST_MESSAGES.noContent);
    await expect(publishNow({ content: 'hi', platforms: [] }, deps)).rejects.toThrow(POST_MESSAGES.noPlatform);
  });

  it('enforces the per-platform text limit (Threads counts emoji bytes)', async () => {
    expect(textLengthFor('threads', '😀')).toBe(4);
    expect(textLengthFor('linkedin', '😀')).toBe(2);
    const { deps } = makeDeps();
    const r = await publishNow({ content: 'a'.repeat(501), platforms: ['threads', 'linkedin'] }, deps);
    expect(r.failed[0].message).toBe('Too long for Threads (500 characters max).');
    expect(r.succeeded).toEqual(['linkedin']);
  });

  it('reports a network failure', async () => {
    const { deps } = makeDeps({
      post: jest.fn(async () => {
        throw new TypeError('Network request failed');
      }) as never,
    });
    const r = await publishNow({ content: 'hi', platforms: ['linkedin'] }, deps);
    expect(r.failed[0].message).toBe(POST_MESSAGES.network);
  });
});

describe('schedulePost', () => {
  it('rejects a time in the past or too close', async () => {
    const { deps } = makeDeps();
    await expect(schedulePost({ content: 'hi', platforms: ['linkedin'], scheduledAt: new Date('2029-12-31T00:00:00Z') }, deps)).rejects.toThrow(
      PostInputError,
    );
    await expect(schedulePost({ content: 'hi', platforms: ['linkedin'], scheduledAt: new Date(NOW.getTime() + 5000) }, deps)).rejects.toThrow(
      POST_MESSAGES.pastTime,
    );
    await expect(schedulePost({ content: 'hi', platforms: ['linkedin'], scheduledAt: new Date('nope') }, deps)).rejects.toThrow(PostInputError);
    expect(deps.post).not.toHaveBeenCalled();
  });

  it('uses /api/post/schedule for one platform', async () => {
    const { deps, calls } = makeDeps();
    const r = await schedulePost({ content: 'hi', platforms: ['linkedin'], scheduledAt: FUTURE }, deps);
    expect(r.allOk).toBe(true);
    expect(calls[0]).toEqual({
      path: '/api/post/schedule',
      body: { content: 'hi', platform: 'linkedin', scheduledAt: FUTURE.toISOString() },
    });
  });

  it('uses /api/schedule for several platforms and marks missing ones failed', async () => {
    const { deps, calls } = makeDeps({
      post: jest.fn(async () => ({ success: true, results: [{ platform: 'linkedin', postId: 'a' }] }) as never),
    });
    const r = await schedulePost({ content: 'hi', platforms: ['linkedin', 'threads'], scheduledAt: FUTURE }, deps);
    expect(deps.post).toHaveBeenCalledWith('/api/schedule', { content: 'hi', platforms: ['linkedin', 'threads'], scheduledAt: FUTURE.toISOString() });
    expect(calls).toHaveLength(0);
    expect(r.succeeded).toEqual(['linkedin']);
    expect(r.failed).toEqual([{ platform: 'threads', message: POST_MESSAGES.notScheduled }]);
  });

  it('maps per-platform errors when /api/schedule fails entirely', async () => {
    const { deps } = makeDeps({
      post: jest.fn(async () => {
        throw apiErr(400, {
          success: false,
          error: 'a, b',
          code: 'missing_token',
          errors: [
            { platform: 'linkedin', error: 'A LinkedIn access token is required.', code: 'missing_token' },
            { platform: 'threads', error: 'Threads is down', code: 'provider_temporary_error' },
          ],
        });
      }) as never,
    });
    const r = await schedulePost({ content: 'hi', platforms: ['linkedin', 'threads'], scheduledAt: FUTURE }, deps);
    expect(r.failed).toEqual([
      { platform: 'linkedin', message: "LinkedIn isn't connected. Connect it first." },
      { platform: 'threads', message: 'Threads is having trouble right now. Try again soon.' },
    ]);
  });

  it('handles a 401 on /api/schedule', async () => {
    const { deps } = makeDeps({
      post: jest.fn(async () => {
        throw apiErr(401, { error: 'Unauthorized', code: 'validation_error' });
      }) as never,
    });
    const r = await schedulePost({ content: 'hi', platforms: ['linkedin', 'threads'], scheduledAt: FUTURE }, deps);
    expect(r.signedOut).toBe(true);
    expect(r.failed[0].message).toBe(POST_MESSAGES.signedOut);
  });

  it('with media schedules each platform separately with its own upload', async () => {
    const { deps, calls } = makeDeps();
    const r = await schedulePost({ content: 'hi', platforms: ['youtube', 'tiktok'], scheduledAt: FUTURE, media: video, tiktok, youtube }, deps);
    expect(r.allOk).toBe(true);
    expect(calls.map((c) => c.path)).toEqual(['/api/post/schedule', '/api/post/schedule']);
    expect(calls[0].body.mediaKey).not.toBe(calls[1].body.mediaKey);
    expect(calls[0].body.publishOptions).toEqual({ youtube });
    expect(calls[1].body.publishOptions).toEqual({ tiktok });
  });

  it('does not schedule YouTube without a title and visibility', async () => {
    const { deps, calls } = makeDeps();
    const r = await schedulePost({ content: 'hi', platforms: ['youtube'], scheduledAt: FUTURE, media: video }, deps);
    expect(r.failed[0].message).toBe(POST_MESSAGES.youtubeSettings);
    expect(calls).toHaveLength(0);
  });

  it('does not schedule TikTok without settings', async () => {
    const { deps, calls } = makeDeps();
    const r = await schedulePost({ content: 'hi', platforms: ['tiktok'], scheduledAt: FUTURE, media: video }, deps);
    expect(r.failed[0].message).toBe(POST_MESSAGES.tiktokSettings);
    expect(calls).toHaveLength(0);
  });

  it('media required but missing fails that platform only', async () => {
    const { deps } = makeDeps();
    const r = await schedulePost({ content: 'hi', platforms: ['tiktok', 'linkedin'], scheduledAt: FUTURE }, deps);
    expect(r.failed).toEqual([{ platform: 'tiktok', message: 'TikTok posts need a video.' }]);
    expect(r.succeeded).toEqual(['linkedin']);
  });

  it('reports an upload failure', async () => {
    const { deps } = makeDeps({
      upload: jest.fn(async () => {
        throw new MediaUploadError('Uploads are not available right now.');
      }),
    });
    const r = await schedulePost({ content: 'hi', platforms: ['youtube'], scheduledAt: FUTURE, media: video, youtube }, deps);
    expect(r.failed[0].message).toBe('Uploads are not available right now.');
    expect(deps.post).not.toHaveBeenCalled();
  });
});

describe('a post the platform is still processing', () => {
  it('keeps the server\'s processing flag on the outcome', async () => {
    const post = jest.fn(async () => ({ postId: 'p1', processing: true })) as never;
    const r = await publishNow({ content: 'hi', platforms: ['tiktok'], media: video, tiktok }, makeDeps({ post }).deps);
    expect(r.outcomes[0]).toMatchObject({ platform: 'tiktok', ok: true, processing: true });
    const plain = await publishNow({ content: 'hi', platforms: ['linkedin'] }, makeDeps().deps);
    expect(plain.outcomes[0]).not.toHaveProperty('processing');
  });
});

describe('reloading the Schedule list', () => {
  it('asks for a reload once after a post or schedule goes through, never when nothing did', async () => {
    const changed = jest.fn();
    await publishNow({ content: 'hi', platforms: ['linkedin', 'threads'] }, makeDeps({ changed }).deps);
    expect(changed).toHaveBeenCalledTimes(1);
    await schedulePost({ content: 'hi', platforms: ['linkedin'], scheduledAt: FUTURE }, makeDeps({ changed }).deps);
    await schedulePost({ content: 'hi', platforms: ['linkedin', 'threads'], scheduledAt: FUTURE }, makeDeps({
      changed,
      post: jest.fn(async () => ({ results: [{ platform: 'linkedin', postId: 'p1' }] })) as never,
    }).deps);
    expect(changed).toHaveBeenCalledTimes(3);
    const failing = makeDeps({ changed, post: jest.fn(async () => { throw apiErr(500, { error: 'down' }); }) as never });
    await publishNow({ content: 'hi', platforms: ['linkedin'] }, failing.deps);
    await schedulePost({ content: 'hi', platforms: ['linkedin'], scheduledAt: FUTURE }, failing.deps);
    expect(changed).toHaveBeenCalledTimes(3);
  });
});

describe('describePostError', () => {
  it('maps status and codes', () => {
    expect(describePostError(apiErr(401, { error: 'Unauthorized' }))).toBe(POST_MESSAGES.signedOut);
    expect(describePostError(apiErr(429, null))).toBe(POST_MESSAGES.tooMany);
    expect(describePostError(apiErr(500, null))).toBe(POST_MESSAGES.generic);
    expect(describePostError(apiErr(400, { code: 'expired_token' }), 'facebook')).toBe('Facebook needs to be reconnected.');
    expect(describePostError(apiErr(403, { code: 'not_found', error: 'nope' }))).toBe(POST_MESSAGES.generic);
    expect(describePostError(new Error('boom'))).toBe(POST_MESSAGES.network);
  });
});

describe('describeSummary and nextOccurrence', () => {
  it('describes a total failure with the single reason', async () => {
    const { deps } = makeDeps();
    const r = await publishNow({ content: 'hi', platforms: ['tiktok'] }, deps);
    expect(describeSummary(r, 'Posted')).toBe('TikTok posts need a video.');
  });

  it('picks today if far enough ahead, else tomorrow', () => {
    const now = new Date(2030, 0, 1, 12, 0, 0);
    expect(nextOccurrence(19, 30, now)).toEqual(new Date(2030, 0, 1, 19, 30));
    expect(nextOccurrence(12, 0, now)).toEqual(new Date(2030, 0, 2, 12, 0));
    expect(nextOccurrence(9, 0, now)).toEqual(new Date(2030, 0, 2, 9, 0));
  });
});

describe('posting in the background', () => {
  beforeEach(forgetBackgroundSeen);

  it('says which posts are on their way, and an older backend’s are simply posted', async () => {
    const { deps } = makeDeps({ post: jest.fn(async () => ({ postId: 'p1', queued: true })) as never });
    expect((await publishNow({ content: 'x', platforms: ['linkedin'] }, deps)).outcomes[0]).toEqual({ platform: 'linkedin', ok: true, postId: 'p1', queued: true });
    const old = makeDeps();
    expect((await publishNow({ content: 'x', platforms: ['linkedin'] }, old.deps)).outcomes[0].queued).toBeUndefined();
  });

  it('asks again after a lost answer with the same tap, but only where the backend is known to understand it', async () => {
    const bodies: any[] = [];
    let lost = false;
    const post = jest.fn(async (_path: string, body: any) => {
      bodies.push(body);
      if (lost) { lost = false; throw new TypeError('Network request failed'); }
      return { postId: 'p', queued: true };
    });
    const { deps } = makeDeps({ post: post as never });
    lost = true;
    expect((await publishNow({ content: 'x', platforms: ['linkedin'] }, deps)).anyOk).toBe(false);
    expect(bodies).toHaveLength(1);
    await publishNow({ content: 'x', platforms: ['linkedin'] }, deps);
    lost = true;
    expect((await publishNow({ content: 'x', platforms: ['linkedin'] }, deps)).allOk).toBe(true);
    expect(bodies).toHaveLength(4);
    expect(bodies[3].requestId).toBe(bodies[2].requestId);
  });

  it('never asks again when the backend answered no', async () => {
    const post = jest.fn(async () => ({ postId: 'p', queued: true }));
    const { deps } = makeDeps({ post: post as never });
    await publishNow({ content: 'x', platforms: ['linkedin'] }, deps);
    post.mockRejectedValueOnce(apiErr(503, {}) as never);
    await publishNow({ content: 'x', platforms: ['linkedin'] }, deps);
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('follows each post to its end, through a bad moment, and drops one that was cancelled', async () => {
    const answers: Record<string, any[]> = {
      a: [{ status: 'posting' }, new TypeError('offline'), { status: 'published' }],
      b: [{ status: 'retrying' }, { status: 'failed', error: 'Reconnect Threads.' }],
      c: [apiErr(404, {})],
    };
    const get = jest.fn(async (path: string) => {
      const next = answers[path.slice(-1)].shift();
      if (next instanceof Error) throw next;
      return next;
    });
    const on = (platform: string, postId: string) => ({ platform, ok: true, postId, queued: true });
    const ended = await followPosts([on('linkedin', 'a'), on('threads', 'b'), on('facebook', 'c'), { platform: 'tiktok', ok: true, postId: 'd' }], get as never, async () => {});
    expect(ended).toEqual([{ platform: 'threads', status: 'failed', error: 'Reconnect Threads.' }, { platform: 'linkedin', status: 'published' }]);
    expect(get).toHaveBeenCalledTimes(6);
  });

  it('stops following after a few minutes', async () => {
    let waited = 0;
    const ended = await followPosts([{ platform: 'tiktok', ok: true, postId: 'a', queued: true }], (async () => ({ status: 'posting' })) as never, async (ms) => { waited += ms; });
    expect(ended).toEqual([]);
    expect(waited).toBe(180_000);
  });
});
