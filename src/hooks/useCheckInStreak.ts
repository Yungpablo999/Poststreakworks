import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { checkInAndSync, getStreakState, refreshStreakIfStale, subscribeToStreak } from '../api/streak';
import { getCheckInStreak, subscribeToCheckIns, type Persona } from '../data';

// Shared check-in state for any screen (Home, Quests…).
export function useCheckInStreak(persona: Persona) {
  const streak = useSyncExternalStore(
    subscribeToCheckIns,
    () => getCheckInStreak(persona),
    () => getCheckInStreak(persona),
  );
  // The real streak loads when a signed-in creator opens a screen with the card (at most once a minute)
  useEffect(() => {
    void refreshStreakIfStale();
  }, []);
  const checkIn = useCallback(() => checkInAndSync(persona), [persona]);
  const checkInError = useSyncExternalStore(subscribeToStreak, () => getStreakState().checkInError, () => null);
  return { streak, checkIn, checkInError };
}
