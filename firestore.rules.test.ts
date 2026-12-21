/**
 * Security Rules Unit Spec (Dirty Dozen Verification Reference)
 * Verifies that all 12 attack payloads violate invariants in security_spec.md
 * and are rejected by firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unverified Email Order Create',
    operation: 'create',
    path: 'orders/ord_1',
    expected: 'PERMISSION_DENIED',
    payload: { customerUid: 'u1', status: 'pending_approval' },
  },
  {
    id: 2,
    name: 'Identity Spoofing on Order Create',
    operation: 'create',
    path: 'orders/ord_2',
    expected: 'PERMISSION_DENIED',
    payload: { customerUid: 'victim_uid', status: 'pending_approval' },
  },
  {
    id: 3,
    name: 'State Shortcutting on Order Create',
    operation: 'create',
    path: 'orders/ord_3',
    expected: 'PERMISSION_DENIED',
    payload: { customerUid: 'u1', status: 'ready_pickup' },
  },
  {
    id: 4,
    name: 'Ghost Field Shadow Injection on Order',
    operation: 'create',
    path: 'orders/ord_4',
    expected: 'PERMISSION_DENIED',
    payload: { customerUid: 'u1', status: 'pending_approval', isPaid: true },
  },
  {
    id: 5,
    name: 'Customer Self-Approving Order',
    operation: 'update',
    path: 'orders/ord_1',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'ready_pickup' },
  },
  {
    id: 6,
    name: 'Modifying Terminal Completed Order',
    operation: 'update',
    path: 'orders/ord_completed',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'cancelled' },
  },
  {
    id: 7,
    name: 'Reading Another Customer Order (PII Leak)',
    operation: 'get',
    path: 'orders/bob_order',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Direct Stock Tampering Without Order',
    operation: 'update',
    path: 'products/prod_1',
    expected: 'PERMISSION_DENIED',
    payload: { stock: 0, lastOrderId: 'nonexistent_order' },
  },
  {
    id: 9,
    name: 'Customer Stock Inflation',
    operation: 'update',
    path: 'products/prod_1',
    expected: 'PERMISSION_DENIED',
    payload: { stock: 9999 },
  },
  {
    id: 10,
    name: 'ID Poisoning on Product',
    operation: 'create',
    path: 'products/invalid$id..bad',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Non-Admin Creating Product',
    operation: 'create',
    path: 'products/prod_fake',
    expected: 'PERMISSION_DENIED',
    payload: { name: 'Fake Item', price: 1, stock: 10 },
  },
  {
    id: 12,
    name: 'Privilege Escalation via admins or storeConfig/sheets',
    operation: 'create',
    path: 'admins/attacker_uid',
    expected: 'PERMISSION_DENIED',
    payload: { email: 'attacker@example.com', role: 'owner' },
  },
  {
    id: 13,
    name: 'Non-Admin Uploading Product Photo',
    operation: 'create',
    path: 'productImages/prod_1',
    expected: 'PERMISSION_DENIED',
    payload: { productId: 'prod_1', mimeType: 'image/jpeg', sizeBytes: 1200 },
  },
  {
    id: 14,
    name: 'Customer Tampering with customImageVersion',
    operation: 'update',
    path: 'products/prod_1',
    expected: 'PERMISSION_DENIED',
    payload: { customImageVersion: 'evil123' },
  },
  {
    id: 15,
    name: 'Pickup Order With Non-Zero Delivery Tax',
    operation: 'create',
    path: 'orders/ord_tax_bad',
    expected: 'PERMISSION_DENIED',
    payload: { fulfillmentType: 'pickup', subtotalAmount: 500, deliveryTaxAmount: 25, totalAmount: 525 },
  },
  {
    id: 16,
    name: 'Customer Tampering with deliveryTaxPercent Config',
    operation: 'update',
    path: 'storeConfig/public',
    expected: 'PERMISSION_DENIED',
    payload: { storeName: 'FreshBasket', isShopOpen: true, deliveryTaxPercent: 0 },
  },
];
