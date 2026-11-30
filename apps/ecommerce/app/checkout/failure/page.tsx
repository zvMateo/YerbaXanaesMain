import type { Metadata } from "next";
import Link from "next/link";
import { XCircle, RefreshCw, MessageCircle } from "lucide-react";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { whatsappUrl } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Pago no completado",
  robots: { index: false, follow: false },
};

// Llega acá desde el back_url de falla de Mercado Pago. La página no consulta
// el pago, así que no afirma nada sobre cobros: solo ofrece reintentar y
// contactar con la referencia del pedido.
export default async function CheckoutFailurePage({
  searchParams,
}: {
  searchParams: Promise<{ orderId?: string | string[] }>;
}) {
  const { orderId: rawOrderId } = await searchParams;
  const orderId = typeof rawOrderId === "string" ? rawOrderId : undefined;
  const reference = orderId ? `#${orderId.slice(0, 8).toUpperCase()}` : null;

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-1 bg-cream px-4 py-12 sm:py-16">
        <div className="max-w-lg w-full mx-auto bg-card border border-border rounded-2xl p-6 sm:p-8 text-center">
          <div className="w-20 h-20 rounded-full bg-danger/10 text-danger flex items-center justify-center mx-auto mb-6">
            <XCircle className="w-10 h-10" aria-hidden="true" />
          </div>

          <h1 className="font-serif text-3xl font-bold text-shadow text-balance mb-3">
            No pudimos completar tu pago
          </h1>
          <p className="text-shadow/80 mb-6">
            Podés intentarlo de nuevo con el mismo medio de pago o con otro.
          </p>

          {reference && (
            <div className="bg-cream/70 border border-border rounded-xl p-4 mb-6">
              <p className="text-sm text-shadow/75 mb-1">Referencia del pedido</p>
              <p className="text-xl font-mono font-semibold text-shadow break-all">
                {reference}
              </p>
            </div>
          )}

          <div className="text-left bg-muted/60 rounded-xl p-4 mb-6">
            <h2 className="text-sm font-semibold text-shadow mb-2">
              Motivos frecuentes
            </h2>
            <ul className="text-sm text-shadow/80 space-y-1 list-disc ps-5">
              <li>Fondos o límite insuficientes en la tarjeta</li>
              <li>Datos de la tarjeta incorrectos</li>
              <li>El banco rechazó la operación</li>
              <li>El pago se canceló antes de terminar</li>
            </ul>
          </div>

          <p className="text-sm text-shadow/80 mb-8">
            Si ves un cobro en tu cuenta o tarjeta, escribinos con la referencia
            y lo revisamos.
          </p>

          <div className="space-y-3">
            <Link
              href="/checkout"
              className="flex min-h-11 items-center justify-center gap-2 w-full bg-palm text-white px-6 py-3 rounded-full font-semibold hover:bg-yerba-700 transition-colors"
            >
              <RefreshCw className="w-5 h-5" aria-hidden="true" />
              Reintentar el pago
            </Link>
            <a
              href={whatsappUrl(
                reference
                  ? `Hola, tuve un problema al pagar mi pedido. Referencia: ${orderId?.slice(0, 64)}`
                  : "Hola, tuve un problema al pagar mi pedido en la web.",
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-11 items-center justify-center gap-2 w-full border border-shadow/40 text-shadow px-6 py-3 rounded-full font-semibold hover:border-palm hover:text-yerba-700 transition-colors"
            >
              <MessageCircle className="w-5 h-5" aria-hidden="true" />
              Escribinos por WhatsApp
            </a>
            <Link
              href="/"
              className="flex min-h-11 items-center justify-center w-full text-shadow/80 px-6 py-3 rounded-full font-medium hover:text-shadow transition-colors"
            >
              Volver al inicio
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
