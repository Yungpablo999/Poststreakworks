import type { ApiResponse } from './apiClient';

// Buying a plan on the website (web only: the phone apps sell nothing here). The price cards on poststreak.app
// open the app with ?plan=creator&period=yearly. The choice is kept through sign-in or sign-up, and once the
// creator reaches Home the backend is asked for Stripe's payment page:
//   POST /api/payments/stripe/initiate { plan, period } -> { url }
//   POST /api/payments/stripe/portal                    -> { url } (change plan, cancel, card, bills)
//   POST /api/payments/stripe/sync                      -> the backend looks the plan up now, right after paying
// Prices are never in this app: the website and Stripe show them. No app imports, so it can be tested with fakes.

export interface PlanChoice {
  plan: 'creator' | 'autopilot' | 'studio';
  period: 'monthly' | 'yearly';
}

const PLANS: readonly unknown[] = ['creator', 'autopilot', 'studio'];
const PERIODS: readonly unknown[] = ['monthly', 'yearly'];

export function readPlanChoice(search: string): PlanChoice | null {
  const q = new URLSearchParams(search);
  return asChoice({ plan: q.get('plan'), period: q.get('period') });
}

function asChoice(value: unknown): PlanChoice | null {
  const { plan, period } = (value ?? {}) as Record<string, unknown>;
  return PLANS.includes(plan) && PERIODS.includes(period) ? ({ plan, period } as PlanChoice) : null;
}

/** The address without the choice, so a refresh does not ask again */
export function stripPlanChoice(url: string): string {
  const [, path, query, hash] = /^([^?#]*)(?:\?([^#]*))?(#.*)?$/.exec(url) ?? [];
  if (!query) return url;
  const q = new URLSearchParams(query);
  q.delete('plan');
  q.delete('period');
  const rest = q.toString();
  return `${path}${rest ? `?${rest}` : ''}${hash ?? ''}`;
}

/** The part of localStorage this uses. It has to outlive the Google round trip. */
export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const CHOICE_KEY = 'poststreak.planChoice';
const STARTED_KEY = 'poststreak.checkoutStarted';
/** After this the choice is forgotten: nobody should meet a payment page they asked for yesterday */
export const CHOICE_KEPT_MS = 60 * 60 * 1000;

export function keepPlanChoice(choice: PlanChoice, store: Store, now = Date.now()): void {
  try {
    store.setItem(CHOICE_KEY, JSON.stringify({ ...choice, at: now }));
  } catch {}
}

/** The kept choice, once: it is gone after this */
export function takePlanChoice(store: Store, now = Date.now()): PlanChoice | null {
  try {
    const kept = JSON.parse(store.getItem(CHOICE_KEY) ?? 'null') as { at?: unknown } | null;
    store.removeItem(CHOICE_KEY);
    const age = now - Number(kept?.at);
    return age >= 0 && age < CHOICE_KEPT_MS ? asChoice(kept) : null;
  } catch {
    return null;
  }
}

/** Whether this browser was sent to pay, once: only then does the app say how it went */
export function takeCheckoutStarted(store: Store): boolean {
  try {
    const started = store.getItem(STARTED_KEY) === '1';
    store.removeItem(STARTED_KEY);
    return started;
  } catch {
    return false;
  }
}

/** Only Stripe's own pages are ever opened for paying, whatever an answer says */
export function isStripePage(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  try {
    const { protocol, hostname, username } = new URL(url);
    return protocol === 'https:' && !username && (hostname === 'checkout.stripe.com' || hostname === 'billing.stripe.com');
  } catch {
    return false;
  }
}

type Post = (path: string, body?: unknown) => Promise<ApiResponse<{ url?: unknown }>>;
export interface PayDeps {
  post: Post;
  /** Leaves the app for that page */
  go: (url: string) => void;
}

const FAILED = "We couldn't open that page. You haven't been charged. Try again in a moment.";

async function open(path: string, body: unknown, { post, go }: PayDeps, before?: () => void): Promise<string | null> {
  try {
    const res = await post(path, body);
    if (!res.success) return res.statusCode === 0 || !res.error ? FAILED : res.error;
    if (!isStripePage(res.data?.url)) return FAILED;
    before?.();
    go(res.data.url);
    return null;
  } catch {
    return FAILED;
  }
}

/** Goes to the payment page. Resolves to what to tell the creator when that didn't work, or null. */
export const openCheckout = (choice: PlanChoice, deps: PayDeps, store: Store): Promise<string | null> =>
  open('/api/payments/stripe/initiate', choice, deps, () => {
    try {
      store.setItem(STARTED_KEY, '1');
    } catch {}
  });

/** Goes to the billing page. Resolves as openCheckout does. */
export const openBilling = (deps: PayDeps): Promise<string | null> => open('/api/payments/stripe/portal', undefined, deps);

/** The part of the Supabase client this reads with */
export interface BillingClient {
  from(table: string): {
    select(columns: string): {
      eq(column: string, value: string): {
        maybeSingle(): PromiseLike<{ data: { stripe_customer_id?: unknown } | null; error: unknown }>;
      };
    };
  };
}

/** Whether this account has a billing page. False when that can't be read, as on a backend without website plans. */
export async function hasBilling(userId: string, client: BillingClient): Promise<boolean> {
  try {
    const { data, error } = await client.from('user_plans').select('stripe_customer_id').eq('user_id', userId).maybeSingle();
    return !error && typeof data?.stripe_customer_id === 'string';
  } catch {
    return false;
  }
}
