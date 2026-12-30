import { useCallback, useEffect, useState } from 'react';
import { getCurrentSession } from '../auth/session';
import { activeCreator } from '../creators/activeCreator';
import { fetchLeaderboard, rankOf, type LeaderboardEntry } from '../api/leaderboard';

/** The top streaks plus the signed-in creator's own rank (null when not in the top 50). */
export function useLeaderboard() {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const you = (await activeCreator.current())?.id ?? (await getCurrentSession())?.user.id ?? null;
      setEntries(await fetchLeaderboard(you));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load the leaderboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { entries, myRank: rankOf(entries), loading, error, refresh };
}
