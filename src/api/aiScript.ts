import { ApiError } from './authFetch';
import { aiAuthFetch as realAuthFetch } from './aiFetch';
import { AI_MESSAGES, AiEmptyError, AiInputError, describeAiError, type AiDeps } from './ai';

// Jarvis writes video scripts on the real backend (no UI in here). Same Bearer auth as the other AI calls.
//
//   POST /api/ai/script { topic, platform? }                       -> { hook, body, cta }  (a full script)
//   POST /api/ai/script { topic, platform?, part, current }        -> { hook, body, cta }  (only `part` rewritten)
// (platform is only sent when the screen knows it.)
//
// The server counts rewrites and answers 429 with a sentence for people ({ error }) when the creator is out.

export type ScriptPart = 'hook' | 'body' | 'cta';

export interface Script {
  hook: string;
  body: string;
  cta: string;
}

const defaults = (): AiDeps => ({ authFetch: realAuthFetch });

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** A reply with all three parts as non-empty text, else null */
export function readScript(raw: unknown): Script | null {
  const data = (raw ?? {}) as Record<string, unknown>;
  const script = { hook: str(data.hook), body: str(data.body), cta: str(data.cta) };
  return script.hook && script.body && script.cta ? script : null;
}

/** Like describeAiError, but a limit (429) or server failure (502) shows the server's own sentence when it sent one */
export function describeScriptError(e: unknown): string {
  if (e instanceof ApiError && (e.status === 429 || e.status === 502)) {
    const msg = str(((e.body ?? {}) as { error?: unknown }).error);
    if (msg) return msg;
  }
  return describeAiError(e);
}

async function postScript(body: Record<string, unknown>, deps: AiDeps): Promise<Script> {
  const res = await deps.authFetch('/api/ai/script', { method: 'POST', body });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  const script = readScript(data);
  if (!script) throw new AiEmptyError();
  return script;
}

/** A full script (hook, body, ask) for the idea */
export async function writeScript(topic: string, platform?: string, deps: AiDeps = defaults()): Promise<Script> {
  const t = topic.trim();
  if (!t) throw new AiInputError(AI_MESSAGES.noTopic);
  return postScript({ topic: t, ...(platform ? { platform } : {}) }, deps);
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
