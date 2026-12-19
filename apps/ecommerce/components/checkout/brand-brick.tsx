"use client";

import type { LucideIcon } from "lucide-react";
import { CreditCard, Receipt, Wallet } from "lucide-react";
import { MercadoPagoLogo } from "@/components/checkout/mercado-pago-logo";

/**
 * Brand Brick — muestra los medios de pago aceptados con la marca Mercado Pago.
 * Se usa en la página de producto y en el carrito para generar confianza antes
 * de que el usuario llegue al checkout.
 */

interface BrandBrickProps {
  /** Variante compacta para el carrito; full para la página de producto */
  variant?: "compact" | "full";
}

export function BrandBrick({ variant = "full" }: BrandBrickProps) {
  if (variant === "compact") {
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-shadow/75">
        <span>Pagá con</span>
        <span className="flex items-center gap-2">
          <MercadoPagoLogo
            variant="horizontal"
            className="h-6 w-auto max-w-24 object-contain"
          />
        </span>
        <span>tarjeta, billetera o efectivo</span>
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-md border border-ink/15 bg-label p-4">
      {/* Mercado Pago */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <MercadoPagoLogo variant="horizontal" className="h-6 w-auto" />
          <span className="text-sm font-bold text-ink">
            Mercado Pago
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <PaymentBadge label="Tarjeta de crédito" icon={CreditCard} />
          <PaymentBadge label="Tarjeta de débito" icon={CreditCard} />
          <PaymentBadge label="Dinero en cuenta" icon={Wallet} />
          <PaymentBadge label="Rapipago" icon={Receipt} />
          <PaymentBadge label="Pago Fácil" icon={Receipt} />
        </div>
      </div>

      <p className="text-xs text-shadow/75">
        Pago seguro y encriptado · Sin salir del sitio
      </p>
    </div>
  );
}

function PaymentBadge({ label, icon: Icon }: { label: string; icon: LucideIcon }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-ink/20 bg-ground/60 px-2.5 py-1 text-xs text-stone-700">
      <Icon className="h-3.5 w-3.5 text-monte-600" aria-hidden="true" />
      {label}
    </span>
  );
}
