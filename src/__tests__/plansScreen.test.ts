// The plans page: what Apple (3.1.2) and Google ask to be on it, honest results, and that the
// server has the last word on the plan. RevenueCat itself is faked (src/api/purchases.ts).
import React from 'react';
import { act, type ReactTestRenderer } from 'react-test-renderer';
import { FREE_CREATOR, mount, visibleText } from './helpers/renderText';

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useReducedMotion: () => true,
  ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
}));
jest.mock('expo-font', () => ({ useFonts: () => [true, null], loadAsync: async () => undefined, isLoaded: () => true }));
jest.mock('../compliance/legal', () => ({ ...jest.requireActual('../compliance/legal'), openLegalPage: jest.fn(async () => undefined) }));
jest.mock('../compliance/subscriptions', () => ({ ...jest.requireActual('../compliance/subscriptions'), openManageSubscription: jest.fn(async () => undefined) }));
jest.mock('../api/purchases', () => ({ ...jest.requireActual('../api/purchases'), loadPlans: jest.fn(), purchase: jest.fn(), restore: jest.fn() }));

(global as { fetch?: unknown }).fetch = jest.fn(() => Promise.reject(new Error('offline in tests')));
jest.setTimeout(120000);
jest.useFakeTimers({ advanceTimers: true, doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
afterAll(() => jest.clearAllTimers());

const { PlansScreen } = require('../screens/PlansScreen');
const api = require('../api/purchases') as typeof import('../api/purchases') & Record<'loadPlans' | 'purchase' | 'restore', jest.Mock>;
const { openLegalPage } = require('../compliance/legal') as { openLegalPage: jest.Mock };
const { openManageSubscription } = require('../compliance/subscriptions') as { openManageSubscription: jest.Mock };

const pkg = (id: string, price: number) => ({ identifier: id, product: { identifier: id, price, priceString: `£${price}`, currencyCode: 'GBP' } });
const options = api.readOffering({
  availablePackages: [pkg('creator_monthly', 10), pkg('creator_yearly', 100), pkg('autopilot_monthly', 20), pkg('autopilot_yearly', 200), pkg('studio_monthly', 80), pkg('studio_yearly', 880)],
});
const SUB = { productId: 'autopilot_monthly', store: 'APP_STORE', elsewhere: false, willRenew: true, endsAt: '2027-01-12T10:00:00Z' };
const FREE = { options, current: 'free', subscription: null };
const ON_AUTOPILOT = { options, current: 'autopilot', subscription: SUB };

const open = (props: Record<string, unknown> = {}) => mount(React.createElement(PlansScreen, { userProfile: FREE_CREATOR, ...props }));
const button = (r: ReactTestRenderer, label: string | RegExp) =>
  r.root.findAll((n) => {
    if (typeof n.props.onPress !== 'function') return false;
    const name = String(n.props.accessibilityLabel ?? '');
    return typeof label === 'string' ? name === label : label.test(name);
  })[0];
const press = async (r: ReactTestRenderer, label: string | RegExp) => {
  const b = button(r, label);
  if (!b) throw new Error(`no button ${label} in: ${visibleText(r)}`);
  await act(async () => { b.props.onPress(); });
};

beforeEach(() => {
  jest.clearAllMocks();
  api.loadPlans.mockResolvedValue(FREE);
});

describe('what the stores require on the page', () => {
  it('gives each plan’s name, length and price, and says it renews until cancelled and how to cancel', async () => {
    const r = await open();
    const yearly = visibleText(r);
    for (const part of ['Creator', '£100', 'Autopilot', '£200', 'Studio', '£880', 'a year']) expect(yearly).toContain(part);
    expect(yearly).toMatch(/renews automatically[^.]*until you cancel/);
    expect(yearly).toMatch(/Cancel any time in your App Store subscriptions/);
    await press(r, 'Monthly');
    const monthly = visibleText(r);
    expect(monthly).toContain('£10');
    expect(monthly).toContain('a month');
    act(() => r.unmount());
  });
  it('Terms and Privacy open the real pages, and Restore is there', async () => {
    const r = await open();
    await press(r, 'Terms of Service');
    await press(r, 'Privacy Policy');
    expect(openLegalPage.mock.calls).toEqual([['terms'], ['privacy']]);
    expect(button(r, 'Restore purchases')).toBeDefined();
    act(() => r.unmount());
  });
  it('claims only a saving every plan has, and no made-up popularity', async () => {
    const r = await open(); // Creator and Autopilot save 2 months, Studio 1
    expect(visibleText(r)).toContain('1 month free');
    expect(visibleText(r)).not.toMatch(/popular/i);
    act(() => r.unmount());
  });
  it('someone who does not subscribe sees no Manage subscription', async () => {
    const r = await open();
    expect(button(r, 'Manage subscription')).toBeUndefined();
    act(() => r.unmount());
  });
});

describe('a subscriber', () => {
  it('sees the plan, when it renews, a way to manage it, and that the store makes any change', async () => {
    api.loadPlans.mockResolvedValue(ON_AUTOPILOT);
    const r = await open();
    const text = visibleText(r);
    expect(text).toMatch(/You're on Autopilot/);
    expect(text).toMatch(/Renews on 12 January 2027/);
    expect(text).toMatch(/App Store makes the change/);
    await press(r, 'Manage subscription');
    expect(openManageSubscription).toHaveBeenCalled();
    act(() => r.unmount());
  });
  it('says when a cancelled plan ends', async () => {
    api.loadPlans.mockResolvedValue({ ...ON_AUTOPILOT, subscription: { ...SUB, willRenew: false } });
    const r = await open();
    expect(visibleText(r)).toMatch(/Ends on 12 January 2027/);
    act(() => r.unmount());
  });
  it('can move from monthly to yearly on the same plan, but not buy the same one twice', async () => {
    api.loadPlans.mockResolvedValue(ON_AUTOPILOT);
    api.purchase.mockResolvedValue({ status: 'cancelled' });
    const r = await open();
    await press(r, /^Switch to Autopilot, £200 a year/);
    expect(api.purchase.mock.calls[0][0]).toMatchObject({ plan: 'autopilot', period: 'yearly' });
    await press(r, 'Monthly');
    expect(button(r, /^Your current plan, Autopilot/).props.disabled).toBe(true);
    act(() => r.unmount());
  });
  it('who pays through the other store can’t buy again here, and is told where to change it', async () => {
    api.loadPlans.mockResolvedValue({ ...ON_AUTOPILOT, subscription: { ...SUB, store: 'PLAY_STORE', elsewhere: true } });
    const r = await open();
    expect(visibleText(r)).toContain(api.PURCHASE_MESSAGES.elsewhere);
    expect(button(r, /^Switch to Studio/).props.disabled).toBe(true);
    await press(r, 'Manage subscription');
    expect(openManageSubscription).toHaveBeenCalledWith('android');
    act(() => r.unmount());
  });
  it('who pays on the website can’t buy here, and is told why', async () => {
    const r = await open({ userProfile: { ...FREE_CREATOR, tier: 'pro', paidTier: 'creator', webPlan: true } });
    expect(visibleText(r)).toContain(api.PURCHASE_MESSAGES.website);
    expect(visibleText(r)).not.toMatch(/already have Pro/);
    expect(button(r, /^Choose Studio/).props.disabled).toBe(true);
    expect(button(r, 'Manage subscription')).toBeUndefined();
    act(() => r.unmount());
  });
  it('promises no credit numbers and nothing unlimited', async () => {
    const r = await open();
    expect(visibleText(r)).not.toMatch(/credits|unlimited/i);
    act(() => r.unmount());
  });
  it('someone with Pro from a gift is told before they pay', async () => {
    const r = await open({ userProfile: { ...FREE_CREATOR, tier: 'pro', paidTier: null } });
    expect(visibleText(r)).toMatch(/already have Pro/);
    act(() => r.unmount());
  });
});

describe('buying', () => {
  const buyStudio = async (props: Record<string, unknown> = {}) => {
    const r = await open(props);
    await press(r, /^(Choose|Switch to) Studio/);
    return r;
  };

  it('asks the server first: a plan bought on the website a moment ago, or no answer, opens no store', async () => {
    for (const [answer, message] of [[true, api.PURCHASE_MESSAGES.website], [null, api.PURCHASE_MESSAGES.notStarted]] as const) {
      const r = await buyStudio({ paysOnWebsite: async () => answer });
      expect(api.purchase).not.toHaveBeenCalled();
      expect(visibleText(r)).toContain(message);
      act(() => r.unmount());
    }
    api.purchase.mockResolvedValue({ status: 'cancelled' });
    const r = await buyStudio({ paysOnWebsite: async () => false });
    expect(api.purchase).toHaveBeenCalledTimes(1);
    act(() => r.unmount());
  });
  it('shows the store’s answer at once and says when the server agrees', async () => {
    api.purchase.mockResolvedValue({ status: 'purchased', plan: 'studio', subscription: { ...SUB, productId: 'studio_yearly' } });
    let agree: (v: boolean) => void = () => {};
    const confirmPlan = jest.fn(() => new Promise<boolean>((done) => { agree = done; }));
    const r = await buyStudio({ confirmPlan });
    expect(confirmPlan).toHaveBeenCalledWith('studio');
    expect(visibleText(r)).toMatch(/You're on Studio/);
    expect(visibleText(r)).toMatch(/Switching on your plan/);
    await act(async () => agree(true));
    expect(visibleText(r)).not.toMatch(/Switching on your plan/);
    act(() => r.unmount());
  });
  it('is calm when the server has not agreed yet', async () => {
    api.purchase.mockResolvedValue({ status: 'purchased', plan: 'studio', subscription: { ...SUB, productId: 'studio_yearly' } });
    const r = await buyStudio({ confirmPlan: async () => false });
    expect(visibleText(r)).toMatch(/Your plan is being switched on/);
    expect(visibleText(r)).toMatch(/don't need to buy it again/);
    act(() => r.unmount());
  });
  it('a change that starts later says so, and keeps the plan they have', async () => {
    api.loadPlans.mockResolvedValue(ON_AUTOPILOT);
    api.purchase.mockResolvedValue({ status: 'purchased', plan: 'autopilot', subscription: SUB });
    const r = await open();
    await press(r, /^Switch to Creator/);
    expect(visibleText(r)).toMatch(/You stay on Autopilot until the change starts/);
    act(() => r.unmount());
  });
  it('a move to monthly on the same plan starts later too', async () => {
    const yearly = { ...SUB, productId: 'autopilot_yearly' };
    api.loadPlans.mockResolvedValue({ ...ON_AUTOPILOT, subscription: yearly });
    api.purchase.mockResolvedValue({ status: 'purchased', plan: 'autopilot', subscription: yearly });
    const r = await open();
    await press(r, 'Monthly');
    await press(r, /^Switch to Autopilot/);
    expect(visibleText(r)).toMatch(/You stay on Autopilot yearly until the change starts/);
    act(() => r.unmount());
  });
  it('keeps a failure or a pending purchase on screen; a cancel says nothing', async () => {
    api.purchase.mockResolvedValue({ status: 'failed', message: api.PURCHASE_MESSAGES.network });
    const failed = await buyStudio();
    expect(visibleText(failed)).toContain(api.PURCHASE_MESSAGES.network);
    act(() => failed.unmount());

    api.purchase.mockResolvedValue({ status: 'pending', message: api.PURCHASE_MESSAGES.pending });
    const pending = await buyStudio();
    expect(visibleText(pending)).toContain(api.PURCHASE_MESSAGES.pending);
    act(() => pending.unmount());

    api.purchase.mockResolvedValue({ status: 'cancelled' });
    const cancelled = await open();
    const before = visibleText(cancelled);
    await press(cancelled, /^Choose Studio/);
    expect(visibleText(cancelled)).toBe(before);
    act(() => cancelled.unmount());
  });
});

describe('restoring', () => {
  it('checks the server after a plan comes back', async () => {
    api.restore.mockResolvedValue({ plan: 'autopilot', subscription: SUB });
    const confirmPlan = jest.fn(async () => true);
    const r = await open({ confirmPlan });
    await press(r, 'Restore purchases');
    expect(confirmPlan).toHaveBeenCalledWith('autopilot');
    expect(visibleText(r)).toMatch(/You're on Autopilot/);
    act(() => r.unmount());
  });
  it('finding nothing leaves the plan to the server', async () => {
    api.restore.mockResolvedValue({ plan: 'free', subscription: null });
    const confirmPlan = jest.fn();
    const refreshPlan = jest.fn();
    const r = await open({ confirmPlan, refreshPlan });
    await press(r, 'Restore purchases');
    expect(confirmPlan).not.toHaveBeenCalled();
    expect(refreshPlan).toHaveBeenCalled();
    expect(visibleText(r)).toContain(api.PURCHASE_MESSAGES.restoredNone);
    act(() => r.unmount());
  });
  it('shows why a restore failed', async () => {
    api.restore.mockRejectedValue(new Error(api.PURCHASE_MESSAGES.otherAccount));
    const r = await open();
    await press(r, 'Restore purchases');
    expect(visibleText(r)).toContain(api.PURCHASE_MESSAGES.otherAccount);
    act(() => r.unmount());
  });
});
