import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { GrecaFrame } from "@/components/home/greca-frame";
import { PackImage } from "@/components/home/pack-image";
import { AgroSection, OriginRoute } from "@/components/home/sections";
import { brand } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Cómo trabajamos",
  description:
    "Yerba agroecológica de un productor de Misiones, comprada directo y fraccionada por nosotros en Villa del Rosario, Córdoba.",
  openGraph: {
    title: "Cómo trabajamos | YerbaXanaes",
    description:
      "Yerba agroecológica de Misiones, fraccionada por nosotros en Villa del Rosario, Córdoba.",
  },
};

const CONTAINER = "mx-auto max-w-7xl px-4 sm:px-6 lg:px-8";

// The pack sizes the shop assembles (PRODUCT.md: 500 g, 1 kg, 2 kg, 3 kg).
const PACKS = [
  { label: "500 g", grams: 500 },
  { label: "1 kg", grams: 1000 },
  { label: "2 kg", grams: 2000 },
  { label: "3 kg", grams: 3000 },
];

/**
 * Only confirmed facts (PRODUCT.md): the producer in Misiones grows it
 * agroecologically on their own land, the shop buys direct and packs it in
 * Villa del Rosario, and ships or hands it over at the shop. The shop's own
 * origin story is not told until the owner writes it.
 */
export default function NosotrosPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-1">
        <section className="bg-ground text-ink">
          <div className={`${CONTAINER} grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-12 lg:gap-16 lg:py-20`}>
            <div className="lg:col-span-7">
              <h1 className="font-serif text-[clamp(2.4rem,5vw,4.25rem)] leading-[1.04]">
                Yerba de un productor de Misiones,{" "}
                <span className="text-tierra-600">armada por nosotros.</span>
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-stone-700 sm:text-xl">
                Se la compramos directo a quien la cultiva y la cosecha, y la
                fraccionamos acá, en Villa del Rosario, Córdoba.
              </p>
              <p className="mt-4 max-w-xl leading-relaxed text-stone-700">
                No somos un depósito anónimo: cada bolsa la armamos nosotros,
                sabiendo que del otro lado hay alguien esperándola para tomar
                un buen mate.
              </p>
            </div>
            <figure className="lg:col-span-5">
              <GrecaFrame className="aspect-[4/5] sm:aspect-[4/3] lg:aspect-[4/5]">
                <Image
                  src="/brand/nosotros-mate.jpg"
                  alt="Con un mate en una mano y una bolsa de YerbaXanaes en la otra"
                  fill
                  sizes="(min-width: 1024px) 36vw, 92vw"
                  className="object-cover object-[50%_32%]"
                  priority
                />
              </GrecaFrame>
              <figcaption className="mt-2 text-right font-hand text-xl text-tierra-700">
                Bolsa en mano, mate listo
              </figcaption>
            </figure>
          </div>
        </section>

        <OriginRoute />

        <AgroSection showLink={false} />

        <section className="bg-ground py-16 sm:py-24" aria-labelledby="packs-title">
          <div className={`${CONTAINER} grid gap-10 lg:grid-cols-12 lg:items-end`}>
            <div className="lg:col-span-5">
              <h2 id="packs-title" className="font-serif text-4xl text-ink sm:text-5xl">
                La fraccionamos nosotros
              </h2>
              <p className="mt-5 max-w-prose text-lg leading-relaxed text-stone-700">
                Recibimos la yerba del productor y la armamos en paquetes de
                cuatro tamaños. Cuanto más grande el paquete, menos pagás el
                kilo.
              </p>
            </div>
            <ul className="flex items-end justify-between gap-4 border-b-2 border-ink pb-4 sm:justify-start sm:gap-10 lg:col-span-7">
              {PACKS.map((pack) => (
                <li key={pack.label} className="flex flex-col items-center gap-2">
                  <PackImage grams={pack.grams} maxHeight={104} />
                  <span className="font-hand text-xl text-ink">{pack.label}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="bg-label py-16 sm:py-24" aria-labelledby="visit-title">
          <div className={`${CONTAINER} grid items-center gap-10 md:grid-cols-12 lg:gap-16`}>
            <div className="md:col-span-7 md:col-start-6 md:row-start-1">
              <h2 id="visit-title" className="font-serif text-4xl text-ink sm:text-5xl">
                Retirala o te la mandamos
              </h2>
              <p className="mt-5 max-w-prose text-lg leading-relaxed text-stone-700">
                Podés pasar a buscarla por {brand.locationLabel} ({brand.hours}),
                o te la mandamos por Correo Argentino a tu casa o a una
                sucursal, en cualquier punto del país.
              </p>
              <div className="mt-8 flex flex-col items-start gap-3">
                <Link
                  href="/productos"
                  className="inline-flex min-h-12 items-center gap-2 rounded-md bg-ink px-6 font-bold text-label hover:bg-monte-800"
                >
                  Ver las yerbas
                  <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </Link>
                <Link
                  href="/envios"
                  className="inline-flex min-h-11 items-center gap-2 font-bold text-ink underline decoration-tierra-600 decoration-2 underline-offset-8 hover:text-tierra-700"
                >
                  Todo sobre envíos y retiro
                </Link>
              </div>
            </div>
            {/* A loose print, like the mate print in the home hero. */}
            <figure className="mx-auto w-full max-w-sm bg-ground p-2.5 pb-3 shadow-[0_18px_34px_-16px_rgba(28,42,28,0.55)] md:col-span-5 md:col-start-1 md:row-start-1">
              <div className="relative aspect-[3/4] overflow-hidden">
                <Image
                  src="/brand/nosotros-bolsas.jpg"
                  alt="Con una bolsa de YerbaXanaes en alto y otra en la mano"
                  fill
                  sizes="(min-width: 768px) 24rem, 92vw"
                  className="object-cover object-[50%_30%]"
                />
              </div>
              <figcaption className="mt-2 text-center font-hand text-xl text-ink">
                Así te llega
              </figcaption>
            </figure>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
