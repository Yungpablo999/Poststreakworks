import { getSupabase } from '../auth/supabase';
import { isPaidPlan, type PaidPlan } from '../config/plan';

// The creator's plan, read from the backend's user_plans table (RLS: a creator can read only their own row).
// This is a read. Nothing in the app writes the plan: it changes only when billing (or an admin) changes it
// in the database. While payments are off (PAYMENTS_ENABLED=false) everyone is on 'free'.

export type Plan = 'free' | 'pro';

/** Anything unexpected counts as free, never as pro */
export const normalisePlan = (value: unknown): Plan => (value === 'pro' ? 'pro' : 'free');

type PlanRow = { plan?: unknown; paid_tier?: unknown; plan_source?: unknown } | null;
/** Just the part of the Supabase client we use, so tests can pass a fake */
export interface PlanClient {
  from(table: string): {
    select(columns: string): {
      eq(column: string, value: string): {
        maybeSingle(): PromiseLike<{ data: PlanRow; error: { message: string; code?: string } | null }>;
      };
    };
  };
}

/**
 * The plan for this user, or null when it could not be read (offline, signed out, error):
 * callers keep what they had instead of guessing. A signed-in user with no row yet is 'free'.
 */
export async function fetchPlan(userId: string, client?: PlanClient): Promise<Plan | null> {
  try {
    const c = client ?? (getSupabase() as unknown as PlanClient);
    const { data, error } = await c.from('user_plans').select('plan').eq('user_id', userId).maybeSingle();
    if (error) return null;
    return normalisePlan(data?.plan);
  } catch {
    return null;
  }
}

/** What the server says about the plan: any paid plan is 'pro', and paidTier says which one */
export interface ServerPlan {
  plan: Plan;
  /** Creator, Autopilot or Studio; null on Free, and for Pro time from a gift or a referral */
  paidTier: PaidPlan | null;
  /** The App Store or Google Play sold it, so only the store can change or cancel it */
  fromStore: boolean;
  /** Bought on the website, which charges for it: a store must not sell another beside it */
  fromWebsite?: boolean;
}

/** Postgres: the column does not exist (the paid-plan columns come with a backend migration) */
const MISSING_COLUMN = '42703';

/** The full plan for this user, or null when it could not be read (as fetchPlan) */
export async function fetchServerPlan(userId: string, client?: PlanClient): Promise<ServerPlan | null> {
  try {
    const c = client ?? (getSupabase() as unknown as PlanClient);
    const { data, error } = await c.from('user_plans').select('plan, paid_tier, plan_source').eq('user_id', userId).maybeSingle();
    if (error?.code === MISSING_COLUMN) {
      const plan = await fetchPlan(userId, c);
      return plan && { plan, paidTier: null, fromStore: false };
    }
    if (error) return null;
    if (normalisePlan(data?.plan) === 'free') return { plan: 'free', paidTier: null, fromStore: false };
    return { plan: 'pro', paidTier: isPaidPlan(data?.paid_tier) ? data.paid_tier : null, fromStore: data?.plan_source === 'revenuecat', fromWebsite: data?.plan_source === 'stripe' || undefined };
  } catch {
    return null;
  }
}
