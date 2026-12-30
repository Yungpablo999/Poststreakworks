import {
  CHOICE_KEPT_MS,
  hasBilling,
  isStripePage,
  keepPlanChoice,
  openBilling,
  openCheckout,
  readPlanChoice,
  stripPlanChoice,
  takeCheckoutStarted,
  takePlanChoice,
  type BillingClient,
  type Store,
} from '../webCheckout';

const memory = (): Store => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};
const broken: Store = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); } };
const choice = { plan: 'creator', period: 'yearly' } as const;

describe('the plan chosen on the website', () => {
  it('is read only when it is a real plan and period', () => {
    expect(readPlanChoice('?start=signup&plan=creator&period=yearly')).toEqual(choice);
    for (const s of ['', '?plan=creator', '?period=yearly', '?plan=free&period=monthly', '?plan=studio&period=weekly']) expect(readPlanChoice(s)).toBeNull();
  });
  it('is taken off the address, and nothing else is', () => {
    expect(stripPlanChoice('/?start=signup&plan=creator&period=yearly&ref=ABCD#x')).toBe('/?start=signup&ref=ABCD#x');
    expect(stripPlanChoice('/?plan=creator&period=yearly')).toBe('/');
    expect(stripPlanChoice('/#x')).toBe('/#x');
  });
  it('is kept through sign-in, used once, and forgotten after an hour', () => {
    const store = memory();
    keepPlanChoice(choice, store, 1000);
    expect(takePlanChoice(store, 2000)).toEqual(choice);
    expect(takePlanChoice(store, 2000)).toBeNull();
    keepPlanChoice(choice, store, 1000);
    expect(takePlanChoice(store, 1000 + CHOICE_KEPT_MS)).toBeNull();
  });
  it('never breaks the app when the browser blocks storage or holds rubbish', () => {
    expect(() => keepPlanChoice(choice, broken)).not.toThrow();
    expect(takePlanChoice(broken)).toBeNull();
    expect(takeCheckoutStarted(broken)).toBe(false);
    const store = memory();
    for (const v of ['{', '"x"', '{"plan":"creator","period":"yearly"}']) {
      store.setItem('poststreak.planChoice', v);
      expect(takePlanChoice(store)).toBeNull();
    }
  });
});

describe('paying', () => {
  const answer = (res: object) => ({ post: jest.fn(async () => res as never), go: jest.fn() });

  it('goes to the payment page, and remembers it for the way back', async () => {
    const deps = answer({ success: true, statusCode: 200, data: { url: 'https://checkout.stripe.com/c/x' } });
    const store = memory();
    expect(await openCheckout(choice, deps, store)).toBeNull();
    expect(deps.post).toHaveBeenCalledWith('/api/payments/stripe/initiate', choice);
    expect(deps.go).toHaveBeenCalledWith('https://checkout.stripe.com/c/x');
    expect([takeCheckoutStarted(store), takeCheckoutStarted(store)]).toEqual([true, false]);
  });
  it('says what the backend says when it refuses, and stays', async () => {
    const deps = answer({ success: false, statusCode: 409, error: 'You already have a plan.' });
    const store = memory();
    expect(await openCheckout(choice, deps, store)).toBe('You already have a plan.');
    expect(deps.go).not.toHaveBeenCalled();
    expect(takeCheckoutStarted(store)).toBe(false);
  });
  it('never opens anything but Stripe', async () => {
    for (const url of [undefined, 'http://checkout.stripe.com/x', 'https://checkout.stripe.com.evil.com/x', 'https://a@checkout.stripe.com/x', 'javascript:alert(1)', 'x']) {
      expect(isStripePage(url)).toBe(false);
      const deps = answer({ success: true, statusCode: 200, data: { url } });
      expect(await openCheckout(choice, deps, memory())).toMatch(/haven't been charged/);
      expect(deps.go).not.toHaveBeenCalled();
    }
  });
  it('has plain words for no signal', async () => {
    expect(await openCheckout(choice, answer({ success: false, statusCode: 0, error: 'fetch failed' }), memory())).toMatch(/Try again/);
    expect(await openCheckout(choice, { post: async () => { throw new Error('x'); }, go: jest.fn() }, memory())).toMatch(/Try again/);
  });
  it('opens the billing page', async () => {
    const deps = answer({ success: true, statusCode: 200, data: { url: 'https://billing.stripe.com/p/x' } });
    expect(await openBilling(deps)).toBeNull();
    expect(deps.go).toHaveBeenCalledWith('https://billing.stripe.com/p/x');
  });
});

describe('whether there is a billing page', () => {
  const client = (reply: object): BillingClient => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => reply as never }) }) }) });
  it('only for whoever has a customer; no when that cannot be read', async () => {
    expect(await hasBilling('u', client({ data: { stripe_customer_id: 'cus_1' }, error: null }))).toBe(true);
    for (const r of [{ data: null, error: null }, { data: { stripe_customer_id: null }, error: null }, { data: null, error: { code: '42703' } }]) expect(await hasBilling('u', client(r))).toBe(false);
  });
});
