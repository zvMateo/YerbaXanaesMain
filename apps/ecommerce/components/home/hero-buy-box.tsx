"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { ArrowRight, Leaf, ShoppingCart } from "lucide-react";
import type { Product } from "@repo/types";
import { useCartStore } from "@/stores/cart-store";
import { sortVariantsBySize } from "@/lib/variant-order";
import { perKgSaving, pricePerKg } from "@/lib/price-per-kg";
import { formatARS } from "@/lib/format-ars";

/**
 * Working buy box for the featured yerba, inside the home's opening band:
 * the repeat buyer picks a size and adds without leaving the first screen.
 * Choosing a size rolls the price and, when the numbers back it, lights the
 * per-kilo saving against the smallest pack.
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
  const image = product.images?.[0];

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
    <div className="rounded-xl bg-card p-4 text-ink shadow-[0_18px_40px_-18px_rgba(8,20,12,0.55)] sm:p-5">
      <div className="flex items-center gap-4">
        <Link
          href={`/productos/${product.slug}`}
          className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-monte-50 sm:h-24 sm:w-24"
          tabIndex={-1}
          aria-hidden="true"
        >
          {image ? (
            <Image
              src={image}
              alt=""
              fill
              sizes="96px"
              className="object-cover"
              priority
            />
          ) : (
            <Leaf className="m-auto h-full w-8 text-monte-400" />
          )}
        </Link>
        <div className="min-w-0">
          <h2 className="font-serif text-xl font-bold leading-tight sm:text-2xl">
            <Link
              href={`/productos/${product.slug}`}
              className="hover:text-monte-700 hover:underline underline-offset-4"
            >
              {product.name}
            </Link>
          </h2>
          {product.category && (
            <p className="mt-1 text-sm text-stone-600">{product.category.name}</p>
          )}
        </div>
      </div>

      <fieldset className="mt-4">
        <legend className="mb-2 text-sm font-semibold">Elegí el tamaño</legend>
        <div className="grid grid-cols-2 gap-2">
          {variants.map((v) => {
            const perKg = pricePerKg({ name: v.name, price: Number(v.price) });
            const disabled = v.stock <= 0;
            const checked = v.id === selected.id;
            return (
              <label
                key={v.id}
                className={`relative flex min-h-16 cursor-pointer flex-col justify-center rounded-lg border px-3 py-2 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-monte-800 ${
                  checked
                    ? "border-monte-800 bg-monte-50 ring-1 ring-monte-800"
                    : "border-stone-300 hover:border-monte-600"
                } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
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
                <span className="font-semibold">{v.name}</span>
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
          <span className="font-semibold text-tierra-700">
            Pagás {formatARS(saving)} menos por kilo que en {smallest.name}.
          </span>
        ) : best && best.v.id !== selected.id ? (
          <span className="text-stone-600">
            En {best.v.name} el kilo te sale {formatARS(best.saving ?? 0)} menos.
          </span>
        ) : selectedPerKg ? (
          <span className="text-stone-600">
            {formatARS(selectedPerKg)} el kilo.
          </span>
        ) : null}
      </p>

      <button
        type="button"
        onClick={handleAdd}
        disabled={!inStock || isAdding}
        className="mt-3 flex min-h-12 w-full items-center justify-between gap-3 rounded-lg bg-monte-800 px-5 text-white transition-colors hover:bg-monte-700 disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-600"
      >
        <span className="inline-flex items-center gap-2 font-semibold">
          <ShoppingCart className="h-5 w-5" aria-hidden="true" />
          {inStock ? "Agregar al carrito" : "Sin stock"}
        </span>
        <span className="relative overflow-hidden font-serif text-xl font-bold tabular-nums">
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
        className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-monte-700 hover:text-ink"
      >
        Ver la yerba en detalle
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </div>
  );
}
