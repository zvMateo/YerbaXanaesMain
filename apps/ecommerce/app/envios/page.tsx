import type { Metadata } from "next";
import Link from "next/link";
import { StaticPageShell } from "@/components/static-page-shell";
import { getFreeShippingThreshold } from "@/lib/api";
import { brand, shippingWhatsappUrl, whatsappUrl } from "@/lib/brand";
import { formatARS } from "@/lib/format-ars";

export const metadata: Metadata = {
  title: "Envíos",
  description:
    "Envíos a todo el país con Correo Argentino y retiro. Información de plazos y costos de YerbaXanaes.",
};

export default async function EnviosPage() {
  const freeShippingFrom = await getFreeShippingThreshold();

  return (
    <StaticPageShell
      title="Envíos"
      description="Llegamos a todo el país. Cotizamos con Correo Argentino en el checkout."
    >
      <div className="space-y-8 text-stone-700 leading-relaxed not-prose">
        <section>
          <h2 className="font-serif text-2xl font-bold text-stone-900 mb-3">
            Modalidades
          </h2>
          <ul className="list-disc pl-5 space-y-2">
            <li>
              <strong>Envío a domicilio</strong> — cotizado en tiempo real con
              Correo Argentino según tu código postal y el peso del pedido.
            </li>
            <li>
              <strong>Retiro en sucursal de Correo</strong> — elegís la sucursal
              en el checkout cuando la cotización lo permite.
            </li>
            <li>
              <strong>Retiro en punto de origen</strong> — coordinamos por
              WhatsApp si preferís retirar en {brand.city}, {brand.region}.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="font-serif text-2xl font-bold text-stone-900 mb-3">
            Costos y plazos
          </h2>
          <p>
            El costo y el plazo estimados se calculan al finalizar la compra,
            con tu código postal. Pueden variar según zona, peso del paquete y
            el servicio de Correo disponible.
          </p>
          {freeShippingFrom !== null && (
            <p className="mt-3">
              Si tu compra llega a {formatARS(freeShippingFrom)} en productos,
              el envío a domicilio o a sucursal no tiene cargo. Lo ves aplicado
              en el checkout antes de pagar.
            </p>
          )}
        </section>

        <section>
          <h2 className="font-serif text-2xl font-bold text-stone-900 mb-3">
            Si no aparece cotización
          </h2>
          <p>
            A veces la API de Correo no devuelve tarifa para un CP. En ese caso
            podés{" "}
            <a
              href={shippingWhatsappUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="text-yerba-700 font-medium hover:underline"
            >
              cotizar por WhatsApp
            </a>{" "}
            y te armamos el envío a mano.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-2xl font-bold text-stone-900 mb-3">
            Seguimiento
          </h2>
          <p>
            Cuando despachamos, te compartimos el número de seguimiento por el
            canal de contacto del pedido (email o WhatsApp). Si tenés dudas:{" "}
            <a
              href={whatsappUrl("Hola, consulto por el seguimiento de mi pedido")}
              target="_blank"
              rel="noopener noreferrer"
              className="text-yerba-700 font-medium hover:underline"
            >
              {brand.whatsappDisplay}
            </a>
            .
          </p>
        </section>

        <p className="text-sm text-stone-500">
          Más info en{" "}
          <Link href="/faq" className="text-yerba-700 hover:underline">
            Preguntas frecuentes
          </Link>{" "}
          o{" "}
          <Link href="/contacto" className="text-yerba-700 hover:underline">
            Contacto
          </Link>
          .
        </p>
      </div>
    </StaticPageShell>
  );
}
