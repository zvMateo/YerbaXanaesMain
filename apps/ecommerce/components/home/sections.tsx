import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Leaf } from "lucide-react";
import type { Category, Product } from "@repo/types";
import { brand } from "@/lib/brand";
import { formatARS } from "@/lib/format-ars";
import { ProductCard } from "@/components/product-card";

const CONTAINER = "mx-auto max-w-7xl px-4 sm:px-6 lg:px-8";

/**
 * Short, confirmed summary of who packs the yerba (PRODUCT.md): bought direct
 * from a Misiones producer, packed in Villa del Rosario. Framed top and bottom
 * by guarda pampa, with the real photo tilted like a print laid on the page.
 * The owner's story is not told here until the owner writes it.
 */
export function AboutBand() {
  return (
    <section
      className="relative overflow-hidden bg-ground text-ink"
      aria-labelledby="about-band-title"
    >
      <span
        aria-hidden="true"
        className="guarda-pampa absolute inset-x-0 top-0 h-8"
      />
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 pb-14 pt-16 sm:px-6 sm:pb-16 sm:pt-20 lg:grid-cols-12 lg:gap-16 lg:px-8">
        <div className="text-center lg:col-span-6">
          <p className="font-hand text-xl text-tierra-700">Sobre nosotros</p>
          <h2
            id="about-band-title"
            className="mt-1 font-serif text-4xl leading-[1.05] sm:text-5xl"
          >
            Directo del productor,{" "}
            <span className="text-tierra-600">armada por nosotros.</span>
          </h2>
          <div aria-hidden="true" className="mx-auto mt-5 h-0.5 w-16 bg-ink" />
          <p className="mx-auto mt-5 max-w-lg text-pretty leading-relaxed text-stone-700">
            Le compramos la yerba a un productor de Misiones que la cultiva y la
            cosecha en su campo, de forma agroecológica. La recibimos en Villa
            del Rosario, Córdoba, y la fraccionamos en paquetes de 500 g a 3 kg.
          </p>
          <Link
            href="/nosotros"
            className="mt-7 inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-ink px-7 font-bold text-ink transition-colors hover:bg-ink hover:text-label"
          >
            Conocé cómo trabajamos
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>

        <figure className="relative z-10 mx-auto w-full max-w-sm -rotate-2 bg-label p-2.5 pb-3 shadow-[0_24px_44px_-20px_rgba(28,42,28,0.55)] sm:max-w-md lg:col-span-6 lg:-my-14 lg:max-w-md">
          <div className="relative aspect-[4/5] overflow-hidden">
            <Image
              src="/brand/nosotros-mate.jpg"
              alt="Con un mate en una mano y una bolsa de YerbaXanaes en la otra"
              fill
              sizes="(min-width: 1024px) 34vw, 90vw"
              className="object-cover object-[50%_30%]"
            />
          </div>
          <figcaption className="mt-2 text-center font-hand text-xl text-ink">
            Bolsa en mano, mate listo
          </figcaption>
        </figure>
      </div>
      <span
        aria-hidden="true"
        className="guarda-pampa relative z-0 block h-8"
      />
    </section>
  );
}

/**
 * Kits and combos inside one label frame, the way Cósmico sets its kits apart:
 * the title breaks the greca line at the top and the products keep their
 * quick add. The band only renders when the catalog has a kit or combo.
 */
export function KitsBand({ kits }: { kits: Product[] }) {
  if (kits.length === 0) return null;
  return (
    <section className="bg-label py-16 sm:py-24" aria-labelledby="kits-title">
      <div className={CONTAINER}>
        <div className="relative">
          <span
            aria-hidden="true"
            className="greca absolute inset-x-0 top-0 h-4 text-ink sm:h-5"
          />
          <span
            aria-hidden="true"
            className="greca absolute inset-x-0 bottom-0 h-4 text-ink sm:h-5"
          />
          <span
            aria-hidden="true"
            className="greca-v absolute inset-y-4 left-0 w-4 text-ink sm:inset-y-5 sm:w-5"
          />
          <span
            aria-hidden="true"
            className="greca-v absolute inset-y-4 right-0 w-4 text-ink sm:inset-y-5 sm:w-5"
          />

          {/* The title sits on the top greca, on the same cream, so the band
              reads as if the line opens around it. */}
          <div className="absolute inset-x-0 top-0 flex -translate-y-1/2 justify-center px-4">
            <h2
              id="kits-title"
              className="bg-label px-5 py-1 text-center font-serif text-3xl text-ink sm:text-4xl"
            >
              Kits y combos
            </h2>
          </div>

          <div className="px-4 pb-12 pt-16 sm:px-10 sm:pb-14 sm:pt-20">
            <p className="mx-auto max-w-xl text-center text-pretty leading-relaxed text-stone-700">
              Para empezar o para regalar: elegí un kit o combo y agregalo desde
              acá.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-4 sm:gap-6">
              {kits.map((kit, index) => (
                <div key={kit.id} className="w-full max-w-[17rem]">
                  <ProductCard product={kit} index={index} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Quick jump to each category right under the opening band. */
export function CategoryStrip({ categories }: { categories: Category[] }) {
  if (categories.length === 0) return null;
  return (
    <nav aria-label="Categorías" className="border-y border-ink/15 bg-ground">
      <div
        className={`${CONTAINER} flex gap-2 overflow-x-auto py-3 [scrollbar-width:none]`}
      >
        <Link
          href="/productos"
          className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-ink px-4 font-bold text-label hover:bg-monte-800"
        >
          Toda la tienda
        </Link>
        {categories.map((c) => (
          <Link
            key={c.id}
            href={`/productos?category=${c.slug}`}
            className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-ink/40 px-4 font-bold text-ink hover:border-ink hover:bg-label"
          >
            {c.name}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** The chain the shop actually runs: grown in Misiones, packed in Villa del Rosario, delivered. */
export function OriginRoute() {
  const stops = [
    {
      place: "Misiones",
      text: "Un productor la cultiva y la cosecha en su campo, de forma agroecológica.",
    },
    {
      place: "Villa del Rosario",
      text: "La recibimos directo y la fraccionamos en paquetes de 500 g a 3 kg.",
    },
    {
      place: "Tu mate",
      text: "La retirás en el local o te la mandamos a cualquier punto del país.",
    },
  ];
  return (
    <section
      className="bg-canchada-100 py-16 sm:py-24"
      aria-labelledby="origin-route-title"
    >
      <div className={CONTAINER}>
        <h2
          id="origin-route-title"
          className="font-serif text-4xl text-ink sm:text-5xl"
        >
          Del yerbal a tu mate
        </h2>
        <ol className="relative mt-10 grid gap-10 md:grid-cols-3 md:gap-8">
          {/* The route line: vertical on phones, horizontal from md up. */}
          <span
            aria-hidden="true"
            className="absolute bottom-2 left-[7px] top-2 border-l-2 border-dashed border-ink/50 md:left-0 md:right-0 md:top-[7px] md:border-l-0 md:border-t-2"
          />
          {stops.map((stop) => (
            <li key={stop.place} className="relative pl-9 md:pl-0 md:pt-10">
              <span
                aria-hidden="true"
                className="absolute left-0 top-1 h-4 w-4 rounded-full border-[3px] border-ink bg-tierra-500 md:top-0"
              />
              <p className="font-serif text-3xl text-tierra-600 sm:text-4xl">
                {stop.place}
              </p>
              <p className="mt-2 max-w-sm leading-relaxed text-stone-700">
                {stop.text}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** The logo gourd's wavy strata, drawn as furrows across a dark band. */
function Furrows({ className = "" }: { className?: string }) {
  const rows = [0, 1, 2, 3, 4, 5];
  return (
    <svg
      viewBox="0 0 1200 120"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={className}
    >
      {rows.map((i) => {
        const y = 14 + i * 18;
        const lift = i % 2 === 0 ? 10 : -8;
        return (
          <path
            key={i}
            d={`M0 ${y} C 200 ${y - lift}, 400 ${y + lift}, 600 ${y} S 1000 ${y - lift}, 1200 ${y}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        );
      })}
    </svg>
  );
}

/** What "agroecológica" means and where this yerba comes from. */
export function AgroSection({ showLink = true }: { showLink?: boolean }) {
  const cares = ["Cuida el suelo", "Cuida el agua", "Cuida el monte"];
  return (
    <section className="relative bg-ink text-label" data-surface="dark">
      <span
        aria-hidden="true"
        className="greca absolute inset-x-0 top-0 h-5 text-ground"
      />
      <div
        className={`${CONTAINER} grid gap-10 pb-10 pt-20 sm:pt-24 lg:grid-cols-12 lg:gap-16`}
      >
        <div className="lg:col-span-7">
          <h2 className="font-serif text-4xl leading-[1.05] sm:text-6xl">
            ¿Qué quiere decir{" "}
            <span className="text-tierra-300">agroecológica</span>?
          </h2>
          <p className="mt-6 max-w-prose text-lg leading-relaxed text-canchada-200 sm:text-xl">
            Es una forma de cultivar que trabaja con la naturaleza y no contra
            ella: cuida el suelo, el agua y el monte, y no usa agroquímicos de
            síntesis.
          </p>
        </div>
        <div className="lg:col-span-5 lg:pt-3">
          <ul className="flex flex-col gap-2 font-hand text-2xl text-monte-200">
            {cares.map((care) => (
              <li key={care} className="inline-flex items-center gap-2.5">
                <Leaf className="h-5 w-5 text-monte-300" aria-hidden="true" />
                {care}
              </li>
            ))}
          </ul>
          <p className="mt-6 max-w-prose leading-relaxed text-canchada-200">
            Nuestra yerba la cultiva y la cosecha un productor de Misiones en su
            propio campo, de esa manera. Se la compramos directo, sin
            intermediarios, y acá la fraccionamos para que te llegue fresca.
          </p>
          {showLink && (
            <Link
              href="/nosotros"
              className="mt-6 inline-flex min-h-11 items-center gap-2 font-bold text-label underline decoration-tierra-300 decoration-2 underline-offset-8 hover:text-tierra-200"
            >
              Conocé cómo trabajamos
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
      <Furrows className="block h-24 w-full text-canchada-200/25 sm:h-32" />
    </section>
  );
}

/** Guidance for the undecided buyer: what each kind of yerba is like. */
export function YerbaGuide({ yerbaHref }: { yerbaHref: string }) {
  const kinds = [
    {
      name: "Tradicional, con palo",
      text: "La más equilibrada: el palo suaviza el amargor y la hace rendir.",
    },
    {
      name: "Despalada",
      text: "Casi sin palo: sabor más intenso, para quien la busca fuerte.",
    },
    {
      name: "Suave",
      text: "Pensada para un mate menos amargo. Buena para empezar.",
    },
    {
      name: "Estacionada",
      text: "Reposa más tiempo antes de envasarse: sabor más redondo y parejo.",
    },
    {
      name: "Saborizada",
      text: "Con hierbas o cáscaras de fruta, para variar o para el tereré.",
    },
  ];
  return (
    <section
      className="bg-canchada-100 py-16 sm:py-24"
      aria-labelledby="guide-title"
    >
      <div className={`${CONTAINER} grid gap-10 lg:grid-cols-12`}>
        <div className="lg:col-span-4">
          <h2
            id="guide-title"
            className="font-serif text-4xl text-ink sm:text-5xl"
          >
            ¿Qué yerba elijo?
          </h2>
          <p className="mt-4 max-w-sm leading-relaxed text-stone-700">
            Si es tu primera vez o querés probar otra, esto es lo que cambia
            entre una y otra.
          </p>
          <Link
            href={yerbaHref}
            className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-md bg-ink px-5 font-bold text-label hover:bg-monte-800"
          >
            Ver las yerbas
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
        <dl className="divide-y divide-ink/20 border-y-2 border-ink lg:col-span-8">
          {kinds.map((k) => (
            <div
              key={k.name}
              className="grid gap-1 py-4 sm:grid-cols-[14rem_1fr] sm:gap-6"
            >
              <dt className="font-serif text-2xl text-tierra-600">{k.name}</dt>
              <dd className="leading-relaxed text-stone-700">{k.text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/** What mate gives, in plain facts. No health promises. */
export function MateGives() {
  const items = [
    {
      title: "Energía de a poco",
      text: "Tiene mateína (cafeína) y teobromina: despierta y acompaña la jornada.",
    },
    {
      title: "Antioxidantes",
      text: "La hoja es rica en polifenoles, compuestos antioxidantes naturales.",
    },
    {
      title: "Minerales",
      text: "Aporta potasio, magnesio y manganeso.",
    },
    {
      title: "Y se comparte",
      text: "Una ronda de mate es la mejor excusa para juntarse.",
    },
  ];
  return (
    <section className="bg-ground py-16 sm:py-24" aria-labelledby="gives-title">
      <div className={CONTAINER}>
        <h2
          id="gives-title"
          className="font-serif text-4xl text-ink sm:text-5xl"
        >
          Lo que aporta el mate
        </h2>
        <dl className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((item) => (
            <div key={item.title} className="border-t-2 border-ink pt-4">
              <dt className="font-serif text-2xl text-ink">{item.title}</dt>
              <dd className="mt-2 leading-relaxed text-stone-700">
                {item.text}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/** Pickup and nationwide shipping as two equal paths. */
export function DeliverySection({
  freeShippingFrom,
}: {
  freeShippingFrom: number | null;
}) {
  return (
    <section
      className="bg-label py-16 sm:py-24"
      aria-labelledby="delivery-title"
    >
      <div className={CONTAINER}>
        <h2
          id="delivery-title"
          className="font-serif text-4xl text-ink sm:text-5xl"
        >
          Retirala o te la mandamos
        </h2>
        <div className="mt-10 grid gap-10 md:grid-cols-2">
          <div>
            <h3 className="font-serif text-3xl text-tierra-600">
              Retiro en el local
            </h3>
            <p className="mt-2 leading-relaxed text-stone-700">
              {brand.locationLabel}. {brand.hours}.
            </p>
          </div>
          <div>
            <h3 className="font-serif text-3xl text-tierra-600">
              Envíos a todo el país
            </h3>
            <p className="mt-2 leading-relaxed text-stone-700">
              Por Correo Argentino, a domicilio o a sucursal. El costo se
              calcula en la compra con tu código postal.
              {freeShippingFrom !== null &&
                ` Desde ${formatARS(freeShippingFrom)}, el envío es gratis.`}
            </p>
          </div>
        </div>
        <Link
          href="/envios"
          className="mt-8 inline-flex min-h-11 items-center gap-2 font-bold text-ink underline decoration-tierra-600 decoration-2 underline-offset-8 hover:text-tierra-700"
        >
          Todo sobre envíos y retiro
          <ArrowRight className="h-5 w-5" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
