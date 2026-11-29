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
import { sortVariantsBySize } from "@/lib/variant-order";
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
      {/* Main Image - Human-Core: Zoom suave */}
      <div
        ref={frameRef}
        className="relative aspect-square bg-muted rounded-2xl overflow-hidden cursor-zoom-in group"
        onMouseEnter={() => {
          if (!reduceMotion) setIsZoomed(true);
        }}
        onMouseLeave={() => setIsZoomed(false)}
        onMouseMove={handleMouseMove}
      >
        {displayImages[selectedImage] ? (
          <motion.div
            className="relative w-full h-full"
            animate={{
              scale: !reduceMotion && isZoomed ? 1.5 : 1,
            }}
            transition={{ duration: reduceMotion ? 0 : 0.3, ease: "easeOut" }}
            style={
              reduceMotion
                ? { transformOrigin: `${mousePosition.x}% ${mousePosition.y}%` }
                : {
                    y: imageY,
                    transformOrigin: `${mousePosition.x}% ${mousePosition.y}%`,
                  }
            }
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
              className="absolute top-4 right-4 bg-card/90 backdrop-blur px-3 py-1 rounded-full text-xs font-medium text-shadow/80"
            >
              Zoom activo
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Thumbnails - Generative UI: Navegación intuitiva */}
      {displayImages.length > 1 && (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {displayImages.map((image, index) => (
            <button
              key={index}
              onClick={() => setSelectedImage(index)}
              className={`relative h-14 w-14 min-h-11 min-w-11 sm:h-20 sm:w-20 rounded-lg overflow-hidden flex-shrink-0 transition-all ${
                selectedImage === index
                  ? "ring-2 ring-palm ring-offset-2 ring-offset-cream"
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
          <p id={labelId} className="text-sm font-medium text-shadow">
            {isSizes ? "Elegí el tamaño" : "Elegí una opción"}
          </p>

          <div
            role="group"
            aria-labelledby={labelId}
            className="flex flex-wrap gap-3"
          >
            {sortVariantsBySize(variants).map((variant) => {
              const isSelected = selectedVariant.id === variant.id;
              const hasStock = variant.stock > 0;
              const isLowStock = variant.stock > 0 && variant.stock < 5;

              return (
                <motion.button
                  type="button"
                  key={variant.id}
                  onClick={() => hasStock && onSelect(variant)}
                  disabled={!hasStock}
                  aria-pressed={isSelected}
                  whileHover={hasStock ? { scale: 1.02 } : {}}
                  whileTap={hasStock ? { scale: 0.98 } : {}}
                  className={`relative min-h-11 px-5 py-3 rounded-xl border-2 transition-all ${
                    isSelected
                      ? "border-palm bg-muted text-yerba-800"
                      : hasStock
                        ? "border-border bg-card text-shadow hover:border-palm"
                        : "border-border bg-muted/50 text-shadow/60 cursor-not-allowed"
                  }`}
                >
                  <div className="text-sm font-medium">{variant.name}</div>
                  <div className="text-xs">{formatARS(variant.price)}</div>

                  {/* Stock Indicator - Human-Core: Estado vivo */}
                  {hasStock && isLowStock && (
                    <motion.span
                      animate={{ opacity: [1, 0.6, 1] }}
                      transition={{ duration: 2, repeat: Infinity }}
                      className="absolute -top-1 -right-1 w-3 h-3 bg-earth-500 rounded-full"
                    />
                  )}

                  {!hasStock && (
                    <span className="absolute inset-0 flex items-center justify-center bg-card/85 rounded-xl">
                      <span className="text-xs font-medium text-shadow/80">
                        Sin stock
                      </span>
                    </span>
                  )}
                </motion.button>
              );
            })}
          </div>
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
          <motion.span
            animate={
              selectedVariant.stock < 5
                ? { scale: [1, 1.2, 1], opacity: [1, 0.6, 1] }
                : {}
            }
            transition={{ duration: 2, repeat: Infinity }}
            className={`w-2 h-2 rounded-full ${
              selectedVariant.stock < 5 ? "bg-earth-500" : "bg-yerba-500"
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
        <span className="text-sm font-medium text-shadow">Cantidad</span>
        <div className="flex items-center border border-border bg-card rounded-full">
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
      <div className="bg-muted rounded-xl p-4">
        <div className="flex items-baseline justify-between">
          <span className="text-shadow/80">Total</span>

          <motion.span
            key={variant.price * quantity}
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="font-serif text-3xl font-bold text-yerba-700"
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
        className={`hidden lg:flex w-full min-h-12 py-4 rounded-full font-semibold text-lg items-center justify-center gap-2 transition-all ${
          variant.stock === 0
            ? "bg-muted text-shadow/60 cursor-not-allowed"
            : isAdding
              ? "bg-terra text-shadow"
              : "bg-terra text-shadow hover:bg-terra/90 shadow-lg hover:shadow-xl"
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
      <div className="space-y-3 rounded-xl border border-border bg-card/60 p-4 text-sm text-shadow/80 [&_p]:max-w-prose">
        <p className="font-medium text-shadow">Cómo lo recibís</p>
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
          className="inline-flex min-h-11 items-center font-semibold text-yerba-700 underline-offset-2 hover:underline"
        >
          Ver envíos y retiro
        </Link>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-cream/95 px-4 py-3 backdrop-blur lg:hidden pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <div className="min-w-0">
            <p className="font-serif text-xl font-bold text-shadow">
              {formatARS(variant.price * quantity)}
            </p>
            <p className="text-xs text-shadow/75">{variant.name}</p>
          </div>
          <button
            type="button"
            onClick={handleAddToCart}
            disabled={variant.stock === 0 || isAdding}
            className={`inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full px-4 font-semibold ${
              variant.stock === 0
                ? "bg-muted text-muted-foreground cursor-not-allowed"
                : "bg-terra text-shadow"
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
    <div className="rounded-xl border border-border bg-muted p-4">
      <p className="font-medium text-shadow mb-1 flex items-center gap-2">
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
            className="inline-flex min-h-11 items-center text-sm text-yerba-700 font-medium hover:underline"
          >
            {product.category?.name}
          </Link>
          <h1 className="font-serif text-3xl md:text-4xl font-bold text-shadow mt-2">
            {product.name}
          </h1>
        </div>

        {/* Descripción: se muestra una sola vez, junto al nombre. */}
        {product.description ? (
          <p className="text-shadow/80 leading-relaxed">{product.description}</p>
        ) : null}

        {/* Divider */}
        <div className="border-t border-border" />

        {/* Variant Selector - Generative UI */}
        <VariantSelector
          variants={product.variants}
          selectedVariant={selectedVariant}
          onSelect={setSelectedVariant}
        />

        {product.variants.some((v) => (v.ingredients?.length ?? 0) > 0) && (
          <MadeToOrderNote />
        )}

        {/* Divider */}
        <div className="border-t border-border" />

        {/* Add to Cart - Systems-Oriented */}
        <AddToCartSection product={product} variant={selectedVariant} />

        {/* Brand Brick - Medios de pago aceptados */}
        <BrandBrick variant="full" />
      </div>
    </div>
  );
}
