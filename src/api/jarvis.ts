import { api } from './authFetch';

// Jarvis's cards, its event stream, and the creator's saved chats.
//
//   POST   /api/agent { message, conversationHistory, format: 'cards', chatId?, timeZone }
//            -> one JSON event per line (parseEvents). A backend without cards ignores the extra
//               fields and streams plain text, which askJarvis (ai.ts) still understands.
//   GET    /api/jarvis/chats       -> { chats: SavedChat[] }  newest first
//   GET    /api/jarvis/chats/:id   -> { chat, messages }      oldest first
//   DELETE /api/jarvis/chats/:id   -> { success: true }

export type JarvisPlace = 'create' | 'schedule' | 'growth' | 'repurpose' | 'hook-studio' | 'quests' | 'accounts';

export type JarvisCard =
  | { kind: 'ideas'; ideas: { title: string; hook: string; format: string; platform?: string; why: string }[] }
  | { kind: 'hooks'; topic: string; hooks: string[] }
  | { kind: 'post'; platform: string; text: string; hashtags: string[] }
  | { kind: 'script'; title: string; hook: string; body: string; cta: string; onScreenText: string[] }
  | { kind: 'draft'; draftId: string; text: string; platforms: string[]; updated: boolean }
  /** Not scheduled yet: it needs the creator's tap */
  | { kind: 'schedule'; platform: string; text: string; scheduledAt: string }
  | { kind: 'checkin'; date: string; alreadyCheckedIn: boolean }
  | { kind: 'open'; place: JarvisPlace }
  | { kind: 'sources'; sources: { title: string; url: string }[] };

export type JarvisEvent =
  | { type: 'chat'; id: string; title: string }
  | { type: 'text'; text: string }
  | { type: 'working'; tool: string }
  | { type: 'card'; card: JarvisCard }
  | { type: 'error'; message: string }
  | { type: 'done'; saved: boolean };

const CARD_KINDS = new Set(['ideas', 'hooks', 'post', 'script', 'draft', 'schedule', 'checkin', 'open', 'sources']);
const EVENT_TYPES = new Set(['chat', 'text', 'working', 'card', 'error', 'done']);

/** A newer backend may send cards or events this build doesn't know: they are skipped, never shown broken */
export const isKnownCard = (c: unknown): c is JarvisCard => !!c && typeof c === 'object' && CARD_KINDS.has((c as { kind?: string }).kind ?? '');

/** Feeds text in as it arrives and calls back once per whole line */
export function createEventReader(onEvent: (e: JarvisEvent) => void) {
  let rest = '';
  const line = (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    let e: JarvisEvent;
    try {
      e = JSON.parse(text) as JarvisEvent;
    } catch {
      return;
    }
    if (!e || !EVENT_TYPES.has(e.type) || (e.type === 'card' && !isKnownCard(e.card))) return;
    onEvent(e);
  };
  return {
    push(chunk: string) {
      const lines = (rest + chunk).split('\n');
      rest = lines.pop() ?? '';
      lines.forEach(line);
    },
    end() {
      line(rest);
      rest = '';
    },
  };
}

export interface SavedChat { id: string; title: string; created_at: string; updated_at: string }
export interface SavedMessage { id: string; role: 'user' | 'assistant'; content: string; cards: JarvisCard[]; created_at: string }

const path = (id: string) => `/api/jarvis/chats/${encodeURIComponent(id)}`;
export const jarvisChatsApi = {
  list: async (): Promise<SavedChat[]> => (await api.get<{ chats: SavedChat[] }>('/api/jarvis/chats')).chats ?? [],
  open: async (id: string): Promise<{ chat: SavedChat; messages: SavedMessage[] }> => api.get(path(id)),
  remove: async (id: string): Promise<void> => { await api.delete(path(id)); },
};

/** The caption and its hashtags together, as it is posted */
export const postText = (card: { text: string; hashtags?: string[] }): string => [card.text.trim(), (card.hashtags ?? []).join(' ')].filter(Boolean).join('\n\n');
export const scriptText = (s: { hook: string; body: string; cta: string }): string => [s.hook, s.body, s.cta].map((p) => p.trim()).filter(Boolean).join('\n\n');
