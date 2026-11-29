/**
 * Formats an amount in Argentine pesos: "$4.600", "$4.600,50".
 *
 * The API serializes Prisma Decimal prices as strings ("4600"), and
 * `String.prototype.toLocaleString` ignores the locale, which rendered "$4600"
 * next to totals shown as "$4.600". Always convert through this helper.
 */
export function formatARS(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const amount = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(amount)) return "—";
  const fractionDigits = Number.isInteger(amount) ? 0 : 2;
  return `$${amount.toLocaleString("es-AR", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  })}`;
}
