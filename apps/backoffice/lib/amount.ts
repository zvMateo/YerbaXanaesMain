// Amounts typed the Argentine way: a dot groups thousands ("12.000") and a
// comma marks decimals ("2,5"). `Number("12.000")` is 12, which silently
// stored prices a thousand times lower.

/**
 * Whole amount (pesos, units, grams). Anything after a comma is cents and is
 * dropped; every other non-digit is ignored. Undefined when no digit was typed.
 */
export function parseWholeAmount(raw: string): number | undefined {
  const digits = raw.split(",")[0].replace(/\D/g, "");
  return digits ? Number(digits) : undefined;
}

/**
 * Amount that may carry decimals (kilos, costs). NaN when it is empty or not a
 * number, so callers keep their own validation.
 */
export function parseDecimalAmount(raw: string): number {
  const text = raw.replace(/[\s$]/g, "");
  if (!text) return NaN;
  if (text.includes(",")) {
    return Number(text.replace(/\./g, "").replace(",", "."));
  }
  if (/^\d{1,3}(\.\d{3})+$/.test(text)) {
    return Number(text.replace(/\./g, ""));
  }
  return Number(text);
}

/** Thousands-separated display for a whole amount ("12.000"); empty when unset. */
export function formatWholeAmount(value: number | null | undefined): string {
  return value == null || Number.isNaN(value)
    ? ""
    : value.toLocaleString("es-AR", { maximumFractionDigits: 0 });
}
