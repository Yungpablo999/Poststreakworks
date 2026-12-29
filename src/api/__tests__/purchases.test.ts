import {
  PURCHASE_MESSAGES,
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

const pkg = (identifier: string, price: number, priceString = `$${price}`) => ({ identifier, product: { price, priceString, currencyCode: 'USD' } });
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

function fakeSdk(over: Partial<PurchasesLike> = {}) {
  const sdk = {
    configure: jest.fn(),
    logIn: jest.fn(async () => ({})),
    getOfferings: jest.fn(async () => ({ current: OFFERING })),
    getCustomerInfo: jest.fn(async () => active()),
    purchasePackage: jest.fn(async () => ({ customerInfo: active('autopilot') })),
    restorePurchases: jest.fn(async () => active('creator')),
    ...over,
  };
  return sdk;
}

function deps(sdk: PurchasesLike, user: string | null = 'user-1', key: string | undefined = 'test_key'): PurchaseDeps {
  return { sdk: () => sdk, apiKey: () => key, userId: async () => user };
}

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
    expect(await purchase(option, deps(sdk))).toEqual({ status: 'purchased', plan: 'autopilot' });
    expect(sdk.purchasePackage).toHaveBeenCalledWith(option.pkg);

    const cancelling = fakeSdk({ purchasePackage: jest.fn(async () => { throw Object.assign(new Error('cancelled'), { userCancelled: true }); }) });
    expect(await purchase(option, deps(cancelling))).toEqual({ status: 'cancelled' });

    resetPurchases();
    const failing = fakeSdk({ purchasePackage: jest.fn(async () => { throw new Error('store down'); }) });
    expect(await purchase(option, deps(failing))).toEqual({ status: 'failed', message: PURCHASE_MESSAGES.failed });
  });

  it('restores earlier purchases', async () => {
    expect(await restore(deps(fakeSdk()))).toBe('creator');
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
