import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Product } from "@repo/types";
import { formatARS } from "@/lib/format-ars";
import { HeroBuyBox } from "@/components/home/hero-buy-box";

/**
 * Opening screen on the logo's paper. A photo of the yerba takes the whole
 * width first (the pala close-up while the horizontal lineup is pending); for
 * now it is the best real shot we have. Under it, the pitch and the featured
 * yerba's pack label buy box share one band, so the repeat buyer can pick a
 * size and add without leaving the first screen.
 *
 * `freeShippingFrom`: the store setting, or null when there is no free
 * shipping (or it failed to load): then nothing is promised.
 * `featured`: the yerba shown in the buy box, or null when none is in stock.
 */
export function Hero({
  freeShippingFrom,
  featured,
}: {
  freeShippingFrom: number | null;
  featured: Product | null;
}) {
  return (
    <section className="bg-ground text-ink">
      <div className="relative h-[50svh] min-h-[19rem] max-h-[34rem] w-full overflow-hidden sm:h-[56svh] lg:h-[47vh] lg:max-h-[40rem]">
        <Image
          src="/brand/hero.jpg"
          alt="Yerba mate agroecológica en una pala de acero, con el verde del yerbal de fondo"
          fill
          sizes="100vw"
          className="object-cover object-[50%_20%]"
          priority
        />
      </div>

      <div className="mx-auto grid max-w-7xl gap-x-12 gap-y-5 px-4 pb-8 pt-6 sm:px-6 lg:grid-cols-12 lg:items-center lg:px-8 lg:pb-10">
        <h1 className="font-serif text-[clamp(2.2rem,4.4vw,3.75rem)] leading-[1.04] lg:col-span-7 lg:col-start-1 lg:row-start-1">
          Yerba agroecológica{" "}
          <span className="text-tierra-600">
            de Misiones, directo del productor.
          </span>
        </h1>

        {featured && (
          <div className="lg:col-span-5 lg:col-start-8 lg:row-span-2 lg:row-start-1 lg:self-center">
            <HeroBuyBox product={featured} />
          </div>
        )}

        <div className="lg:col-span-7 lg:col-start-1 lg:row-start-2">
          <p className="max-w-md text-lg leading-relaxed text-stone-700">
            La fraccionamos en Villa del Rosario, Córdoba. Cuanto más llevás,
            menos pagás el kilo.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link
              href="/productos"
              className="inline-flex min-h-12 items-center gap-2 rounded-md bg-ink px-6 font-bold text-label hover:bg-monte-800"
            >
              Ver las yerbas
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Link>
            <p className="font-hand text-lg text-tierra-700">
              {freeShippingFrom !== null
                ? `Envío gratis desde ${formatARS(freeShippingFrom)}`
                : "Retiro en el local o envío a todo el país"}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
