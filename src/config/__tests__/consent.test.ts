// "Before Jarvis starts": what each answer changes. The real consent code (jestSetup.js answers yes for the other tests).
jest.mock('../../consent/consentStore', () => ({ consentStore: { set: jest.fn(async () => undefined), get: () => 'denied' } }));

type Consent = typeof import('../consent');

function open(): { consent: Consent; chosen: jest.Mock } {
  let consent!: Consent;
  jest.isolateModules(() => {
    consent = jest.requireActual<Consent>('../consent');
  });
  const chosen = jest.fn();
  consent.setAiChosenHandler(chosen);
  return { consent, chosen };
}

describe('the "Before Jarvis starts" question', () => {
  it('"Not now" stops this one action and switches nothing off', async () => {
    const { consent, chosen } = open();
    const asked = consent.requireAIConsent();
    consent.answerAIConsent(false, false);
    expect(await asked).toBe(false); // nothing is sent to the AI
    expect(consent.aiConsentGranted()).toBe(false);
    expect(chosen).not.toHaveBeenCalled(); // the account's AI, and Autopilot with it, is left alone
  });

  it('asks again at the next AI action, and "Continue" is a yes for the account', async () => {
    const { consent, chosen } = open();
    void consent.requireAIConsent();
    consent.answerAIConsent(false, false);
    const again = consent.requireAIConsent();
    consent.answerAIConsent(true, false);
    expect(await again).toBe(true);
    expect(consent.aiConsentGranted()).toBe(true);
    expect(chosen.mock.calls).toEqual([[true]]);
  });

  it('the switch in Settings still turns AI off everywhere, and "Not now" does not undo it', () => {
    const { consent, chosen } = open();
    consent.setAIConsent(false);
    expect(chosen.mock.calls).toEqual([[false]]);
    void consent.requireAIConsent();
    consent.answerAIConsent(false, false);
    expect(chosen).toHaveBeenCalledTimes(1);
    expect(consent.aiConsentGranted()).toBe(false);
  });
});
