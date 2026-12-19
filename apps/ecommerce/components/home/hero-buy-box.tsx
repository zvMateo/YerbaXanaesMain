"use client";

import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { ArrowRight, Check, Minus, Plus, ShoppingCart } from "lucide-react";
import type { Product } from "@repo/types";
import { useCartStore } from "@/stores/cart-store";
import { parseWeightGrams, sortVariantsBySize } from "@/lib/variant-order";
import { perKgSaving, pricePerKg } from "@/lib/price-per-kg";
import { formatARS } from "@/lib/format-ars";
import { PackImage } from "@/components/home/pack-image";
import { MAX_PER_ADD } from "@/components/quick-add-panel";
import { useMounted } from "@/hooks/use-mounted";

/**
 * The featured yerba's pack label, working as a buy box on the first screen:
 * the repeat buyer picks a size and a quantity and adds without leaving it.
 * The sizes are drawn as bags that grow; choosing one lifts that bag, rolls
 * the price and, when the numbers back it, lights the per-kilo saving against
 * the smallest pack.
 */
export function HeroBuyBox({ product }: { product: Product }) {
  const variants = sortVariantsBySize(product.variants ?? []);
  const initial = variants.find((v) => v.stock > 0) ?? variants[0];
  const [selectedId, setSelectedId] = useState(initial?.id);
  const [qty, setQty] = useState(1);
  const [isAdding, setIsAdding] = useState(false);
  const mounted = useMounted();
  const { items, addItem, removeItem, updateQuantity } = useCartStore();

  const selected = variants.find((v) => v.id === selectedId) ?? initial;
  if (!selected) return null;

  const inCartQty = (variantId: string) =>
    mounted
      ? (items.find((item) => item.variantId === variantId)?.quantity ?? 0)
      : 0;
  const maxQty = Math.min(
    MAX_PER_ADD,
    Math.max(0, selected.stock - inCartQty(selected.id)),
  );
  const shownQty = maxQty > 0 ? Math.min(qty, maxQty) : 0;

  const priced = variants.map((v) => ({
    id: v.id,
    name: v.name,
    price: Number(v.price),
  }));
  const saving = perKgSaving(priced, selected.id);
  const smallest = variants[0];
  const best = variants
    .filter((v) => v.stock > 0)
    .map((v) => ({ v, saving: perKgSaving(priced, v.id) }))
    .filter((x) => x.saving !== null)
    .sort((a, b) => (b.saving ?? 0) - (a.saving ?? 0))[0];
  const selectedPerKg = pricePerKg({
    name: selected.name,
    price: Number(selected.price),
  });
  const inStock = maxQty > 0;

  function selectVariant(variantId: string) {
    setSelectedId(variantId);
    setQty(1);
  }

  function handleAdd() {
    if (!selected || !inStock) {
      toast.error("Ese tamaño no tiene stock");
      return;
    }
    const quantity = shownQty;
    const existing = useCartStore
      .getState()
      .items.find((item) => item.variantId === selected.id);
    const prevQty = existing?.quantity ?? 0;
    const prevId = existing?.id;

    setIsAdding(true);
    try {
      addItem(product, selected, quantity);
      setQty(1);
      const added = useCartStore
        .getState()
        .items.find((item) => item.variantId === selected.id);
      toast.success(`${product.name}: agregado al carrito`, {
        description: `${quantity} × ${selected.name}`,
        action: {
          label: "Deshacer",
          onClick: () => {
            if (!added) return;
            if (prevQty <= 0) removeItem(added.id);
            else if (prevId) updateQuantity(prevId, prevQty);
          },
        },
      });
      setTimeout(() => setIsAdding(false), 400);
    } catch (error) {
      setIsAdding(false);
      toast.error(
        error instanceof Error
          ? error.message
          : "No pudimos agregarla al carrito",
      );
    }
  }

  return (
    <div className="@container relative bg-label text-ink shadow-[0_18px_38px_-20px_rgba(28,42,28,0.55)]">
      <span
        aria-hidden="true"
        className="greca absolute inset-x-0 top-0 h-4 text-ink"
      />
      <div className="px-4 pb-3.5 pt-7 sm:px-6 sm:pb-4">
        <h2 className="font-serif text-2xl leading-tight">
          <Link
            href={`/productos/${product.slug}`}
            className="inline-flex items-start gap-1.5 underline-offset-4 hover:text-tierra-700 hover:underline"
          >
            {product.name}
            <ArrowRight
              className="mt-1 h-5 w-5 shrink-0 text-monte-700"
              aria-hidden="true"
            />
          </Link>
        </h2>

        <fieldset className="mt-2.5">
          <legend className="mb-1.5 text-sm font-bold">Elegí el tamaño</legend>
          <div className="grid grid-cols-2 gap-2">
            {variants.map((v) => {
              const perKg = pricePerKg({
                name: v.name,
                price: Number(v.price),
              });
              const disabled = v.stock <= 0;
              const checked = v.id === selected.id;
              return (
                <label
                  key={v.id}
                  className={`relative flex cursor-pointer items-center gap-1.5 rounded-md border p-2 text-left transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink sm:gap-3 sm:p-2.5 ${
                    checked
                      ? "border-ink bg-canchada-100 ring-1 ring-ink"
                      : "border-stone-300 hover:border-ink"
                  } ${disabled ? "cursor-not-allowed opacity-55" : ""}`}
                >
                  <input
                    type="radio"
                    name={`size-${product.id}`}
                    value={v.id}
                    checked={checked}
                    disabled={disabled}
                    onChange={() => selectVariant(v.id)}
                    className="sr-only"
                  />
                  <span className="flex h-[4.25rem] w-12 shrink-0 items-end justify-center sm:w-14">
                    <PackImage
                      grams={parseWeightGrams(v.name)}
                      raised={checked}
                      maxHeight={88}
                    />
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="font-bold leading-tight">{v.name}</span>
                    <span className="text-xs tabular-nums text-stone-600">
                      {disabled
                        ? "Sin stock"
                        : perKg
                          ? `${formatARS(perKg)} el kilo`
                          : formatARS(Number(v.price))}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <p className="mt-2.5 min-h-5 text-sm" aria-live="polite">
          {saving ? (
            <span className="font-bold text-tierra-700">
              Pagás {formatARS(saving)} menos por kilo que en {smallest.name}.
            </span>
          ) : best && best.v.id !== selected.id ? (
            <span className="text-stone-700">
              En {best.v.name} el kilo te sale {formatARS(best.saving ?? 0)}{" "}
              menos.
            </span>
          ) : selectedPerKg ? (
            <span className="text-stone-700">
              {formatARS(selectedPerKg)} el kilo.
            </span>
          ) : null}
        </p>

        <div className="mt-2.5 flex items-center gap-2">
          <div className="inline-flex h-11 shrink-0 items-center rounded-full border border-ink/40">
            <button
              type="button"
              onClick={() => setQty(Math.max(1, shownQty - 1))}
              disabled={shownQty <= 1}
              aria-label={`Restar uno de ${product.name}`}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full text-ink transition-colors hover:bg-canchada-100 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </button>
            <span
              aria-live="polite"
              aria-atomic="true"
              className="min-w-6 text-center font-bold tabular-nums"
            >
              {shownQty}
            </span>
            <button
              type="button"
              onClick={() => setQty(Math.min(maxQty, shownQty + 1))}
              disabled={shownQty >= maxQty}
              aria-label={`Sumar uno de ${product.name}`}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full text-ink transition-colors hover:bg-canchada-100 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleAdd}
            disabled={!inStock || isAdding}
            aria-label={`Agregar ${product.name}, ${selected.name}, al carrito por ${formatARS(Number(selected.price))}`}
            className="flex min-h-12 flex-1 items-center justify-between gap-2 rounded-md bg-ink px-3 text-label transition-colors hover:bg-monte-800 disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-700 sm:px-4"
          >
            <span className="inline-flex items-center gap-2 font-bold">
              {isAdding ? (
                <Check className="h-5 w-5 shrink-0" aria-hidden="true" />
              ) : (
                <ShoppingCart
                  className="hidden h-5 w-5 shrink-0 @[22rem]:block"
                  aria-hidden="true"
                />
              )}
              {inStock ? "Agregar" : "Sin stock"}
            </span>
            <span className="relative overflow-hidden font-serif text-2xl tabular-nums">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={selected.id}
                  className="block"
                  initial={{ y: "70%", opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: "-70%", opacity: 0 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                >
                  {formatARS(Number(selected.price))}
                </motion.span>
              </AnimatePresence>
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
