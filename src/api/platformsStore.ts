import type { ConnectedPlatform, PlatformsApi } from './platforms';

// One shared, cached list of connected platforms for every screen. Plain store
// (no React) so it can be tested; src/hooks/usePlatforms.ts subscribes to it.

export interface PlatformsState {
  platforms: ConnectedPlatform[];
  /** True until the first load finishes */
  loading: boolean;
  /** Message of the last failed load or disconnect, or null */
  error: string | null;
}

export function createPlatformsStore(api: PlatformsApi) {
  let state: PlatformsState = { platforms: [], loading: true, error: null };
  const listeners = new Set<() => void>();
  let inFlight: Promise<void> | null = null;
  /** Bumps on reset, so an answer for the last person is dropped */
  let run = 0;

  const set = (next: Partial<PlatformsState>) => {
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  };
  const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');

  /** Loads the list. Overlapping calls share one request. */
  function refresh(): Promise<void> {
    if (inFlight) return inFlight;
    const mine = run;
    inFlight = api
      .list()
      .then((platforms) => {
        if (mine === run) set({ platforms, loading: false, error: null });
      })
      .catch((e) => {
        if (mine === run) set({ loading: false, error: message(e) });
      })
      .finally(() => {
        if (mine === run) inFlight = null;
      });
    return inFlight;
  }

  /** Disconnects, then removes it from the list. Returns false (and sets `error`) on failure. */
  async function disconnect(platform: string): Promise<boolean> {
    const mine = run;
    try {
      await api.disconnect(platform);
    } catch (e) {
      if (mine === run) set({ error: message(e) });
      return false;
    }
    if (mine === run) set({ platforms: state.platforms.filter((p) => p.platform !== platform), error: null });
    return true;
  }

  /** Forget everything, e.g. on sign-out so the next user doesn't see this list */
  function reset() {
    run++;
    inFlight = null;
    set({ platforms: [], loading: true, error: null });
  }

  return {
    getSnapshot: () => state,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    refresh,
    disconnect,
    reset,
  };
}
