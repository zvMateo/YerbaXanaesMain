// Run with: bun test schemas/withdrawal-schema.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { withdrawalSchema } from "./withdrawal-schema";

const valid = {
  fullName: "María González",
  email: "maria@email.com",
  phone: "351 456-7890",
  orderNumber: "#A1B2C3D4",
  reason: "Me llegó un tamaño que no pedí",
};

// The form shows the first issue of each field (the zod resolver's rule).
function messageFor(values: object, field: string): string | undefined {
  const result = withdrawalSchema.safeParse(values);
  if (result.success) return undefined;
  return result.error.issues.find((issue) => issue.path.join(".") === field)
    ?.message;
}

test("a complete request parses and keeps what the buyer typed", () => {
  const result = withdrawalSchema.safeParse(valid);
  assert.equal(result.success, true);
  assert.deepEqual(result.data, valid);
});

test("phone and reason are optional; empty ones are left out of the payload", () => {
  const result = withdrawalSchema.safeParse({
    ...valid,
    phone: "",
    reason: "   ",
  });
  assert.equal(result.success, true);
  assert.equal(result.data?.phone, undefined);
  assert.equal(result.data?.reason, undefined);
  // JSON.stringify drops undefined: the API never receives empty strings.
  assert.deepEqual(Object.keys(JSON.parse(JSON.stringify(result.data))), [
    "fullName",
    "email",
    "orderNumber",
  ]);
});

test("values are trimmed before the API sees them", () => {
  const result = withdrawalSchema.safeParse({
    ...valid,
    fullName: "  María González  ",
    email: " maria@email.com ",
    orderNumber: " A1B2 ",
  });
  assert.equal(result.success, true);
  assert.equal(result.data?.fullName, "María González");
  assert.equal(result.data?.email, "maria@email.com");
  assert.equal(result.data?.orderNumber, "A1B2");
});

test("an empty required field says what to enter", () => {
  const empty = { fullName: "", email: "", orderNumber: "" };
  assert.equal(messageFor(empty, "fullName"), "Ingresá tu nombre y apellido");
  assert.equal(messageFor(empty, "email"), "Ingresá tu email");
  assert.equal(messageFor(empty, "orderNumber"), "Ingresá el número de pedido");
  // Spaces only count as empty.
  assert.equal(
    messageFor({ ...valid, fullName: "   " }, "fullName"),
    "Ingresá tu nombre y apellido",
  );
});

test("an invalid email names the problem", () => {
  assert.match(
    messageFor({ ...valid, email: "maria@" }, "email") ?? "",
    /^Ingresá un email válido/,
  );
  assert.match(
    messageFor({ ...valid, email: "maria.email.com" }, "email") ?? "",
    /^Ingresá un email válido/,
  );
});

test("limits match the API contract", () => {
  const ok = (patch: object) => withdrawalSchema.safeParse({ ...valid, ...patch }).success;

  // fullName 2-120
  assert.equal(ok({ fullName: "A" }), false);
  assert.equal(ok({ fullName: "Al" }), true);
  assert.equal(ok({ fullName: "a".repeat(120) }), true);
  assert.equal(ok({ fullName: "a".repeat(121) }), false);

  // phone up to 40
  assert.equal(ok({ phone: "1".repeat(40) }), true);
  assert.equal(ok({ phone: "1".repeat(41) }), false);

  // orderNumber 1-40
  assert.equal(ok({ orderNumber: "7" }), true);
  assert.equal(ok({ orderNumber: "A".repeat(40) }), true);
  assert.equal(ok({ orderNumber: "A".repeat(41) }), false);

  // reason up to 1000
  assert.equal(ok({ reason: "x".repeat(1000) }), true);
  assert.equal(ok({ reason: "x".repeat(1001) }), false);
});

test("over-limit values explain the limit", () => {
  assert.equal(
    messageFor({ ...valid, fullName: "A" }, "fullName"),
    "El nombre debe tener al menos 2 caracteres",
  );
  assert.match(
    messageFor({ ...valid, fullName: "a".repeat(121) }, "fullName") ?? "",
    /120 caracteres/,
  );
  assert.match(
    messageFor({ ...valid, phone: "1".repeat(41) }, "phone") ?? "",
    /40 caracteres/,
  );
  assert.match(
    messageFor({ ...valid, orderNumber: "A".repeat(41) }, "orderNumber") ?? "",
    /40 caracteres/,
  );
  assert.match(
    messageFor({ ...valid, reason: "x".repeat(1001) }, "reason") ?? "",
    /1000 caracteres/,
  );
});

test("only contract fields reach the API", () => {
  const result = withdrawalSchema.safeParse({ ...valid, extra: "nope" });
  assert.equal(result.success, true);
  assert.equal("extra" in (result.data ?? {}), false);
});
