import type { PaidPlan } from '../config/plan';
import type { ServerPlan } from './plan';

// Keeps the plan on screen in step with the server, which decides it. After a purchase the store
// answers first and the server a moment later, so the store's answer is shown straight away and the
// server is read again, a little later each time, until it says the same. The server is also asked
// once to look the plan up with the store; if it can't, RevenueCat's webhook tells it anyway.

/** POST, signed in, no body: the server looks the creator's store plan up now */
export const PLAN_SYNC_PATH = '/api/payments/revenuecat/sync';

/** The wait before each look at the server after a purchase (about half a minute in all) */
export const PLAN_CHECK_DELAYS_MS = [1000, 2000, 4000, 8000, 15000] as const;

export interface PlanSyncDeps {
  /** The signed-in creator, or null */
  userId: () => string | null;
  /** user_plans for that creator; null when it could not be read */
  read: (userId: string) => Promise<ServerPlan | null>;
  /** Shows a plan in the app (on this phone only: nothing writes the plan) */
  show: (plan: ServerPlan) => void;
  /** Asks the server to look the plan up with the store. Any failure is ignored. */
  nudge: () => Promise<unknown>;
  wait?: (ms: number) => Promise<void>;
}

export interface PlanSync {
  /** Reads the plan and shows it; keeps what is shown when it can't be read */
  refresh: (options?: { askStore?: boolean }) => Promise<void>;
  /** After the store sold or restored `plan`: true once the server agrees, false if it hasn't yet */
  confirm: (plan: PaidPlan) => Promise<boolean>;
}

export function createPlanSync({ userId, read, show, nudge, wait = (ms) => new Promise((done) => setTimeout(done, ms)) }: PlanSyncDeps): PlanSync {
  let confirming = 0;
  const askServer = () => nudge().catch(() => undefined);
  return {
    async refresh({ askStore = false } = {}) {
      const id = userId();
      if (!id || confirming) return;
      if (askStore) await askServer();
      const plan = await read(id);
      if (plan && !confirming && userId() === id) show(plan);
    },
    async confirm(plan) {
      const id = userId();
      if (!id) return false;
      confirming += 1;
      try {
        show({ plan: 'pro', paidTier: plan, fromStore: true });
        void askServer(); // not waited for: the checks below go on whatever it answers
        for (const delay of PLAN_CHECK_DELAYS_MS) {
          await wait(delay);
          if (userId() !== id) return false;
          const server = await read(id);
          if (userId() !== id) return false;
          if (server?.paidTier === plan) {
            show(server);
            return true;
          }
        }
        return false;
      } finally {
        confirming -= 1;
      }
    },
  };
}
