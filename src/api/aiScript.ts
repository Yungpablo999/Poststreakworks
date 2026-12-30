import { ApiError } from './authFetch';
import { aiAuthFetch as realAuthFetch } from './aiFetch';
import { ideaBehind } from './aiIdeas';
import { AI_MESSAGES, AiEmptyError, AiInputError, describeAiError, type AiDeps } from './ai';

// Jarvis writes video scripts on the real backend (no UI in here). Same Bearer auth as the other AI calls.
//
//   POST /api/ai/script { topic, platform?, seconds?, angle?, openWith? } -> { hook, body, cta, shots? }  (a full script that
//                                                                      takes about `seconds` to say)
//   POST /api/ai/script { topic, platform?, part, current }        -> { hook, body, cta }  (only `part` rewritten)
// (platform is only sent when the screen knows it.)
//
// The server counts rewrites and answers 429 with a sentence for people ({ error }) when the creator is out.

export type ScriptPart = 'hook' | 'body' | 'cta';

/** What to film, and the words on screen, from one second to another */
export interface Shot {
  from: number;
  to: number;
  show: string;
  text: string;
}

export interface Script {
  hook: string;
  body: string;
  cta: string;
  shots?: Shot[];
}

/** The lengths a creator can pick, in seconds */
export const SCRIPT_LENGTHS: { seconds: number; label: string }[] = [
  { seconds: 15, label: '15 sec' },
  { seconds: 30, label: '30 sec' },
  { seconds: 60, label: '60 sec' },
  { seconds: 180, label: '3 min' },
  { seconds: 300, label: '5 min' },
  { seconds: 600, label: '10 min' },
];

/** Long videos start at 5 minutes, everything else at 30 seconds */
export const defaultLength = (format?: string): number => ((format ?? '').toLowerCase().includes('long') ? 300 : 30);

const defaults = (): AiDeps => ({ authFetch: realAuthFetch });

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** A reply with all three parts as non-empty text, else null */
export function readScript(raw: unknown): Script | null {
  const data = (raw ?? {}) as Record<string, unknown>;
  const script = { hook: str(data.hook), body: str(data.body), cta: str(data.cta) };
  if (!script.hook || !script.body || !script.cta) return null;
  const shots = readShots(data.shots);
  return shots.length ? { ...script, shots } : script;
}

function readShots(raw: unknown): Shot[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    const o = (item ?? {}) as Record<string, unknown>;
    const shot = { from: Number(o.from), to: Number(o.to), show: str(o.show), text: str(o.text) };
    return shot.show && shot.from >= 0 && shot.to > shot.from ? [shot] : [];
  });
}

/** The whole script as text, for copying and for drafts */
export function scriptToText(s: { hook: string; body: string; lesson?: string; cta: string; shots?: Shot[] }): string {
  return [
    `HOOK:\n${s.hook}`,
    `BODY:\n${s.body}`,
    ...(s.lesson?.trim() ? [`KEY LESSON:\n${s.lesson.trim()}`] : []),
    `ASK VIEWERS:\n${s.cta}`,
    ...(s.shots?.length ? [`WHAT TO FILM:\n${s.shots.map((x) => `${x.from}-${x.to}s: ${x.show}${x.text ? ` (on screen: ${x.text})` : ''}`).join('\n')}`] : []),
  ].join('\n\n');
}

/** Like describeAiError, but a limit (429) or server failure (502) shows the server's own sentence when it sent one */
export function describeScriptError(e: unknown): string {
  if (e instanceof ApiError && ([400, 429, 502, 503].includes(e.status))) {
    const msg = str(((e.body ?? {}) as { error?: unknown }).error);
    if (msg) return msg;
  }
  return describeAiError(e);
}

/** The longest draft the server keeps (its src/lib/drafts.ts) */
export const MAX_DRAFT_CHARS = 10000;

/** A script as a draft: titled, and without the shot list when a very long script needs the room */
export function scriptDraft(title: string, s: Parameters<typeof scriptToText>[0]): string {
  const whole = `${title}\n\n${scriptToText(s)}`;
  return whole.length <= MAX_DRAFT_CHARS ? whole : `${title}\n\n${scriptToText({ ...s, shots: [] })}`;
}

export interface SavedScript extends Script {
  title: string;
  lesson: string;
}

/** Reads a draft made by scriptDraft back into its parts; null for any other draft */
export function scriptFromDraft(content: string): SavedScript | null {
  const m = content.match(
    /^([\s\S]*?)\n\nHOOK:\n([\s\S]*?)\n\nBODY:\n([\s\S]*?)(?:\n\nKEY LESSON:\n([\s\S]*?))?\n\nASK VIEWERS:\n([\s\S]*?)(?:\n\nWHAT TO FILM:\n([\s\S]*))?$/,
  );
  if (!m) return null;
  const shots = (m[6] ?? '').split('\n').flatMap((line) => {
    const s = line.match(/^(\d+)-(\d+)s: (.*?)(?: \(on screen: (.*)\))?$/);
    return s ? [{ from: Number(s[1]), to: Number(s[2]), show: s[3], text: s[4] ?? '' }] : [];
  });
  return { title: m[1].trim(), hook: m[2], body: m[3], lesson: m[4] ?? '', cta: m[5], ...(shots.length ? { shots } : {}) };
}

/** The pick closest to how long a script takes to say */
export const nearestLength = (seconds: number): number =>
  SCRIPT_LENGTHS.reduce((best, l) => (Math.abs(l.seconds - seconds) < Math.abs(best - seconds) ? l.seconds : best), SCRIPT_LENGTHS[0].seconds);

const DRAFT_FORMATS = ['short_video', 'carousel', 'image', 'text', 'long_video'];
/** The server refuses a draft with a format it doesn't know */
export const draftFormat = (format?: string): string => (format && DRAFT_FORMATS.includes(format) ? format : 'short_video');

async function postScript(body: Record<string, unknown>, deps: AiDeps): Promise<Script> {
  const res = await deps.authFetch('/api/ai/script', { method: 'POST', body });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  const script = readScript(data);
  if (!script) throw new AiEmptyError();
  return script;
}

/** A full script (hook, body, ask, what to film) for the idea, as long as the video */
export async function writeScript(topic: string, opts: { platform?: string; seconds?: number } = {}, deps: AiDeps = defaults()): Promise<Script> {
  const t = topic.trim();
  if (!t) throw new AiInputError(AI_MESSAGES.noTopic);
  const idea = ideaBehind(t);
  const angle = idea ? [idea.angle, idea.trend ? `This week: ${idea.trend.topic}. ${idea.trend.whyNow}` : ''].filter(Boolean).join(' ').slice(0, 600) : '';
  return postScript(
    {
      topic: t,
      ...(opts.platform ? { platform: opts.platform } : {}),
      ...(opts.seconds ? { seconds: opts.seconds } : {}),
      ...(angle ? { angle } : {}),
      ...(idea?.hook ? { openWith: idea.hook.slice(0, 500) } : {}),
    },
    deps,
  );
}

/** Rewrites one part of the script; the other two come back as sent */
export async function rewriteScriptPart(
  topic: string,
  part: ScriptPart,
  current: Script,
  platform?: string,
  deps: AiDeps = defaults(),
): Promise<Script> {
  const t = topic.trim();
  if (!t) throw new AiInputError(AI_MESSAGES.noTopic);
  return postScript(
    {
      topic: t,
      ...(platform ? { platform } : {}),
      part,
      current: { hook: current.hook, body: current.body, cta: current.cta },
    },
    deps,
  );
}
