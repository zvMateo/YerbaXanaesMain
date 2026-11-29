import type { Metadata } from "next";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { brand, mailtoUrl, whatsappUrl } from "@/lib/brand";
import { WithdrawalForm } from "./withdrawal-form";

// Botón de arrepentimiento (Res. SCI 424/2020): sin registro, con código de
// solicitud. Indexable: tiene que poder encontrarse.
export const metadata: Metadata = {
  title: "Botón de arrepentimiento",
  description:
    "Arrepentite de una compra online dentro de los 10 días corridos desde que la recibiste (Ley 24.240, art. 34). Sin registro y con código de solicitud.",
  alternates: { canonical: "/arrepentimiento" },
  openGraph: {
    title: "Botón de arrepentimiento | YerbaXanaes",
    description:
      "Arrepentite de una compra online dentro de los 10 días corridos desde que la recibiste.",
  },
};

const NEXT_STEPS = [
  "Completás el formulario con tus datos y el número de pedido.",
  "Te mostramos el código de tu solicitud apenas la enviás.",
  "Te contactamos para coordinar los próximos pasos de la devolución.",
];

export default function ArrepentimientoPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-1 bg-cream">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:grid-rows-[auto_1fr] lg:gap-x-16 lg:gap-y-10">
            <div>
              <h1 className="font-serif text-4xl sm:text-5xl font-bold text-shadow text-balance mb-5">
                Botón de arrepentimiento
              </h1>
              <p className="text-lg leading-relaxed text-shadow/80 max-w-prose">
                Si compraste online, podés arrepentirte de la compra dentro de
                los 10 días corridos desde que la recibiste (Ley 24.240, art.
                34). No hace falta registrarte ni explicar el motivo.
              </p>
            </div>

            <div className="lg:col-start-2 lg:row-start-1 lg:row-span-2">
              <WithdrawalForm />
            </div>

            <div className="space-y-8">
              <section aria-labelledby="next-steps-heading">
                <h2
                  id="next-steps-heading"
                  className="font-serif text-2xl font-bold text-shadow mb-4"
                >
                  Cómo sigue
                </h2>
                <ol className="space-y-3">
                  {NEXT_STEPS.map((step, index) => (
                    <li key={step} className="flex gap-3 text-shadow/80">
                      <span
                        aria-hidden="true"
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-yerba-700/40 font-semibold text-sm text-yerba-700 tabular-nums"
                      >
                        {index + 1}
                      </span>
                      <span className="pt-0.5">{step}</span>
                    </li>
                  ))}
                </ol>
              </section>

              <section aria-labelledby="other-channel-heading">
                <h2
                  id="other-channel-heading"
                  className="font-semibold text-shadow mb-2"
                >
                  ¿Preferís otro medio?
                </h2>
                <p className="text-shadow/80 leading-relaxed">
                  Escribinos por WhatsApp al{" "}
                  <a
                    href={whatsappUrl(
                      "Hola, quiero arrepentirme de una compra (Ley 24.240, art. 34).",
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-yerba-700 underline underline-offset-4 hover:text-shadow"
                  >
                    {brand.whatsappDisplay}
                  </a>{" "}
                  o a{" "}
                  <a
                    href={mailtoUrl("Botón de arrepentimiento")}
                    className="font-semibold text-yerba-700 underline underline-offset-4 hover:text-shadow wrap-anywhere"
                  >
                    {brand.email}
                  </a>
                  .
                </p>
              </section>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
