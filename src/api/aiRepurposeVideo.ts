import { ApiError } from './authFetch';
import { aiAuthFetch as realAuthFetch } from './aiFetch';
import { AiEmptyError, AiInputError, type AiDeps } from './ai';
import { MediaUploadError, mediaDeps, uploadMedia, type UploadedMedia } from './media';
import { videoCheckResult } from './aiJobs';
import { activeCreator } from '../creators/activeCreator';
import { isYouTubeLink, VIRAL_COACH_MAX_BYTES } from './aiViralCoach';
import { toRepurposePlatforms, MAX_REPURPOSE_PLATFORMS, REPURPOSE_MESSAGES, type RepurposePlatform } from './aiRepurpose';

// Repurpose a video: Jarvis watches one of the creator's own videos and plans a version for
// each platform (which part to cut, how long, text on screen, sound, caption, hashtags).
//
//   1. uploadMedia (a picked video) -> mediaKey, or a YouTube link as it is
//   2. POST /api/ai/repurpose/video { mediaKey, durationSeconds? } | { youtubeUrl }, platforms[], caption?
//      (durationSeconds: the upload's real length, so the server keeps clips inside the video;
//       for a YouTube link the server looks the length up itself)
//        -> { durationSeconds, formatLabel, niche, sound, summary, moments, recipe,
//             plans: [{ platform, format, length, clips, hook, sound, caption, hashtags }],
//             ideas: [{ id, title, keeps, tweaks }], trendNotes }
//
// Behind the AI consent, asked before anything is uploaded. Text and web links stay on
// POST /api/ai/repurpose (src/api/aiRepurpose.ts).

export const REPURPOSE_VIDEO_MESSAGES = {
  notVideo: 'Repurpose works with videos (MP4 or MOV).',
  tooBig: 'Videos can be up to 200 MB. Try a shorter clip.',
  badLink: 'That doesn’t look like a YouTube video link.',
} as const;

export interface VideoMoment {
  at: number;
  label: string;
  note: string;
}

export interface VideoRecipePart {
  id: 'opening' | 'sound' | 'pace' | 'tone';
  label: string;
  value: string;
}

export interface PlatformClip {
  start: number;
  end: number;
  why: string;
}

export interface PlatformPlan {
  platform: RepurposePlatform;
  format: string;
  length: string;
  clips: PlatformClip[];
  /** Text on screen in the first second */
  hook: string;
  sound: string;
  caption: string;
  hashtags: string[];
}

export interface VideoIdea {
  id: string;
  title: string;
  keeps: string[];
  tweaks: Record<string, string>;
}

export interface RepurposeVideoResult {
  durationSeconds: number | null;
  formatLabel?: string;
  niche?: string;
  sound: { title: string; artist: string | null } | null;
  summary: string;
  moments: VideoMoment[];
  recipe: VideoRecipePart[];
  plans: PlatformPlan[];
  ideas: VideoIdea[];
  trendNotes: string[];
}

/** A picked video (with its length in seconds when the picker knows it), or a YouTube link */
export type RepurposeVideoSource = { video: Blob; durationSeconds?: number } | { youtubeUrl: string };

export interface RepurposeVideoDeps extends AiDeps {
  upload: (video: Blob) => Promise<UploadedMedia>;
  /** Asks for AI consent before anything is uploaded; resolves false on a no */
  ensureConsent: () => Promise<boolean>;
  /** The backend works on it in the background: the creator may leave the screen */
  onBackground?: () => void;
}

const line = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const secs = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const RECIPE_IDS = ['opening', 'sound', 'pace', 'tone'] as const;

/** The server's reply, or null when it has no usable plan for an asked platform */
/** A saved plan from the backend's list: whatever platforms it was made for */
export function readSavedRepurposeVideo(raw: unknown): RepurposeVideoResult | null {
  return readRepurposeVideo(raw, toRepurposePlatforms(list(obj(raw).plans).map((p) => line(obj(p).platform).toLowerCase())));
}

export function readRepurposeVideo(raw: unknown, asked: RepurposePlatform[]): RepurposeVideoResult | null {
  const d = obj(raw);
  const plans: PlatformPlan[] = [];
  for (const item of list(d.plans)) {
    const p = obj(item);
    const platform = line(p.platform).toLowerCase() as RepurposePlatform;
    const caption = typeof p.caption === 'string' ? p.caption.trim() : '';
    const hook = line(p.hook);
    if (!asked.includes(platform) || !caption || !hook || plans.some((x) => x.platform === platform)) continue;
    const clips: PlatformClip[] = [];
    for (const c of list(p.clips)) {
      const o = obj(c);
      const start = secs(o.start);
      const end = secs(o.end);
      if (start !== null && end !== null && end > start) clips.push({ start, end, why: line(o.why) });
    }
    plans.push({
      platform,
      format: line(p.format),
      length: line(p.length),
      clips: clips.slice(0, 2),
      hook,
      sound: line(p.sound),
      caption,
      hashtags: list(p.hashtags).map(line).filter(Boolean).map((h) => h.replace(/^#+/, '')).slice(0, 5),
    });
  }
  if (plans.length === 0) return null;
  plans.sort((a, b) => asked.indexOf(a.platform) - asked.indexOf(b.platform));

  const moments: VideoMoment[] = [];
  for (const m of list(d.moments)) {
    const o = obj(m);
    const at = secs(o.at);
    if (at !== null && line(o.label) && line(o.note)) moments.push({ at, label: line(o.label), note: line(o.note) });
  }
  const recipe: VideoRecipePart[] = [];
  for (const r of list(d.recipe)) {
    const o = obj(r);
    if ((RECIPE_IDS as readonly unknown[]).includes(o.id) && line(o.label) && line(o.value)) {
      recipe.push({ id: o.id as VideoRecipePart['id'], label: line(o.label), value: line(o.value) });
    }
  }
  const ideas: VideoIdea[] = [];
  for (const it of list(d.ideas)) {
    const o = obj(it);
    if (!line(o.title)) continue;
    const tweaks: Record<string, string> = {};
    for (const [k, v] of Object.entries(obj(o.tweaks))) if (asked.includes(k as RepurposePlatform) && line(v)) tweaks[k] = line(v);
    ideas.push({ id: line(o.id) || `idea-${ideas.length + 1}`, title: line(o.title), keeps: list(o.keeps).map(line).filter(Boolean).slice(0, 4), tweaks });
  }
  const snd = obj(d.sound);
  return {
    durationSeconds: secs(d.durationSeconds),
    formatLabel: line(d.formatLabel) || undefined,
    niche: line(d.niche) || undefined,
    sound: line(snd.title) ? { title: line(snd.title), artist: line(snd.artist) || null } : null,
    summary: line(d.summary),
    moments: moments.sort((a, b) => a.at - b.at).slice(0, 5),
    recipe,
    plans,
    ideas: ideas.slice(0, 3),
    trendNotes: list(d.trendNotes).map(line).filter(Boolean).slice(0, 5),
  };
}

/** The caption with its hashtags on the end, ready to post */
export function fullCaption(plan: Pick<PlatformPlan, 'caption' | 'hashtags'>): string {
  return plan.hashtags.length ? `${plan.caption}\n\n${plan.hashtags.map((h) => `#${h}`).join(' ')}` : plan.caption;
}

export const repurposeVideoDeps = (onBackground?: () => void, turn: number = activeCreator.turn()): RepurposeVideoDeps => ({
  onBackground,
  authFetch: (path, options) => realAuthFetch(path, { ...options, turn }),
  upload: (video) => uploadMedia({ body: video }, mediaDeps(turn)),
  ensureConsent: async () => {
    const { requireAIConsent } = require('../config/consent') as typeof import('../config/consent');
    return requireAIConsent();
  },
});

/** Uploads the video (or sends the YouTube link) and returns the plans. Throws on a no to AI, upload problems and server errors. */
export async function repurposeVideo(
  source: RepurposeVideoSource,
  platforms: string[],
  caption?: string,
  deps: RepurposeVideoDeps = repurposeVideoDeps(),
): Promise<RepurposeVideoResult> {
  const ids = toRepurposePlatforms(platforms);
  if (ids.length === 0) throw new AiInputError(REPURPOSE_MESSAGES.noPlatform);
  if (ids.length > MAX_REPURPOSE_PLATFORMS) throw new AiInputError(REPURPOSE_MESSAGES.tooManyPlatforms);
  if ('video' in source) {
    if (!source.video.type.startsWith('video/')) throw new MediaUploadError(REPURPOSE_VIDEO_MESSAGES.notVideo);
    if (source.video.size > VIRAL_COACH_MAX_BYTES) throw new MediaUploadError(REPURPOSE_VIDEO_MESSAGES.tooBig);
  } else if (!isYouTubeLink(source.youtubeUrl)) {
    throw new AiInputError(REPURPOSE_VIDEO_MESSAGES.badLink);
  }
  if (!(await deps.ensureConsent())) {
    const { AiConsentDeclinedError } = require('./aiFetch') as typeof import('./aiFetch');
    throw new AiConsentDeclinedError();
  }

  const length = 'video' in source && typeof source.durationSeconds === 'number' && Number.isFinite(source.durationSeconds) && source.durationSeconds > 0
    ? { durationSeconds: source.durationSeconds }
    : {};
  const from = 'video' in source ? { mediaKey: (await deps.upload(source.video)).mediaKey, ...length } : { youtubeUrl: source.youtubeUrl.trim() };
  const cap = caption?.trim();
  const res = await deps.authFetch('/api/ai/repurpose/video', { method: 'POST', body: { ...from, background: true, platforms: ids, ...(cap ? { caption: cap } : {}) } });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  const result = readRepurposeVideo(await videoCheckResult(res, data, deps), ids);
  if (!result) throw new AiEmptyError();
  return result;
}
