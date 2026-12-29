import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import {
  PURCHASE_MESSAGES,
  forgetCreator,
  isCurrentOption,
  loadPlans,
  monthsSavedYearly,
  planFromEntitlements,
  purchase,
  readOffering,
  resetPurchases,
  restore,
  type PurchaseDeps,
  type PurchasesLike,
} from '../purchases';
import { PAYMENTS_ENABLED, PAYMENTS_TEST, isHiddenScreen } from '../../config/features';

const pkg = (identifier: string, price: number, priceString = `$${price}`) => ({ identifier, product: { identifier: `ps_${identifier}`, price, priceString, currencyCode: 'USD' } });
const OFFERING = {
  availablePackages: [
    pkg('studio_yearly', 790),
    pkg('creator_monthly', 9.99),
    pkg('autopilot_monthly', 24.99),
    pkg('creator_yearly', 99),
    pkg('studio_monthly', 79),
    pkg('autopilot_yearly', 249),
    pkg('$rc_lifetime', 199),
    { identifier: 'creator_weekly', product: { price: 1, priceString: '$1' } },
  ],
};
const active = (...ids: string[]) => ({ entitlements: { active: Object.fromEntries(ids.map((id) => [id, { identifier: id }])) } });
/** A customer with a running store subscription */
const subscribed = (plan: string, over: Record<string, unknown> = {}) => ({
  entitlements: {
    active: {
      [plan]: { identifier: plan, productIdentifier: `ps_${plan}_monthly`, productPlanIdentifier: null, store: 'APP_STORE', willRenew: true, expirationDate: '2027-01-12T10:00:00Z', ...over },
    },
  },
  managementURL: 'https://apps.apple.com/account/subscriptions',
});

function fakeSdk(over: Partial<PurchasesLike> = {}) {
  const sdk = {
    configure: jest.fn(),
    logIn: jest.fn(async () => ({})),
    logOut: jest.fn(async () => ({})),
    getOfferings: jest.fn(async () => ({ current: OFFERING })),
    getCustomerInfo: jest.fn(async () => active()),
    purchasePackage: jest.fn(async () => ({ customerInfo: active('autopilot') })),
    restorePurchases: jest.fn(async () => active('creator')),
    ...over,
  };
  return sdk;
}

function deps(sdk: PurchasesLike, user: string | null = 'user-1', key: string | undefined = 'test_key', platform = 'ios'): PurchaseDeps {
  return { sdk: () => sdk, apiKey: () => key, userId: async () => user, platform: () => platform };
}
const storeError = (code: string, over: Record<string, unknown> = {}) => Object.assign(new Error(`store said ${code}`), { code, ...over });
const failingWith = (error: unknown) => fakeSdk({ purchasePackage: jest.fn(async () => { throw error; }) });

beforeEach(() => resetPurchases());

describe('plans from RevenueCat', () => {
  it('picks the highest active plan', () => {
    expect(planFromEntitlements({})).toBe('free');
    expect(planFromEntitlements(null)).toBe('free');
    expect(planFromEntitlements({ creator: {} })).toBe('creator');
    expect(planFromEntitlements({ creator: {}, studio: {} })).toBe('studio');
    expect(planFromEntitlements({ autopilot: {}, other: {} })).toBe('autopilot');
  });

  it('reads the six known packages in plan order and leaves the rest out', () => {
    const options = readOffering(OFFERING);
    expect(options.map((o) => `${o.plan}_${o.period}`)).toEqual([
      'creator_monthly', 'creator_yearly', 'autopilot_monthly', 'autopilot_yearly', 'studio_monthly', 'studio_yearly',
    ]);
    expect(options[0]).toMatchObject({ priceString: '$9.99', price: 9.99, currencyCode: 'USD' });
    expect(readOffering(null)).toEqual([]);
  });

  it('works out the yearly saving in whole months', () => {
    expect(monthsSavedYearly(9.99, 99)).toBe(2);
    expect(monthsSavedYearly(24.99, 249)).toBe(2);
    expect(monthsSavedYearly(10, 130)).toBe(0);
    expect(monthsSavedYearly(0, 99)).toBe(0);
  });
});

describe('buying', () => {
  it('configures once for the signed-in creator and loads plans with the current one', async () => {
    const sdk = fakeSdk({ getCustomerInfo: jest.fn(async () => active('creator')) });
    const result = await loadPlans(deps(sdk));
    expect(sdk.configure).toHaveBeenCalledWith({ apiKey: 'test_key', appUserID: 'user-1' });
    expect(result.current).toBe('creator');
    expect(result.options).toHaveLength(6);
    await loadPlans(deps(sdk));
    expect(sdk.configure).toHaveBeenCalledTimes(1);
    expect(sdk.logIn).not.toHaveBeenCalled();
  });

  it('switches RevenueCat to the new creator after a different sign-in', async () => {
    const sdk = fakeSdk();
    await loadPlans(deps(sdk, 'user-1'));
    await loadPlans(deps(sdk, 'user-2'));
    expect(sdk.logIn).toHaveBeenCalledWith('user-2');
  });

  it('refuses without a key, a signed-in creator or any plans', async () => {
    await expect(loadPlans(deps(fakeSdk(), null))).rejects.toThrow(PURCHASE_MESSAGES.notReady);
    await expect(loadPlans(deps(fakeSdk(), 'u', ''))).rejects.toThrow(PURCHASE_MESSAGES.notReady);
    await expect(loadPlans(deps(fakeSdk({ getOfferings: jest.fn(async () => ({ current: null })) })))).rejects.toThrow(PURCHASE_MESSAGES.notReady);
  });

  it('returns the new plan after a purchase, and treats a cancel as no error', async () => {
    const sdk = fakeSdk();
    const [option] = readOffering(OFFERING);
    expect(await purchase(option, deps(sdk))).toMatchObject({ status: 'purchased', plan: 'autopilot' });
    expect(sdk.purchasePackage).toHaveBeenCalledWith(option.pkg);

    const cancelling = fakeSdk({ purchasePackage: jest.fn(async () => { throw Object.assign(new Error('cancelled'), { userCancelled: true }); }) });
    expect(await purchase(option, deps(cancelling))).toEqual({ status: 'cancelled' });

    resetPurchases();
    const failing = fakeSdk({ purchasePackage: jest.fn(async () => { throw new Error('store down'); }) });
    expect(await purchase(option, deps(failing))).toEqual({ status: 'failed', message: PURCHASE_MESSAGES.failed });
  });

  it('restores earlier purchases', async () => {
    expect(await restore(deps(fakeSdk()))).toMatchObject({ plan: 'creator' });
  });
});

describe('saying honestly what happened to a purchase', () => {
  const [option] = readOffering(OFFERING);
  const messageFor = async (error: unknown) => {
    resetPurchases();
    const result = await purchase(option, deps(failingWith(error)));
    return 'message' in result ? result.message : result.status;
  };

  it('reads a cancel from the code as well as the old flag', async () => {
    expect(await messageFor(storeError('1'))).toBe('cancelled');
    expect(await messageFor({ userCancelled: true })).toBe('cancelled');
  });
  it('a purchase waiting for approval is pending, not failed', async () => {
    resetPurchases();
    expect(await purchase(option, deps(failingWith(storeError('20'))))).toEqual({ status: 'pending', message: PURCHASE_MESSAGES.pending });
    expect(PURCHASE_MESSAGES.pending).toMatch(/approv/);
  });
  it('explains each failure in its own words', async () => {
    expect(await messageFor(storeError('6'))).toBe(PURCHASE_MESSAGES.alreadyOwned);
    for (const code of ['7', '13', '40']) expect(await messageFor(storeError(code))).toBe(PURCHASE_MESSAGES.otherAccount);
    expect(await messageFor(storeError('3'))).toBe(PURCHASE_MESSAGES.notAllowed);
    expect(await messageFor(storeError('5'))).toBe(PURCHASE_MESSAGES.notOnSale);
    for (const code of ['10', '35']) expect(await messageFor(storeError(code))).toBe(PURCHASE_MESSAGES.network);
    expect(await messageFor(storeError('4'))).toBe(PURCHASE_MESSAGES.paymentRefused);
    expect(await messageFor(storeError('15'))).toBe(PURCHASE_MESSAGES.inProgress);
  });
  it('reads the code as a number too', async () => {
    expect(await messageFor({ code: 3 })).toBe(PURCHASE_MESSAGES.notAllowed);
  });
  it('says "you haven’t been charged" only when that is certain; otherwise it points at Restore', async () => {
    const certain = ['3', '5'];
    for (let code = 0; code <= 42; code += 1) {
      const text = await messageFor(storeError(String(code)));
      if (/haven't been charged/.test(text)) expect(certain).toContain(String(code));
    }
    for (const unsure of [storeError('0'), storeError('2'), storeError('10'), storeError('16'), new Error('store down'), undefined]) {
      expect(await messageFor(unsure)).toMatch(/Restore purchases/);
    }
  });
  it('a purchase that never reached the store was certainly not charged', async () => {
    const sdk = fakeSdk({ getCustomerInfo: jest.fn(async () => { throw storeError('10'); }) });
    expect(await purchase(option, deps(sdk))).toEqual({ status: 'failed', message: PURCHASE_MESSAGES.notStarted });
    expect(sdk.purchasePackage).not.toHaveBeenCalled();
    expect(PURCHASE_MESSAGES.notStarted).toMatch(/haven't been charged/);
  });
  it('explains a restore that failed', async () => {
    const restoring = (error: unknown) => { resetPurchases(); return restore(deps(fakeSdk({ restorePurchases: jest.fn(async () => { throw error; }) }))); };
    await expect(restoring(storeError('7'))).rejects.toThrow(PURCHASE_MESSAGES.otherAccount);
    await expect(restoring(storeError('10'))).rejects.toThrow(PURCHASE_MESSAGES.restoreOffline);
    await expect(restoring(storeError('2'))).rejects.toThrow(PURCHASE_MESSAGES.restoreFailed);
  });
});

describe('a creator who already subscribes', () => {
  const options = readOffering(OFFERING);
  const find = (id: string) => options.find((o) => `${o.plan}_${o.period}` === id)!;

  it('reads the running subscription, and which card it is', async () => {
    const { current, subscription } = await loadPlans(deps(fakeSdk({ getCustomerInfo: jest.fn(async () => subscribed('autopilot')) })));
    expect(current).toBe('autopilot');
    expect(subscription).toEqual({ productId: 'ps_autopilot_monthly', store: 'APP_STORE', elsewhere: false, willRenew: true, endsAt: '2027-01-12T10:00:00Z' });
    expect(isCurrentOption(find('autopilot_monthly'), subscription)).toBe(true);
    expect(isCurrentOption(find('autopilot_yearly'), subscription)).toBe(false);
  });
  it('matches a Google Play plan, whose id is split in two', async () => {
    const info = subscribed('creator', { store: 'PLAY_STORE', productIdentifier: 'creator', productPlanIdentifier: 'monthly' });
    const { subscription } = await loadPlans(deps(fakeSdk({ getCustomerInfo: jest.fn(async () => info) }), 'user-1', 'k', 'android'));
    expect(isCurrentOption({ ...find('creator_monthly'), productId: 'creator:monthly' }, subscription)).toBe(true);
    expect(isCurrentOption({ ...find('creator_yearly'), productId: 'creator:yearly' }, subscription)).toBe(false);
  });
  it('a plan given for free has nothing to manage', async () => {
    const { current, subscription } = await loadPlans(deps(fakeSdk({ getCustomerInfo: jest.fn(async () => subscribed('studio', { store: 'PROMOTIONAL' })) })));
    expect(current).toBe('studio');
    expect(subscription).toBeNull();
  });
  it('will not sell a second subscription to someone who pays through the other store', async () => {
    const sdk = fakeSdk({ getCustomerInfo: jest.fn(async () => subscribed('creator', { store: 'PLAY_STORE' })) });
    expect((await loadPlans(deps(sdk))).subscription?.elsewhere).toBe(true);
    expect(await purchase(find('studio_monthly'), deps(sdk))).toEqual({ status: 'failed', message: PURCHASE_MESSAGES.elsewhere });
    expect(sdk.purchasePackage).not.toHaveBeenCalled();
  });
  it('on iPhone the App Store swaps the plan itself', async () => {
    const sdk = fakeSdk({ getCustomerInfo: jest.fn(async () => subscribed('creator')) });
    const option = find('studio_monthly');
    await purchase(option, deps(sdk));
    expect(sdk.purchasePackage).toHaveBeenCalledWith(option.pkg);
  });
  it('on Android tells Google Play which plan is replaced, so nobody pays for two', async () => {
    const info = subscribed('autopilot', { store: 'PLAY_STORE' });
    const sdk = fakeSdk({ getCustomerInfo: jest.fn(async () => info) });
    const buy = async (id: string) => {
      await purchase(find(id), deps(sdk, 'user-1', 'k', 'android'));
      return (sdk.purchasePackage as jest.Mock).mock.calls.at(-1);
    };
    // Up a plan, or on to yearly: straight away, with the unused time counted
    const up = find('studio_monthly');
    expect(await buy('studio_monthly')).toEqual([up.pkg, null, { oldProductIdentifier: 'ps_autopilot_monthly', replacementMode: 'WITH_TIME_PRORATION' }]);
    expect((await buy('autopilot_yearly'))![2]).toMatchObject({ replacementMode: 'WITH_TIME_PRORATION' });
    // Down a plan: when the paid period ends
    expect((await buy('creator_monthly'))![2]).toMatchObject({ replacementMode: 'DEFERRED' });
  });
});

describe('signing out', () => {
  it('forgets the creator, and signs the next one in rather than configuring twice', async () => {
    const sdk = fakeSdk();
    await loadPlans(deps(sdk, 'user-1'));
    await forgetCreator(deps(sdk));
    expect(sdk.logOut).toHaveBeenCalledTimes(1);
    await loadPlans(deps(sdk, 'user-2'));
    expect(sdk.configure).toHaveBeenCalledTimes(1);
    expect(sdk.logIn).toHaveBeenCalledWith('user-2');
  });
  it('signs the same creator in again after a sign-out', async () => {
    const sdk = fakeSdk();
    await loadPlans(deps(sdk, 'user-1'));
    await forgetCreator(deps(sdk));
    await loadPlans(deps(sdk, 'user-1'));
    expect(sdk.logIn).toHaveBeenCalledWith('user-1');
  });
  it('does not load RevenueCat for someone who never opened Plans, or twice for one sign-out', async () => {
    const sdk = fakeSdk();
    const load = jest.fn(() => sdk);
    await forgetCreator({ ...deps(sdk), sdk: load });
    expect(load).not.toHaveBeenCalled();
    await loadPlans(deps(sdk));
    await Promise.all([forgetCreator(deps(sdk)), forgetCreator(deps(sdk))]);
    expect(sdk.logOut).toHaveBeenCalledTimes(1);
  });
  it('waits for the sign-out before the next creator, and never throws', async () => {
    const order: string[] = [];
    let finish: () => void = () => {};
    const sdk = fakeSdk({
      logOut: jest.fn(() => new Promise((_done, fail) => { finish = () => { order.push('out'); fail(new Error('offline')); }; })),
      logIn: jest.fn(async () => { order.push('in'); return {}; }),
    });
    await loadPlans(deps(sdk, 'user-1'));
    const out = forgetCreator(deps(sdk));
    const next = loadPlans(deps(sdk, 'user-2'));
    await Promise.resolve();
    finish();
    await expect(out).resolves.toBeUndefined();
    await next;
    expect(order).toEqual(['out', 'in']);
  });
  it('the app’s own sign-out does it', () => {
    const src = readFileSync(join(__dirname, '..', '..', 'auth', 'session.ts'), 'utf8');
    expect(src).toMatch(/export async function signOut[\s\S]*forgetCreator\(\)/);
  });
});

describe('the web', () => {
  it('never loads react-native-purchases: only the phone file names it', () => {
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === '__tests__' ? [] : files(join(dir, e.name))) : [join(dir, e.name)]));
    const naming = files(join(__dirname, '..', '..')).filter((f) => /(require\(|from |import\()\s*['"]react-native-purchases/.test(readFileSync(f, 'utf8')));
    expect(naming.map((f) => f.split(/[\\/]/).pop())).toEqual(['purchasesSdk.native.ts']);
    const web = jest.requireActual('../purchasesSdk.ts') as { loadPurchases: () => unknown };
    expect(() => web.loadPurchases()).toThrow();
  });
});

describe('test mode', () => {
  it('is off in tests and store builds, so the store versions stay free with no Plans page', () => {
    expect(PAYMENTS_ENABLED).toBe(false);
    expect(PAYMENTS_TEST).toBe(false);
    expect(isHiddenScreen('jarvis-pro')).toBe(true);
    expect(isHiddenScreen('jarvis-pro', false, true)).toBe(false);
  });
});
