// Viral Coach: uploads the video, then POST /api/ai/viral-coach, behind the AI consent.
import { ApiError } from '../api/authFetch';
import { AiConsentDeclinedError } from '../api/aiFetch';
import { MediaUploadError } from '../api/media';
import { VIRAL_COACH_MAX_BYTES, VIRAL_COACH_MESSAGES, checkVideo, describeViralCoachError, readViralCoach, verdictFor, type ViralCoachDeps } from '../api/aiViralCoach';

const json = (body: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;
const video = (size = 1000, type = 'video/mp4') => ({ size, type }) as unknown as Blob;

const REPLY = {
  score: 74,
  verdict: 'Almost there',
  summary: 'Clear idea, slow first second.',
  checks: [
    { area: 'hook', score: 60, note: 'Starts on a pause.' },
    { area: 'pacing', score: 80, note: 'Steady.' },
    { area: 'nonsense', score: 10, note: 'x' },
  ],
  tips: ['Cut the first second.', 'Add on-screen text.', 'End with a question.'],
};

function deps(over: Partial<ViralCoachDeps> = {}): ViralCoachDeps & { authFetch: jest.Mock; upload: jest.Mock } {
  return {
    authFetch: jest.fn(async () => json(REPLY)),
    upload: jest.fn(async () => ({ mediaKey: 'u/me/2026/12/a.mp4', publicUrl: 'https://x/a.mp4' })),
    ensureConsent: async () => true,
    ...over,
  } as ViralCoachDeps & { authFetch: jest.Mock; upload: jest.Mock };
}

describe('checkVideo', () => {
  it('uploads, then asks Viral Coach with the key and caption', async () => {
    const d = deps();
    const r = await checkVideo({ video: video(), caption: '  My caption ' }, d);
    expect(d.upload).toHaveBeenCalledTimes(1);
    expect(d.authFetch).toHaveBeenCalledWith('/api/ai/viral-coach', { method: 'POST', body: { mediaKey: 'u/me/2026/12/a.mp4', caption: 'My caption' } });
    expect(r.score).toBe(74);
    expect(r.checks.map((c) => c.area)).toEqual(['hook', 'pacing']);
    expect(r.tips).toHaveLength(3);
  });

  it('asks for AI consent before uploading anything', async () => {
    const d = deps({ ensureConsent: async () => false });
    await expect(checkVideo({ video: video() }, d)).rejects.toBeInstanceOf(AiConsentDeclinedError);
    expect(d.upload).not.toHaveBeenCalled();
  });

  it('refuses non-videos and videos over the limit before uploading', async () => {
    const d = deps();
    await expect(checkVideo({ video: video(10, 'image/png') }, d)).rejects.toThrow(VIRAL_COACH_MESSAGES.notVideo);
    await expect(checkVideo({ video: video(VIRAL_COACH_MAX_BYTES + 1) }, d)).rejects.toThrow(VIRAL_COACH_MESSAGES.tooBig);
    expect(d.upload).not.toHaveBeenCalled();
  });

  it('passes server errors on as ApiError', async () => {
    const d = deps({ authFetch: jest.fn(async () => json({ error: 'The AI took too long to read the video. Try a shorter clip.' }, 504)) as never });
    const e = await checkVideo({ video: video() }, d).catch((x) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(describeViralCoachError(e)).toBe('The AI took too long to read the video. Try a shorter clip.');
  });
});

describe('readViralCoach', () => {
  it('needs a score and at least one tip', () => {
    expect(readViralCoach({ score: 50 })).toBeNull();
    expect(readViralCoach({ tips: ['a'] })).toBeNull();
    expect(readViralCoach({ score: 130, tips: ['a'] })?.score).toBe(100);
  });
  it('falls back to our own verdict', () => {
    expect(readViralCoach({ score: 85, tips: ['a'] })?.verdict).toBe('Ready to post');
    expect(verdictFor(50)).toBe('Needs work');
  });
  it('shows upload problems in their own words', () => {
    expect(describeViralCoachError(new MediaUploadError('Videos can be up to 1 GB.'))).toBe('Videos can be up to 1 GB.');
  });
});
