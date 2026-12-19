> Read-only audit of branch `feat/go-live` (2026-11-26), produced by a delegated Explore agent. Static code reading unless stated; items marked UNVERIFIED need a running system. Tracked in `odd/tasks/go-live.md` (S9/S10/S11).

I found 7 P0s on `feat/go-live`. Two of them can take a buyer's money and leave no order the owner can see, and two block normal selling or admin work. I only read code; nothing was run.

**File key** (all paths absolute):
- `PS` = apps/api/src/payments/payments.service.ts
- `SYNC` = apps/api/src/payments/payments-sync.service.ts
- `OS` = apps/api/src/orders/orders.service.ts
- `SH` = apps/api/src/shipping/shipping.service.ts
- `CAT` = apps/api/src/catalog/catalog.service.ts
- `BO` = apps/backoffice/components/
- `EC` = apps/ecommerce/components/

## (a) Findings by severity

### P0

**1. Approved payments land on orders that were already cancelled, and the money is kept with no order.**
- The Mercado Pago preference always points at the order created when the payment step opens (`PS:255`) and stays valid for 24 h (`PS:258-264`).
- For the wallet, the storefront never calls the backend (`EC/checkout/payment-brick.tsx:378-380`), so the order has no `mpPaymentId`. The cleanup cancels and soft-deletes such orders after 15 min (`PS:1148,1165`).
- A "pending" webhook does not save `mpPaymentId`, because the status is unchanged and the function returns first (`SYNC:169-174`). Reconciliation only checks orders that have an `mpPaymentId` (`SYNC:268-273`).
- When the approved webhook arrives, the order is already terminal and the webhook is ignored (`PS:1381-1388`). Stock is released, the order is hidden from the admin (`OS:215`), and nobody is alerted.
- Scenarios:
  - **Rejected card, then wallet:** the rejection cancels the same order the preference points to (`PS:940-946`); the buyer then pays with the wallet in the same Brick.
  - **Slow wallet:** the wallet takes more than 15 min (2FA, "cuotas sin tarjeta").
  - **Ticket paid on day 2:** a Rapipago ticket is valid 3 days (`PS:975-977`) but the order is cancelled at 24 h (`PS:1150-1154,1166`).

**2. Wallet payments do not charge shipping or apply the coupon.**
- The preference items are only product unit prices (`PS:228-239`). There is no shipping and no discount in it (`PS:243-265`).
- The webhook never compares the paid amount with `order.total` (`PS:1362-1424`).
- Mercado Pago may charge the preference total (shipping lost) or reject the amount mismatch (wallet blocked). Which one happens is UNVERIFIED.

**3. A tampered request can pay a cheap price for an expensive order.**
- `processBrickPayment` prices the request's `orderItems` (`PS:565-589`). It then reuses the order from `existingOrderId`, checking only id and PENDING (`PS:611-626`), and overwrites its total (`PS:719-726`).
- The order items and reserved stock stay as created at payment-step load. Example: load the payment step with 10 bags, then POST 1 bag with the matching amount. The order is marked PAID with 10 bags for the price of 1.

**4. Home-delivery card payments are rejected.**
- The server re-quote picks the cheapest of all rates, home delivery (D) and branch (S) together (`PS:664-668`).
- The storefront sends the price of the type the buyer chose (`EC/checkout-steps/delivery-details-step.tsx:106,134`).
- Whenever D costs more than S, the order is cancelled with "El costo de envío cambió" (`PS:682-696`). The unit test mocks only one D rate (`payments.service.spec.ts:191-200`).

**5. Manual transfer sales disappear after 15 min.**
- TRANSFER and MERCADOPAGO manual sales are created PENDING with no `mpPaymentId` (`OS:169-172`). The cleanup has no filter on payment provider or channel (`PS:1160-1168`).
- They are cancelled and soft-deleted, even though the modal tells the owner to wait for the deposit (`BO/create-order-modal.tsx:332-337`).

**6. The owner's order status buttons are broken.**
- "Preparar", "Marcar enviado" and "Marcar entregado" (`BO/orders-table.tsx:436-451`) send PROCESSING, SHIPPED and DELIVERED. The update DTO only allows PENDING, PAID, REJECTED, CANCELLED and REFUNDED (`orders/dto/update-order.dto.ts:7-13`), so these always return 400.
- The other changes are probably broken too. `PartialType` copies the defaults `channel` and `paymentMethod` (`orders/dto/create-order.dto.ts:66,70`) into every PATCH body. `OS:253,298,307` then passes `paymentMethod`, which is not an Order column, to Prisma. "Marcar pagado", PAID→"Cancelar" and the bulk actions likely return 500 (UNVERIFIED at runtime; no test covers PATCH `/orders`).
- Only PENDING→CANCELLED works (`OS:280-295`).

**7. Products cannot be edited after their first order.**
- The edit form always sends `variants` (`BO/product-form-modal.tsx:168-179`). The service deletes and recreates them and returns 409 if any OrderItem exists (`CAT:305-323`).
- Abandoned checkouts also create OrderItems. After that, the owner cannot change price, name or description, or restock simple products (variant `stock` is only editable here).
- The form also drops `sku`, `weight` and `costPrice` (`BO/product-form-modal.tsx:143-162`).

### P1

- **Reconciliation leaks stock.** When Mercado Pago says rejected, reconciliation sets CANCELLED without restoring stock (`SYNC:327-335,187-202`). The cleanup then skips the order because it is not PENDING.
- **No status rules; stock never follows manual changes.**
  - Override allows any status change (`SYNC:187-202`).
  - PENDING→CANCELLED by override leaks stock. CANCELLED→PAID oversells. PAID→CANCELLED neither restores stock nor refunds.
  - `remove()` soft-deletes without restoring stock (`OS:313-318`).
  - Flat PATCH changes write no audit row (`OS:297-310`).
- **Refunds and chargebacks are ignored.** On a PAID order the webhook returns early (`PS:1381-1388`), and `charged_back` is not mapped (`SYNC:107-111`). The order stays PAID and may be shipped.
- **A retry after success charges twice.** The storefront aborts after 30 s (`EC/checkout/payment-brick.tsx:408-409`). The Mercado Pago and MiCorreo calls have no timeout (`PS:890`, `SH:201`). If the buyer retries and the order is already PAID, the code creates a new order with a new idempotency key (`PS:618-646`).
- **Shipping cost is trusted from the client in several paths:**
  - payment-step order creation (`PS:163`)
  - requests without `existingOrderId` (`PS:731-752`)
  - `shippingProvider` other than `correo_argentino` (`PS:657`)
  - MiCorreo failure, where the client's cost is used (`PS:670-676`)
- **Stale delivery address.** If the buyer goes back to delivery after the order was created, the order keeps the old address, zip, type and branch. Only the total is updated (`PS:647-730`; `EC/checkout-form.tsx:164,506-511`). The package goes to the old address.
- **Coupons.**
  - Uses are counted when the order is created (`coupons.service.ts:109-121`) and never released on cancel (`PS:1564-1574`).
  - When a coupon reaches order creation (e.g. a reload on the payment step), the payment re-validates it (`PS:575-586`). If that was the last use, validation fails (`coupons.service.ts:79`), the coupon is ignored and the amount check returns 400.
- **Webhook errors are swallowed after the dedup row is written** (`PS:1330-1345,1357-1360,1429-1434`). Retries are then treated as duplicates, so the notification is lost (whether retries reuse `x-request-id` is UNVERIFIED).
- **Package weight is wrong.** There is no weight field in the backoffice. The default is 600 g per unit in a fixed 20×15×10 box (`SH:41-48,310-315,479-483`). Under-quoting and counter surcharges are UNVERIFIED.
- **Label flow gaps.**
  - Import does not check order status or delivery type (`SH:366-414`) and is not locked against double clicks.
  - Manual shipping sales cannot be imported: no province or street number fields (`SH:410-435`).
  - Tracking can only be entered after an API import (`SH:831-835`), cannot be edited in the UI, does not set SHIPPED, and does not email the buyer.
- **Unpublished products can still be bought** from an old cart: there is no `isActive` check (`PS:1731-1749`).

### P2

- Emails: the "sent" flag is set before sending, and a failure is never retried (`notifications.service.ts:30-41,96`).
- Dashboard revenue counts every status, including PENDING, REFUNDED and visible CANCELLED (`dashboard.service.ts:54-70`).
- GET `/orders` returns all orders with no paging (`OS:213-229`).
- Cleanup and reconciliation run in-process on every replica (`PS:71-85`, `SYNC:30-44`). The row locks keep this safe, but Mercado Pago gets duplicate calls. Reconciliation takes 100 orders with no ordering (`SYNC:268-281`).
- Sales do not refresh storefront stock; the catalog cache is 1 h (`apps/ecommerce/lib/api.ts:74-76`).
- Possible deadlock: rows are locked in cart order (`PS:1730-1790`).
- The unused public `/payments/process` trusts the client amount when `orderItems` is empty (`PS:309-344`).
- Renaming a product regenerates its slug, which breaks links (`CAT:293-300`).

## (b) Verified working

- Item prices come from the database (`PS:1624-1652`), and a client amount mismatch is rejected (`PS:591-602`).
- Webhook security (`PS:1259-1345`):
  - requires the secret
  - 5-minute timestamp window
  - constant-time HMAC comparison
  - format check on the data id
  - dedup on (request id, type), treating only P2002 as a duplicate
- Idempotency keys are sent to Mercado Pago for `/v1/payments` and for the preference.
- Stock is reserved in a transaction with `FOR UPDATE` (`PS:1723-1791`), so two buyers cannot both get the last unit.
- Cancelling a PENDING order restores stock exactly once, with a lock and a status re-check, and writes its audit row in the same transaction (`PS:1539-1591`).
- Recipe math is correct, including variants that share an inventory item.
- The PAID email is claimed atomically, so it is sent once.
- Deleting a product with orders is blocked (`CAT:383-394`).
- Bulk inventory adjustment is atomic and cannot go below zero (`inventory.service.ts:62-81`).
- Catalog and inventory changes refresh the storefront.

## (c) Needs a running system

- What the wallet actually charges against the preference, and whether it rejects an amount mismatch.
- Whether `x-signature` is sent for preference `notification_url` notifications, and whether card and ticket payments get webhooks with only the dashboard URL.
- Whether retries reuse `x-request-id`.
- The PATCH `/orders` Prisma error.
- MiCorreo: duplicate `extOrderId`, whether `/shipping/tracking` exists, weight surcharges.
- Pool of 5 connections under a promo burst.

## Test coverage

- **Covered:** the specs listed below cover:
  - amount mismatch
  - HMAC, expired timestamp, duplicate and terminal-order webhooks
  - cleanup and its race with the webhook
  - stock restore
  - reconciliation basics
  - the email claim
  - MiCorreo rates
  - a pickup checkout
  - product and category CRUD with no orders

  Spec files:
  - `apps/api/src/payments/payments.service.spec.ts`
  - `apps/api/src/payments/payments-sync.service.spec.ts`
  - `apps/api/test/payments-brick-matrix.e2e-spec.ts`
  - `apps/api/test/payments-cleanup.e2e-spec.ts`
  - `apps/ecommerce/e2e/webhook-security.spec.ts`
  - `apps/ecommerce/e2e/checkout-happy.spec.ts`
  - `apps/api/src/notifications/notifications.service.spec.ts`
  - `apps/api/src/shipping/shipping.service.spec.ts` (rates only)
  - `apps/backoffice/e2e/products.spec.ts`
  - `apps/backoffice/e2e/categories.spec.ts`
- **No tests:** orders and manual sales, coupons, catalog update with orders, wallet and preference flow, refund and chargeback, MiCorreo import and tracking, home delivery (D) re-quote.

## Key Learnings
1. Mercado Pago wallet payments in YerbaXanaesMain never call the backend; they rely only on the preference's `external_reference` and the webhook, while the cleanup cancels orders without `mpPaymentId` after 15 minutes.
2. The `brickInit` preference items carry only product unit prices, with no shipping and no coupon discount, and the webhook never checks `transaction_amount` against `order.total`.
3. `UpdateOrderDto` uses `PartialType(CreateOrderDto)`, which copies the `channel` and `paymentMethod` defaults into every PATCH body, and its status allow-list excludes PROCESSING, SHIPPED and DELIVERED.
4. Catalog product updates always delete and recreate variants and return 409 when any OrderItem exists, and the backoffice form always sends variants.
5. Order status changes made through override, flat PATCH, reconciliation or soft delete never adjust stock; only `cancelPendingOrderWithStockRestore` restores it, and only for PENDING orders.
