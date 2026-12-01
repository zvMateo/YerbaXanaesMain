"use client";

import { useId, useRef, useState } from "react";
import {
  motion,
  AnimatePresence,
  useReducedMotion,
  useScroll,
  useTransform,
} from "motion/react";
import { Product, ProductVariant } from "@repo/types";
import { parseWeightGrams, sortVariantsBySize } from "@/lib/variant-order";
import { perKgSaving, pricePerKg } from "@/lib/price-per-kg";
import { PackImage } from "@/components/home/pack-image";
import { GrecaFrame } from "@/components/home/greca-frame";
import {
  ShoppingCart,
  Check,
  Minus,
  Plus,
  AlertCircle,
  Package,
  Leaf,
} from "lucide-react";
import { toast } from "sonner";
import Image from "next/image";
import Link from "next/link";
import { useCartStore } from "@/stores/cart-store";
import { BrandBrick } from "@/components/checkout/brand-brick";
import { brand } from "@/lib/brand";
import { formatARS } from "@/lib/format-ars";
import { useStoreSettings } from "@/hooks/use-store-settings";

interface ProductDetailProps {
  product: Product;
}

// Umbral de envío gratis desde la configuración de la tienda, la misma que usa
// el server al cotizar (domicilio o sucursal, subtotal >= umbral). Mientras
// carga, si falla o si está apagado (<= 0) devuelve null: no se promete nada.
function useFreeShippingThreshold(): number | null {
  const { data } = useStoreSettings();
  const threshold = data?.freeShippingThreshold ?? 0;
  return threshold > 0 ? threshold : null;
}

// Human-Core: Galería con zoom orgánico
function ImageGallery({
  images,
  productName,
}: {
  images: string[];
  productName: string;
}) {
  const [selectedImage, setSelectedImage] = useState(0);
  const [isZoomed, setIsZoomed] = useState(false);
  const [mousePosition, setMousePosition] = useState({ x: 0, y: 0 });
  const reduceMotion = useReducedMotion() === true;
  const frameRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: frameRef,
    offset: ["start end", "end start"],
  });
  const imageY = useTransform(scrollYProgress, [0, 1], [-18, 18]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setMousePosition({ x, y });
  };

  // Placeholder si no hay imágenes
  const displayImages = images.length > 0 ? images : [null];

  return (
    <div className="space-y-4">
      {/* Main image, framed in the logo's greca like the home photos. */}
      <GrecaFrame>
      <div
        ref={frameRef}
        className="relative aspect-square bg-canchada-100 overflow-hidden cursor-zoom-in motion-reduce:cursor-default group"
        onMouseEnter={() => {
          if (!reduceMotion) setIsZoomed(true);
        }}
        onMouseLeave={() => setIsZoomed(false)}
        onMouseMove={handleMouseMove}
      >
        {displayImages[selectedImage] ? (
          // Parallax y zoom van siempre en el style para que server y cliente
          // rendericen lo mismo; con "reducir movimiento" el CSS anula el
          // transform y el zoom ni se activa.
          <motion.div
            className="relative w-full h-full motion-reduce:transform-none!"
            animate={{ scale: isZoomed ? 1.5 : 1 }}
            transition={{ duration: 0.3, ease: "easeOut" }}
            style={{
              y: imageY,
              transformOrigin: `${mousePosition.x}% ${mousePosition.y}%`,
            }}
          >
            <Image
              src={displayImages[selectedImage]}
              alt={productName}
              fill
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-cover"
              priority
            />
          </motion.div>
        ) : (
          <div className="w-full h-full flex items-center justify-center text-palm">
            <Leaf className="h-24 w-24" aria-hidden="true" />
          </div>
        )}

        {/* Zoom Indicator */}
        <AnimatePresence>
          {isZoomed && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute top-4 right-4 bg-label px-3 py-1 rounded-full font-hand text-sm text-ink shadow-[0_6px_14px_-8px_rgba(28,42,28,0.5)]"
            >
              Zoom activo
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      </GrecaFrame>

      {/* Thumbnails - Generative UI: Navegación intuitiva */}
      {displayImages.length > 1 && (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {displayImages.map((image, index) => (
            <button
              key={index}
              onClick={() => setSelectedImage(index)}
              className={`relative h-14 w-14 min-h-11 min-w-11 sm:h-20 sm:w-20 rounded-md overflow-hidden flex-shrink-0 transition-all ${
                selectedImage === index
                  ? "ring-2 ring-ink ring-offset-2 ring-offset-ground"
                  : "opacity-60 hover:opacity-100"
              }`}
            >
              {image ? (
                <Image
                  src={image}
                  alt={`${productName} - Vista ${index + 1}`}
                  fill
                  sizes="80px"
                  className="object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-muted text-palm">
                  <Leaf className="h-6 w-6" aria-hidden="true" />
                </div>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Mismo token de peso que reconoce lib/variant-order.ts ("500g", "1kg", "1,5kg").
const SIZE_PATTERN = /\d+(?:[.,]\d+)?\s*(kg|g)\b/i;

// Selector de variantes: con una sola opción no hay nada que elegir, así que
// no se muestra (si es un tamaño, queda como dato). El rótulo nombra lo que
// cambia: tamaños ("500g", "1kg") o una opción genérica (colores, modelos).
function VariantSelector({
  variants,
  selectedVariant,
  onSelect,
}: {
  variants: ProductVariant[];
  selectedVariant: ProductVariant;
  onSelect: (variant: ProductVariant) => void;
}) {
  const labelId = useId();
  const isSizes = variants.every((v) => SIZE_PATTERN.test(v.name));

  return (
    <div className="space-y-3">
      {variants.length > 1 ? (
        <>
          <p id={labelId} className="text-sm font-bold text-ink">
            {isSizes ? "Elegí el tamaño" : "Elegí una opción"}
          </p>

          <div
            role="group"
            aria-labelledby={labelId}
            className={
              isSizes
                ? `grid gap-2 ${variants.length >= 4 ? "grid-cols-2 sm:grid-cols-4" : variants.length === 3 ? "grid-cols-3" : "grid-cols-2 sm:max-w-sm"}`
                : "flex flex-wrap gap-2"
            }
          >
            {sortVariantsBySize(variants).map((variant) => {
              const isSelected = selectedVariant.id === variant.id;
              const hasStock = variant.stock > 0;
              const perKg = isSizes
                ? pricePerKg({ name: variant.name, price: Number(variant.price) })
                : null;

              return (
                <button
                  type="button"
                  key={variant.id}
                  onClick={() => hasStock && onSelect(variant)}
                  disabled={!hasStock}
                  aria-pressed={isSelected}
                  className={`relative flex min-h-11 flex-col rounded-md border text-left transition-colors ${
                    isSizes ? "px-3 pb-2.5 pt-3" : "px-4 py-2.5"
                  } ${
                    isSelected
                      ? "border-ink bg-canchada-100 ring-1 ring-ink"
                      : hasStock
                        ? "border-stone-300 bg-label hover:border-ink"
                        : "border-stone-300 bg-label cursor-not-allowed opacity-55"
                  }`}
                >
                  {isSizes && (
                    <span className="flex h-14 items-end">
                      <PackImage grams={parseWeightGrams(variant.name)} raised={isSelected} />
                    </span>
                  )}
                  <span className={`font-bold text-ink ${isSizes ? "mt-2" : ""}`}>
                    {variant.name}
                  </span>
                  <span className="text-sm tabular-nums text-stone-700">
                    {!hasStock ? "Sin stock" : formatARS(variant.price)}
                  </span>
                  {hasStock && perKg !== null && (
                    <span className="text-sm tabular-nums text-stone-600">
                      {formatARS(perKg)} el kilo
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {isSizes && <PerKgNote variants={variants} selected={selectedVariant} />}
        </>
      ) : (
        isSizes && (
          <p className="text-sm text-shadow/80">
            Presentación:{" "}
            <span className="font-medium text-shadow">{variants[0].name}</span>
          </p>
        )
      )}

      {/* Stock Info - Generative UI: Contexto de disponibilidad */}
      {selectedVariant.stock > 0 && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center gap-2 text-sm"
        >
          <span
            className={`w-2 h-2 rounded-full ${
              selectedVariant.stock < 5
                ? "bg-earth-500 motion-safe:animate-pulse"
                : "bg-yerba-500"
            }`}
          />
          <span className="text-shadow/70">
            {selectedVariant.stock} unidades disponibles
          </span>
        </motion.div>
      )}
    </div>
  );
}

// The per-kilo saving against the smallest pack, only when the numbers back
// it (same rule as the home's pack label).
function PerKgNote({
  variants,
  selected,
}: {
  variants: ProductVariant[];
  selected: ProductVariant;
}) {
  const sorted = sortVariantsBySize(variants);
  const priced = sorted.map((v) => ({ id: v.id, name: v.name, price: Number(v.price) }));
  const saving = perKgSaving(priced, selected.id);
  const best = sorted
    .filter((v) => v.stock > 0)
    .map((v) => ({ v, saving: perKgSaving(priced, v.id) }))
    .filter((x) => x.saving !== null)
    .sort((a, b) => (b.saving ?? 0) - (a.saving ?? 0))[0];

  return (
    <p className="min-h-5 text-sm" aria-live="polite">
      {saving ? (
        <span className="font-bold text-tierra-700">
          Pagás {formatARS(saving)} menos por kilo que en {sorted[0].name}.
        </span>
      ) : best && best.v.id !== selected.id ? (
        <span className="text-stone-700">
          En {best.v.name} el kilo te sale {formatARS(best.saving ?? 0)} menos.
        </span>
      ) : null}
    </p>
  );
}

// Systems-Oriented: Sección de agregar al carrito
function AddToCartSection({
  product,
  variant,
}: {
  product: Product;
  variant: ProductVariant;
}) {
  const [quantity, setQuantity] = useState(1);
  const [isAdding, setIsAdding] = useState(false);
  const { addItem, removeItem, updateQuantity } = useCartStore();
  const freeShippingThreshold = useFreeShippingThreshold();

  const handleAddToCart = () => {
    if (variant.stock === 0) {
      toast.error("Producto sin stock");
      return;
    }

    if (quantity > variant.stock) {
      toast.error(`Solo hay ${variant.stock} unidades disponibles`);
      return;
    }

    // Human-Core: Feedback táctil inmediato
    setIsAdding(true);

    try {
      // Systems-Oriented: Agregar al store global
      const existing = useCartStore
        .getState()
        .items.find((item) => item.variantId === variant.id);
      const prevQty = existing?.quantity ?? 0;
      const prevId = existing?.id;

      addItem(product, variant, quantity);

      const added = useCartStore
        .getState()
        .items.find((item) => item.variantId === variant.id);

      setTimeout(() => {
        setIsAdding(false);
        toast.success(`${product.name} agregado`, {
          description: `${variant.name} x${quantity} = ${formatARS(variant.price * quantity)}`,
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
      toast.error(error instanceof Error ? error.message : "Error al agregar");
    }
  };

  const maxQuantity = Math.min(10, variant.stock);

  return (
    <div className="space-y-4">
      {/* Quantity Selector - Human-Core: Controles intuitivos */}
      <div className="flex items-center gap-4">
        <span className="text-sm font-bold text-ink">Cantidad</span>
        <div className="flex items-center rounded-md border border-ink/30 bg-label">
          <button
            type="button"
            onClick={() => setQuantity(Math.max(1, quantity - 1))}
            disabled={quantity <= 1}
            aria-label="Restar una unidad"
            className="inline-flex h-11 w-11 items-center justify-center text-shadow/70 hover:text-palm disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="w-12 text-center font-medium text-shadow">
            {quantity}
          </span>
          <button
            type="button"
            onClick={() => setQuantity(Math.min(maxQuantity, quantity + 1))}
            disabled={quantity >= maxQuantity}
            aria-label="Sumar una unidad"
            className="inline-flex h-11 w-11 items-center justify-center text-shadow/70 hover:text-palm disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Price Display - Generative UI: Precio total actualizado */}
      <div className="rounded-md border border-ink/15 bg-label p-4">
        <div className="flex items-baseline justify-between">
          <span className="text-stone-700">Total</span>

          <motion.span
            key={variant.price * quantity}
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="font-serif text-3xl tabular-nums text-tierra-600"
          >
            {formatARS(variant.price * quantity)}
          </motion.span>
        </div>
        <div className="text-xs text-shadow/75 mt-1">
          {formatARS(variant.price)} c/u
        </div>
      </div>

      {/* Add to Cart Button - Human-Core: Micro-interacción */}
      <motion.button
        onClick={handleAddToCart}
        disabled={variant.stock === 0 || isAdding}
        whileHover={{ scale: variant.stock > 0 ? 1.02 : 1 }}
        whileTap={{ scale: variant.stock > 0 ? 0.98 : 1 }}
        className={`hidden lg:flex w-full min-h-12 py-4 rounded-md font-bold text-lg items-center justify-center gap-2 transition-colors ${
          variant.stock === 0
            ? "bg-muted text-shadow/60 cursor-not-allowed"
            : isAdding
              ? "bg-monte-800 text-label"
              : "bg-ink text-label hover:bg-monte-800"
        }`}
      >
        <AnimatePresence mode="wait">
          {isAdding ? (
            <motion.span
              key="success"
              initial={{ opacity: 0, scale: 0 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0 }}
              className="flex items-center gap-2"
            >
              <Check className="h-5 w-5" />
              ¡Agregado!
            </motion.span>
          ) : variant.stock === 0 ? (
            <span className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5" />
              Sin stock
            </span>
          ) : (
            <span className="flex items-center gap-2">
              <ShoppingCart className="h-5 w-5" />
              Agregar al carrito
            </span>
          )}
        </AnimatePresence>
      </motion.button>

      {/* Único bloque de envío de la ficha (antes repetido en una pestaña). */}
      <div className="space-y-3 rounded-md border border-ink/15 bg-label p-4 text-sm text-stone-700 [&_p]:max-w-prose">
        <p className="font-serif text-xl text-ink">Cómo lo recibís</p>
        <p>
          Retiro en {brand.locationLabel}. Coordinamos el retiro al confirmar
          el pago.
        </p>
        <p>
          Envío a todo el país con Correo Argentino; el costo se cotiza en el
          checkout según tu código postal y el peso del pedido, y el plazo lo
          informa Correo. Si no hay tarifa, coordinamos por WhatsApp.
        </p>
        {freeShippingThreshold !== null && (
          <p>
            Envío gratis a domicilio o a sucursal en compras desde{" "}
            {formatARS(freeShippingThreshold)}.
          </p>
        )}
        <Link
          href="/envios"
          className="inline-flex min-h-11 items-center font-bold text-ink underline decoration-tierra-600 decoration-2 underline-offset-8 hover:text-tierra-700"
        >
          Ver envíos y retiro
        </Link>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 bg-label px-4 pt-5 lg:hidden pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-10px_24px_-16px_rgba(28,42,28,0.5)]">
        <span aria-hidden="true" className="greca absolute inset-x-0 top-0 h-3 text-ink" />
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <div className="min-w-0">
            <p className="font-serif text-2xl tabular-nums text-ink">
              {formatARS(variant.price * quantity)}
            </p>
            <p className="text-xs text-shadow/75">{variant.name}</p>
          </div>
          <button
            type="button"
            onClick={handleAddToCart}
            disabled={variant.stock === 0 || isAdding}
            className={`inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-md px-4 font-bold ${
              variant.stock === 0
                ? "bg-muted text-muted-foreground cursor-not-allowed"
                : "bg-ink text-label"
            }`}
          >
            {isAdding ? (
              <>
                <Check className="h-5 w-5" />
                Agregado
              </>
            ) : variant.stock === 0 ? (
              "Sin stock"
            ) : (
              <>
                <ShoppingCart className="h-5 w-5" />
                Agregar
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

// Único dato de "Detalles" que le sirve al comprador: que el producto se
// prepara a pedido (variantes con receta) y qué significa el stock que ve.
function MadeToOrderNote() {
  return (
    <div className="rounded-md border border-ink/15 bg-label p-4">
      <p className="font-bold text-ink mb-1 flex items-center gap-2">
        <Package className="h-4 w-4 text-palm" aria-hidden="true" />
        Se prepara a pedido
      </p>
      <p className="text-sm text-shadow/80">
        Este producto se elabora bajo pedido utilizando materia prima fresca. El
        stock mostrado es el máximo que podemos preparar con nuestra
        disponibilidad actual.
      </p>
    </div>
  );
}

// Main Component - Human-Core: Experiencia completa
export function ProductDetail({ product }: ProductDetailProps) {
  // Sin `!`: si el producto no tiene variantes esto es undefined de verdad, y
  // el guard de abajo lo cubre. La asercion anterior mentia sobre el tipo.
  const [selectedVariant, setSelectedVariant] = useState<
    ProductVariant | undefined
  >(product.variants?.find((v) => v.stock > 0) ?? product.variants?.[0]);

  if (!product.variants || product.variants.length === 0 || !selectedVariant) {
    return (
      <div className="text-center py-12">
        <AlertCircle
          className="h-12 w-12 text-palm mx-auto mb-4"
          aria-hidden="true"
        />
        <h2 className="font-serif text-xl font-semibold text-shadow">
          Producto no disponible
        </h2>
        <p className="text-shadow/75 mt-2">
          Este producto no tiene variantes disponibles.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 mb-16 pb-24 lg:pb-0">
      {/* Left Column - Images */}
      <div className="lg:sticky lg:top-24 lg:self-start">
        <ImageGallery images={product.images} productName={product.name} />
      </div>

      {/* Right Column - Info */}
      <div className="space-y-6">
        {/* Header */}
        <div>
          <Link
            href={`/productos?category=${product.category?.slug}`}
            className="inline-flex min-h-11 items-center font-hand text-lg text-tierra-700 hover:underline"
          >
            {product.category?.name}
          </Link>
          <h1 className="font-serif text-4xl leading-tight text-ink md:text-5xl">
            {product.name}
          </h1>
        </div>

        {/* Descripción: se muestra una sola vez, junto al nombre. */}
        {product.description ? (
          <p className="max-w-prose text-lg leading-relaxed text-stone-700">{product.description}</p>
        ) : null}

        <div className="border-t border-ink/15" />

        {/* Variant Selector - Generative UI */}
        <VariantSelector
          variants={product.variants}
          selectedVariant={selectedVariant}
          onSelect={setSelectedVariant}
        />

        {product.variants.some((v) => (v.ingredients?.length ?? 0) > 0) && (
          <MadeToOrderNote />
        )}

        <div className="border-t border-ink/15" />

        {/* Add to Cart - Systems-Oriented */}
        <AddToCartSection product={product} variant={selectedVariant} />

        {/* Brand Brick - Medios de pago aceptados */}
        <BrandBrick variant="full" />
      </div>
    </div>
  );
}
