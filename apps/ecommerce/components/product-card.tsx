"use client";

import Link from "next/link";
import { ShoppingCart, Check, Leaf, Minus, Plus } from "lucide-react";
import { Product, ProductVariant } from "@repo/types";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import {
  AnimatePresence,
  animate,
  inView,
  motion,
  useMotionValue,
  useReducedMotion,
} from "motion/react";
import { useCartStore } from "@/stores/cart-store";
import { formatARS } from "@/lib/format-ars";
import { pricePerKg } from "@/lib/price-per-kg";
import { sortVariantsBySize } from "@/lib/variant-order";
import { MAX_PER_ADD, QuickAddPanel } from "@/components/quick-add-panel";
import { useMounted } from "@/hooks/use-mounted";
import Image from "next/image";

interface ProductCardProps {
  product: Product;
  index?: number;
}

export function ProductCard({ product, index = 0 }: ProductCardProps) {
  const [isAdding, setIsAdding] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [qty, setQty] = useState(1);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const mounted = useMounted();
  const sortedVariants = sortVariantsBySize(product.variants ?? []);
  // With more than one size or option, the card's add button opens the picker
  // instead of adding the cheapest one blindly.
  const hasChoices = sortedVariants.length > 1;
  const closePicker = useCallback(() => {
    setPickerOpen(false);
    requestAnimationFrame(() => toggleRef.current?.focus());
  }, []);
  const { items, addItem, removeItem, updateQuantity } = useCartStore();
  const reduceMotion = useReducedMotion() === true;
  const cardRef = useRef<HTMLElement>(null);
  const y = useMotionValue(0);

  // La card llega visible desde el server (sin opacity ni transform en el HTML).
  // Después de hidratar, solo las que todavía están debajo del viewport se
  // corren 16px y suben al entrar; las que ya se ven quedan quietas.
  useEffect(() => {
    const card = cardRef.current;
    if (!card || reduceMotion) return;
    if (card.getBoundingClientRect().top < window.innerHeight) return;
    y.set(16);
    return inView(
      card,
      () => {
        animate(y, 0, {
          duration: 0.45,
          delay: (index % 3) * 0.06,
          ease: [0.22, 1, 0.36, 1],
        });
      },
      { amount: 0.12 },
    );
  }, [index, reduceMotion, y]);

  const totalStock =
    product.variants?.reduce((acc, variant) => {
      return acc + (variant.stock || 0);
    }, 0) || 0;

  const hasStock = totalStock > 0;

  const cheapestVariant =
    product.variants && product.variants.length > 0
      ? [...product.variants].sort(
          (a, b) =>
            (a.stock > 0 ? 0 : 1) - (b.stock > 0 ? 0 : 1) || a.price - b.price,
        )[0]
      : undefined;
  const inCartQty = (variantId: string) =>
    mounted
      ? (items.find((item) => item.variantId === variantId)?.quantity ?? 0)
      : 0;
  const remainingStock = (variant: ProductVariant) =>
    Math.max(0, variant.stock - inCartQty(variant.id));
  // The first size still available is the one the card's stepper counts;
  // with several options its quantity carries over into the size picker.
  const activeVariant =
    sortedVariants.find((variant) => remainingStock(variant) > 0) ??
    cheapestVariant;
  const maxQty = activeVariant
    ? Math.min(MAX_PER_ADD, remainingStock(activeVariant))
    : 0;
  const shownQty = maxQty > 0 ? Math.min(qty, maxQty) : 0;

  const minPrice = cheapestVariant?.price || 0;
  const perKgValues = (product.variants ?? [])
    .filter((v) => v.stock > 0)
    .map((v) => pricePerKg({ name: v.name, price: Number(v.price) }))
    .filter((n): n is number => n !== null);
  const minPerKg = perKgValues.length > 0 ? Math.min(...perKgValues) : null;

  const handleAdd = () => {
    if (hasChoices) {
      setPickerOpen((open) => !open);
      return;
    }
    if (!hasStock || !activeVariant) {
      toast.error("Producto sin stock");
      return;
    }

    const quantity = shownQty;
    const existing = useCartStore
      .getState()
      .items.find((item) => item.variantId === activeVariant.id);
    const prevQty = existing?.quantity ?? 0;
    const prevId = existing?.id;

    setIsAdding(true);

    try {
      addItem(product, activeVariant, quantity);

      const added = useCartStore
        .getState()
        .items.find((item) => item.variantId === activeVariant.id);

      setTimeout(() => {
        setIsAdding(false);
        setQty(1);
        toast.success(`${product.name}: agregado al carrito`, {
          description: `${quantity} × ${activeVariant.name}`,
          action: {
            label: "Deshacer",
            onClick: () => {
              if (!added) return;
              if (prevQty <= 0) {
                removeItem(added.id);
              } else if (prevId) {
                updateQuantity(prevId, prevQty);
              }
            },
          },
        });
      }, 400);
    } catch (error) {
      setIsAdding(false);
      toast.error(
        error instanceof Error ? error.message : "Error al agregar al carrito",
      );
    }
  };

  // Quick-add controls live outside the link (buttons can't sit inside <a>)
  // and the card never clips with overflow-hidden, so focus rings show whole;
  // only the photo clips its zoom.
  return (
    <motion.article
      ref={cardRef}
      style={{ y }}
      whileHover={reduceMotion ? undefined : { y: -3 }}
      className="@container group relative flex h-full flex-col bg-label rounded-md border border-ink/15 hover:border-ink hover:shadow-[0_16px_30px_-18px_rgba(28,42,28,0.5)] transition-[box-shadow,border-color] duration-300"
      data-product-id={product.id}
      data-category={product.category?.name}
    >
      <Link
        href={`/productos/${product.slug}`}
        className="flex flex-1 flex-col rounded-md"
      >
        <div className="aspect-square bg-canchada-100 relative overflow-hidden rounded-t-md">
          <div className="absolute inset-0 flex items-center justify-center transition-transform duration-500 ease-out group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100">
            {product.images?.[0] ? (
              <>
                <Image
                  src={product.images[0]}
                  alt={product.name}
                  fill
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                  className={`object-cover transition-opacity duration-500 ${product.images[1] ? "group-hover:opacity-0" : ""}`}
                />
                {product.images[1] && (
                  <Image
                    src={product.images[1]}
                    alt={`${product.name} - Vista alternativa`}
                    fill
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                    className="object-cover absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
                  />
                )}
              </>
            ) : (
              <div className="text-center text-palm">
                <Leaf className="h-16 w-16 mx-auto mb-2" aria-hidden="true" />
                <span className="text-muted-foreground text-sm">
                  {product.category?.name}
                </span>
              </div>
            )}
          </div>

          {!hasStock && (
            <div className="absolute inset-0 bg-shadow/60 flex items-center justify-center">
              <span className="bg-shadow text-cream px-4 py-2 rounded-full text-sm font-medium">
                Sin stock
              </span>
            </div>
          )}
        </div>

        {/* The pack label's greca band between the photo and the label. */}
        <span aria-hidden="true" className="greca h-4 text-ink" />
        <div className="flex flex-1 flex-col px-3 pb-2 pt-3 sm:px-4 sm:pb-2 sm:pt-4">
          <h3 className="font-serif text-lg leading-snug text-ink line-clamp-2 sm:text-[1.35rem]">
            {product.name}
          </h3>
          {product.category && (
            <p className="mt-0.5 text-sm text-stone-600">
              {product.category.name}
            </p>
          )}
          {hasChoices && (
            <p className="mt-1.5 text-sm tabular-nums text-stone-700">
              {sortedVariants.map((v) => v.name).join(" · ")}
            </p>
          )}

          <div className="mt-auto pt-3">
            <p className="text-sm text-stone-600">
              {product.variants && product.variants.length > 1
                ? "Desde"
                : "\u00a0"}
            </p>
            <p className="font-serif text-2xl tabular-nums text-ink">
              {formatARS(minPrice)}
            </p>
            {minPerKg !== null && (
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-tierra-700">
                Kilo desde {formatARS(minPerKg)}
              </p>
            )}
          </div>
        </div>
      </Link>

      {/* Cósmico-style quick add: stepper + add button. Narrow cards stack the
          labelled button under the stepper; wider cards fit them in a row. */}
      <div className="flex flex-col gap-2 px-3 pb-3 sm:px-4 sm:pb-4 @[13rem]:flex-row @[13rem]:items-center">
        <div className="inline-flex h-11 items-center justify-between rounded-full border border-ink/40 @[13rem]:justify-start">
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
          ref={toggleRef}
          type="button"
          onClick={handleAdd}
          disabled={!activeVariant || maxQty <= 0 || isAdding}
          aria-label={
            hasChoices
              ? `Elegir tamaños de ${product.name}`
              : `Agregar ${product.name} al carrito`
          }
          aria-expanded={hasChoices ? pickerOpen : undefined}
          aria-controls={hasChoices && pickerOpen ? panelId : undefined}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-ink px-4 font-bold text-label transition-colors hover:bg-monte-800 disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-700 @[13rem]:h-11 @[13rem]:w-11 @[13rem]:shrink-0 @[13rem]:px-0"
        >
          {isAdding ? (
            <Check className="h-5 w-5" aria-hidden="true" />
          ) : (
            <ShoppingCart className="h-5 w-5" aria-hidden="true" />
          )}
          <span className="@[13rem]:sr-only">Agregar</span>
        </button>
      </div>

      <AnimatePresence>
        {pickerOpen && (
          <QuickAddPanel
            id={panelId}
            product={product}
            variants={sortedVariants}
            initial={
              activeVariant
                ? { variantId: activeVariant.id, quantity: shownQty }
                : undefined
            }
            onClose={closePicker}
          />
        )}
      </AnimatePresence>
    </motion.article>
  );
}
