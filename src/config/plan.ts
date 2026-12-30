import type { Plan } from '../api/plan';

/** The plans the stores sell, smallest first (RevenueCat's entitlements and user_plans.paid_tier use these ids) */
export const PAID_PLANS = ['creator', 'autopilot', 'studio'] as const;
export type PaidPlan = (typeof PAID_PLANS)[number];

export const PLAN_NAMES: Record<PaidPlan, string> = { creator: 'Creator', autopilot: 'Autopilot', studio: 'Studio' };

export const isPaidPlan = (value: unknown): value is PaidPlan => (PAID_PLANS as readonly unknown[]).includes(value);

/** What a creator's plan is called on screen. Pro with no name is Pro time from a gift or a referral. */
export function planLabel(profile: { tier?: string | null; paidTier?: PaidPlan | null } | null | undefined): string {
  if (profile?.tier !== 'pro' && profile?.tier !== 'founding') return 'Free';
  return profile.paidTier ? PLAN_NAMES[profile.paidTier] : 'Pro';
}

/** What a request to switch between the Free and Pro views does. The plan comes from the backend. */
export type TierRequest = { allowed: boolean; message?: string };

export const PRO_NOT_AVAILABLE = 'Pro is coming soon.';

/**
 * The Free/Pro switches and upgrade buttons in the app call this. They never set the plan: the real plan
 * (src/api/plan.ts) is the only source. Asking for Pro without it is refused with a short message; asking
 * for the plan you already have is a no-op; Free is ignored for a Pro creator (their plan is their plan).
 */
export function requestTierChange(current: Plan, requested: Plan): TierRequest {
  if (requested === current) return { allowed: true };
  if (requested === 'pro') return { allowed: false, message: PRO_NOT_AVAILABLE };
  return { allowed: false };
}
