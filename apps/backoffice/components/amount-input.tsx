"use client";

import type { InputHTMLAttributes } from "react";
import { formatWholeAmount, parseWholeAmount } from "@/lib/amount";

type AmountInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "value" | "onChange" | "inputMode" | "min" | "max" | "step"
> & {
  value: number | null | undefined;
  onValueChange: (value: number | undefined) => void;
};

/**
 * Whole-number field for pesos, units and grams. Opens the numeric keypad on
 * phones, reads "12.000" as twelve thousand and shows the separators while
 * typing, so a price off by a thousand is visible before saving.
 */
export function AmountInput({ value, onValueChange, ...rest }: AmountInputProps) {
  return (
    <input
      {...rest}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={formatWholeAmount(value)}
      onChange={(e) => onValueChange(parseWholeAmount(e.target.value))}
    />
  );
}
