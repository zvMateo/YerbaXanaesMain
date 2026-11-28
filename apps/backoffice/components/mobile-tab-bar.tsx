"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Home, Menu, Package, Plus, ShoppingCart } from "lucide-react";
import { useOrders } from "@/hooks/use-orders";
import { CreateOrderModal } from "@/components/create-order-modal";

const tabClass = (active: boolean) =>
  `relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
    active ? "text-yerba-700" : "text-stone-500"
  }`;

/**
 * Bottom navigation for phones: the owner's daily jobs within thumb reach.
 * "Venta" opens the manual-sale sheet on top of any page; "Más" opens the
 * full menu drawer.
 */
export function MobileTabBar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const pathname = usePathname();
  const { data: orders = [] } = useOrders();
  const [isSaleOpen, setIsSaleOpen] = useState(false);

  const ordersToShip = orders.filter(
    (o) => o.status === "PAID" || o.status === "PROCESSING",
  ).length;

  return (
    <>
      <nav
        aria-label="Navegación principal"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 pb-[env(safe-area-inset-bottom,0px)] backdrop-blur lg:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5">
          <Link href="/" className={tabClass(pathname === "/")}>
            <Home className="h-5 w-5" aria-hidden />
            Inicio
          </Link>
          <Link
            href="/ordenes"
            className={tabClass(pathname.startsWith("/ordenes"))}
          >
            <span className="relative">
              <ShoppingCart className="h-5 w-5" aria-hidden />
              {ordersToShip > 0 && (
                <span className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-red-500 px-1 text-center text-[10px] font-semibold leading-4 text-white">
                  {ordersToShip}
                </span>
              )}
            </span>
            Pedidos
            {ordersToShip > 0 && (
              <span className="sr-only">, {ordersToShip} para despachar</span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setIsSaleOpen(true)}
            className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-yerba-700"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-yerba-600 text-white shadow-md">
              <Plus className="h-5 w-5" aria-hidden />
            </span>
            Venta
          </button>
          <Link
            href="/productos"
            className={tabClass(pathname.startsWith("/productos"))}
          >
            <Package className="h-5 w-5" aria-hidden />
            Productos
          </Link>
          <button type="button" onClick={onOpenMenu} className={tabClass(false)}>
            <Menu className="h-5 w-5" aria-hidden />
            Más
          </button>
        </div>
      </nav>

      {/* Mounted only while open: the sheet loads the product list. */}
      {isSaleOpen && (
        <CreateOrderModal isOpen onClose={() => setIsSaleOpen(false)} />
      )}
    </>
  );
}
