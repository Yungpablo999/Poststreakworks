// Viral Coach: uploads the video, then POST /api/ai/viral-coach, behind the AI consent.
import { ApiError } from '../api/authFetch';
import { AiConsentDeclinedError } from '../api/aiFetch';
import { MediaUploadError } from '../api/media';
import { VIRAL_COACH_MAX_BYTES, VIRAL_COACH_MESSAGES, checkVideo, describeViralCoachError, isYouTubeLink, readViralCoach, verdictFor, type ViralCoachDeps } from '../api/aiViralCoach';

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
    upload: jest.fn(async () => ({ mediaKey: 'u/me/2026/12/a.mp4', background: true, publicUrl: 'https://x/a.mp4' })),
    ensureConsent: async () => true,
    ...over,
  } as ViralCoachDeps & { authFetch: jest.Mock; upload: jest.Mock };
}

describe('checkVideo', () => {
  it('uploads, then asks Viral Coach with the key and caption', async () => {
    const d = deps();
    const r = await checkVideo({ video: video(), caption: '  My caption ' }, d);
    expect(d.upload).toHaveBeenCalledTimes(1);
    expect(d.authFetch).toHaveBeenCalledWith('/api/ai/viral-coach', { method: 'POST', body: { mediaKey: 'u/me/2026/12/a.mp4', background: true, caption: 'My caption' } });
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

describe('videos to match (optional)', () => {
  it('uploads example videos and passes YouTube links, after the main video', async () => {
    let n = 0;
    const d = deps({ upload: jest.fn(async () => ({ mediaKey: `u/me/2026/12/${++n}.mp4`, publicUrl: 'x' })) as never });
    await checkVideo({ video: video(), references: [{ video: video(500) }, { youtubeUrl: ' https://youtu.be/dQw4w9WgXcQ ' }] }, d);
    expect(d.authFetch).toHaveBeenCalledWith('/api/ai/viral-coach', {
      method: 'POST',
      body: { mediaKey: 'u/me/2026/12/1.mp4', background: true, references: [{ mediaKey: 'u/me/2026/12/2.mp4' }, { youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ' }] },
    });
  });
  it('sends no references when there are none', async () => {
    const d = deps();
    await checkVideo({ video: video(), references: [] }, d);
    expect((d.authFetch.mock.calls[0] as unknown[])[1]).toEqual({ method: 'POST', body: { mediaKey: 'u/me/2026/12/a.mp4', background: true } });
  });
  it('refuses bad links and non-video examples before uploading anything', async () => {
    const d = deps();
    await expect(checkVideo({ video: video(), references: [{ youtubeUrl: 'https://www.tiktok.com/@a/video/1' }] }, d)).rejects.toThrow(VIRAL_COACH_MESSAGES.badLink);
    await expect(checkVideo({ video: video(), references: [{ video: video(10, 'image/png') }] }, d)).rejects.toThrow(VIRAL_COACH_MESSAGES.exampleNotVideo);
    expect(d.upload).not.toHaveBeenCalled();
  });
  it('recognises YouTube links', () => {
    expect(isYouTubeLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(true);
    expect(isYouTubeLink('https://youtube.com/shorts/dQw4w9WgXcQ?si=abc')).toBe(true);
    expect(isYouTubeLink('https://youtu.be/dQw4w9WgXcQ')).toBe(true);
    expect(isYouTubeLink('https://www.instagram.com/reel/abc/')).toBe(false);
    expect(isYouTubeLink('youtube')).toBe(false);
  });
});

describe('readViralCoach, deep review', () => {
  it('reads the format, sound, trend notes and comparisons', () => {
    const r = readViralCoach({
      ...REPLY,
      formatLabel: 'Trend / lip-sync',
      niche: 'lifestyle',
      sound: { title: 'Come Here', artist: null },
      trendNotes: ['Open on a close-up', 7],
      comparisons: [
        { source: 'youtube', title: 'Big', url: 'https://www.youtube.com/watch?v=bbbbbbbbbbb', views: 2400000, whatTheyDo: 'Cuts on the beat.', yourGap: 'Add a cut at 0:03.' },
        { source: 'youtube', title: 'Bad link', url: 'javascript:x', whatTheyDo: 'a', yourGap: 'b' },
        { title: 'Missing parts' },
      ],
    });
    expect(r?.formatLabel).toBe('Trend / lip-sync');
    expect(r?.sound).toEqual({ title: 'Come Here', artist: null });
    expect(r?.trendNotes).toEqual(['Open on a close-up']);
    expect(r?.comparisons).toHaveLength(2);
    expect(r?.comparisons[1].url).toBeUndefined();
  });
  it('still reads the older, shorter reply', () => {
    const r = readViralCoach(REPLY);
    expect(r?.comparisons).toEqual([]);
    expect(r?.trendNotes).toEqual([]);
    expect(r?.sound).toBeNull();
  });
});
