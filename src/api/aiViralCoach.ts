import { ApiError } from './authFetch';
import { aiAuthFetch as realAuthFetch } from './aiFetch';
import { AiEmptyError, describeAiError, type AiDeps } from './ai';
import { MediaUploadError, uploadMedia, type UploadedMedia } from './media';

// Viral Coach: Gemini watches the creator's video and scores it before posting.
//
//   1. uploadMedia (POST /api/media/upload-url, then PUT to storage) -> mediaKey
//   2. POST /api/ai/viral-coach { mediaKey, caption?, platform? }
//        -> { score, verdict, summary, checks: [{ area, score, note }], tips: [3] }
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
} as const;

export interface ViralCoachCheck {
  area: ViralCoachArea;
  score: number;
  note: string;
}

export interface ViralCoachResult {
  score: number;
  verdict: string;
  summary: string;
  checks: ViralCoachCheck[];
  tips: string[];
}

export interface ViralCoachInput {
  /** The picked video's bytes (blobFromUri) */
  video: Blob;
  caption?: string;
  platform?: string;
}

export interface ViralCoachDeps extends AiDeps {
  upload: (video: Blob) => Promise<UploadedMedia>;
  /** Asks for AI consent before anything is uploaded; resolves false on a no */
  ensureConsent: () => Promise<boolean>;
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
  return { score: s, verdict: line(d.verdict) || verdictFor(s), summary: line(d.summary), checks, tips };
}

export function verdictFor(s: number): string {
  if (s >= 80) return 'Ready to post';
  if (s >= 65) return 'Almost there';
  return 'Needs work';
}

/** A sentence for the screen: upload problems, the server's own words for limits, else the usual AI messages */
export function describeViralCoachError(e: unknown): string {
  if (e instanceof MediaUploadError) return e.message;
  if (e instanceof ApiError && [400, 413, 422, 429, 502, 503, 504].includes(e.status)) {
    const msg = line(((e.body ?? {}) as { error?: unknown }).error);
    if (msg) return msg;
  }
  return describeAiError(e);
}

const defaults = (): ViralCoachDeps => ({
  authFetch: realAuthFetch,
  upload: (video) => uploadMedia({ body: video }),
  ensureConsent: async () => {
    const { requireAIConsent } = require('../config/consent') as typeof import('../config/consent');
    return requireAIConsent();
  },
});

/** Uploads the video and returns Viral Coach's review. Throws on a no to AI, upload problems and server errors. */
export async function checkVideo(input: ViralCoachInput, deps: ViralCoachDeps = defaults()): Promise<ViralCoachResult> {
  if (!input.video.type.startsWith('video/')) throw new MediaUploadError(VIRAL_COACH_MESSAGES.notVideo);
  if (input.video.size > VIRAL_COACH_MAX_BYTES) throw new MediaUploadError(VIRAL_COACH_MESSAGES.tooBig);
  if (!(await deps.ensureConsent())) {
    const { AiConsentDeclinedError } = require('./aiFetch') as typeof import('./aiFetch');
    throw new AiConsentDeclinedError();
  }

  const { mediaKey } = await deps.upload(input.video);
  const caption = input.caption?.trim();
  const res = await deps.authFetch('/api/ai/viral-coach', {
    method: 'POST',
    body: { mediaKey, ...(caption ? { caption } : {}), ...(input.platform ? { platform: input.platform } : {}) },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  const result = readViralCoach(data);
  if (!result) throw new AiEmptyError();
  return result;
}
