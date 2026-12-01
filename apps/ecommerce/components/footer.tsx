import Link from "next/link";
import { Mail, MapPin, Phone } from "lucide-react";
import { FacebookIcon, InstagramIcon } from "@/components/brand-icons";
import { brand, whatsappUrl } from "@/lib/brand";
import { BrandSeal } from "@/components/brand-seal";

export function Footer() {
  return (
    <footer className="relative bg-shadow text-cream/80">
      <span aria-hidden="true" className="greca absolute inset-x-0 top-0 h-5 text-ground" />
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 pb-12 pt-16 sm:pb-16 sm:pt-20">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10 md:gap-12">
          <div>
            <Link href="/" className="flex items-center gap-2 mb-6">
              <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full">
                <BrandSeal size={68} className="absolute left-1/2 top-1/2 h-[68px] w-[68px] max-w-none -translate-x-1/2 -translate-y-1/2" />
              </span>
              <span className="font-serif text-2xl text-cream">
                {brand.businessName}
              </span>
            </Link>
            <p className="text-cream/60 mb-6">{brand.tagline}</p>
            {(brand.social.instagram || brand.social.facebook) && (
              <div className="flex gap-4">
                {brand.social.instagram && (
                  <a
                    href={brand.social.instagram}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center text-cream/60 hover:text-leaf transition-colors"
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
                    className="inline-flex min-h-11 items-center text-cream/60 hover:text-leaf transition-colors"
                    aria-label="Facebook"
                  >
                    <FacebookIcon className="h-5 w-5" />
                  </a>
                )}
              </div>
            )}
          </div>

          <div>
            <h3 className="font-hand text-xl text-cream mb-4">Productos</h3>
            <ul className="space-y-1">
              <li>
                <Link
                  href="/productos"
                  className="inline-flex min-h-11 items-center text-cream/60 hover:text-leaf transition-colors"
                >
                  Ver catálogo
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-hand text-xl text-cream mb-4">Empresa</h3>
            <ul className="space-y-1">
              <li>
                <Link
                  href="/nosotros"
                  className="inline-flex min-h-11 items-center text-cream/60 hover:text-leaf transition-colors"
                >
                  Sobre nosotros
                </Link>
              </li>
              <li>
                <Link
                  href="/contacto"
                  className="inline-flex min-h-11 items-center text-cream/60 hover:text-leaf transition-colors"
                >
                  Contacto
                </Link>
              </li>
              <li>
                <Link
                  href="/faq"
                  className="inline-flex min-h-11 items-center text-cream/60 hover:text-leaf transition-colors"
                >
                  Preguntas frecuentes
                </Link>
              </li>
              <li>
                <Link
                  href="/envios"
                  className="inline-flex min-h-11 items-center text-cream/60 hover:text-leaf transition-colors"
                >
                  Envíos
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-hand text-xl text-cream mb-4">Contacto</h3>
            <ul className="space-y-1">
              <li className="flex items-center gap-3 text-cream/60">
                <MapPin className="h-5 w-5 text-leaf shrink-0" />
                <span>{brand.locationLabel}</span>
              </li>
              <li className="flex items-center gap-3 text-cream/60">
                <Phone className="h-5 w-5 text-leaf shrink-0" />
                <a
                  href={whatsappUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center hover:text-leaf transition-colors"
                >
                  {brand.whatsappDisplay}
                </a>
              </li>
              <li className="flex items-center gap-3 text-cream/60">
                <Mail className="h-5 w-5 text-leaf shrink-0" />
                <a
                  href={`mailto:${brand.email}`}
                  className="inline-flex min-h-11 items-center hover:text-leaf transition-colors break-all"
                >
                  {brand.email}
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-cream/15 mt-12 pt-8 flex flex-col md:flex-row justify-between items-center gap-4">
          <p className="text-sm text-cream/70">
            © {new Date().getFullYear()} {brand.businessName}. Todos los
            derechos reservados.
          </p>
          <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-6 text-sm text-cream/70">
            {/* Res. SCI 424/2020: acceso visible al botón de arrepentimiento en todo el sitio. */}
            <Link
              href="/arrepentimiento"
              className="inline-flex min-h-11 items-center rounded-full border border-cream/50 px-5 font-semibold text-cream hover:border-leaf hover:text-leaf transition-colors"
            >
              Botón de arrepentimiento
            </Link>
            <Link
              href="/terminos"
              className="inline-flex min-h-11 items-center hover:text-leaf transition-colors"
            >
              Términos y condiciones
            </Link>
            <Link
              href="/privacidad"
              className="inline-flex min-h-11 items-center hover:text-leaf transition-colors"
            >
              Política de privacidad
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
