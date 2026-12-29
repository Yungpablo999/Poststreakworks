// Which RevenueCat key a build may use. A Test Store key takes no money and crashes a release build
// on purpose, so only a development build may ever see one.
import { readFileSync } from 'fs';
import { join } from 'path';
import { purchaseKeyFor } from '../purchaseKey';

const ALL = { testKey: 'test_abc', iosKey: 'appl_abc', androidKey: 'goog_abc' };

describe('purchaseKeyFor', () => {
  it('uses each store’s own key in a release build', () => {
    expect(purchaseKeyFor({ dev: false, platform: 'ios', ...ALL })).toEqual({ key: 'appl_abc', test: false });
    expect(purchaseKeyFor({ dev: false, platform: 'android', ...ALL })).toEqual({ key: 'goog_abc', test: false });
  });
  it('uses only the test key in a development build', () => {
    expect(purchaseKeyFor({ dev: true, platform: 'ios', ...ALL })).toEqual({ key: 'test_abc', test: true });
    expect(purchaseKeyFor({ dev: true, platform: 'ios', iosKey: 'appl_abc' })).toBeNull();
    // A real key under the test name would show "no money is taken" on real purchases
    expect(purchaseKeyFor({ dev: true, platform: 'ios', testKey: 'appl_abc' })).toBeNull();
  });
  it('never lets a test key into a release build, whatever name it is set under', () => {
    expect(purchaseKeyFor({ dev: false, platform: 'ios', testKey: 'test_abc' })).toBeNull();
    expect(purchaseKeyFor({ dev: false, platform: 'ios', iosKey: 'test_abc' })).toBeNull();
    expect(purchaseKeyFor({ dev: false, platform: 'android', androidKey: 'test_abc' })).toBeNull();
  });
  it('refuses the other store’s key, a secret key and an empty one', () => {
    expect(purchaseKeyFor({ dev: false, platform: 'ios', iosKey: 'goog_abc' })).toBeNull();
    expect(purchaseKeyFor({ dev: false, platform: 'android', androidKey: 'sk_abc' })).toBeNull();
    expect(purchaseKeyFor({ dev: false, platform: 'ios', iosKey: '' })).toBeNull();
    expect(purchaseKeyFor({ dev: false, platform: 'ios' })).toBeNull();
  });
  it('has no key on the web', () => {
    expect(purchaseKeyFor({ dev: false, platform: 'web', ...ALL })).toBeNull();
    expect(purchaseKeyFor({ dev: true, platform: 'web', ...ALL })).toBeNull();
  });
  it('reads the test key only behind __DEV__, so a release bundle does not carry it', () => {
    const src = readFileSync(join(__dirname, '..', 'purchaseKey.ts'), 'utf8');
    const reads = src.split('\n').filter((l) => /process\.env\.EXPO_PUBLIC_REVENUECAT_TEST_KEY/.test(l));
    expect(reads).toHaveLength(1);
    expect(reads[0]).toMatch(/__DEV__ \? process\.env\.EXPO_PUBLIC_REVENUECAT_TEST_KEY : undefined/);
  });
});
