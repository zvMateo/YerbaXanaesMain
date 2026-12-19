import { formatARS } from "./format-ars";
import type { CheckoutQuote } from "@/hooks/use-checkout-quote";

export interface ShippingSummaryInput {
  deliveryType: "shipping" | "pickup";
  /** Cart subtotal, only used while the server quote has not arrived. */
  cartSubtotal: number;
  /** Store threshold; undefined while the settings are loading. */
  freeShippingThreshold?: number;
  quote?: CheckoutQuote;
  /** Step number (as the step indicator shows it) where Correo quotes. */
  quoteStep: number;
  /** The buyer is already on that step: point at the postal code instead. */
  onQuoteStep?: boolean;
}

export interface ShippingSummary {
  /** "Sin cargo", the Correo cost, or "Se calcula en el paso N". */
  label: string;
  /** Total to show, or null without a quote. Never includes a shipping
   *  amount the buyer has not been quoted yet. */
  total: number | null;
}

/**
 * Same rule as the server (checkout-pricing.service.ts): home and branch
 * delivery are free once the products subtotal reaches a positive threshold.
 */
export function qualifiesForFreeShipping(
  productsSubtotal: number,
  threshold: number | undefined,
): boolean {
  return (threshold ?? 0) > 0 && productsSubtotal >= (threshold ?? 0);
}

/**
 * Shipping line and total of the checkout summary before the payment step.
 *
 * Once the server has quoted, its answer wins: free when it applied free
 * shipping, the real cost when Correo quoted. Without a Correo quote the
 * server prices shipping at the flat rate as a placeholder; that is not a
 * price, so it is neither shown nor added to the total. Before the quote
 * arrives, the same rule as the server (checkout-pricing.service.ts) decides:
 * pickup is free, and so is delivery from a positive store threshold.
 */
export function shippingSummary({
  deliveryType,
  cartSubtotal,
  freeShippingThreshold = 0,
  quote,
  quoteStep,
  onQuoteStep = false,
}: ShippingSummaryInput): ShippingSummary {
  const free = { label: "Sin cargo", total: quote?.total ?? null };
  const pending = {
    label: onQuoteStep
      ? "Se calcula con tu código postal"
      : `Se calcula en el paso ${quoteStep}`,
    total: quote
      ? Math.max(0, quote.itemsSubtotal - quote.couponDiscount)
      : null,
  };

  if (deliveryType === "pickup") return free;
  if (!quote) {
    return qualifiesForFreeShipping(cartSubtotal, freeShippingThreshold)
      ? free
      : pending;
  }
  if (quote.freeShippingApplied) return free;
  if (quote.shippingProvider === "correo_argentino") {
    return quote.shippingCost > 0
      ? { label: formatARS(quote.shippingCost), total: quote.total }
      : free;
  }
  return pending;
}
