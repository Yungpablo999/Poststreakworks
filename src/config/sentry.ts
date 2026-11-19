import * as Sentry from '@sentry/react-native';

// Error and crash alerts. The DSN is the public address errors are sent to;
// it comes from EXPO_PUBLIC_SENTRY_DSN (.env.local on our machines, the build
// environment for TestFlight / store builds). Without it, Sentry stays off.
const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;

export const SENTRY_ENABLED = Boolean(dsn);

export function initSentry() {
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: __DEV__ ? 'development' : 'production',
    // Privacy: no IP addresses, cookies or user details.
    sendDefaultPii: false,
    // Light performance sampling; no session recording.
    tracesSampleRate: 0.1,
  });
}

export { Sentry };
