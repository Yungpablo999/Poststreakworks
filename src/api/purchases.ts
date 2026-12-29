// In-app subscriptions through RevenueCat (react-native-purchases 11.1.1, the last line that
// supports React Native 0.86 / Expo SDK 57).
//
// Three plans, each monthly or yearly. RevenueCat project "PostStreak":
//   entitlements  creator, autopilot, studio (one per plan)
//   offering      "default" (the current one), packages `${plan}_${period}`:
//                 creator_monthly, creator_yearly, autopilot_monthly, ...
// Prices always come from the store (the offering), never from this file.
//
// For now this runs only against RevenueCat's Test Store, in development builds
// (PAYMENTS_TEST in src/config/features.ts). A Test Store key crashes release builds on
// purpose, so TestFlight and the stores never reach it.

export const PAID_PLANS = ['creator', 'autopilot', 'studio'] as const;
export type PaidPlan = (typeof PAID_PLANS)[number];
export type Plan = 'free' | PaidPlan;
export type BillingPeriod = 'monthly' | 'yearly';

export interface PlanOption {
  plan: PaidPlan;
  period: BillingPeriod;
  /** The store's own formatted price, in the shopper's currency */
  priceString: string;
  /** The price as a number, in the store currency */
  price: number;
  currencyCode: string;
  /** The RevenueCat package, passed back to purchase() */
  pkg: unknown;
}

/** The highest active plan in RevenueCat's active entitlements (keyed by entitlement id) */
export function planFromEntitlements(active: Record<string, unknown> | null | undefined): Plan {
  const ids = Object.keys(active ?? {});
  for (const plan of [...PAID_PLANS].reverse()) if (ids.includes(plan)) return plan;
  return 'free';
}

const PACKAGE_ID = /^(creator|autopilot|studio)_(monthly|yearly)$/;

/** The offering's packages, as plan options in plan order (monthly before yearly); unknown ones are left out */
export function readOffering(offering: { availablePackages?: unknown[] } | null | undefined): PlanOption[] {
  const options: PlanOption[] = [];
  for (const raw of offering?.availablePackages ?? []) {
    const p = raw as { identifier?: unknown; product?: { priceString?: unknown; price?: unknown; currencyCode?: unknown } };
    const match = typeof p.identifier === 'string' ? PACKAGE_ID.exec(p.identifier) : null;
    const priceString = p.product?.priceString;
    const price = p.product?.price;
    if (!match || typeof priceString !== 'string' || typeof price !== 'number') continue;
    options.push({
      plan: match[1] as PaidPlan,
      period: match[2] as BillingPeriod,
      priceString,
      price,
      currencyCode: typeof p.product?.currencyCode === 'string' ? p.product.currencyCode : '',
      pkg: raw,
    });
  }
  const order = (o: PlanOption) => PAID_PLANS.indexOf(o.plan) * 2 + (o.period === 'yearly' ? 1 : 0);
  return options.sort((a, b) => order(a) - order(b));
}

/** Whole months saved by paying yearly instead of 12 monthly payments (0 when not cheaper) */
export function monthsSavedYearly(monthly: number, yearly: number): number {
  if (!(monthly > 0) || !(yearly > 0)) return 0;
  return Math.max(0, Math.floor((monthly * 12 - yearly) / monthly));
}

export type PurchaseResult =
  | { status: 'purchased'; plan: Plan }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string };

export const PURCHASE_MESSAGES = {
  failed: "That didn't go through. You haven't been charged. Try again.",
  notReady: "Plans aren't available right now. Try again in a moment.",
  restoredNone: 'No earlier purchases were found for this account.',
} as const;

/** The parts of react-native-purchases used here (the real module, or a fake in tests) */
export interface PurchasesLike {
  configure(options: { apiKey: string; appUserID?: string }): void;
  logIn(appUserID: string): Promise<unknown>;
  getOfferings(): Promise<{ current: { availablePackages?: unknown[] } | null }>;
  getCustomerInfo(): Promise<{ entitlements: { active: Record<string, unknown> } }>;
  purchasePackage(pkg: unknown): Promise<{ customerInfo: { entitlements: { active: Record<string, unknown> } } }>;
  restorePurchases(): Promise<{ entitlements: { active: Record<string, unknown> } }>;
}

export interface PurchaseDeps {
  sdk: () => PurchasesLike;
  apiKey: () => string | undefined;
  /** The signed-in creator's id (RevenueCat's app user id), or null when signed out */
  userId: () => Promise<string | null>;
}

const defaultDeps: PurchaseDeps = {
  // Loaded only when a plan screen asks, so nothing native is touched otherwise (or in tests)
  sdk: () => (require('react-native-purchases') as { default: PurchasesLike }).default,
  apiKey: () => process.env.EXPO_PUBLIC_REVENUECAT_TEST_KEY,
  userId: async () => {
    const { getCurrentSession } = require('../auth/session') as typeof import('../auth/session');
    return (await getCurrentSession())?.user.id ?? null;
  },
};

let configuredFor: string | null = null;

/** Test helper: forget the configured user */
export function resetPurchases() {
  configuredFor = null;
}

/** Configures RevenueCat for the signed-in creator once (and switches user when it changes) */
async function ready(deps: PurchaseDeps): Promise<PurchasesLike> {
  const key = deps.apiKey();
  const userId = await deps.userId();
  if (!key || !userId) throw new Error(PURCHASE_MESSAGES.notReady);
  const sdk = deps.sdk();
  if (configuredFor === null) sdk.configure({ apiKey: key, appUserID: userId });
  else if (configuredFor !== userId) await sdk.logIn(userId);
  configuredFor = userId;
  return sdk;
}

/** The plans on sale with their store prices, and the creator's current plan */
export async function loadPlans(deps: PurchaseDeps = defaultDeps): Promise<{ options: PlanOption[]; current: Plan }> {
  const sdk = await ready(deps);
  const [offerings, info] = await Promise.all([sdk.getOfferings(), sdk.getCustomerInfo()]);
  const options = readOffering(offerings.current);
  if (options.length === 0) throw new Error(PURCHASE_MESSAGES.notReady);
  return { options, current: planFromEntitlements(info.entitlements.active) };
}

/** Buys a plan; a cancel is not an error */
export async function purchase(option: PlanOption, deps: PurchaseDeps = defaultDeps): Promise<PurchaseResult> {
  try {
    const sdk = await ready(deps);
    const { customerInfo } = await sdk.purchasePackage(option.pkg);
    return { status: 'purchased', plan: planFromEntitlements(customerInfo.entitlements.active) };
  } catch (e) {
    if ((e as { userCancelled?: unknown })?.userCancelled === true) return { status: 'cancelled' };
    return { status: 'failed', message: PURCHASE_MESSAGES.failed };
  }
}

/** Restores earlier purchases (a new phone, a reinstall) and returns the plan they give */
export async function restore(deps: PurchaseDeps = defaultDeps): Promise<Plan> {
  const sdk = await ready(deps);
  const info = await sdk.restorePurchases();
  return planFromEntitlements(info.entitlements.active);
}
