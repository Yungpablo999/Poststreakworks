import { Platform } from 'react-native';

/*
 * Before launch, only the waitlist is public. The live web app
 * (app.poststreak.app) sends visitors to the waitlist at poststreak.app.
 *
 * - Local development (localhost, LAN addresses) is never locked.
 * - The team can still open the live web app with ?team=1 once; the browser
 *   remembers it.
 * - EXPO_PUBLIC_PRELAUNCH=off turns the lock off. The web deploy (scripts/deploy-web.sh,
 *   docs/DEPLOY_WEB.md) requires it to be 'on' or 'off'; the live web app uses 'off'.
 */
const WAITLIST_URL = 'https://poststreak.app/';
const TEAM_KEY = 'ps-team-access';

export function redirectToWaitlistIfLocked(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  if (process.env.EXPO_PUBLIC_PRELAUNCH === 'off') return false;
  const host = window.location.hostname;
  const isLive = host === 'app.poststreak.app' || host.endsWith('.vercel.app');
  if (!isLive) return false;
  try {
    if (new URLSearchParams(window.location.search).get('team') === '1') localStorage.setItem(TEAM_KEY, '1');
    if (localStorage.getItem(TEAM_KEY) === '1') return false;
  } catch {}
  window.location.replace(WAITLIST_URL);
  return true;
}
