"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Dialog } from "radix-ui";
import { toast } from "sonner";
import {
  X,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  ArrowRight,
  Package,
} from "lucide-react";
import { useCartStore } from "@/stores/cart-store";
import { useStoreSettings } from "@/hooks/use-store-settings";
import Link from "next/link";
import Image from "next/image";
import { BrandBrick } from "@/components/checkout/brand-brick";
import { formatARS } from "@/lib/format-ars";
import { PackGlyph } from "@/components/home/pack-glyph";

// Human-Core: Item del carrito con micro-interacciones
interface CartItemProps {
  item: {
    id: string;
    productId: string;
    variantId: string;
    productName: string;
    variantName: string;
    price: number;
    quantity: number;
    image?: string;
    stock: number;
  };
  index: number;
}

function CartItem({ item, index }: CartItemProps) {
  const { updateQuantity, removeItem } = useCartStore();
  const [isRemoving, setIsRemoving] = useState(false);
  const itemName = `${item.productName} ${item.variantName}`;

  const handleRemove = () => {
    setIsRemoving(true);
    // Animación antes de eliminar
    setTimeout(() => {
      removeItem(item.id);
    }, 300);
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 20 }}
      animate={{
        opacity: isRemoving ? 0 : 1,
        x: isRemoving ? -100 : 0,
      }}
      exit={{ opacity: 0, x: -100 }}
      transition={{
        duration: 0.3,
        delay: index * 0.05,
        ease: [0.25, 0.46, 0.45, 0.94],
      }}
      className="flex gap-4 p-4 bg-label rounded-md border border-ink/15"
    >
      {/* Image */}
      <div className="relative w-20 h-20 bg-canchada-100 rounded-md overflow-hidden flex-shrink-0">
        {item.image ? (
          <Image
            src={item.image}
            alt={item.productName}
            fill
            className="object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <PackGlyph grams={null} filled maxHeight={48} />
          </div>
        )}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <h3 className="font-bold text-ink truncate">
          {item.productName}
        </h3>
        <p className="text-sm text-shadow/75">{item.variantName}</p>

        {/* Stock warning - Generative UI */}
        {item.stock > 0 && item.stock < 5 && (
          <p className="text-xs text-shadow/75 mt-1">
            {item.stock} disponibles
          </p>
        )}

        <div className="flex items-center justify-between mt-2">
          {/* Quantity Controls - Human-Core: Feedback táctil */}
          <div className="flex items-center border border-ink/30 rounded-md">
            <motion.button
              whileTap={{ scale: 0.9 }}
              onClick={() => updateQuantity(item.id, item.quantity - 1)}
              aria-label={`Quitar una unidad de ${itemName}`}
              className="inline-flex h-11 w-11 items-center justify-center text-shadow/70 hover:text-palm transition-colors"
            >
              <Minus className="h-3 w-3" />
            </motion.button>
            <span className="w-8 text-center text-sm font-medium">
              {item.quantity}
            </span>
            <motion.button
              whileTap={{ scale: 0.9 }}
              onClick={() => {
                if (item.quantity < item.stock) {
                  updateQuantity(item.id, item.quantity + 1);
                }
              }}
              disabled={item.quantity >= item.stock}
              aria-label={`Agregar una unidad de ${itemName}`}
              className="inline-flex h-11 w-11 items-center justify-center text-shadow/70 hover:text-palm disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <Plus className="h-3 w-3" />
            </motion.button>
          </div>

          {/* Price */}
          <span className="font-serif text-lg tabular-nums text-ink">
            {formatARS(Number(item.price) * item.quantity)}
          </span>
        </div>
      </div>

      {/* Remove Button */}
      <motion.button
        whileHover={{ scale: 1.1, color: "#dc2626" }}
        whileTap={{ scale: 0.9 }}
        onClick={handleRemove}
        className="inline-flex h-11 w-11 items-center justify-center text-shadow/70 hover:text-red-600 transition-colors"
        aria-label={`Eliminar ${itemName} del carrito`}
      >
        <Trash2 className="h-4 w-4" />
      </motion.button>
    </motion.div>
  );
}

// Human-Core: Empty state ilustrado
function EmptyCart({ onClose }: { onClose: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center h-full px-8 text-center">
      <motion.div
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="mb-6 flex h-32 items-end justify-center"
      >
        <PackGlyph grams={3000} filled={false} maxHeight={120} />
      </motion.div>

      <motion.h3
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="font-serif text-3xl text-ink mb-2"
      >
        Tu carrito está vacío
      </motion.h3>

      <motion.p
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="text-stone-700 mb-8 max-w-xs"
      >
        Mirá las yerbas y elegí la tuya: cuanto más grande el paquete, menos pagás el kilo.
      </motion.p>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
      >
        <Link
          href="/productos"
          onClick={onClose}
          className="inline-flex min-h-12 items-center gap-2 bg-ink text-label px-6 py-3 rounded-md font-bold hover:bg-monte-800 transition-colors"
        >
          Ver productos
          <ArrowRight className="h-4 w-4" />
        </Link>
      </motion.div>
    </div>
  );
}

// Systems-Oriented: Free shipping progress bar
function FreeShippingProgress({
  current,
  threshold,
}: {
  current: number;
  threshold: number;
}) {
  const percentage = Math.min((current / threshold) * 100, 100);
  const remaining = Math.max(threshold - current, 0);
  const isReached = current >= threshold;

  return (
    <div className="rounded-md border border-ink/15 bg-label p-4">
      {isReached ? (
        <motion.div
          initial={{ scale: 0.9 }}
          animate={{ scale: 1 }}
          className="flex items-center gap-3 text-yerba-700"
        >
          <div className="w-10 h-10 bg-monte-100 rounded-full flex items-center justify-center">
            <Package className="h-5 w-5 text-monte-700" />
          </div>
          <div>
            <p className="font-medium">¡Tenés envío gratis!</p>
            <p className="text-sm">Tu compra llega sin costo</p>
          </div>
        </motion.div>
      ) : (
        <>
          <div className="flex justify-between text-sm mb-2">
            <span className="text-stone-700">Te faltan</span>
            <span className="font-semibold text-yerba-700">
              {formatARS(remaining)}
            </span>
          </div>
          <p className="text-xs text-shadow/75 mb-3">
            para obtener envío gratis
          </p>

          {/* Progress Bar - Human-Core: Animación fluida */}
          <div className="h-2 bg-canchada-300 rounded-full overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${percentage}%` }}
              transition={{ duration: 0.8, ease: "easeOut" }}
              className="h-full bg-monte-600 rounded-full"
            />
          </div>
        </>
      )}
    </div>
  );
}

// Main Drawer Component
export function CartDrawer() {
  const { items, isOpen, closeCart } = useCartStore();
  const { data: settings } = useStoreSettings();
  // Sin configuración cargada no se promete envío gratis: mostrar un umbral
  // inventado y después cobrar el envío es peor que no mostrar nada. Un umbral
  // de 0 es envío gratis desactivado y el server tampoco lo aplica.
  const freeShippingThreshold = settings?.freeShippingThreshold ?? 0;
  // Radix devuelve el foco a su Dialog.Trigger, pero el botón que abre el
  // carrito vive en el header: se guarda al abrir para devolverle el foco.
  const openerRef = useRef<HTMLElement | null>(null);

  // En el celular el toast de "agregado" queda arriba de todo y tapa el título
  // y el botón de cerrar del carrito. Con el carrito abierto ya no hace falta.
  useEffect(() => {
    if (isOpen) toast.dismiss();
  }, [isOpen]);

  const total = items.reduce(
    (sum, item) => sum + Number(item.price) * item.quantity,
    0,
  );
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  // Radix pone el drawer en un portal y se encarga del foco atrapado, Escape,
  // clic afuera y el bloqueo del scroll. z-[100] lo deja sobre el header (z-[90]).
  return (
    <Dialog.Root
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) closeCart();
      }}
    >
      <AnimatePresence>
        {isOpen && (
          <Dialog.Portal forceMount>
            {/* Backdrop - Human-Core: Fade suave */}
            <Dialog.Overlay forceMount asChild>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[100]"
                aria-hidden="true"
              />
            </Dialog.Overlay>

            {/* Drawer - Human-Core: Slide con resorte natural */}
            <Dialog.Content
              forceMount
              asChild
              aria-describedby={undefined}
              onOpenAutoFocus={() => {
                openerRef.current =
                  document.activeElement as HTMLElement | null;
              }}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                openerRef.current?.focus();
              }}
            >
              <motion.div
                initial={{ x: "100%" }}
                animate={{ x: 0 }}
                exit={{ x: "100%" }}
                transition={{
                  type: "spring",
                  damping: 30,
                  stiffness: 300,
                  mass: 0.8,
                }}
                className="fixed inset-y-0 right-0 h-full w-full max-w-none bg-ground shadow-[-20px_0_40px_-20px_rgba(28,42,28,0.5)] z-[100] flex flex-col sm:max-w-md"
                aria-modal="true"
              >
                {/* Header */}
                <div className="relative flex items-center justify-between bg-label p-6 pb-7">
                  <span aria-hidden="true" className="greca absolute inset-x-0 bottom-0 h-4 text-ink" />
                  <div className="flex items-center gap-3">
                    <ShoppingBag className="h-6 w-6 text-ink" />
                    <Dialog.Title className="font-serif text-2xl text-ink">
                      Tu carrito
                    </Dialog.Title>
                    {itemCount > 0 && (
                      <span className="bg-tierra-600 text-label text-xs font-bold px-2 py-1 rounded-full">
                        {itemCount}
                      </span>
                    )}
                  </div>

                  <motion.button
                    whileHover={{ scale: 1.1, rotate: 90 }}
                    whileTap={{ scale: 0.9 }}
                    onClick={closeCart}
                    className="inline-flex h-11 w-11 items-center justify-center text-shadow/60 hover:text-shadow transition-colors"
                    aria-label="Cerrar carrito"
                  >
                    <X className="h-6 w-6" />
                  </motion.button>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto">
                  {items.length === 0 ? (
                    <EmptyCart onClose={closeCart} />
                  ) : (
                    <div className="p-4 space-y-4">
                      {/* Free Shipping Progress - Generative UI */}
                      {freeShippingThreshold > 0 && (
                        <FreeShippingProgress
                          current={total}
                          threshold={freeShippingThreshold}
                        />
                      )}

                      {/* Cart Items */}
                      <AnimatePresence mode="popLayout">
                        {items.map((item, index) => (
                          <CartItem key={item.id} item={item} index={index} />
                        ))}
                      </AnimatePresence>
                    </div>
                  )}
                </div>

                {/* Footer - Systems-Oriented: Checkout directo */}
                {items.length > 0 && (
                  <motion.div
                    initial={{ y: 20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: 0.2 }}
                    className="bg-label border-t border-ink/15 p-4 sm:p-6 space-y-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
                  >
                    {/* Subtotal */}
                    <div className="flex justify-between items-center">
                      <span className="text-stone-700">Subtotal</span>
                      <span className="font-serif text-3xl tabular-nums text-ink">
                        {formatARS(total)}
                      </span>
                    </div>

                    {/* Brand Brick compacto */}
                    <BrandBrick variant="compact" />

                    <p className="text-xs text-shadow/75">
                      Envío y descuentos calculados en el checkout
                    </p>

                    {/* Checkout Button */}
                    <Link
                      href="/checkout"
                      onClick={closeCart}
                      className="w-full min-h-12 bg-ink text-label py-4 rounded-md font-bold text-lg flex items-center justify-center gap-2 hover:bg-monte-800 transition-colors"
                    >
                      Finalizar compra
                      <ArrowRight className="h-5 w-5" />
                    </Link>

                    {/* Continue Shopping */}
                    <button
                      onClick={closeCart}
                      className="w-full min-h-11 text-stone-700 hover:text-ink font-bold underline-offset-4 hover:underline transition-colors"
                    >
                      Seguir comprando
                    </button>
                  </motion.div>
                )}
              </motion.div>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
