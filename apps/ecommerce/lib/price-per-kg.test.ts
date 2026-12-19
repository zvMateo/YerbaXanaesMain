// Run with: bun test lib/price-per-kg.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { pricePerKg, perKgSaving } from "./price-per-kg";

test("price per kilo comes from the size in the variant name", () => {
  assert.equal(pricePerKg({ name: "500g", price: 4200 }), 8400);
  assert.equal(pricePerKg({ name: "1kg", price: 7800 }), 7800);
  assert.equal(pricePerKg({ name: "1,5 kg", price: 9000 }), 6000);
});

test("price per kilo accepts prices serialized as strings", () => {
  assert.equal(pricePerKg({ name: "2kg", price: "15000" as unknown as number }), 7500);
});

test("variants without a weight in the name have no price per kilo", () => {
  assert.equal(pricePerKg({ name: "Acero", price: 6500 }), null);
  assert.equal(pricePerKg({ name: "Único", price: 12500 }), null);
});

test("saving per kilo is measured against the smallest pack", () => {
  const variants = [
    { id: "a", name: "1kg", price: 7800 },
    { id: "b", name: "500g", price: 4200 },
  ];
  assert.equal(perKgSaving(variants, "a"), 600);
  assert.equal(perKgSaving(variants, "b"), null);
});

test("no saving is claimed when the bigger pack is not cheaper per kilo", () => {
  const variants = [
    { id: "a", name: "500g", price: 4000 },
    { id: "b", name: "1kg", price: 8200 },
  ];
  assert.equal(perKgSaving(variants, "b"), null);
});
