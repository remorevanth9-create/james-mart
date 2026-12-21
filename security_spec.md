# Security Specification — FreshBasket Grocery Store

## 1. Data Invariants
1. **Product Integrity**: Every product in `/products/{productId}` must have a valid ID (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars), non-negative integer `stock`, non-negative `price`, and server-verified `updatedAt == request.time`. Only the shop owner (`isAdmin()`) can create, delete, or increase/edit product details.
2. **Atomic Order Stock Decrement**: Customers can ONLY decrement `products/{productId}.stock` (strictly `incoming().stock < existing().stock && incoming().stock >= 0`) inside an atomic transaction/batch that simultaneously creates a valid order belonging to `request.auth.uid` (`getAfter(/databases/$(database)/documents/orders/$(incoming().lastOrderId)).data.customerUid == request.auth.uid`).
3. **Order Ownership & PII Isolation**: Every `/orders/{orderId}` contains customer PII (`customerName`, `customerPhone`, `customerEmail`, `deliveryAddress`). Only the customer whose `uid == customerUid` or `isAdmin()` can `get` or `list` an order.
4. **Order State Integrity**: Customers can only create orders in `status: 'pending_approval'` and can only transition from `pending_approval` to `cancelled`. Only `isAdmin()` can approve (`approved`), mark ready for pickup (`ready_pickup`), dispatch for delivery (`out_for_delivery`), or complete (`completed`).
5. **Order Line Items Master Gate**: `/orders/{orderId}/items/{itemId}` inherits ownership strictly from the parent `/orders/{orderId}` via `get()`, and requires the referenced `productId` to exist.
6. **Private Store Config Isolation**: `/storeConfig/sheets` contains Google Sheets spreadsheet IDs and is strictly restricted to `isAdmin()`.
7. **Product Photo Integrity**: `/productImages/{productId}` only allows single-document `get` by valid ID (no bulk `list`) and strictly restricts `create`, `update`, and `delete` to `isAdmin()` with verified JPEG/WebP/PNG base64 data URLs under 220 KB.
8. **Door Delivery Tax Integrity**: `storeConfig/public.deliveryTaxPercent` (0–50%) is editable only by `isAdmin()`. On order creation, `pickup` orders must have `deliveryTaxAmount == 0`, and `totalAmount` must match `subtotalAmount + deliveryTaxAmount` (within 0.02 rounding tolerance).

## 2. The "Dirty Dozen" Attack Payloads (All Must Yield `PERMISSION_DENIED`)
1. **Unverified Email Order Create**: User with `email_verified: false` tries to create `/orders/ord1`.
2. **Identity Spoofing on Order Create**: Signed-in user `alice` creates `/orders/ord1` with `customerUid: "bob"`.
3. **State Shortcutting on Order Create**: Customer creates `/orders/ord1` with `status: "completed"` or `"ready_pickup"`.
4. **Ghost Field Shadow Injection on Order**: Customer creates `/orders/ord1` with extra field `isPaid: true` or `adminOverride: true`.
5. **Customer Self-Approving Order**: Customer updates their own `/orders/ord1` from `pending_approval` to `ready_pickup`.
6. **Modifying Terminal Cancelled/Completed Order**: Customer tries to update an order whose `status` is `completed` or `cancelled`.
7. **Reading Another Customer's Order (PII Leak)**: User `alice` calls `get` or `list` on `/orders` belonging to `bob`.
8. **Direct Stock Tampering Without Order**: Customer updates `/products/prod1` to `stock: 0` without creating a matching `/orders/{lastOrderId}` in the same transaction.
9. **Customer Stock Inflation**: Customer tries to update `/products/prod1` with `stock: existing.stock + 100`.
10. **ID Poisoning**: Attacker writes to `/products/invalid$id..with..slashes` or a 500-char document ID.
11. **Non-Admin Creating/Deleting Product or Photo**: Customer tries to create, update, or delete `/products/prod_fake` or `/productImages/prod_1`.
12. **Privilege Escalation via `/admins` or `/storeConfig/sheets`**: Customer tries to write `/admins/{myUid}` or read `/storeConfig/sheets`.
13. **Oversized or Non-Image Data URL**: Attacker writes non-image HTML/SVG or >220 KB payload into `/productImages/prod_1`.
14. **Customer Tampering with `customImageVersion`**: Customer tries to update `customImageVersion` on `/products/prod_1`.
