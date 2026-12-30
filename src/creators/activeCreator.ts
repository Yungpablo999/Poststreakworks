import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CreatorRefusal } from '../api/createAuthFetch';

// Who a Studio owner is working as: one of their creators, or nobody (themselves). Kept on the phone for the
// signed-in account and cleared at sign-out. Every call to the backend and every direct read asks here first
// (src/api/createAuthFetch.ts, queue.ts, streak.ts). Moving to someone else goes through ./switchCreator.ts, which
// also clears what the last one left in memory.

export interface ActiveCreator {
  id: string;
  name: string;
}

const KEY = 'poststreak-active-creator-v1';

export function createActiveCreator(deps: {
  /** The signed-in account's id, or null when signed out */
  accountId: () => Promise<string | null>;
  storage: { getItem: (key: string) => Promise<string | null>; setItem: (key: string, value: string) => Promise<unknown>; removeItem: (key: string) => Promise<unknown> };
}) {
  /** The account the saved choice was read for; null: not read yet */
  let account: string | null = null;
  let creator: ActiveCreator | null = null;
  let turn = 0;
  let signOuts = 0;
  let reading: { account: string; done: Promise<void> } | null = null;
  let onRefused: ((code: CreatorRefusal) => void) | null = null;
  const listeners = new Set<() => void>();

  const change = (next: ActiveCreator | null) => {
    if (next?.id !== creator?.id) turn++;
    creator = next;
    listeners.forEach((l) => l());
  };

  async function read(who: string): Promise<ActiveCreator | null> {
    try {
      const saved = JSON.parse((await deps.storage.getItem(KEY)) ?? 'null') as { account?: unknown; id?: unknown; name?: unknown } | null;
      return saved?.account === who && typeof saved.id === 'string' && typeof saved.name === 'string' ? { id: saved.id, name: saved.name } : null;
    } catch {
      return null;
    }
  }

  return {
    /** Who the work is for. Waits for the saved choice, so nothing is read or sent for the wrong person at start-up. */
    async current(): Promise<ActiveCreator | null> {
      const before = signOuts;
      // A session that can't be read just now changes nothing about who is on screen
      const who = await deps.accountId().catch(() => account);
      if (!who || before !== signOuts) return null;
      if (who !== account) {
        if (reading?.account !== who) {
          const mine = { account: who, done: Promise.resolve() };
          reading = mine;
          mine.done = read(who).then((saved) => {
            if (reading !== mine) return; // signed out, or someone else signed in, meanwhile
            reading = null;
            if (creator) change(null);
            account = who;
            creator = saved;
            listeners.forEach((l) => l());
          });
        }
        await reading.done;
      }
      return account === who ? creator : null;
    },
    /** What is known without waiting */
    peek: () => creator,
    account: () => account,
    turn: () => turn,
    set(next: ActiveCreator | null) {
      if (!account) return;
      change(next);
      const saved = next ? deps.storage.setItem(KEY, JSON.stringify({ account, ...next })) : deps.storage.removeItem(KEY);
      void saved.catch(() => undefined);
    },
    signedOut() {
      signOuts++;
      reading = null;
      account = null;
      if (creator) change(null);
      void deps.storage.removeItem(KEY).catch(() => undefined);
    },
    /** The backend will not let the owner work on this creator any more. Late news about another one is ignored. */
    refused(creatorId: string, code: CreatorRefusal) {
      if (creator?.id === creatorId) onRefused?.(code);
    },
    setRefusedHandler(fn: typeof onRefused) {
      onRefused = fn;
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
}

export const activeCreator = createActiveCreator({
  accountId: async () => {
    // Loaded here, not at the top, so the API modules can be tested without a session
    const { getSupabase } = require('../auth/supabase') as typeof import('../auth/supabase');
    return (await getSupabase().auth.getSession()).data.session?.user.id ?? null;
  },
  storage: AsyncStorage,
});

/** The creator the owner is working as, or null for the owner themselves */
export const useActiveCreator = () => useSyncExternalStore(activeCreator.subscribe, activeCreator.peek, activeCreator.peek);
