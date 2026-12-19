import type { Metadata } from "next";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { brand, mailtoUrl, whatsappUrl } from "@/lib/brand";
import { MapPin, Phone, Mail, Clock } from "lucide-react";

export const metadata: Metadata = {
  title: "Contacto",
  description:
    "Contactanos por cualquier consulta sobre yerba mate, pedidos o envíos. Estamos para ayudarte.",
  openGraph: {
    title: "Contacto | YerbaXanaes",
    description:
      "Contactanos por cualquier consulta sobre yerba mate, pedidos o envíos.",
  },
};

const CONTACT_INFO = [
  {
    icon: MapPin,
    label: "Ubicación",
    value: brand.locationLabel,
  },
  {
    icon: Phone,
    label: "WhatsApp",
    value: brand.whatsappDisplay,
    href: whatsappUrl(),
  },
  {
    icon: Mail,
    label: "Email",
    value: brand.email,
    href: mailtoUrl(),
  },
  {
    icon: Clock,
    label: "Horarios",
    value: brand.hours,
  },
] as const;

export default function ContactoPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-1">
        <section className="bg-ground py-20 overflow-hidden relative">
          <div className="container mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
            <div className="max-w-2xl mx-auto text-center">
              <h1 className="font-serif text-4xl sm:text-5xl font-bold text-ink leading-tight mb-4">
                Contacto
              </h1>
              <p className="text-lg text-stone-600">
                Cualquier duda sobre pedidos, envíos o productos, escribinos. Te
                respondemos a la brevedad.
              </p>
            </div>
          </div>
        </section>

        <section className="py-20 bg-label">
          <div className="container mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid lg:grid-cols-2 gap-16 items-start max-w-5xl mx-auto">
              <div>
                <h2 className="font-serif text-2xl font-bold text-ink mb-8">
                  Información de contacto
                </h2>

                <div className="space-y-6 mb-10">
                  {CONTACT_INFO.map((item) => (
                    <div key={item.label} className="flex items-start gap-4">
                      <div className="w-10 h-10 rounded-xl bg-yerba-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <item.icon
                          className="h-5 w-5 text-yerba-600"
                          aria-hidden="true"
                        />
                      </div>
                      <div>
                        <p className="text-sm text-stone-500 font-medium mb-0.5">
                          {item.label}
                        </p>
                        {"href" in item && item.href ? (
                          <a
                            href={item.href}
                            className="text-ink font-semibold hover:text-yerba-600 transition-colors"
                            target={
                              item.href.startsWith("https")
                                ? "_blank"
                                : undefined
                            }
                            rel={
                              item.href.startsWith("https")
                                ? "noopener noreferrer"
                                : undefined
                            }
                          >
                            {item.value}
                          </a>
                        ) : (
                          <p className="text-ink font-semibold">
                            {item.value}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-6">
                <div className="bg-ground rounded-md p-8 border border-ink/15">
                  <h2 className="font-serif text-2xl font-bold text-ink mb-3">
                    Escribinos por WhatsApp
                  </h2>
                  <p className="text-stone-600 text-sm leading-relaxed mb-6">
                    Es la vía más rápida para consultas de stock, combos,
                    seguimiento de pedidos o cotización de envíos. Respondemos en
                    horario de atención.
                  </p>
                  <a
                    href={whatsappUrl(
                      "Hola YerbaXanaes, tengo una consulta:",
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 w-full sm:w-auto bg-ink text-label px-8 py-3.5 rounded-md font-bold hover:bg-monte-800 transition-colors"
                  >
                    Abrir WhatsApp
                    <Phone className="h-4 w-4" aria-hidden="true" />
                  </a>
                </div>

                <div className="bg-ground rounded-md p-8 border border-ink/15">
                  <h3 className="font-semibold text-ink mb-2">
                    Preferís email
                  </h3>
                  <p className="text-stone-600 text-sm leading-relaxed mb-4">
                    Escribinos a{" "}
                    <a
                      href={mailtoUrl("Consulta desde la web")}
                      className="text-yerba-700 font-medium hover:underline"
                    >
                      {brand.email}
                    </a>
                    . Te respondemos a la brevedad.
                  </p>
                  <p className="text-xs text-stone-500">{brand.hours}</p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
