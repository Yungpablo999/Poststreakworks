import { ApiError, api } from './authFetch';
import { captureMessage } from '../monitoring/sentry';

// Reports of AI content, to the backend's review list (POST /api/report; the team is emailed too).
// Apple and Google both require this. Only the AI text, the reason and the note are sent.

export type ReportSurface = 'hook' | 'script' | 'caption' | 'jarvis' | 'idea' | 'other';
type ReportReason = 'harmful' | 'wrong' | 'copied';

const SURFACE: Record<ReportSurface, string> = { hook: 'hooks', script: 'script', caption: 'compose', jarvis: 'agent', idea: 'ideas', other: 'other' };
const REASON: Record<ReportReason, string> = { harmful: 'harmful', wrong: 'false', copied: 'copyright' };

/** Something the team must look at, rather than a matter of taste ("not good enough") */
export const isReport = (reason: string): reason is ReportReason => reason in REASON;

/** Rejects when the report did not go anywhere, so the creator can send it again */
export async function reportAiContent(r: { surface: ReportSurface; reason: ReportReason; content: string; note: string }): Promise<void> {
  const note = r.note.trim().slice(0, 500);
  const excerpt = r.content.trim().slice(0, 2000);
  try {
    await api.post('/api/report', { surface: SURFACE[r.surface], reason: REASON[r.reason], excerpt, ...(note ? { note } : {}) });
  } catch (e) {
    // A backend without the review list yet: the team's inbox, as before
    if (!(e instanceof ApiError) || (e.status !== 404 && e.status !== 503)) throw e;
    const sent = await captureMessage(`AI output reported\nsnippet: ${excerpt.slice(0, 500)}\nnote: ${note}`, 'warning', { ai_feedback: 'true', surface: r.surface, vote: 'down', reason: r.reason });
    if (!sent) throw e;
  }
}
