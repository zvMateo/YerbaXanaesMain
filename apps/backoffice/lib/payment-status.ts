/** Payment axis of an order, written by the API (Order.paymentStatus). */
export type PaymentStatus =
  | "UNPAID"
  | "PAID"
  | "IN_DISPUTE"
  | "REFUNDED"
  | "CHARGED_BACK";

const AT_RISK: readonly string[] = ["IN_DISPUTE", "REFUNDED", "CHARGED_BACK"];
// Orders whose goods are still to ship or already left. Once the order itself
// is cancelled or refunded, a reversed payment needs no action.
const LIVE: readonly string[] = ["PAID", "PROCESSING", "SHIPPED", "DELIVERED"];

/** A Mercado Pago dispute, refund or chargeback on an order that still counts. */
export function isPaymentAtRisk(order: {
  status: string;
  paymentStatus?: PaymentStatus;
}): boolean {
  return (
    !!order.paymentStatus &&
    AT_RISK.includes(order.paymentStatus) &&
    LIVE.includes(order.status)
  );
}

/** Owner-facing wording for each at-risk payment status. */
export const PAYMENT_RISK_COPY: Partial<
  Record<PaymentStatus, { badge: string; title: string }>
> = {
  IN_DISPUTE: { badge: "Reclamo en MP", title: "Reclamo abierto en Mercado Pago" },
  REFUNDED: { badge: "Reembolsado en MP", title: "Pago reembolsado en Mercado Pago" },
  CHARGED_BACK: { badge: "Contracargo en MP", title: "Contracargo en Mercado Pago" },
};

/**
 * The owner cancelled or refunded the order in the panel, but Mercado Pago
 * still holds the charge: the money has to be refunded from Mercado Pago,
 * which the panel does not do. Clears by itself when Mercado Pago reports the
 * refund (paymentStatus REFUNDED). Cash and transfer are refunded outside the
 * panel and nothing would ever clear them, so they are left out.
 */
export function needsMpRefund(order: {
  status: string;
  paymentStatus?: PaymentStatus;
  paymentProvider?: string;
}): boolean {
  return (
    order.paymentProvider === "MERCADOPAGO" &&
    order.paymentStatus === "PAID" &&
    (order.status === "CANCELLED" || order.status === "REFUNDED")
  );
}
