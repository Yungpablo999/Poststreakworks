import { PRO_NOT_AVAILABLE, planLabel, requestTierChange } from '../plan';

describe('requestTierChange: the app never sets the plan', () => {
  it('a free creator asking for Pro is refused with a message', () => {
    expect(requestTierChange('free', 'pro')).toEqual({ allowed: false, message: PRO_NOT_AVAILABLE });
  });
  it('a Pro creator asking for the Free view is ignored (no message, no change)', () => {
    expect(requestTierChange('pro', 'free')).toEqual({ allowed: false });
  });
  it('asking for the plan you have is a no-op', () => {
    expect(requestTierChange('pro', 'pro')).toEqual({ allowed: true });
    expect(requestTierChange('free', 'free')).toEqual({ allowed: true });
  });
});

describe('planLabel: a paid plan is shown by its name', () => {
  it('names the plan', () => {
    expect(planLabel({ tier: 'pro', paidTier: 'creator' })).toBe('Creator');
    expect(planLabel({ tier: 'pro', paidTier: 'autopilot' })).toBe('Autopilot');
    expect(planLabel({ tier: 'pro', paidTier: 'studio' })).toBe('Studio');
  });
  it('is Pro without a named plan (a gift or a referral), and Free otherwise', () => {
    expect(planLabel({ tier: 'pro', paidTier: null })).toBe('Pro');
    expect(planLabel({ tier: 'founding' })).toBe('Pro');
    expect(planLabel({ tier: 'free', paidTier: 'studio' })).toBe('Free');
    expect(planLabel(undefined)).toBe('Free');
  });
});
