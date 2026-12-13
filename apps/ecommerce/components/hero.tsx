import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Leaf } from "lucide-react";
import type { Product } from "@repo/types";
import { HeroBuyBox } from "@/components/home/hero-buy-box";
import { GrecaFrame } from "@/components/home/greca-frame";
import { formatARS } from "@/lib/format-ars";

/**
 * Opening screen on the logo's paper. The claim is the shop's confirmed
 * truth (agroecological yerba from a Misiones producer, packed in Villa del
 * Rosario, cheaper per kilo in bigger packs); the featured yerba's pack
 * label sits under it as a working buy box, and the real photos lead on the
 * right inside the greca.
 *
 * One grid, two orders: on phones it reads claim, framed photo with the mate
 * print, label, facts; from lg up the photo takes the right column across
 * every row. The photo is portrait, so phones get a 4:3 frame (a 2:1 strip
 * cropped the pala away) and the print stays inside the viewport edge.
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
    "Del productor a tu mate",
    "Paquetes de 500 g a 3 kg",
    freeShippingFrom !== null
      ? `Envío gratis desde ${formatARS(freeShippingFrom)}`
      : "Retiro o envío a todo el país",
  ];

  return (
    <section className="bg-ground text-ink">
      <div className="mx-auto grid max-w-7xl gap-x-14 gap-y-6 px-4 pb-14 pt-7 sm:px-6 sm:pt-10 lg:grid-cols-12 lg:grid-rows-[auto_auto_1fr] lg:gap-y-7 lg:px-8 lg:pb-20 lg:pt-12">
        <div className="lg:col-span-6 lg:row-start-1">
          <h1 className="font-serif text-[clamp(2.3rem,4.6vw,3.9rem)] leading-[1.04]">
            Yerba agroecológica{" "}
            <span className="text-tierra-600">de Misiones, directo del productor.</span>
          </h1>
          <p className="mt-4 max-w-xl text-lg leading-relaxed text-stone-700 sm:text-xl">
            La fraccionamos nosotros en Villa del Rosario, Córdoba. Cuanto más
            llevás, menos pagás el kilo.
          </p>
        </div>

        {/* The real photos, framed like the logo frames its mate. */}
        <div className="relative lg:col-span-6 lg:col-start-7 lg:row-span-3 lg:row-start-1">
          <figure className="relative lg:ml-auto lg:w-[86%]">
            <GrecaFrame className="aspect-[4/3] sm:aspect-[3/2] lg:aspect-[4/5]">
              <Image
                src="/brand/hero.jpg"
                alt="Yerba mate de cerca, hoja y palo, en una pala de acero"
                fill
                sizes="(min-width: 1024px) 40vw, 92vw"
                className="object-cover object-[50%_40%] sm:object-[50%_35%] lg:object-[50%_45%]"
                priority
              />
            </GrecaFrame>
            <figcaption className="mt-2 hidden text-right font-hand text-xl text-tierra-700 lg:block">
              La yerba, de cerca
            </figcaption>
            {/* The mate print overlaps the frame's lower-left corner. On
                phones it tucks inside the page gutter instead of hanging
                off-canvas, and stays small enough to leave the pala read. */}
            <div className="absolute -left-2 bottom-5 w-[34%] max-w-[140px] bg-label p-2 pb-2.5 shadow-[0_18px_34px_-16px_rgba(28,42,28,0.55)] sm:-left-4 sm:bottom-8 sm:w-[30%] lg:-left-[16%] lg:bottom-12 lg:w-[40%] lg:max-w-none lg:p-2.5 lg:pb-3">
              <div className="relative aspect-[3/4] overflow-hidden">
                <Image
                  src="/brand/nosotros.jpg"
                  alt="Mate con bombilla y termo, al aire libre"
                  fill
                  sizes="(min-width: 1024px) 16vw, 30vw"
                  className="object-cover"
                />
              </div>
              <p className="mt-1.5 text-center font-hand text-base leading-snug text-ink lg:mt-2 lg:text-lg">
                Lista para la ronda
              </p>
            </div>
          </figure>
        </div>

        <ul className="flex flex-wrap gap-x-5 gap-y-1.5 font-hand text-lg text-monte-700 max-lg:order-last lg:col-span-6 lg:row-start-2">
          {facts.map((fact) => (
            <li key={fact} className="inline-flex items-center gap-1.5">
              <Leaf className="h-4 w-4 text-monte-500" aria-hidden="true" />
              {fact}
            </li>
          ))}
        </ul>

        <div className="lg:col-span-6 lg:row-start-3 lg:self-start">
          {featured ? (
            <HeroBuyBox product={featured} />
          ) : (
            <Link
              href="/productos"
              className="inline-flex min-h-12 items-center gap-2 rounded-md bg-ink px-6 font-bold text-label hover:bg-monte-800"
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
