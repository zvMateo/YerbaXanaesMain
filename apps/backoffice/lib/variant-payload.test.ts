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

  it("omits an empty weight on a new variant (the API quotes its default)", () => {
    assert.equal("weight" in buildVariantPayload(base, "packaged"), false);
    assert.equal("weight" in buildVariantPayload({ ...base, weight: 0 }, "packaged"), false);
  });

  it("clears the stored weight when the owner empties the field", () => {
    const existing = { ...base, id: "var-1", originalStock: 10, weight: 0 };
    assert.equal(buildVariantPayload(existing, "packaged").weight, null);
  });

  it("never stores a recipe-based weight: the API derives it when quoting", () => {
    // Stored once, it would go stale when the recipe changes.
    const bulk = { ...base, inventoryItemId: "inv-1", quantityRequired: 500 };
    assert.equal("weight" in buildVariantPayload(bulk, "bulk"), false);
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
