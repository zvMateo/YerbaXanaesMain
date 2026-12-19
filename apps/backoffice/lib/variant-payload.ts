import type { VariantDto } from "@/hooks/use-products";

/** One variant row of the product form. */
export interface VariantFormValues {
  /** Set for variants that already exist, so the API edits them in place. */
  id?: string;
  /** Stock when the form was opened; stock is only sent if it changed. */
  originalStock?: number;
  name: string;
  price: number;
  stock: number; // packaged products
  inventoryItemId: string; // bulk products
  quantityRequired: number; // grams of the bulk item one unit consumes
  /** Grams per unit with packaging, used to quote shipping. 0 = empty. */
  weight?: number;
}

/**
 * Shipping weight to send. An empty field stores no weight: the API then uses
 * the recipe grams of a bulk unit, or 600 g. That fallback is derived when
 * quoting, never stored, so it follows recipe changes. Emptying the field of
 * an existing variant sends null to clear what was stored.
 */
function shippingWeight(v: VariantFormValues): number | null | undefined {
  if (v.weight && v.weight > 0) return v.weight;
  return v.id ? null : undefined;
}

export function buildVariantPayload(
  v: VariantFormValues,
  productType: "packaged" | "bulk",
): VariantDto {
  const weight = shippingWeight(v);
  const common = {
    ...(v.id ? { id: v.id } : {}),
    name: v.name,
    price: v.price,
    ...(weight !== undefined ? { weight } : {}),
  };

  if (productType === "bulk" && v.inventoryItemId && v.quantityRequired > 0) {
    return {
      ...common,
      ingredients: [
        {
          inventoryItemId: v.inventoryItemId,
          quantityRequired: v.quantityRequired,
        },
      ],
    };
  }

  // Sending an unchanged stock would overwrite units sold while the form was
  // open, so existing variants only send it when it changed.
  const stockChanged = !v.id || v.stock !== v.originalStock;
  return {
    ...common,
    ingredients: [],
    ...(stockChanged ? { stock: v.stock } : {}),
  };
}
