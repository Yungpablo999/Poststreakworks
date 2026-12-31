import { authFetch } from './authFetch';
import type { AuthFetch } from './createAuthFetch';

// Every request that sends the creator's words to our AI partners goes through here, so the
// app stores' rule holds everywhere: ask first (src/config/consent.ts), and send nothing if they say no.

export const AI_CONSENT_MESSAGE = "This needs your OK to use AI. Try again and tap Continue when you're ready.";

export class AiConsentDeclinedError extends Error {
  constructor() {
    super(AI_CONSENT_MESSAGE);
    this.name = 'AiConsentDeclinedError';
  }
}

export const aiAuthFetch: AuthFetch = async (path, options) => {
  // Loaded here, not at the top, so the API modules stay free of app storage in tests
  const { requireAIConsent } = require('../config/consent') as typeof import('../config/consent');
  if (!(await requireAIConsent())) throw new AiConsentDeclinedError();
  return authFetch(path, options);
};
