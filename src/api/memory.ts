import { api } from './authFetch';

// What Jarvis has saved about the creator from their chats (/api/agent/memory).

export interface Memory {
  key: string;
  value: string;
}

export const memoryApi = {
  list: async () => (await api.get<{ preferences: Memory[] }>('/api/agent/memory')).preferences,
  forget: async (key: string) => void (await api.delete('/api/agent/memory', { body: { key } })),
  forgetAll: async () => void (await api.delete('/api/agent/memory', { body: { all: true } })),
};

/** "preferred_tone" -> "Preferred tone" */
export function memoryLabel(key: string): string {
  const words = key.replace(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
