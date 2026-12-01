"use client";

import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { ArrowRight, ShoppingCart } from "lucide-react";
import type { Product } from "@repo/types";
import { useCartStore } from "@/stores/cart-store";
import { parseWeightGrams, sortVariantsBySize } from "@/lib/variant-order";
import { perKgSaving, pricePerKg } from "@/lib/price-per-kg";
import { formatARS } from "@/lib/format-ars";
import { PackGlyph } from "@/components/home/pack-glyph";

/**
 * The featured yerba's pack label, working as a buy box on the first screen:
 * the repeat buyer picks a size and adds without leaving it. The sizes are
 * drawn as bags that grow; choosing one fills that bag, rolls the price and,
 * when the numbers back it, lights the per-kilo saving against the smallest
 * pack.
 */
export function HeroBuyBox({ product }: { product: Product }) {
  const variants = sortVariantsBySize(product.variants ?? []);
  const initial = variants.find((v) => v.stock > 0) ?? variants[0];
  const [selectedId, setSelectedId] = useState(initial?.id);
  const [isAdding, setIsAdding] = useState(false);
  const { addItem, removeItem, updateQuantity } = useCartStore();

  const selected = variants.find((v) => v.id === selectedId) ?? initial;
  if (!selected) return null;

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
  const inStock = selected.stock > 0;

  function handleAdd() {
    if (!selected || !inStock) {
      toast.error("Ese tamaño no tiene stock");
      return;
    }
    setIsAdding(true);
    try {
      const existing = useCartStore
        .getState()
        .items.find((item) => item.variantId === selected.id);
      const prevQty = existing?.quantity ?? 0;
      const prevId = existing?.id;
      addItem(product, selected, 1);
      const added = useCartStore
        .getState()
        .items.find((item) => item.variantId === selected.id);
      toast.success(`${product.name} agregada al carrito`, {
        description: selected.name,
        action: {
          label: "Deshacer",
          onClick: () => {
            if (!added) return;
            if (prevQty <= 0) removeItem(added.id);
            else if (prevId) updateQuantity(prevId, prevQty);
          },
        },
      });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "No pudimos agregarla al carrito",
      );
    } finally {
      setIsAdding(false);
    }
  }

  return (
    <div className="relative bg-label text-ink shadow-[0_18px_38px_-20px_rgba(28,42,28,0.55)]">
      <span aria-hidden="true" className="greca absolute inset-x-0 top-0 h-4 text-ink" />
      <div className="px-4 pb-3 pt-8 sm:px-6 sm:pb-4">
        <p className="font-hand text-base text-tierra-700">
          YerbaXanaes · Fraccionada en Villa del Rosario
        </p>
        <h2 className="mt-1 font-serif text-2xl leading-tight sm:text-[1.75rem]">
          <Link
            href={`/productos/${product.slug}`}
            className="underline-offset-4 hover:text-tierra-700 hover:underline"
          >
            {product.name}
          </Link>
        </h2>

        <fieldset className="mt-4">
          <legend className="mb-2 text-sm font-bold">Elegí el tamaño</legend>
          <div
            className={`grid gap-2 ${variants.length >= 4 ? "grid-cols-2 sm:grid-cols-4" : variants.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}
          >
            {variants.map((v) => {
              const perKg = pricePerKg({ name: v.name, price: Number(v.price) });
              const disabled = v.stock <= 0;
              const checked = v.id === selected.id;
              return (
                <label
                  key={v.id}
                  className={`relative flex cursor-pointer flex-col rounded-md border px-3 pb-2.5 pt-3 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink ${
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
                    onChange={() => setSelectedId(v.id)}
                    className="sr-only"
                  />
                  <span className="flex h-14 items-end">
                    <PackGlyph grams={parseWeightGrams(v.name)} filled={checked} />
                  </span>
                  <span className="mt-2 font-bold">{v.name}</span>
                  <span className="text-sm tabular-nums text-stone-600">
                    {disabled
                      ? "Sin stock"
                      : perKg
                        ? `${formatARS(perKg)} el kilo`
                        : formatARS(Number(v.price))}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <p className="mt-3 min-h-5 text-sm" aria-live="polite">
          {saving ? (
            <span className="font-bold text-tierra-700">
              Pagás {formatARS(saving)} menos por kilo que en {smallest.name}.
            </span>
          ) : best && best.v.id !== selected.id ? (
            <span className="text-stone-700">
              En {best.v.name} el kilo te sale {formatARS(best.saving ?? 0)} menos.
            </span>
          ) : selectedPerKg ? (
            <span className="text-stone-700">{formatARS(selectedPerKg)} el kilo.</span>
          ) : null}
        </p>

        <button
          type="button"
          onClick={handleAdd}
          disabled={!inStock || isAdding}
          className="mt-3 flex min-h-12 w-full items-center justify-between gap-3 rounded-md bg-ink px-5 text-label transition-colors hover:bg-monte-800 disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-700"
        >
          <span className="inline-flex items-center gap-2 font-bold">
            <ShoppingCart className="h-5 w-5" aria-hidden="true" />
            {inStock ? "Agregar al carrito" : "Sin stock"}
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

        <Link
          href={`/productos/${product.slug}`}
          className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-monte-700 hover:text-ink"
        >
          Ver la yerba en detalle
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
