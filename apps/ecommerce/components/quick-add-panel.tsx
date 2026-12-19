"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { Minus, Plus, Trash2, X } from "lucide-react";
import type { Product, ProductVariant } from "@repo/types";
import { useCartStore } from "@/stores/cart-store";
import { formatARS } from "@/lib/format-ars";
import { pricePerKg } from "@/lib/price-per-kg";

export const MAX_PER_ADD = 10;

/**
 * Pick one or more sizes of a product, each with its own quantity, and add
 * them all from the card without opening the product page. It covers the
 * card it opens on; Escape or the close button dismiss it.
 *
 * Quantities are capped by what is left in stock after what the cart
 * already holds, so `addItem` never has to refuse.
 */
export function QuickAddPanel({
  id,
  product,
  variants,
  initial,
  onClose,
}: {
  id: string;
  product: Product;
  variants: ProductVariant[];
  /** Size and quantity already chosen on the card's stepper. */
  initial?: { variantId: string; quantity: number };
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<Record<string, number>>(() =>
    initial ? { [initial.variantId]: initial.quantity } : {},
  );
  const firstChipRef = useRef<HTMLButtonElement>(null);
  const { items, addItem, removeItem, updateQuantity } = useCartStore();

  useEffect(() => {
    firstChipRef.current?.focus();
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function maxFor(variant: ProductVariant): number {
    const inCart = items.find((i) => i.variantId === variant.id)?.quantity ?? 0;
    return Math.max(0, Math.min(MAX_PER_ADD, variant.stock - inCart));
  }

  const rows = variants.filter((v) => picked[v.id]);
  const units = rows.reduce((n, v) => n + picked[v.id], 0);
  const subtotal = rows.reduce((n, v) => n + Number(v.price) * picked[v.id], 0);

  function toggle(variant: ProductVariant) {
    setPicked((prev) => {
      const next = { ...prev };
      if (next[variant.id]) delete next[variant.id];
      else next[variant.id] = 1;
      return next;
    });
  }

  function setQty(variant: ProductVariant, quantity: number) {
    setPicked((prev) => ({ ...prev, [variant.id]: quantity }));
  }

  function handleAdd() {
    const before = rows.map((v) => {
      const existing = useCartStore
        .getState()
        .items.find((i) => i.variantId === v.id);
      return { variantId: v.id, prevQty: existing?.quantity ?? 0 };
    });
    const added: ProductVariant[] = [];
    try {
      for (const v of rows) {
        addItem(product, v, picked[v.id]);
        added.push(v);
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "No pudimos agregarlo al carrito",
      );
    }
    if (added.length === 0) return;

    toast.success(`${product.name}: agregado al carrito`, {
      description: added.map((v) => `${picked[v.id]} × ${v.name}`).join(" · "),
      action: {
        label: "Deshacer",
        onClick: () => {
          for (const b of before) {
            if (!added.some((v) => v.id === b.variantId)) continue;
            const item = useCartStore
              .getState()
              .items.find((i) => i.variantId === b.variantId);
            if (!item) continue;
            if (b.prevQty <= 0) removeItem(item.id);
            else updateQuantity(item.id, b.prevQty);
          }
        },
      },
    });
    onClose();
  }

  const firstEnabledId = variants.find((v) => maxFor(v) > 0)?.id;

  return (
    <motion.div
      id={id}
      role="group"
      aria-label={`Elegir tamaños de ${product.name}`}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 14 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className="@container absolute inset-x-0 bottom-0 z-20 flex max-h-full flex-col rounded-md border border-ink bg-label text-ink shadow-[0_18px_36px_-18px_rgba(28,42,28,0.6)]"
    >
      <span
        aria-hidden="true"
        className="greca h-3.5 shrink-0 rounded-t-md text-ink"
      />

      <div className="flex items-center justify-between gap-1 pl-3 pr-1 pt-2 sm:pl-4 sm:pr-2">
        <p className="font-hand text-xl">Tamaños</p>
        <div className="flex items-center">
          {units > 0 && (
            <>
              <span className="hidden whitespace-nowrap text-sm tabular-nums text-stone-700 @[16rem]:inline">
                {units} u.
              </span>
              <button
                type="button"
                onClick={() => setPicked({})}
                aria-label="Vaciar la selección"
                className="inline-flex h-11 w-10 items-center justify-center text-stone-700 hover:text-tierra-700"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="inline-flex h-11 w-10 items-center justify-center text-ink hover:text-tierra-700"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 px-3 sm:px-4">
        {variants.map((v) => {
          const max = maxFor(v);
          const disabled = max <= 0;
          const on = Boolean(picked[v.id]);
          return (
            <button
              key={v.id}
              ref={v.id === firstEnabledId ? firstChipRef : undefined}
              type="button"
              onClick={() => toggle(v)}
              disabled={disabled}
              aria-pressed={on}
              className={`inline-flex min-h-11 items-center rounded-md border px-3 font-bold tabular-nums transition-colors ${
                on
                  ? "border-ink bg-ink text-label"
                  : disabled
                    ? "cursor-not-allowed border-stone-300 text-stone-500 line-through"
                    : "border-ink/40 hover:border-ink"
              }`}
            >
              {v.name}
            </button>
          );
        })}
      </div>

      <div className="mt-2 min-h-0 overflow-y-auto px-3 sm:px-4">
        {rows.length === 0 ? (
          <p className="pt-1 text-sm text-stone-700">
            Elegí uno o más tamaños.
          </p>
        ) : (
          <ul className="divide-y divide-ink/15">
            {rows.map((v) => {
              const qty = picked[v.id];
              const max = maxFor(v);
              const perKg = pricePerKg({
                name: v.name,
                price: Number(v.price),
              });
              return (
                <li
                  key={v.id}
                  className="flex flex-col gap-1 py-2 @[17rem]:flex-row @[17rem]:items-center @[17rem]:justify-between"
                >
                  <div className="min-w-0">
                    <p className="font-bold leading-tight">{v.name}</p>
                    <p className="text-xs tabular-nums text-stone-700">
                      {formatARS(Number(v.price))}
                      {perKg !== null && ` · ${formatARS(perKg)} el kilo`}
                    </p>
                  </div>
                  <div className="flex items-center">
                    <button
                      type="button"
                      onClick={() => setQty(v, Math.max(1, qty - 1))}
                      disabled={qty <= 1}
                      aria-label={`Restar uno de ${v.name}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink hover:bg-canchada-100 disabled:opacity-30"
                    >
                      <Minus className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <span
                      className="w-7 text-center font-bold tabular-nums"
                      aria-live="polite"
                    >
                      {qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQty(v, Math.min(max, qty + 1))}
                      disabled={qty >= max}
                      aria-label={`Sumar uno de ${v.name}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink hover:bg-canchada-100 disabled:opacity-30"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggle(v)}
                      aria-label={`Quitar ${v.name}`}
                      className="ml-1 inline-flex h-9 w-9 items-center justify-center rounded-md text-stone-700 hover:text-tierra-700"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="px-3 pb-3 pt-2 sm:px-4 sm:pb-4">
        <button
          type="button"
          onClick={handleAdd}
          disabled={rows.length === 0}
          className="flex min-h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-md bg-ink px-3 font-bold text-label transition-colors hover:bg-monte-800 disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-700"
        >
          {/* Narrow cards (two per row on phones) keep the label short. */}
          <span>
            Agregar<span className="hidden @[16rem]:inline"> al carrito</span>
          </span>
          {subtotal > 0 && (
            <span className="font-serif text-lg font-normal tabular-nums">
              {formatARS(subtotal)}
            </span>
          )}
        </button>
      </div>
    </motion.div>
  );
}
