import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { buildHomeSummary, type HomeSummary } from '../api/homeSummary';
import { getQueueState, refreshQueue, subscribeToQueue } from '../api/queue';
import { getStreakState, refreshStreakIfStale, subscribeToStreak } from '../api/streak';

/** Home's real numbers: the streak row and the post queue. Loads both on first use. */
export function useHomeSummary(): HomeSummary & { loaded: boolean } {
  const queue = useSyncExternalStore(subscribeToQueue, getQueueState, getQueueState);
  const streak = useSyncExternalStore(subscribeToStreak, getStreakState, getStreakState);

  useEffect(() => {
    if (!getQueueState().loaded) void refreshQueue();
    void refreshStreakIfStale();
  }, []);

  return useMemo(
    () => ({ ...buildHomeSummary(streak.snapshot, queue.posts), loaded: queue.loaded && streak.loaded }),
    [streak.snapshot, queue.posts, queue.loaded, streak.loaded],
  );
}
