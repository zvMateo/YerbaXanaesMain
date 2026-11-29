// Run with: bun test schemas/checkout-schema.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkoutSchemaValidated } from "./checkout-schema";

const validShipping = {
  customerName: "María González",
  customerEmail: "maria@email.com",
  customerPhone: "351 456-7890",
  deliveryType: "shipping",
  streetName: "Av. Corrientes",
  streetNumber: "1234",
  floor: "",
  apartment: "",
  city: "Villa del Rosario",
  zipCode: "5963",
  paymentMethod: "mercadopago",
  shippingCost: 4600,
  shippingProvider: "correo_argentino",
  shippingProvinceCode: "X",
  shippingDeliveryType: "D",
  shippingProductName: "Correo Argentino Clasico",
};

const validPickup = {
  customerName: "María González",
  customerEmail: "maria@email.com",
  customerPhone: "+54 9 351 456-7890",
  deliveryType: "pickup",
  paymentMethod: "cash",
  shippingCost: 0,
  shippingProvider: "pickup",
  shippingProvinceCode: "",
  shippingDeliveryType: "",
};

// The form shows the first issue of each field (the zod resolver's rule).
function messageFor(values: object, field: string): string | undefined {
  const result = checkoutSchemaValidated.safeParse(values);
  if (result.success) return undefined;
  return result.error.issues.find((issue) => issue.path.join(".") === field)
    ?.message;
}

test("payloads that were valid before still parse", () => {
  assert.equal(checkoutSchemaValidated.safeParse(validShipping).success, true);
  assert.equal(checkoutSchemaValidated.safeParse(validPickup).success, true);
  // Two characters were enough before, spaces included; still are.
  assert.equal(
    checkoutSchemaValidated.safeParse({ ...validShipping, customerName: "  " })
      .success,
    true,
  );
});

test("an empty required field says what to enter", () => {
  const empty = {
    ...validShipping,
    customerName: "",
    customerEmail: "",
    streetName: "",
    streetNumber: "",
    city: "",
    zipCode: "",
    shippingProvinceCode: "",
  };
  assert.equal(messageFor(empty, "customerName"), "Ingresá tu nombre");
  assert.equal(messageFor(empty, "customerEmail"), "Ingresá tu email");
  assert.equal(messageFor(empty, "streetName"), "Ingresá la calle");
  assert.equal(messageFor(empty, "streetNumber"), "Ingresá la altura");
  assert.equal(messageFor(empty, "city"), "Ingresá la ciudad");
  assert.equal(messageFor(empty, "zipCode"), "Ingresá el código postal");
  assert.equal(messageFor(empty, "shippingProvinceCode"), "Elegí la provincia");
});

test("a field that was never rendered gets the same message as an empty one", () => {
  const { customerName: _n, customerEmail: _e, ...rest } = validShipping;
  void _n;
  void _e;
  assert.equal(messageFor(rest, "customerName"), "Ingresá tu nombre");
  assert.equal(messageFor(rest, "customerEmail"), "Ingresá tu email");
});

test("non-empty invalid values keep their length and format messages", () => {
  const short = {
    ...validShipping,
    customerName: "M",
    customerEmail: "maria@",
    streetName: "A",
    city: "X",
    zipCode: "59",
  };
  assert.equal(
    messageFor(short, "customerName"),
    "El nombre debe tener al menos 2 caracteres",
  );
  assert.equal(messageFor(short, "customerEmail"), "Ingresá un email válido");
  assert.equal(
    messageFor(short, "streetName"),
    "La calle debe tener al menos 2 caracteres",
  );
  assert.equal(
    messageFor(short, "city"),
    "La ciudad debe tener al menos 2 caracteres",
  );
  assert.equal(
    messageFor(short, "zipCode"),
    "El código postal debe tener entre 4 y 8 dígitos",
  );
  assert.equal(
    messageFor({ ...validShipping, customerPhone: "123" }, "customerPhone"),
    "Ingresá tu número de teléfono",
  );
});

test("pickup still does not ask for an address", () => {
  assert.equal(
    checkoutSchemaValidated.safeParse({
      ...validPickup,
      streetName: undefined,
      city: undefined,
      zipCode: undefined,
    }).success,
    true,
  );
});
