"use client";

import Link from "next/link";
import { ShoppingCart, Check, Leaf } from "lucide-react";
import { Product } from "@repo/types";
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
import { QuickAddPanel } from "@/components/quick-add-panel";
import Image from "next/image";

interface ProductCardProps {
  product: Product;
  index?: number;
}

export function ProductCard({ product, index = 0 }: ProductCardProps) {
  const [isAdding, setIsAdding] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const sortedVariants = sortVariantsBySize(product.variants ?? []);
  // With more than one size or option, the card's button opens the picker
  // instead of adding the cheapest one blindly.
  const hasChoices = sortedVariants.length > 1;
  const closePicker = useCallback(() => {
    setPickerOpen(false);
    requestAnimationFrame(() => toggleRef.current?.focus());
  }, []);
  const { addItem, removeItem, updateQuantity } = useCartStore();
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
  const minPrice = cheapestVariant?.price || 0;
  const perKgValues = (product.variants ?? [])
    .filter((v) => v.stock > 0)
    .map((v) => pricePerKg({ name: v.name, price: Number(v.price) }))
    .filter((n): n is number => n !== null);
  const minPerKg = perKgValues.length > 0 ? Math.min(...perKgValues) : null;

  const handleAddToCart = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!hasStock || !cheapestVariant) {
      toast.error("Producto sin stock");
      return;
    }

    setIsAdding(true);

    try {
      const existing = useCartStore
        .getState()
        .items.find((item) => item.variantId === cheapestVariant.id);
      const prevQty = existing?.quantity ?? 0;
      const prevId = existing?.id;

      addItem(product, cheapestVariant, 1);

      const added = useCartStore
        .getState()
        .items.find((item) => item.variantId === cheapestVariant.id);

      setTimeout(() => {
        setIsAdding(false);
        toast.success(`${product.name} agregado al carrito`, {
          description: cheapestVariant.name,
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

  // El botón de agregar va fuera del link (un botón dentro de un <a> no es
  // HTML válido) y la card no recorta con overflow-hidden: así el anillo de
  // foco del link y del botón se ve entero. Solo la imagen recorta su zoom.
  return (
    <motion.article
      ref={cardRef}
      style={{ y }}
      whileHover={reduceMotion ? undefined : { y: -3 }}
      className="group relative flex h-full flex-col bg-label rounded-md border border-ink/15 hover:border-ink hover:shadow-[0_16px_30px_-18px_rgba(28,42,28,0.5)] transition-[box-shadow,border-color] duration-300"
      data-product-id={product.id}
      data-category={product.category?.name}
    >
      <Link href={`/productos/${product.slug}`} className="flex h-full flex-col rounded-md">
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
        <div className="flex flex-1 flex-col p-3 sm:p-4">
          <h3 className="font-serif text-lg leading-snug text-ink line-clamp-2 sm:text-[1.35rem]">
            {product.name}
          </h3>
          {product.category && (
            <p className="mt-0.5 text-sm text-stone-600">{product.category.name}</p>
          )}
          {hasChoices && (
            <p className="mt-1.5 text-sm tabular-nums text-stone-700">
              {sortedVariants.map((v) => v.name).join(" · ")}
            </p>
          )}

          <div className="mt-auto pt-3">
            <p className="text-sm text-stone-600">
              {product.variants && product.variants.length > 1 ? "Desde" : "\u00a0"}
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

      {/* Capa del tamaño de la imagen para ubicar el botón sobre su esquina. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 aspect-square">
        <button
          ref={toggleRef}
          type="button"
          onClick={(e) => {
            if (!hasChoices) return handleAddToCart(e);
            e.preventDefault();
            setPickerOpen((open) => !open);
          }}
          disabled={!hasStock || isAdding}
          aria-label={
            hasChoices
              ? `Elegir tamaños de ${product.name}`
              : `Agregar ${product.name} al carrito`
          }
          aria-expanded={hasChoices ? pickerOpen : undefined}
          aria-controls={hasChoices && pickerOpen ? panelId : undefined}
          // Sobre una foto el anillo oscuro solo no alcanza: el ring cream
          // llena el hueco del offset y siempre uno de los dos contrasta.
          className={`pointer-events-auto absolute bottom-4 right-4 inline-flex h-11 w-11 items-center justify-center rounded-full shadow-lg transition-all duration-200 focus-visible:ring-2 focus-visible:ring-cream ${
            hasStock
              ? "bg-ink text-label hover:bg-monte-800"
              : "bg-muted text-muted-foreground cursor-not-allowed"
          }`}
        >
          {isAdding ? (
            <Check className="w-5 h-5" aria-hidden="true" />
          ) : (
            <ShoppingCart className="w-5 h-5" aria-hidden="true" />
          )}
        </button>
      </div>

      <AnimatePresence>
        {pickerOpen && (
          <QuickAddPanel
            id={panelId}
            product={product}
            variants={sortedVariants}
            onClose={closePicker}
          />
        )}
      </AnimatePresence>
    </motion.article>
  );
}
