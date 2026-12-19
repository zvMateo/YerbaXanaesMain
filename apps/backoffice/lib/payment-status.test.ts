import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isPaymentAtRisk, needsMpRefund } from "./payment-status";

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

describe("needsMpRefund", () => {
  it("flags a cancelled or refunded order whose Mercado Pago charge is still held", () => {
    for (const status of ["CANCELLED", "REFUNDED"] as const) {
      assert.equal(
        needsMpRefund({ status, paymentStatus: "PAID", paymentProvider: "MERCADOPAGO" }),
        true,
      );
    }
  });

  it("clears once Mercado Pago reports the refund", () => {
    assert.equal(
      needsMpRefund({ status: "CANCELLED", paymentStatus: "REFUNDED", paymentProvider: "MERCADOPAGO" }),
      false,
    );
  });

  it("ignores live orders, unpaid ones and cash or transfer sales", () => {
    assert.equal(
      needsMpRefund({ status: "PAID", paymentStatus: "PAID", paymentProvider: "MERCADOPAGO" }),
      false,
    );
    assert.equal(
      needsMpRefund({ status: "CANCELLED", paymentStatus: "UNPAID", paymentProvider: "MERCADOPAGO" }),
      false,
    );
    // No webhook would ever clear it: the money goes back outside the panel.
    assert.equal(
      needsMpRefund({ status: "CANCELLED", paymentStatus: "PAID", paymentProvider: "CASH" }),
      false,
    );
  });
});
