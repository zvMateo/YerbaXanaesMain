"use client";

import { useState, type InputHTMLAttributes } from "react";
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
 * phones and reads "12.000" as twelve thousand. While focused it keeps the
 * text as typed (the caret does not jump); on blur it shows the separators,
 * so a price off by a thousand is visible before saving.
 */
export function AmountInput({
  value,
  onValueChange,
  onFocus,
  onBlur,
  ...rest
}: AmountInputProps) {
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <input
      {...rest}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={draft ?? formatWholeAmount(value)}
      onFocus={(e) => {
        setDraft(formatWholeAmount(value));
        onFocus?.(e);
      }}
      onChange={(e) => {
        setDraft(e.target.value);
        onValueChange(parseWholeAmount(e.target.value));
      }}
      onBlur={(e) => {
        setDraft(null);
        onBlur?.(e);
      }}
    />
  );
}
