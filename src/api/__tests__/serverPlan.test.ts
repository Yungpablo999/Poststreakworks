// The server decides the plan: what user_plans says, and checking it again after a purchase.
import { fetchServerPlan, type PlanClient, type ServerPlan } from '../plan';
import { PLAN_CHECK_DELAYS_MS, createPlanSync } from '../planSync';

type Answer = { data: Record<string, unknown> | null; error: { message: string; code?: string } | null };
function client(...answers: (Answer | Error)[]) {
  const columns: string[] = [];
  const c: PlanClient = {
    from: () => ({
      select: (cols) => ({
        eq: () => {
          columns.push(cols);
          const a = answers[Math.min(columns.length, answers.length) - 1];
          return { maybeSingle: async () => { if (a instanceof Error) throw a; return a; } };
        },
      }),
    }),
  };
  return { c, columns };
}

const FREE: ServerPlan = { plan: 'free', paidTier: null, fromStore: false };
const AUTOPILOT: ServerPlan = { plan: 'pro', paidTier: 'autopilot', fromStore: true };

describe('fetchServerPlan', () => {
  it('reads the plan, its name and whether a store sold it', async () => {
    const { c, columns } = client({ data: { plan: 'pro', paid_tier: 'autopilot', plan_source: 'revenuecat' }, error: null });
    expect(await fetchServerPlan('u1', c)).toEqual(AUTOPILOT);
    expect(columns).toEqual(['plan, paid_tier, plan_source']);
  });
  it('is plain Pro for an admin or referral grant, and never names a plan it does not know', async () => {
    expect(await fetchServerPlan('u1', client({ data: { plan: 'pro', paid_tier: null, plan_source: 'admin' }, error: null }).c)).toEqual({ plan: 'pro', paidTier: null, fromStore: false });
    expect(await fetchServerPlan('u1', client({ data: { plan: 'pro', paid_tier: 'creator', plan_source: 'stripe' }, error: null }).c)).toEqual({ plan: 'pro', paidTier: 'creator', fromStore: false, fromWebsite: true });
    expect(await fetchServerPlan('u1', client({ data: { plan: 'pro', paid_tier: 'gold' }, error: null }).c)).toEqual({ plan: 'pro', paidTier: null, fromStore: false });
  });
  it('a free row is free whatever else it says; so is no row', async () => {
    expect(await fetchServerPlan('u1', client({ data: { plan: 'free', paid_tier: 'studio', plan_source: 'revenuecat' }, error: null }).c)).toEqual(FREE);
    expect(await fetchServerPlan('u1', client({ data: null, error: null }).c)).toEqual(FREE);
  });
  it('falls back to the plan alone while the database has no paid-plan columns', async () => {
    const { c, columns } = client({ data: null, error: { message: 'column does not exist', code: '42703' } }, { data: { plan: 'pro' }, error: null });
    expect(await fetchServerPlan('u1', c)).toEqual({ plan: 'pro', paidTier: null, fromStore: false });
    expect(columns).toEqual(['plan, paid_tier, plan_source', 'plan']);
  });
  it('is null when it could not be read, so the caller keeps what it had', async () => {
    expect(await fetchServerPlan('u1', client({ data: null, error: { message: 'x', code: '500' } }).c)).toBeNull();
    expect(await fetchServerPlan('u1', client(new Error('offline')).c)).toBeNull();
  });
});

describe('createPlanSync', () => {
  function setup(answers: (ServerPlan | null)[]) {
    const state = { user: 'u1' as string | null };
    const shown: ServerPlan[] = [];
    const waits: number[] = [];
    let reads = 0;
    const read = jest.fn(async (): Promise<ServerPlan | null> => answers[Math.min(reads++, answers.length - 1)]);
    const nudge = jest.fn(async (): Promise<unknown> => undefined);
    const sync = createPlanSync({ userId: () => state.user, read, show: (p) => shown.push(p), nudge, wait: async (ms) => void waits.push(ms) });
    return { sync, state, shown, waits, read, nudge };
  }

  it('shows the plan the server gives', async () => {
    const { sync, shown } = setup([AUTOPILOT]);
    await sync.refresh();
    expect(shown).toEqual([AUTOPILOT]);
  });
  it('keeps what is shown when the server cannot be read, or the creator signed out meanwhile', async () => {
    const offline = setup([null]);
    await offline.sync.refresh();
    expect(offline.shown).toEqual([]);

    const left = setup([AUTOPILOT]);
    const pending = left.sync.refresh();
    left.state.user = 'u2';
    await pending;
    expect(left.shown).toEqual([]);
  });

  it('after a purchase shows the store’s answer at once, then waits for the server to agree', async () => {
    const { sync, shown, waits, read } = setup([FREE, null, AUTOPILOT]);
    expect(await sync.confirm('autopilot')).toBe(true);
    expect(shown).toEqual([AUTOPILOT, AUTOPILOT]);
    expect(read).toHaveBeenCalledTimes(3);
    expect(waits).toEqual(PLAN_CHECK_DELAYS_MS.slice(0, 3));
  });
  it('asks the server once to look the plan up with the store, before the first check', async () => {
    const { sync, nudge, read } = setup([FREE, AUTOPILOT]);
    nudge.mockImplementation(async () => { expect(read).not.toHaveBeenCalled(); });
    expect(await sync.confirm('autopilot')).toBe(true);
    expect(nudge).toHaveBeenCalledTimes(1);
  });
  it('checks all the same when that request fails or never answers', async () => {
    const failing = setup([AUTOPILOT]);
    failing.nudge.mockRejectedValue(new Error('404'));
    expect(await failing.sync.confirm('autopilot')).toBe(true);

    const hanging = setup([AUTOPILOT]);
    hanging.nudge.mockReturnValue(new Promise(() => {}));
    expect(await hanging.sync.confirm('autopilot')).toBe(true);
  });
  it('after a restore that found nothing, asks and then reads the plan, whatever the answer', async () => {
    const { sync, nudge, shown } = setup([FREE]);
    nudge.mockRejectedValue(new Error('503'));
    await sync.refresh({ askStore: true });
    expect(nudge).toHaveBeenCalledTimes(1);
    expect(shown).toEqual([FREE]);
  });
  it('does not ask on an ordinary refresh', async () => {
    const { sync, nudge } = setup([AUTOPILOT]);
    await sync.refresh();
    expect(nudge).not.toHaveBeenCalled();
  });
  it('waits longer each time and gives up calmly, keeping the store’s answer on screen', async () => {
    const { sync, shown, waits } = setup([FREE]);
    expect(await sync.confirm('studio')).toBe(false);
    expect(waits).toEqual([...PLAN_CHECK_DELAYS_MS]);
    expect([...waits].sort((a, b) => a - b)).toEqual(waits);
    expect(new Set(waits).size).toBe(waits.length);
    expect(shown).toEqual([{ plan: 'pro', paidTier: 'studio', fromStore: true }]);
  });
  it('a different paid plan on the server is not agreement', async () => {
    const { sync } = setup([AUTOPILOT]);
    expect(await sync.confirm('studio')).toBe(false);
  });
  it('stops when the creator signs out, without touching the next person', async () => {
    const { sync, state, shown, read } = setup([FREE]);
    read.mockImplementation(async () => { state.user = 'u2'; return AUTOPILOT; });
    expect(await sync.confirm('autopilot')).toBe(false);
    expect(read).toHaveBeenCalledTimes(1);
    expect(shown).toHaveLength(1);
  });
  it('a refresh during a check does not put the old plan back', async () => {
    const { sync, shown } = setup([FREE]);
    const check = sync.confirm('autopilot');
    await sync.refresh();
    await check;
    expect(shown).toEqual([AUTOPILOT]);
  });
});
