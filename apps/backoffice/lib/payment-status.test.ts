import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isPaymentAtRisk } from "./payment-status";

describe("isPaymentAtRisk", () => {
  it("flags a dispute or reversal on an order still to ship or already shipped", () => {
    for (const status of ["PAID", "PROCESSING", "SHIPPED", "DELIVERED"] as const) {
      assert.equal(isPaymentAtRisk({ status, paymentStatus: "CHARGED_BACK" }), true);
    }
    assert.equal(isPaymentAtRisk({ status: "PAID", paymentStatus: "IN_DISPUTE" }), true);
    assert.equal(isPaymentAtRisk({ status: "SHIPPED", paymentStatus: "REFUNDED" }), true);
  });

  it("stays quiet once the order itself is closed", () => {
    assert.equal(isPaymentAtRisk({ status: "REFUNDED", paymentStatus: "REFUNDED" }), false);
    assert.equal(isPaymentAtRisk({ status: "CANCELLED", paymentStatus: "CHARGED_BACK" }), false);
  });

  it("stays quiet for a healthy payment or an API without the field", () => {
    assert.equal(isPaymentAtRisk({ status: "PAID", paymentStatus: "PAID" }), false);
    assert.equal(isPaymentAtRisk({ status: "PAID" }), false);
  });
});
