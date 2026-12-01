import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { getCategories } from "@/lib/api";

export const metadata: Metadata = {
  title: "Página no encontrada",
};

// El layout raíz no trae header ni footer (cada página los pone), así que el
// 404 los suma para no dejar al comprador sin navegación. Si la API falla,
// getCategories devuelve [] y la página queda con los dos accesos principales.
export default async function NotFound() {
  const categories = await getCategories();

  return (
    <div className="min-h-screen flex flex-col overflow-x-clip">
      <Header />
      <main className="flex-1 bg-cream">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-28">
          <div className="max-w-xl">
            <h1 className="font-serif text-4xl sm:text-5xl font-bold leading-tight text-shadow">
              Página no encontrada
            </h1>
            <p className="mt-4 text-lg leading-relaxed text-shadow/80">
              La página que buscás no existe o fue movida.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:gap-4">
              <Link
                href="/productos"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-ink px-8 py-3 font-bold text-label transition-colors hover:bg-monte-800"
              >
                Ver productos
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </Link>
              <Link
                href="/"
                className="inline-flex min-h-11 items-center justify-center gap-2 border border-shadow/25 px-8 py-3 font-semibold text-shadow transition-colors hover:border-palm hover:text-yerba-700"
              >
                Volver al inicio
              </Link>
            </div>

            {categories.length > 0 && (
              <nav aria-labelledby="not-found-categories" className="mt-12">
                <h2
                  id="not-found-categories"
                  className="text-sm font-medium text-shadow"
                >
                  O mirá una categoría
                </h2>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {categories.map((category) => (
                    <li key={category.id}>
                      <Link
                        href={`/productos?category=${category.slug}`}
                        className="inline-flex min-h-11 items-center rounded-full bg-muted px-4 py-2 text-sm font-medium text-shadow/80 transition-colors hover:bg-border"
                      >
                        {category.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
