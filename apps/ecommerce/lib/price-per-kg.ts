import { parseWeightGrams } from "./variant-order";

type PricedVariant = { name: string; price: number };

/**
 * Price per kilo from the net size in the variant name ("500g", "1kg").
 * The `weight` field is not used: it is the shipping weight, packaging
 * included. Variants without a size in the name (mates, bombillas) get null.
 */
export function pricePerKg(variant: PricedVariant): number | null {
  const grams = parseWeightGrams(variant.name);
  if (!grams) return null;
  return Math.round(Number(variant.price) / (grams / 1000));
}

/**
 * How much less per kilo the chosen variant costs than the smallest pack of
 * the same product. Null when it is the smallest pack, when sizes are
 * unknown, or when the bigger pack is not actually cheaper per kilo: the
 * saving is shown only when the numbers back it.
 */
export function perKgSaving(
  variants: (PricedVariant & { id: string })[],
  chosenId: string,
): number | null {
  const sized = variants
    .map((v) => ({ v, grams: parseWeightGrams(v.name), perKg: pricePerKg(v) }))
    .filter((x): x is { v: typeof x.v; grams: number; perKg: number } =>
      Boolean(x.grams && x.perKg),
    );
  const chosen = sized.find((x) => x.v.id === chosenId);
  if (!chosen || sized.length < 2) return null;
  const smallest = sized.reduce((a, b) => (b.grams < a.grams ? b : a));
  if (smallest.v.id === chosen.v.id) return null;
  const saving = smallest.perKg - chosen.perKg;
  return saving > 0 ? saving : null;
}
