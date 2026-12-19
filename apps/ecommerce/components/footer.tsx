import Link from "next/link";
import { Mail, MapPin, Phone } from "lucide-react";
import { FacebookIcon, InstagramIcon } from "@/components/brand-icons";
import { brand, whatsappUrl } from "@/lib/brand";
import { BrandSeal } from "@/components/brand-seal";

/**
 * Footer framed like a label turned over: the paper greca runs all four
 * sides on the ink band, the seal and name break the top line the way the
 * Kits band breaks its own, and the legal row sits below the frame.
 */
export function Footer() {
  return (
    <footer className="relative bg-shadow text-cream/80">
      <div className="mx-auto max-w-7xl px-4 pb-8 pt-12 sm:px-6 sm:pb-10 sm:pt-16 lg:px-8">
        <div className="relative">
          <span
            aria-hidden="true"
            className="greca absolute inset-x-0 top-0 h-4 text-ground sm:h-5"
          />
          <span
            aria-hidden="true"
            className="greca absolute inset-x-0 bottom-0 h-4 text-ground sm:h-5"
          />
          <span
            aria-hidden="true"
            className="greca-v absolute inset-y-4 left-0 w-4 text-ground sm:inset-y-5 sm:w-5"
          />
          <span
            aria-hidden="true"
            className="greca-v absolute inset-y-4 right-0 w-4 text-ground sm:inset-y-5 sm:w-5"
          />

          {/* The seal and name sit on the top greca, on the same ink, so the
              line opens around them. */}
          <div className="absolute inset-x-0 top-0 flex -translate-y-1/2 justify-center px-4">
            <Link
              href="/"
              aria-label="YerbaXanaes — Inicio"
              className="inline-flex items-center gap-3 rounded-full bg-shadow px-5 py-1.5"
            >
              <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full">
                <BrandSeal
                  size={68}
                  className="absolute left-1/2 top-1/2 h-[68px] w-[68px] max-w-none -translate-x-1/2 -translate-y-1/2"
                />
              </span>
              <span className="font-serif text-2xl text-cream">
                {brand.businessName}
              </span>
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-10 px-7 pb-10 pt-16 sm:px-12 sm:pb-12 sm:pt-20 md:grid-cols-2 md:gap-12 lg:grid-cols-[1fr_0.75fr_0.95fr_1.3fr] lg:px-14">
            <div>
              <p className="mb-6 text-cream/60">{brand.tagline}</p>
              {(brand.social.instagram || brand.social.facebook) && (
                <div className="flex gap-4">
                  {brand.social.instagram && (
                    <a
                      href={brand.social.instagram}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center text-cream/60 transition-colors hover:text-leaf"
                      aria-label="Instagram"
                    >
                      <InstagramIcon className="h-5 w-5" />
                    </a>
                  )}
                  {brand.social.facebook && (
                    <a
                      href={brand.social.facebook}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center text-cream/60 transition-colors hover:text-leaf"
                      aria-label="Facebook"
                    >
                      <FacebookIcon className="h-5 w-5" />
                    </a>
                  )}
                </div>
              )}
            </div>

            <div>
              <h3 className="mb-4 font-hand text-xl text-cream">Productos</h3>
              <ul className="space-y-1">
                <li>
                  <Link
                    href="/productos"
                    className="inline-flex min-h-11 items-center text-cream/60 transition-colors hover:text-leaf"
                  >
                    Ver catálogo
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="mb-4 font-hand text-xl text-cream">Empresa</h3>
              <ul className="space-y-1">
                <li>
                  <Link
                    href="/nosotros"
                    className="inline-flex min-h-11 items-center text-cream/60 transition-colors hover:text-leaf"
                  >
                    Sobre nosotros
                  </Link>
                </li>
                <li>
                  <Link
                    href="/contacto"
                    className="inline-flex min-h-11 items-center text-cream/60 transition-colors hover:text-leaf"
                  >
                    Contacto
                  </Link>
                </li>
                <li>
                  <Link
                    href="/faq"
                    className="inline-flex min-h-11 items-center text-cream/60 transition-colors hover:text-leaf"
                  >
                    Preguntas frecuentes
                  </Link>
                </li>
                <li>
                  <Link
                    href="/envios"
                    className="inline-flex min-h-11 items-center text-cream/60 transition-colors hover:text-leaf"
                  >
                    Envíos
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="mb-4 font-hand text-xl text-cream">Contacto</h3>
              <ul className="space-y-1">
                <li className="flex items-center gap-3 text-cream/60">
                  <MapPin className="h-5 w-5 shrink-0 text-leaf" />
                  <span>{brand.locationLabel}</span>
                </li>
                <li className="flex items-center gap-3 text-cream/60">
                  <Phone className="h-5 w-5 shrink-0 text-leaf" />
                  <a
                    href={whatsappUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center transition-colors hover:text-leaf"
                  >
                    {brand.whatsappDisplay}
                  </a>
                </li>
                <li className="flex items-center gap-3 text-cream/60">
                  <Mail className="h-5 w-5 shrink-0 text-leaf" />
                  <a
                    href={`mailto:${brand.email}`}
                    className="inline-flex min-h-11 items-center break-all transition-colors hover:text-leaf"
                  >
                    {brand.email}
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center justify-between gap-4 lg:flex-row">
          <p className="text-sm text-cream/70">
            © {new Date().getFullYear()} {brand.businessName}. Todos los
            derechos reservados.
          </p>
          <div className="flex flex-col items-center gap-2 text-sm text-cream/70 sm:flex-row sm:gap-6">
            {/* Res. SCI 424/2020: acceso visible al botón de arrepentimiento en todo el sitio. */}
            <Link
              href="/arrepentimiento"
              className="inline-flex min-h-11 items-center rounded-full border border-cream/50 px-5 font-semibold text-cream transition-colors hover:border-leaf hover:text-leaf"
            >
              Botón de arrepentimiento
            </Link>
            <Link
              href="/terminos"
              className="inline-flex min-h-11 items-center transition-colors hover:text-leaf"
            >
              Términos y condiciones
            </Link>
            <Link
              href="/privacidad"
              className="inline-flex min-h-11 items-center transition-colors hover:text-leaf"
            >
              Política de privacidad
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
