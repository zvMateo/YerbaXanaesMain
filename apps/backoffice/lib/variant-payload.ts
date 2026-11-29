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
 * Shipping weight to send. Empty means the API quotes 600 g per unit; a bulk
 * unit falls back to its recipe grams, which is far closer than that default.
 */
function shippingWeight(
  v: VariantFormValues,
  productType: "packaged" | "bulk",
): number | undefined {
  if (v.weight && v.weight > 0) return v.weight;
  if (productType === "bulk" && v.quantityRequired > 0) return v.quantityRequired;
  return undefined;
}

export function buildVariantPayload(
  v: VariantFormValues,
  productType: "packaged" | "bulk",
): VariantDto {
  const weight = shippingWeight(v, productType);
  const common = {
    ...(v.id ? { id: v.id } : {}),
    name: v.name,
    price: v.price,
    ...(weight ? { weight } : {}),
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
