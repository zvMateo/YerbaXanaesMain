// Run with: bun test lib/payment-errors.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { mapMpErrorToSpanish, rejectionMessage } from "./payment-errors";

// Bodies returned by POST /payments/brick in the Mercado Pago sandbox (QA).
const generic = "Pago rechazado. Revisá los datos de tu tarjeta.";

test("insufficient funds shows the real reason, not the generic message", () => {
  assert.equal(
    rejectionMessage({ message: generic, detail: "cc_rejected_insufficient_amount" }),
    "Fondos insuficientes en la tarjeta",
  );
});

test("a bank rejection points the buyer to their bank", () => {
  assert.equal(
    rejectionMessage({ message: generic, detail: "cc_rejected_other_reason" }),
    "El banco rechazó el pago. Comunicate con tu banco",
  );
});

test("an unknown detail code never reaches the buyer: the API message is used", () => {
  assert.equal(
    rejectionMessage({ message: generic, detail: "cc_rejected_something_new" }),
    generic,
  );
});

test("without detail or message there is still a readable fallback", () => {
  assert.equal(rejectionMessage({}), "Error al procesar el pago");
});

test("a message already in Spanish passes through the mapper unchanged", () => {
  assert.equal(mapMpErrorToSpanish("Fondos insuficientes en la tarjeta"), "Fondos insuficientes en la tarjeta");
});
