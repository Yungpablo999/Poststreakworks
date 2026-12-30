import { authFetch, ApiError } from './authFetch';

// The real numbers of the creator's own posts of the last 30 days, from GET /api/growth. Free: no AI, no credits.
// Each platform stands alone; nothing here adds two together or works out a new number (YouTube's rules).
// null means the platform doesn't tell us. It is never shown as 0.

export type GrowthPlatformId = 'youtube' | 'instagram';
export interface GrowthPost {
  id: string;
  text: string;
  postedAt: string;
  link: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
}
export interface GrowthWeek {
  posts: number;
  views: number | null;
  likes: number | null;
  comments: number | null;
}
export interface PlatformGrowth {
  platform: GrowthPlatformId;
  checkedAt: string | null;
  thisWeek: GrowthWeek;
  lastWeek: GrowthWeek;
  best: { id: string; measure: 'views' | 'likes'; value: number; next: number; different: string | null } | null;
  posts: GrowthPost[];
  pending: number;
}
export type Growth = { on: true; platforms: PlatformGrowth[]; waiting: string[] } | { on: false; reason: 'off' | 'paid' };

type Raw = Record<string, unknown>;
const raw = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const count = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const date = (v: unknown): string | null => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);
const words = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

const HOSTS: Record<GrowthPlatformId, string> = { youtube: 'www.youtube.com', instagram: 'www.instagram.com' };
/** Only the platform's own pages are ever opened */
function ownLink(platform: GrowthPlatformId, v: unknown): string | null {
  try {
    const { protocol, hostname, username } = new URL(String(v));
    return protocol === 'https:' && !username && hostname === HOSTS[platform] ? String(v) : null;
  } catch {
    return null;
  }
}

const week = (v: unknown): GrowthWeek => {
  const w = raw(v);
  return { posts: count(w.posts) ?? 0, views: count(w.views), likes: count(w.likes), comments: count(w.comments) };
};

/** The backend's answer, with anything that doesn't fit left out. Throws on an answer that isn't one. */
export function readGrowth(body: unknown): Growth {
  const b = raw(body);
  if (b.on === false) return { on: false, reason: b.reason === 'paid' ? 'paid' : 'off' };
  if (b.on !== true) throw new Error('Unexpected answer');
  const platforms = list(b.platforms).flatMap((entry): PlatformGrowth[] => {
    const p = raw(entry);
    if (p.platform !== 'youtube' && p.platform !== 'instagram') return [];
    const platform = p.platform;
    const posts = list(p.posts).flatMap((item): GrowthPost[] => {
      const x = raw(item);
      const postedAt = date(x.postedAt);
      if (typeof x.id !== 'string' || !postedAt) return [];
      return [{ id: x.id, text: words(x.text) ?? '', postedAt, link: ownLink(platform, x.link), views: count(x.views), likes: count(x.likes), comments: count(x.comments) }];
    });
    const best = raw(p.best);
    const value = count(best.value);
    const next = count(best.next);
    const known = posts.some((x) => x.id === best.id) && value !== null && next !== null && (best.measure === 'views' || best.measure === 'likes');
    return [{
      platform, posts, checkedAt: date(p.checkedAt), thisWeek: week(p.thisWeek), lastWeek: week(p.lastWeek), pending: count(p.pending) ?? 0,
      best: known ? { id: best.id as string, measure: best.measure as 'views' | 'likes', value: value!, next: next!, different: words(best.different) } : null,
    }];
  });
  return { on: true, platforms, waiting: list(b.waiting).filter((x): x is string => typeof x === 'string') };
}

/** Throws when it can't be loaded. An older backend without the page counts as not on yet. */
export async function loadGrowth(fetchImpl: (path: string) => Promise<Response> = authFetch): Promise<Growth> {
  const res = await fetchImpl('/api/growth');
  if (res.status === 404) return { on: false, reason: 'off' };
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, body);
  return readGrowth(body);
}
