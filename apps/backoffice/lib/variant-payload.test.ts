// Run with: bun test lib/
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildVariantPayload, type VariantFormValues } from "./variant-payload";

const base: VariantFormValues = {
  name: "1kg",
  price: 5000,
  stock: 10,
  inventoryItemId: "",
  quantityRequired: 0,
};

describe("buildVariantPayload — shipping weight", () => {
  it("sends the weight the owner typed", () => {
    assert.equal(buildVariantPayload({ ...base, weight: 1050 }, "packaged").weight, 1050);
  });

  it("omits an empty weight so the API keeps its 600 g default", () => {
    assert.equal("weight" in buildVariantPayload(base, "packaged"), false);
    assert.equal("weight" in buildVariantPayload({ ...base, weight: 0 }, "packaged"), false);
  });

  it("falls back to the recipe grams for a bulk unit without a weight", () => {
    const bulk = { ...base, inventoryItemId: "inv-1", quantityRequired: 500 };
    assert.equal(buildVariantPayload(bulk, "bulk").weight, 500);
    assert.equal(buildVariantPayload({ ...bulk, weight: 560 }, "bulk").weight, 560);
  });
});

describe("buildVariantPayload — existing rules", () => {
  it("sends a recipe and no stock for a bulk variant", () => {
    const payload = buildVariantPayload(
      { ...base, inventoryItemId: "inv-1", quantityRequired: 500 },
      "bulk",
    );
    assert.deepEqual(payload.ingredients, [
      { inventoryItemId: "inv-1", quantityRequired: 500 },
    ]);
    assert.equal("stock" in payload, false);
  });

  it("only sends the stock of an existing variant when it changed", () => {
    const existing = { ...base, id: "var-1", originalStock: 10 };
    assert.equal("stock" in buildVariantPayload(existing, "packaged"), false);
    assert.equal(buildVariantPayload({ ...existing, stock: 7 }, "packaged").stock, 7);
    assert.equal(buildVariantPayload(base, "packaged").stock, 10);
  });
});
