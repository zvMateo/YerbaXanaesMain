"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShoppingCart, Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "motion/react";
import { useCartStore } from "@/stores/cart-store";
import { cn } from "@/lib/utils";
import { BrandSeal } from "@/components/brand-seal";
import { brand } from "@/lib/brand";
import { useMounted } from "@/hooks/use-mounted";

const NAV_LINKS = [
  { href: "/", label: "Inicio" },
  { href: "/productos", label: "Productos" },
  { href: "/envios", label: "Envíos" },
  { href: "/nosotros", label: "Nosotros" },
  { href: "/contacto", label: "Contacto" },
];

export function Header() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const mounted = useMounted();
  const { items, toggleCart } = useCartStore();
  const pathname = usePathname();

  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  function isActive(href: string) {
    if (href === "/") return pathname === "/";
    return pathname.startsWith(href);
  }

  // Cerrar el menu al navegar. Va durante el render y no en un efecto: un
  // efecto alcanza a pintar el menu abierto sobre la pagina nueva.
  const [lastPathname, setLastPathname] = useState(pathname);
  if (pathname !== lastPathname) {
    setLastPathname(pathname);
    setIsMenuOpen(false);
  }

  useEffect(() => {
    if (!isMenuOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isMenuOpen]);

  // Shrink the bar and the seal once the page leaves the very top, so the
  // hero opens with a roomier logo and the header gives room back on scroll.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const mobileMenu =
    mounted &&
    createPortal(
      <AnimatePresence>
        {isMenuOpen && (
          <>
            <motion.div
              key="nav-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className={cn(
                "fixed inset-0 z-[70] bg-shadow/40 lg:hidden",
                scrolled ? "top-14" : "top-20",
              )}
              onClick={() => setIsMenuOpen(false)}
              aria-hidden="true"
            />
            <motion.div
              id="mobile-menu"
              key="nav-sheet"
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.2 }}
              className={cn(
                "fixed inset-x-0 bottom-0 z-[80] overflow-y-auto bg-cream lg:hidden",
                scrolled ? "top-14" : "top-20",
              )}
              role="dialog"
              aria-modal="true"
              aria-label="Menú"
            >
              <nav
                className="flex flex-col px-4 py-4"
                aria-label="Navegación móvil"
              >
                {NAV_LINKS.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    aria-current={isActive(link.href) ? "page" : undefined}
                    className={cn(
                      "flex items-center min-h-11 px-3 rounded-lg font-medium transition-colors",
                      isActive(link.href)
                        ? "text-yerba-700 bg-muted"
                        : "text-shadow/80 hover:text-yerba-700 hover:bg-muted",
                    )}
                    onClick={() => setIsMenuOpen(false)}
                  >
                    {link.label}
                  </Link>
                ))}
              </nav>
              <div className="mx-4 mb-8 rounded-xl border border-border bg-card p-4 text-sm text-shadow/80">
                <p className="font-medium text-shadow">Retiro en origen</p>
                <p className="mt-1 leading-relaxed">{brand.locationLabel}</p>
                <div className="mt-3 flex flex-col gap-1">
                  <Link
                    href="/envios"
                    className="inline-flex min-h-11 items-center text-yerba-700 font-semibold"
                    onClick={() => setIsMenuOpen(false)}
                  >
                    Envíos y retiro
                  </Link>
                  <Link
                    href="/contacto"
                    className="inline-flex min-h-11 items-center text-yerba-700 font-semibold"
                    onClick={() => setIsMenuOpen(false)}
                  >
                    Contacto
                  </Link>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>,
      document.body,
    );

  return (
    <>
      {/* The spacer reserves the top-of-page height in the flow; the fixed bar
          shrinks over the content without ever shifting the page, and stays
          put when the mobile menu locks body scroll. */}
      <div aria-hidden="true" className="h-20 lg:h-24" />
      <header className="pointer-events-none fixed inset-x-0 top-0 z-[90]">
        <div
          className={cn(
            "pointer-events-auto border-b bg-ground text-ink transition-[height,border-color] duration-300 ease-out motion-reduce:transition-none",
            scrolled
              ? "h-14 border-ink/10 lg:h-16"
              : "h-20 border-transparent lg:h-24",
          )}
        >
          <div className="container mx-auto h-full px-4 sm:px-6 lg:px-8">
            <div className="grid h-full grid-cols-[1fr_auto_1fr] items-center">
              <div className="flex items-center justify-start">
                <button
                  className="lg:hidden inline-flex h-11 w-11 items-center justify-center text-ink cursor-pointer"
                  onClick={() => setIsMenuOpen((open) => !open)}
                  aria-label={isMenuOpen ? "Cerrar menú" : "Abrir menú"}
                  aria-expanded={isMenuOpen}
                  aria-controls="mobile-menu"
                >
                  {isMenuOpen ? (
                    <X className="h-6 w-6" aria-hidden="true" />
                  ) : (
                    <Menu className="h-6 w-6" aria-hidden="true" />
                  )}
                </button>

                <nav
                  className="hidden lg:flex items-center gap-4 xl:gap-7"
                  aria-label="Navegación principal"
                >
                  {NAV_LINKS.map((link) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      aria-current={isActive(link.href) ? "page" : undefined}
                      className={cn(
                        "inline-flex items-center min-h-11 text-base xl:text-[1.05rem] font-medium transition-colors underline-offset-8 decoration-2",
                        isActive(link.href)
                          ? "text-ink underline decoration-tierra-600"
                          : "text-stone-700 hover:text-ink hover:underline hover:decoration-ink/30",
                      )}
                    >
                      {link.label}
                    </Link>
                  ))}
                </nav>
              </div>

              <Link
                href="/"
                aria-label="YerbaXanaes — Inicio"
                className="inline-flex min-h-11 items-center justify-center px-2"
                onClick={() => setIsMenuOpen(false)}
              >
                {/* Seal only, cropped to its greca ring so its square ground never shows. */}
                <span
                  className={cn(
                    "relative h-12 w-12 shrink-0 overflow-hidden rounded-full transition-transform duration-300 ease-out motion-reduce:transition-none lg:h-16 lg:w-16",
                    scrolled ? "scale-[0.85]" : "scale-[1.2]",
                  )}
                >
                  <BrandSeal
                    size={98}
                    className="absolute left-1/2 top-1/2 hidden h-[98px] w-[98px] max-w-none -translate-x-1/2 -translate-y-1/2 lg:block"
                  />
                  <BrandSeal
                    size={73}
                    className="absolute left-1/2 top-1/2 h-[73px] w-[73px] max-w-none -translate-x-1/2 -translate-y-1/2 lg:hidden"
                  />
                </span>
              </Link>

              <div className="flex items-center justify-end gap-1 sm:gap-2">
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => {
                    setIsMenuOpen(false);
                    toggleCart();
                  }}
                  className="relative inline-flex h-11 w-11 items-center justify-center text-ink hover:text-tierra-700 transition-colors cursor-pointer"
                  aria-label={
                    itemCount > 0
                      ? `Abrir carrito (${itemCount} producto${itemCount !== 1 ? "s" : ""})`
                      : "Abrir carrito"
                  }
                >
                  <ShoppingCart className="h-6 w-6" aria-hidden="true" />

                  <AnimatePresence mode="wait">
                    {itemCount > 0 && (
                      <motion.span
                        key={itemCount}
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        exit={{ scale: 0 }}
                        transition={{
                          type: "spring",
                          stiffness: 500,
                          damping: 25,
                        }}
                        className="absolute top-0.5 right-0.5 h-5 min-w-5 px-1 rounded-full bg-tierra-600 text-label text-xs flex items-center justify-center font-bold"
                        aria-hidden="true"
                      >
                        {itemCount > 9 ? "9+" : itemCount}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </motion.button>
              </div>
            </div>
          </div>
        </div>
        {mobileMenu}
      </header>
    </>
  );
}
