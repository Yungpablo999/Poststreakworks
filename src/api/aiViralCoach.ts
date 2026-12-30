import { ApiError } from './authFetch';
import { aiAuthFetch as realAuthFetch } from './aiFetch';
import { AiEmptyError, describeAiError, type AiDeps } from './ai';
import { MediaUploadError, mediaDeps, uploadMedia, type UploadedMedia } from './media';
import { StillCheckingError, videoCheckResult } from './aiJobs';
import { activeCreator } from '../creators/activeCreator';

// Viral Coach: Gemini watches the creator's video and scores it before posting.
//
//   1. uploadMedia (POST /api/media/upload-url, then PUT to storage) -> mediaKey
//   2. POST /api/ai/viral-coach { mediaKey, caption?, platform?, references? }
//        -> { score, verdict, summary, checks: [{ area, score, note }], tips: [3],
//             format, formatLabel, niche, sound, trendNotes, comparisons }
//
// The server first works out the video's format, niche and sound, looks at
// what is working for that trend (live web search + viral YouTube Shorts in
// the same style), then watches the video next to those viral examples.
// references are optional: up to 3 viral videos the creator wants to match
// (saved from TikTok / Instagram and picked here, or YouTube links).
//
// Both steps sit behind the AI consent check (aiAuthFetch), and the consent is
// asked before the video is uploaded, so nothing leaves the phone without a yes.

export const VIRAL_COACH_AREAS = ['hook', 'pacing', 'visuals', 'audio', 'caption', 'call_to_action'] as const;
export type ViralCoachArea = (typeof VIRAL_COACH_AREAS)[number];

export const AREA_LABELS: Record<ViralCoachArea, string> = {
  hook: 'Hook',
  pacing: 'Pacing',
  visuals: 'Visuals',
  audio: 'Sound',
  caption: 'Caption',
  call_to_action: 'Call to action',
};

/** Matches the server's limit (src/lib/ai/viral-coach.ts in PostIT-web) */
export const VIRAL_COACH_MAX_BYTES = 200 * 1024 * 1024;

export const VIRAL_COACH_MESSAGES = {
  tooBig: 'Videos for Viral Coach can be up to 200 MB. Try a shorter clip.',
  notVideo: 'Viral Coach checks videos (MP4 or MOV).',
  exampleNotVideo: 'Videos to match need to be videos (MP4 or MOV).',
  exampleTooBig: 'Videos to match can be up to 200 MB each.',
  badLink: 'That doesn’t look like a YouTube video link.',
} as const;

export interface ViralCoachCheck {
  area: ViralCoachArea;
  score: number;
  note: string;
}

export interface ViralCoachComparison {
  source: 'youtube' | 'yours';
  title: string;
  url?: string;
  views?: number;
  whatTheyDo: string;
  yourGap: string;
}

export interface ViralCoachResult {
  score: number;
  verdict: string;
  summary: string;
  checks: ViralCoachCheck[];
  tips: string[];
  /** What kind of video the coach judged it as, e.g. "Trend / lip-sync" */
  formatLabel?: string;
  niche?: string;
  sound?: { title: string; artist: string | null } | null;
  /** What is working for this trend right now (live web search) */
  trendNotes: string[];
  /** The viral videos it was compared with */
  comparisons: ViralCoachComparison[];
}

export const VIRAL_COACH_MAX_REFERENCES = 3;

/** A viral video to match: one saved to the phone, or a YouTube link */
export type ViralCoachReference = { video: Blob } | { youtubeUrl: string };

export interface ViralCoachInput {
  /** The picked video's bytes (blobFromUri) */
  video: Blob;
  caption?: string;
  platform?: string;
  /** Optional, up to 3: viral videos in the same style or sound */
  references?: ViralCoachReference[];
}

/** True for a YouTube watch, Shorts or youtu.be link (the server checks it again) */
export function isYouTubeLink(raw: string): boolean {
  const s = raw.trim();
  return /^https?:\/\/(?:(?:www|m)\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/)|youtu\.be\/)[\w-]{11}(?:[?&#/].*)?$/i.test(s);
}

export interface ViralCoachDeps extends AiDeps {
  upload: (video: Blob) => Promise<UploadedMedia>;
  /** Asks for AI consent before anything is uploaded; resolves false on a no */
  ensureConsent: () => Promise<boolean>;
  /** The backend works on it in the background: the creator may leave the screen */
  onBackground?: () => void;
}

const score = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : null;
const line = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** The server's reply as a result, or null if it is missing the score or the tips */
export function readViralCoach(raw: unknown): ViralCoachResult | null {
  const d = (raw ?? {}) as Record<string, unknown>;
  const s = score(d.score);
  const tips = (Array.isArray(d.tips) ? d.tips : []).map(line).filter(Boolean).slice(0, 3);
  if (s === null || tips.length === 0) return null;
  const checks: ViralCoachCheck[] = [];
  for (const c of Array.isArray(d.checks) ? d.checks : []) {
    const r = (c ?? {}) as Record<string, unknown>;
    const cs = score(r.score);
    if ((VIRAL_COACH_AREAS as readonly unknown[]).includes(r.area) && cs !== null && line(r.note)) {
      checks.push({ area: r.area as ViralCoachArea, score: cs, note: line(r.note) });
    }
  }
  const comparisons: ViralCoachComparison[] = [];
  for (const c of Array.isArray(d.comparisons) ? d.comparisons : []) {
    const r = (c ?? {}) as Record<string, unknown>;
    const title = line(r.title);
    const whatTheyDo = line(r.whatTheyDo);
    const yourGap = line(r.yourGap);
    if (!title || !whatTheyDo || !yourGap) continue;
    const url = typeof r.url === 'string' && /^https:\/\//.test(r.url) ? r.url : undefined;
    const views = typeof r.views === 'number' && Number.isFinite(r.views) && r.views > 0 ? Math.round(r.views) : undefined;
    comparisons.push({ source: r.source === 'youtube' ? 'youtube' : 'yours', title, url, views, whatTheyDo, yourGap });
  }
  const snd = (d.sound ?? null) as Record<string, unknown> | null;
  const soundTitle = snd && typeof snd === 'object' ? line(snd.title) : '';
  return {
    score: s,
    verdict: line(d.verdict) || verdictFor(s),
    summary: line(d.summary),
    checks,
    tips,
    formatLabel: line(d.formatLabel) || undefined,
    niche: line(d.niche) || undefined,
    sound: soundTitle ? { title: soundTitle, artist: line(snd?.artist) || null } : null,
    trendNotes: (Array.isArray(d.trendNotes) ? d.trendNotes : []).map(line).filter(Boolean).slice(0, 5),
    comparisons: comparisons.slice(0, 5),
  };
}

export function verdictFor(s: number): string {
  if (s >= 80) return 'Ready to post';
  if (s >= 65) return 'Almost there';
  return 'Needs work';
}

/** A sentence for the screen: upload problems, the server's own words for limits, else the usual AI messages */
export function describeViralCoachError(e: unknown): string {
  if (e instanceof MediaUploadError || e instanceof StillCheckingError) return e.message;
  if (e instanceof ApiError && [400, 413, 422, 429, 502, 503, 504].includes(e.status)) {
    const msg = line(((e.body ?? {}) as { error?: unknown }).error);
    if (msg) return msg;
  }
  return describeAiError(e);
}

export const viralCoachDeps = (onBackground?: () => void, turn: number = activeCreator.turn()): ViralCoachDeps => ({
  onBackground,
  authFetch: (path, options) => realAuthFetch(path, { ...options, turn }),
  upload: (video) => uploadMedia({ body: video }, mediaDeps(turn)),
  ensureConsent: async () => {
    const { requireAIConsent } = require('../config/consent') as typeof import('../config/consent');
    return requireAIConsent();
  },
});

/** Uploads the video and returns Viral Coach's review. Throws on a no to AI, upload problems and server errors. */
export async function checkVideo(input: ViralCoachInput, deps: ViralCoachDeps = viralCoachDeps()): Promise<ViralCoachResult> {
  if (!input.video.type.startsWith('video/')) throw new MediaUploadError(VIRAL_COACH_MESSAGES.notVideo);
  if (input.video.size > VIRAL_COACH_MAX_BYTES) throw new MediaUploadError(VIRAL_COACH_MESSAGES.tooBig);
  const refs = (input.references ?? []).slice(0, VIRAL_COACH_MAX_REFERENCES);
  for (const r of refs) {
    if ('video' in r) {
      if (!r.video.type.startsWith('video/')) throw new MediaUploadError(VIRAL_COACH_MESSAGES.exampleNotVideo);
      if (r.video.size > VIRAL_COACH_MAX_BYTES) throw new MediaUploadError(VIRAL_COACH_MESSAGES.exampleTooBig);
    } else if (!isYouTubeLink(r.youtubeUrl)) {
      throw new MediaUploadError(VIRAL_COACH_MESSAGES.badLink);
    }
  }
  if (!(await deps.ensureConsent())) {
    const { AiConsentDeclinedError } = require('./aiFetch') as typeof import('./aiFetch');
    throw new AiConsentDeclinedError();
  }

  const { mediaKey } = await deps.upload(input.video);
  const references: ({ mediaKey: string } | { youtubeUrl: string })[] = [];
  for (const r of refs) {
    references.push('video' in r ? { mediaKey: (await deps.upload(r.video)).mediaKey } : { youtubeUrl: r.youtubeUrl.trim() });
  }
  const caption = input.caption?.trim();
  const res = await deps.authFetch('/api/ai/viral-coach', {
    method: 'POST',
    body: {
      mediaKey,
      background: true,
      ...(caption ? { caption } : {}),
      ...(input.platform ? { platform: input.platform } : {}),
      ...(references.length ? { references } : {}),
    },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  const result = readViralCoach(await videoCheckResult(res, data, deps));
  if (!result) throw new AiEmptyError();
  return result;
}
