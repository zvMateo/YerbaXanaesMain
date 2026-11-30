import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Product } from "@repo/types";
import { HeroBuyBox } from "@/components/home/hero-buy-box";
import { formatARS } from "@/lib/format-ars";

/**
 * Opening band: monte green owns the first screen. The claim is the shop's
 * confirmed truth (agroecological yerba from a Misiones producer, packed in
 * Villa del Rosario, cheaper per kilo in bigger packs) and the featured
 * yerba sits beside it as a working buy box.
 *
 * `freeShippingFrom`: the store setting, or null when there is no free
 * shipping (or it failed to load): then nothing is promised.
 */
export function Hero({
  freeShippingFrom,
  featured,
}: {
  freeShippingFrom: number | null;
  featured: Product | null;
}) {
  const facts = [
    "Del productor a tu mate, sin intermediarios",
    "Paquetes de 500 g a 3 kg",
    "Retiro en Villa del Rosario o envío a todo el país",
    ...(freeShippingFrom !== null
      ? [`Envío gratis desde ${formatARS(freeShippingFrom)}`]
      : []),
  ];

  return (
    <section className="bg-monte-800 text-white" data-surface="dark">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 pb-10 pt-8 sm:px-6 sm:pt-12 lg:grid-cols-12 lg:items-center lg:gap-12 lg:px-8 lg:py-16">
        <div className="lg:col-span-7">
          <h1 className="font-serif text-[clamp(2.4rem,7.2vw,5.25rem)] font-extrabold leading-[0.95]">
            Yerba agroecológica de Misiones, directo del productor.
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-monte-100 sm:text-xl">
            La fraccionamos nosotros en Villa del Rosario, Córdoba. Cuanto más
            llevás, menos pagás el kilo.
          </p>
          <ul className="mt-6 grid gap-2 text-[0.95rem] text-white/90 sm:grid-cols-2 sm:gap-x-6">
            {facts.map((fact) => (
              <li key={fact} className="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className="mt-[0.45rem] h-2 w-2 shrink-0 rounded-full bg-tierra-300"
                />
                {fact}
              </li>
            ))}
          </ul>
          <Link
            href="/productos"
            className="mt-7 hidden min-h-11 items-center gap-2 font-semibold text-white underline decoration-tierra-300 decoration-2 underline-offset-8 hover:text-tierra-200 lg:inline-flex"
          >
            Ver toda la tienda
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>

        <div className="lg:col-span-5">
          {featured ? (
            <HeroBuyBox product={featured} />
          ) : (
            <Link
              href="/productos"
              className="flex min-h-12 items-center justify-center gap-2 rounded-lg bg-white px-6 font-semibold text-ink"
            >
              Ver las yerbas
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
