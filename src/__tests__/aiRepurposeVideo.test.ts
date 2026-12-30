// Repurpose a video: uploads it (or sends a YouTube link), then POST /api/ai/repurpose/video, behind the AI consent.
import { ApiError } from '../api/authFetch';
import { AiConsentDeclinedError } from '../api/aiFetch';
import { AiEmptyError } from '../api/ai';
import { MediaUploadError } from '../api/media';
import { VIRAL_COACH_MAX_BYTES } from '../api/aiViralCoach';
import { REPURPOSE_VIDEO_MESSAGES, fullCaption, readRepurposeVideo, repurposeVideo, type RepurposeVideoDeps } from '../api/aiRepurposeVideo';

const json = (body: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;
const video = (size = 1000, type = 'video/mp4') => ({ size, type }) as unknown as Blob;

const REPLY = {
  durationSeconds: 48,
  formatLabel: 'Talking to camera',
  niche: 'fitness',
  sound: null,
  summary: 'A coach explains three gym mistakes.',
  moments: [
    { at: 30, label: 'Mistake 3', note: 'The strongest example.' },
    { at: 0, label: 'Opening', note: 'Starts with a question.' },
  ],
  recipe: [
    { id: 'opening', label: 'Opening', value: 'A question' },
    { id: 'nonsense', label: 'X', value: 'y' },
  ],
  plans: [
    { platform: 'linkedin', format: 'Square', length: '40 seconds', clips: [{ start: 0, end: 48, why: 'All of it.' }], hook: '3 gym mistakes', sound: 'Subtitles on.', caption: 'Most people…', hashtags: ['fitness'] },
    { platform: 'tiktok', format: 'Vertical', length: '15-20 seconds', clips: [{ start: 28, end: 46, why: 'Best part.' }, { start: 9, end: 3, why: 'backwards' }], hook: 'Stop doing this', sound: 'Keep your voice.', caption: 'Mistake 3 is the worst', hashtags: ['#gymtok', 'fitness'] },
    { platform: 'youtube', caption: 'not asked', hook: 'x' },
  ],
  ideas: [{ id: 'idea-1', title: 'Three kitchen mistakes', keeps: ['Question opening'], tweaks: { tiktok: 'Cut to 20 s.', youtube: 'not asked' } }],
  trendNotes: ['TikTok: 15-25 s does best'],
};

function deps(over: Partial<RepurposeVideoDeps> = {}): RepurposeVideoDeps & { authFetch: jest.Mock; upload: jest.Mock } {
  return {
    authFetch: jest.fn(async () => json(REPLY)),
    upload: jest.fn(async () => ({ mediaKey: 'u/me/2026/12/a.mp4', background: true, publicUrl: 'https://x/a.mp4' })),
    ensureConsent: async () => true,
    ...over,
  } as RepurposeVideoDeps & { authFetch: jest.Mock; upload: jest.Mock };
}

describe('repurposeVideo', () => {
  it('uploads the video, then asks for plans with the key, platforms and caption', async () => {
    const d = deps();
    const r = await repurposeVideo({ video: video() }, ['tiktok', 'LinkedIn', 'tiktok'], '  first caption ', d);
    expect(d.upload).toHaveBeenCalledTimes(1);
    expect(d.authFetch).toHaveBeenCalledWith('/api/ai/repurpose/video', {
      method: 'POST',
      body: { mediaKey: 'u/me/2026/12/a.mp4', background: true, platforms: ['tiktok', 'linkedin'], caption: 'first caption' },
    });
    expect(r.plans.map((p) => p.platform)).toEqual(['tiktok', 'linkedin']);
  });

  it('sends the video length with an upload when the picker knows it', async () => {
    const d = deps();
    await repurposeVideo({ video: video(), durationSeconds: 48 }, ['tiktok'], undefined, d);
    expect(d.authFetch.mock.calls[0][1].body).toEqual({ mediaKey: 'u/me/2026/12/a.mp4', background: true, durationSeconds: 48, platforms: ['tiktok'] });
    await repurposeVideo({ video: video(), durationSeconds: 0 }, ['tiktok'], undefined, d);
    expect(d.authFetch.mock.calls[1][1].body).not.toHaveProperty('durationSeconds');
  });

  it('sends a YouTube link as it is, without uploading', async () => {
    const d = deps();
    await repurposeVideo({ youtubeUrl: ' https://youtu.be/dQw4w9WgXcQ ' }, ['tiktok'], undefined, d);
    expect(d.upload).not.toHaveBeenCalled();
    expect(d.authFetch).toHaveBeenCalledWith('/api/ai/repurpose/video', { method: 'POST', body: { youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ', background: true, platforms: ['tiktok'] } });
  });

  it('asks for AI consent before uploading anything', async () => {
    const d = deps({ ensureConsent: async () => false });
    await expect(repurposeVideo({ video: video() }, ['tiktok'], undefined, d)).rejects.toBeInstanceOf(AiConsentDeclinedError);
    expect(d.upload).not.toHaveBeenCalled();
  });

  it('refuses non-videos, big videos, other links and no platforms before uploading', async () => {
    const d = deps();
    await expect(repurposeVideo({ video: video(10, 'image/png') }, ['tiktok'], undefined, d)).rejects.toThrow(REPURPOSE_VIDEO_MESSAGES.notVideo);
    await expect(repurposeVideo({ video: video(VIRAL_COACH_MAX_BYTES + 1) }, ['tiktok'], undefined, d)).rejects.toBeInstanceOf(MediaUploadError);
    await expect(repurposeVideo({ youtubeUrl: 'https://www.tiktok.com/@a/video/1' }, ['tiktok'], undefined, d)).rejects.toThrow(REPURPOSE_VIDEO_MESSAGES.badLink);
    await expect(repurposeVideo({ video: video() }, [], undefined, d)).rejects.toThrow();
    expect(d.upload).not.toHaveBeenCalled();
  });

  it('passes server errors on, and an unusable reply as empty', async () => {
    const e = await repurposeVideo({ video: video() }, ['tiktok'], undefined, deps({ authFetch: jest.fn(async () => json({ error: 'Monthly AI credits used up' }, 429)) as never })).catch((x) => x);
    expect(e).toBeInstanceOf(ApiError);
    await expect(repurposeVideo({ video: video() }, ['tiktok'], undefined, deps({ authFetch: jest.fn(async () => json({ plans: [] })) as never }))).rejects.toBeInstanceOf(AiEmptyError);
  });
});

describe('readRepurposeVideo', () => {
  it('keeps asked platforms in order, clean clips, sorted moments and known recipe parts', () => {
    const r = readRepurposeVideo(REPLY, ['tiktok', 'linkedin']);
    expect(r).not.toBeNull();
    expect(r!.plans[0].clips).toEqual([{ start: 28, end: 46, why: 'Best part.' }]);
    expect(r!.plans[0].hashtags).toEqual(['gymtok', 'fitness']);
    expect(r!.moments.map((m) => m.at)).toEqual([0, 30]);
    expect(r!.recipe.map((x) => x.id)).toEqual(['opening']);
    expect(r!.ideas[0].tweaks).toEqual({ tiktok: 'Cut to 20 s.' });
    expect(r!.formatLabel).toBe('Talking to camera');
    expect(r!.sound).toBeNull();
  });

  it('puts the hashtags on the end of the caption', () => {
    expect(fullCaption({ caption: 'Hello', hashtags: ['a', 'b'] })).toBe('Hello\n\n#a #b');
    expect(fullCaption({ caption: 'Hello', hashtags: [] })).toBe('Hello');
  });
});
