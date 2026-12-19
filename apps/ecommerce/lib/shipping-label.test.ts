// Run with: bun test lib/shipping-label.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { CheckoutQuote } from "@/hooks/use-checkout-quote";
import { qualifiesForFreeShipping, shippingSummary } from "./shipping-label";

const base = {
  deliveryType: "shipping" as const,
  cartSubtotal: 4600,
  freeShippingThreshold: 15000,
  quoteStep: 3,
};

function quote(overrides: Partial<CheckoutQuote>): CheckoutQuote {
  return {
    itemsSubtotal: 4600,
    shippingCost: 0,
    shippingProvider: "correo_argentino",
    freeShippingApplied: false,
    couponCode: null,
    couponDiscount: 0,
    couponError: null,
    total: 4600,
    ...overrides,
  };
}

test("pickup never charges shipping", () => {
  assert.deepEqual(shippingSummary({ ...base, deliveryType: "pickup" }), {
    label: "Sin cargo",
    total: null,
  });
  assert.deepEqual(
    shippingSummary({
      ...base,
      deliveryType: "pickup",
      quote: quote({ shippingProvider: "pickup" }),
    }),
    { label: "Sin cargo", total: 4600 },
  );
});

test("before the quote arrives, shipping over the store threshold is free", () => {
  assert.deepEqual(shippingSummary({ ...base, cartSubtotal: 15000 }), {
    label: "Sin cargo",
    total: null,
  });
});

test("before the quote arrives, shipping under the threshold waits for the quote step", () => {
  assert.deepEqual(shippingSummary(base), {
    label: "Se calcula en el paso 3",
    total: null,
  });
});

test("no threshold, or settings still loading, promises nothing", () => {
  const expected = { label: "Se calcula en el paso 3", total: null };
  assert.deepEqual(
    shippingSummary({ ...base, cartSubtotal: 99999, freeShippingThreshold: 0 }),
    expected,
  );
  assert.deepEqual(
    shippingSummary({
      ...base,
      cartSubtotal: 99999,
      freeShippingThreshold: undefined,
    }),
    expected,
  );
});

test("the server's flat rate placeholder is neither the shipping cost nor part of the total", () => {
  assert.deepEqual(
    shippingSummary({
      ...base,
      quote: quote({
        shippingCost: 1500,
        shippingProvider: "manual_quote_required",
        couponDiscount: 500,
        total: 5600,
      }),
    }),
    { label: "Se calcula en el paso 3", total: 4100 },
  );
});

test("a Correo quote shows its real cost and the server total", () => {
  assert.deepEqual(
    shippingSummary({
      ...base,
      quote: quote({ shippingCost: 5320, total: 9920 }),
    }),
    { label: "$5.320", total: 9920 },
  );
});

test("the server decides free shipping once it has quoted", () => {
  assert.deepEqual(
    shippingSummary({
      ...base,
      freeShippingThreshold: undefined,
      quote: quote({ itemsSubtotal: 16000, freeShippingApplied: true, total: 16000 }),
    }),
    { label: "Sin cargo", total: 16000 },
  );
  // A stale client threshold never overrides a server quote without it.
  assert.deepEqual(
    shippingSummary({
      ...base,
      cartSubtotal: 16000,
      quote: quote({
        itemsSubtotal: 16000,
        shippingCost: 1500,
        shippingProvider: "manual_quote_required",
        total: 17500,
      }),
    }),
    { label: "Se calcula en el paso 3", total: 16000 },
  );
});

test("free shipping needs a positive threshold reached by the products subtotal", () => {
  assert.equal(qualifiesForFreeShipping(15000, 15000), true);
  assert.equal(qualifiesForFreeShipping(14999, 15000), false);
  assert.equal(qualifiesForFreeShipping(20000, 0), false);
  assert.equal(qualifiesForFreeShipping(20000, undefined), false);
});

test("on the quote step itself the pending label points at the postal code", () => {
  assert.equal(
    shippingSummary({ ...base, onQuoteStep: true }).label,
    "Se calcula con tu código postal",
  );
  assert.equal(shippingSummary(base).label, "Se calcula en el paso 3");
});
