import { PURCHASE_KEY, type PurchaseKey } from './purchaseKey';

// Product stage flags. Stage 2 features stay in the codebase but are hidden
// until launch — wrap any Stage 2 UI in `STAGE_2_ENABLED && (...)` instead of deleting it.
//
// Stage 1 (live): Studio, analytics (LinkedIn, YouTube, Threads, Instagram, Facebook, TikTok),
//   insights, scheduling, quests, check-in streak.
// Stage 2 (hidden): Creator Match, Creator Passport, Squads / Duels, Brand campaigns.
export const STAGE_2_ENABLED = false;

// Platforms with Stage 1 analytics support.
export const STAGE_1_PLATFORMS = ['linkedin', 'youtube', 'threads', 'instagram', 'facebook', 'tiktok'] as const;
export type Stage1Platform = (typeof STAGE_1_PLATFORMS)[number];

// Free-tier limits.
// One free repurpose a week (a video breakdown costs real AI time per run).
export const FREE_REPURPOSES_PER_WEEK = 1;

export const isStage1Platform = (id: string): id is Stage1Platform =>
  (STAGE_1_PLATFORMS as readonly string[]).includes(id);

/**
 * Until TikTok approves our Content Posting audit, every post PostStreak sends
 * to TikTok goes out as private (only the creator sees it). Flip this to true
 * once the audit is approved (board step n-tt3).
 */
export const TIKTOK_PUBLIC_POSTING = false;
// v1 ships free-only (App Store and Google Play): no purchase, upgrade or pricing UI anywhere.
// While this is false the plans page is hidden and every upgrade card, Pro tag, Pro-only row and
// payment notice is left out; nothing is credited. Prices are never written in the app: they come
// from the store.
// Turning on real purchases is this one line, and it is the business lead's decision. A phone build
// also needs its RevenueCat key (src/config/purchaseKey.ts); without one there is still no plans page.
export const PAYMENTS_ENABLED = false;

/** Development builds with RevenueCat's Test Store key: the plans page with simulated purchases */
export const PAYMENTS_TEST: boolean = PURCHASE_KEY?.test === true;

/** Whether this build has a plans page: a key it can use, and payments on (or test mode) */
export const plansPageOn = (paymentsEnabled: boolean, key: PurchaseKey | null): boolean =>
  key !== null && (key.test || paymentsEnabled);

export const PLANS_PAGE: boolean = plansPageOn(PAYMENTS_ENABLED, PURCHASE_KEY);

/** Cards and buttons that offer a plan: only where there is a page to buy one on (never on the web) */
export const UPGRADE_CARDS: boolean = PAYMENTS_ENABLED && PLANS_PAGE;

export const isProTier = (tier?: string | null): boolean => tier === 'pro' || tier === 'founding';

/**
 * Whether posting and scheduling need a paid plan. The backend lets every creator do both, so the
 * app must not say otherwise; turning payments on does not change it.
 */
export const AUTO_POST_NEEDS_PLAN = false;

/** Whether this creator may post for real and schedule */
export const canAutoPost = (isPro: boolean, needsPlan: boolean = AUTO_POST_NEEDS_PLAN): boolean =>
  isPro || !needsPlan;

/** Whether to show the "auto-posting is part of Pro" upsell copy */
export const showAutoPostUpsell = (isPro: boolean, needsPlan: boolean = AUTO_POST_NEEDS_PLAN): boolean =>
  needsPlan && !isPro;

// Sample data (not the creator's real numbers): the screens below, plus the cards and switches that
// only exist to demo them (Free/Pro and New/Returning preview switches, sample saved ideas, the
// account snapshot in onboarding, made-up levels and XP). App Review rejects made-up numbers, so
// while this is false they are out of the app: no tab, menu item, button, notification or link
// reaches them, and opening one by name lands on Home. Flip to true to bring them all back.
export const DEMO_SCREENS_ENABLED = false;

/** Screen ids (as used by App.tsx navigation) that show sample data */
export const DEMO_SCREENS = [
  'quests',
  'mission-detail',
  'challenge-detail',
  'growth',
  'audience-breakdown',
  'platform-growth',
  'post-performance',
  'voice-studio',
  'idea-detail',
  // Video Lab: designed, but nothing behind it is real yet (Viral Coach is real from v1)
  'video-lab',
  'clip-maker',
  'video-editor',
  'studio-sound',
  'video-packs',
] as const;

/** Screens that only sell Pro. Hidden while payments are off (v1 is free-only). */
export const PURCHASE_SCREENS = ['jarvis-pro'] as const;

/**
 * Real, but held back until the backend that makes it work every day is live. Take a screen out of this list in
 * the app update that follows that release.
 *  - autopilot: needs backend PR 169 (runs every day; "Review first" posts appear in Drafts)
 */
export const HELD_SCREENS: readonly string[] = ['autopilot'];

/** Whether a screen is out of the app: held back, sample data while that is off, the Pro page while payments are off */
export const isHiddenScreen = (
  screen: string,
  demoEnabled: boolean = DEMO_SCREENS_ENABLED,
  paymentsEnabled: boolean = PLANS_PAGE,
): boolean =>
  HELD_SCREENS.includes(screen) ||
  (!demoEnabled && (DEMO_SCREENS as readonly string[]).includes(screen)) ||
  (!paymentsEnabled && (PURCHASE_SCREENS as readonly string[]).includes(screen));
