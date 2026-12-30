import { authFetch } from './authFetch';
import type { AuthFetch } from './createAuthFetch';
import { activeCreator } from '../creators/activeCreator';

// Every request that sends the creator's words to our AI partners goes through here, so the
// app stores' rule holds everywhere: ask first (src/config/consent.ts), and send nothing if they say no.

export const AI_CONSENT_MESSAGE = 'AI is switched off. Turn it on in Settings, under Privacy, to use this.';

export class AiConsentDeclinedError extends Error {
  constructor() {
    super(AI_CONSENT_MESSAGE);
    this.name = 'AiConsentDeclinedError';
  }
}

export const aiAuthFetch: AuthFetch = async (path, options) => {
  // Loaded here, not at the top, so the API modules stay free of app storage in tests
  const turn = options?.turn ?? activeCreator.turn(); // before the question: the answer may take a while
  const { requireAIConsent } = require('../config/consent') as typeof import('../config/consent');
  if (!(await requireAIConsent())) throw new AiConsentDeclinedError();
  return authFetch(path, { ...options, turn });
};
