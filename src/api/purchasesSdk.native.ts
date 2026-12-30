import type { PurchasesLike } from './purchases';

/** RevenueCat's SDK, loaded only when a plans page asks, so nothing native is touched otherwise (or in tests) */
export function loadPurchases(): PurchasesLike {
  return (require('react-native-purchases') as typeof import('react-native-purchases')).default;
}
