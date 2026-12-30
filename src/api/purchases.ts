// In-app subscriptions through RevenueCat (react-native-purchases 11.1.1, the last line that
// supports React Native 0.86 / Expo SDK 57).
//
// Three plans, each monthly or yearly. RevenueCat project "PostStreak":
//   entitlements  creator, autopilot, studio (one per plan)
//   offering      "default" (the current one), packages `${plan}_${period}`:
//                 creator_monthly, creator_yearly, autopilot_monthly, ...
// Prices always come from the store (the offering), never from this file.
//
// This file asks the store; the server decides the plan (src/api/planSync.ts). Which key a build
// uses, and whether it has a plans page at all: src/config/purchaseKey.ts and features.ts.

import { Platform } from 'react-native';
import { PAID_PLANS, type PaidPlan } from '../config/plan';
import { PURCHASE_KEY } from '../config/purchaseKey';
import { loadPurchases } from './purchasesSdk';

export { PAID_PLANS, type PaidPlan };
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
  /** The store's product id ("subscription:base plan" on Google Play) */
  productId: string;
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
    const p = raw as { identifier?: unknown; product?: { identifier?: unknown; priceString?: unknown; price?: unknown; currencyCode?: unknown } };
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
      productId: typeof p.product?.identifier === 'string' ? p.product.identifier : '',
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

/** The running store subscription behind the current plan */
export interface StoreSubscription {
  /** As in PlanOption.productId */
  productId: string;
  /** RevenueCat's store name: APP_STORE, PLAY_STORE, TEST_STORE... */
  store: string;
  /** Paid through a store this phone does not use, so it can only be changed there */
  elsewhere: boolean;
  /** false once cancelled: it runs until endsAt */
  willRenew: boolean;
  /** When it renews or ends (ISO), if the store says */
  endsAt: string | null;
}

export interface StorePlan {
  plan: Plan;
  /** null on Free, and for a plan given for free: nothing to manage */
  subscription: StoreSubscription | null;
}

interface EntitlementLike {
  productIdentifier?: string;
  productPlanIdentifier?: string | null;
  store?: string;
  willRenew?: boolean;
  expirationDate?: string | null;
}
export interface CustomerLike {
  entitlements: { active: Record<string, unknown> };
}

const OWN_STORES: Record<string, readonly string[]> = {
  ios: ['APP_STORE', 'MAC_APP_STORE', 'TEST_STORE'],
  android: ['PLAY_STORE', 'TEST_STORE'],
};

/** The plan and subscription in RevenueCat's customer info */
export function readCustomer(info: CustomerLike, platform: string): StorePlan {
  const plan = planFromEntitlements(info.entitlements.active);
  const e = plan === 'free' ? undefined : (info.entitlements.active[plan] as EntitlementLike);
  if (!e?.store || !e.productIdentifier || e.store === 'PROMOTIONAL') return { plan, subscription: null };
  return {
    plan,
    subscription: {
      productId: e.productPlanIdentifier ? `${e.productIdentifier}:${e.productPlanIdentifier}` : e.productIdentifier,
      store: e.store,
      elsewhere: !(OWN_STORES[platform] ?? []).includes(e.store),
      willRenew: e.willRenew !== false,
      endsAt: e.expirationDate ?? null,
    },
  };
}

/** Whether this option is the one the creator is paying for now (plan and period) */
export const isCurrentOption = (option: PlanOption, subscription: StoreSubscription | null): boolean =>
  !!subscription && option.productId === subscription.productId;

export type PurchaseResult =
  | ({ status: 'purchased' } & StorePlan)
  | { status: 'cancelled' }
  /** Waiting for approval (Ask to Buy, the bank): nothing is on yet, and it may still go through */
  | { status: 'pending'; message: string }
  | { status: 'failed'; message: string };

const SUPPORT = 'support@poststreak.app';

/**
 * What the creator is told. "You haven't been charged" is only in messages where that is certain;
 * where it is not, they are pointed at Restore, which finds a purchase that did go through.
 */
export const PURCHASE_MESSAGES = {
  /** Anything we can't place, and store trouble */
  failed: "We couldn't confirm that purchase. Tap Restore purchases before you try again, so you don't pay twice.",
  notStarted: "We couldn't open the store. You haven't been charged. Try again in a moment.",
  notAllowed: "Purchases aren't allowed on this phone or store account. Check its settings, or ask whoever manages it. You haven't been charged.",
  notOnSale: "That plan isn't on sale in your store right now. You haven't been charged.",
  paymentRefused: "The store couldn't take that payment. Check your payment method in the store, then try again.",
  network: 'The connection dropped. If you had already confirmed the payment, tap Restore purchases before you try again.',
  inProgress: 'A purchase is already under way. Give it a moment to finish.',
  pending: "Your purchase is waiting to be approved. Your plan starts once it is, so you don't need to buy it again.",
  alreadyOwned: 'Your store account already has this plan. Tap Restore purchases to use it here.',
  otherAccount: `That subscription belongs to another PostStreak account. Sign in to that account, or email ${SUPPORT}.`,
  elsewhere: "You already pay for a plan through another store. Change or cancel it there first, so you don't pay twice.",
  website: "You already pay for a plan on our website. Change or cancel it there first, so you don't pay twice.",
  notReady: "Plans aren't available right now. Try again in a moment.",
  restoredNone: 'No earlier purchases were found for this account.',
  restoreOffline: "We couldn't reach the store. Check your connection and try again.",
  restoreFailed: "We couldn't check your earlier purchases. Try again in a moment.",
} as const;

// RevenueCat's error codes (PURCHASES_ERROR_CODE in react-native-purchases)
const CODE = { cancelled: '1', notAllowed: '3', invalid: '4', notOnSale: '5', alreadyOwned: '6', inProgress: '15', pending: '20' } as const;
const OTHER_ACCOUNT_CODES = ['7', '13', '40'];
const NETWORK_CODES = ['10', '35'];
const NO_RECEIPT_CODE = '9';

const codeOf = (error: unknown): string => String((error as { code?: unknown } | null | undefined)?.code ?? '');

/** What an error from the store's own purchase step means */
function purchaseFailure(error: unknown): PurchaseResult {
  const code = codeOf(error);
  if (code === CODE.cancelled || (error as { userCancelled?: unknown } | null)?.userCancelled === true) return { status: 'cancelled' };
  if (code === CODE.pending) return { status: 'pending', message: PURCHASE_MESSAGES.pending };
  const failed = (message: string): PurchaseResult => ({ status: 'failed', message });
  if (code === CODE.notAllowed) return failed(PURCHASE_MESSAGES.notAllowed);
  if (code === CODE.invalid) return failed(PURCHASE_MESSAGES.paymentRefused);
  if (code === CODE.notOnSale) return failed(PURCHASE_MESSAGES.notOnSale);
  if (code === CODE.alreadyOwned) return failed(PURCHASE_MESSAGES.alreadyOwned);
  if (code === CODE.inProgress) return failed(PURCHASE_MESSAGES.inProgress);
  if (OTHER_ACCOUNT_CODES.includes(code)) return failed(PURCHASE_MESSAGES.otherAccount);
  // Not "you haven't been charged": the connection can drop after the store took the payment
  if (NETWORK_CODES.includes(code)) return failed(PURCHASE_MESSAGES.network);
  return failed(PURCHASE_MESSAGES.failed);
}

/** Google Play's record of the plan being replaced; without it Play would sell a second subscription */
interface PlanSwap {
  oldProductIdentifier: string;
  replacementMode: 'WITH_TIME_PRORATION' | 'DEFERRED';
}

/** The parts of react-native-purchases used here (the real module, or a fake in tests) */
export interface PurchasesLike {
  configure(options: { apiKey: string; appUserID?: string }): void;
  logIn(appUserID: string): Promise<unknown>;
  logOut(): Promise<unknown>;
  getOfferings(): Promise<{ current: { availablePackages?: unknown[] } | null }>;
  getCustomerInfo(): Promise<CustomerLike>;
  purchasePackage(pkg: unknown, upgradeInfo?: null, swap?: PlanSwap): Promise<{ customerInfo: CustomerLike }>;
  restorePurchases(): Promise<CustomerLike>;
}

export interface PurchaseDeps {
  sdk: () => PurchasesLike;
  apiKey: () => string | undefined;
  /** The signed-in creator's id (RevenueCat's app user id), or null when signed out */
  userId: () => Promise<string | null>;
  platform: () => string;
}

const defaultDeps: PurchaseDeps = {
  sdk: loadPurchases,
  apiKey: () => PURCHASE_KEY?.key,
  userId: async () => {
    const { getCurrentSession } = require('../auth/session') as typeof import('../auth/session');
    return (await getCurrentSession())?.user.id ?? null;
  },
  platform: () => Platform.OS,
};

// RevenueCat is configured once per launch; after that a different creator is logged in to it
let configured = false;
let creator: string | null = null;
let signingOut: Promise<void> = Promise.resolve();

/** Test helper: as after a fresh launch */
export function resetPurchases() {
  configured = false;
  creator = null;
  signingOut = Promise.resolve();
}

/** RevenueCat, set up for the signed-in creator */
async function ready(deps: PurchaseDeps): Promise<PurchasesLike> {
  await signingOut;
  const key = deps.apiKey();
  const userId = await deps.userId();
  if (!key || !userId) throw new Error(PURCHASE_MESSAGES.notReady);
  const sdk = deps.sdk();
  if (!configured) {
    sdk.configure({ apiKey: key, appUserID: userId });
    configured = true;
  } else if (creator !== userId) await sdk.logIn(userId);
  creator = userId;
  return sdk;
}

/**
 * On sign-out: RevenueCat forgets the creator, so the next person can't see or restore into their
 * plan. Does nothing when RevenueCat was never used. Never throws; the next creator is logged in
 * by id anyway, once this has finished.
 */
export function forgetCreator(deps: PurchaseDeps = defaultDeps): Promise<void> {
  if (creator === null) return signingOut;
  creator = null;
  signingOut = (async () => {
    try {
      await deps.sdk().logOut();
    } catch {
      // The next creator's logIn replaces this one
    }
  })();
  return signingOut;
}

/** The plans on sale with their store prices, and the creator's current plan and subscription */
export async function loadPlans(
  deps: PurchaseDeps = defaultDeps,
): Promise<{ options: PlanOption[]; current: Plan; subscription: StoreSubscription | null }> {
  const sdk = await ready(deps);
  const [offerings, info] = await Promise.all([sdk.getOfferings(), sdk.getCustomerInfo()]);
  const options = readOffering(offerings.current);
  if (options.length === 0) throw new Error(PURCHASE_MESSAGES.notReady);
  const { plan, subscription } = readCustomer(info, deps.platform());
  return { options, current: plan, subscription };
}

/**
 * For Google Play, the swap from the plan being paid for (the App Store does this by itself). Moving
 * up, or on to yearly, is immediate and counts the unused time; moving down waits for the paid
 * period to end, so nobody loses what they paid for.
 */
function playSwap(now: StorePlan, option: PlanOption): PlanSwap | undefined {
  const { plan, subscription } = now;
  if (plan === 'free' || subscription?.store !== 'PLAY_STORE') return undefined;
  const step = PAID_PLANS.indexOf(option.plan) - PAID_PLANS.indexOf(plan);
  const up = step > 0 || (step === 0 && option.period === 'yearly');
  return { oldProductIdentifier: subscription.productId.split(':')[0], replacementMode: up ? 'WITH_TIME_PRORATION' : 'DEFERRED' };
}

/** Buys a plan, or changes to it; a cancel is not an error */
export async function purchase(option: PlanOption, deps: PurchaseDeps = defaultDeps): Promise<PurchaseResult> {
  let sdk: PurchasesLike;
  let swap: PlanSwap | undefined;
  try {
    sdk = await ready(deps);
    const now = readCustomer(await sdk.getCustomerInfo(), deps.platform());
    if (now.subscription?.elsewhere) return { status: 'failed', message: PURCHASE_MESSAGES.elsewhere };
    if (deps.platform() === 'android') swap = playSwap(now, option);
  } catch {
    return { status: 'failed', message: PURCHASE_MESSAGES.notStarted };
  }
  try {
    const { customerInfo } = await (swap ? sdk.purchasePackage(option.pkg, null, swap) : sdk.purchasePackage(option.pkg));
    return { status: 'purchased', ...readCustomer(customerInfo, deps.platform()) };
  } catch (e) {
    return purchaseFailure(e);
  }
}

/** Restores earlier purchases (a new phone, a reinstall); throws an Error with the message to show */
export async function restore(deps: PurchaseDeps = defaultDeps): Promise<StorePlan> {
  try {
    const sdk = await ready(deps);
    return readCustomer(await sdk.restorePurchases(), deps.platform());
  } catch (e) {
    const code = codeOf(e);
    if (code === NO_RECEIPT_CODE) return { plan: 'free', subscription: null };
    if (OTHER_ACCOUNT_CODES.includes(code)) throw new Error(PURCHASE_MESSAGES.otherAccount);
    throw new Error(NETWORK_CODES.includes(code) ? PURCHASE_MESSAGES.restoreOffline : PURCHASE_MESSAGES.restoreFailed);
  }
}
