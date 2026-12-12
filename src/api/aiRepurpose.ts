import { ApiError } from './authFetch';
import { aiAuthFetch as realAuthFetch } from './aiFetch';
import { AI_MESSAGES, AiEmptyError, AiInputError, describeAiError, type AiDeps } from './ai';

// Repurpose on the real backend (no UI in here). Same Bearer auth as every other AI call.
//
//   POST /api/ai/repurpose  { source, platforms[] }  -> { versions: [{ platform, content }] }
//
// `source` is pasted text (a post, caption, script or transcript) or one http(s) link. The server
// reads the text of a link's page; it does not watch or listen to videos.
// Errors: 401 signed out, 400 {error}, 422 {error} (couldn't read the link), 429 {error} (limit), 502 {error}.

export const REPURPOSE_PLATFORMS = ['tiktok', 'instagram', 'youtube', 'linkedin', 'facebook', 'threads', 'x'] as const;
export type RepurposePlatform = (typeof REPURPOSE_PLATFORMS)[number];
export const MAX_REPURPOSE_PLATFORMS = 6;

export const REPURPOSE_MESSAGES = {
  noSource: 'Paste your text or a link first.',
  noPlatform: 'Pick at least one platform.',
  tooManyPlatforms: `Pick up to ${MAX_REPURPOSE_PLATFORMS} platforms.`,
  badLink: "We couldn't read that link. Paste the text or transcript instead.",
} as const;

export interface RepurposedVersion {
  platform: RepurposePlatform;
  content: string;
}

const isPlatform = (p: unknown): p is RepurposePlatform =>
  typeof p === 'string' && (REPURPOSE_PLATFORMS as readonly string[]).includes(p);

/** True when the whole source is one http(s) link (the server then reads that page) */
export function isLink(source: string): boolean {
  return /^https?:\/\/[^\s/$.?#][^\s]*$/i.test(source.trim());
}

/** Known ids only, no repeats, in the order given */
export function toRepurposePlatforms(ids: string[]): RepurposePlatform[] {
  const out: RepurposePlatform[] = [];
  for (const id of ids) {
    const p = id.trim().toLowerCase();
    if (isPlatform(p) && !out.includes(p)) out.push(p);
  }
  return out;
}

/** Keeps only well-formed versions for platforms that were asked for, one per platform */
export function cleanVersions(raw: unknown, asked: RepurposePlatform[]): RepurposedVersion[] {
  const list = (raw as { versions?: unknown } | null)?.versions;
  if (!Array.isArray(list)) return [];
  const out: RepurposedVersion[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const { platform, content } = item as { platform?: unknown; content?: unknown };
    const p = typeof platform === 'string' ? platform.trim().toLowerCase() : '';
    const text = typeof content === 'string' ? content.trim() : '';
    if (!isPlatform(p) || !asked.includes(p) || !text) continue;
    if (out.some((v) => v.platform === p)) continue;
    out.push({ platform: p, content: text });
  }
  // Same order the creator picked them in
  return out.sort((a, b) => asked.indexOf(a.platform) - asked.indexOf(b.platform));
}

export async function repurpose(source: string, platforms: string[], deps: AiDeps = { authFetch: realAuthFetch }): Promise<RepurposedVersion[]> {
  const s = source.trim();
  if (!s) throw new AiInputError(REPURPOSE_MESSAGES.noSource);
  const ids = toRepurposePlatforms(platforms);
  if (ids.length === 0) throw new AiInputError(REPURPOSE_MESSAGES.noPlatform);
  if (ids.length > MAX_REPURPOSE_PLATFORMS) throw new AiInputError(REPURPOSE_MESSAGES.tooManyPlatforms);

  const res = await deps.authFetch('/api/ai/repurpose', { method: 'POST', body: { source: s, platforms: ids } });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  const versions = cleanVersions(data, ids);
  if (versions.length === 0) throw new AiEmptyError();
  return versions;
}

/** True when the server couldn't read the link (the screen shows this next to the input) */
export const isUnreadableLinkError = (e: unknown): boolean => e instanceof ApiError && e.status === 422;

const serverMessage = (e: ApiError): string => {
  const body = (e.body ?? {}) as { error?: unknown };
  return typeof body.error === 'string' ? body.error.trim() : '';
};

/**
 * One short sentence for a toast or the input. The repurpose route words its 422 and 429 for
 * people (the weekly limit lives on the server), so those are shown as sent.
 */
export function describeRepurposeError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 422) return serverMessage(e) || REPURPOSE_MESSAGES.badLink;
    if (e.status === 429) return serverMessage(e) || AI_MESSAGES.tooMany;
  }
  return describeAiError(e);
}
