import type { PurchasesLike } from './purchases';

/** The web has no in-app purchases, so react-native-purchases is not in its bundle (phones: purchasesSdk.native.ts) */
export function loadPurchases(): PurchasesLike {
  throw new Error('No in-app purchases on the web');
}
