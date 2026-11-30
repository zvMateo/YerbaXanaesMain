"use client";

import { useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { motion, useScroll, useTransform } from "motion/react";
import { brand } from "@/lib/brand";

const street = brand.locationLabel.split(",")[0];

export function OriginStrip() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
  });
  const wordX = useTransform(scrollYProgress, [0, 1], ["-6%", "6%"]);
  const packY = useTransform(scrollYProgress, [0, 1], [40, -40]);

  return (
    // Verde un paso más oscuro que palm: con cream encima da 5:1 y el texto
    // chico pasa AA. data-surface="dark" pone el anillo de foco en cream.
    <section
      ref={ref}
      data-surface="dark"
      className="relative overflow-x-clip bg-yerba-700 text-cream"
      aria-label={`Origen: ${brand.city}, ${brand.region}`}
    >
      <div className="relative z-10 mx-auto flex max-w-7xl flex-col gap-8 px-4 pt-14 pb-8 sm:px-6 sm:pt-20 sm:pb-10 lg:flex-row lg:items-end lg:justify-between lg:gap-10 lg:px-8 lg:pt-24 lg:pb-12">
        <div className="max-w-xl">
          <p className="font-serif text-[clamp(1.75rem,6vw,3.5rem)] font-bold leading-[1.05] text-cream">
            {brand.city}
          </p>
          <p className="mt-4 text-base text-cream leading-relaxed sm:text-lg">
            Retiro en {street}
          </p>
          <p className="mt-1 text-sm text-cream sm:text-base">
            {brand.city}, {brand.region}
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-x-6">
            <Link
              href="/envios"
              className="inline-flex min-h-11 items-center font-semibold text-cream underline-offset-4 hover:underline"
            >
              Envíos y retiro
            </Link>
            <Link
              href="/nosotros"
              className="inline-flex min-h-11 items-center font-semibold text-cream underline-offset-4 hover:underline"
            >
              Conocenos
            </Link>
            <Link
              href="/contacto"
              className="inline-flex min-h-11 items-center font-semibold text-cream underline-offset-4 hover:underline"
            >
              Contacto
            </Link>
          </div>
        </div>

        {/* Mismo markup en server y cliente (useReducedMotion es null en el
            server): el movimiento reducido lo cancela el CSS. */}
        <motion.div
          aria-hidden="true"
          style={{ y: packY }}
          className="relative hidden h-44 w-36 overflow-hidden lg:block motion-reduce:transform-none!"
        >
          <Image
            src="/brand/hero.jpg"
            alt=""
            fill
            className="object-cover object-[70%_40%]"
            sizes="9rem"
          />
        </motion.div>
      </div>

      {/* "Córdoba" gigante como cierre de la franja, en el flujo y debajo del
          texto: así nunca se superpone, a ningún ancho. Decorativo. */}
      <div aria-hidden="true" className="pointer-events-none overflow-hidden">
        <motion.p
          style={{ x: wordX }}
          className="home-reveal mx-auto -mb-[0.08em] max-w-7xl select-none whitespace-nowrap px-4 font-serif font-bold leading-none text-cream/15 text-[clamp(3.25rem,16vw,14rem)] sm:px-6 lg:px-8"
        >
          {brand.region}
        </motion.p>
      </div>
    </section>
  );
}
