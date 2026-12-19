import { Suspense } from "react";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { ProductFilters } from "@/components/product-filters";
import { ProductGrid } from "@/components/product-grid";
import { ApiErrorState } from "@/components/api-error-state";
import {
  ProductGridSkeleton,
  ProductFiltersSkeleton,
} from "@/components/skeletons";
import { getProducts, getCategories } from "@/lib/api";

interface ProductosPageProps {
  searchParams: Promise<{
    category?: string;
    search?: string;
    sortBy?: string;
  }>;
}

// Systems-Oriented: Wrapper que maneja errores
async function ProductContent({
  category,
  search,
  sortBy,
}: {
  category?: string;
  search?: string;
  sortBy?: string;
}) {
  // Fetch paralelo. throwOnError distingue "API caída" (→ ApiErrorState) de
  // "catálogo vacío" (→ grid con empty state). Evita el HEAD previo (checkApiHealth)
  // que ejecutaba el query más pesado del backend antes del fetch real.
  const data = await Promise.all([
    getProducts({
      category,
      search,
      sortBy,
      order:
        sortBy?.includes("price") && sortBy.includes("desc") ? "desc" : "asc",
      throwOnError: true,
    }),
    getCategories(true),
  ]).catch(() => null);

  if (!data) {
    return <ApiErrorState />;
  }

  const [products, categories] = data;

  return (
    <>
      {/* Generative UI: Filtros adaptativos */}
      <Suspense fallback={<ProductFiltersSkeleton />}>
        <ProductFilters
          categories={categories}
          totalProducts={products.length}
        />
      </Suspense>

      {/* Products Grid */}
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h2 className="sr-only">Listado de productos</h2>
        <ProductGrid products={products} />
      </div>
    </>
  );
}

// Next.js 16: Server Component con async/await
export default async function ProductosPage({
  searchParams,
}: ProductosPageProps) {
  // Agents-Ready: Parámetros tipados y estructurados
  const params = await searchParams;
  const { category, search, sortBy } = params;

  return (
    <div className="min-h-screen flex flex-col overflow-x-clip">
      <Header />

      <main className="flex-1 bg-cream">
        {/* Page Header */}
        <div className="border-b border-ink/15">
          <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-10">
            <h1 className="font-serif text-4xl text-ink md:text-5xl">
              Nuestros productos
            </h1>
            <p className="mt-2 max-w-2xl text-lg text-stone-700">
              Yerba agroecológica de Misiones que fraccionamos nosotros, y
              mates, bombillas y accesorios para acompañarla
            </p>
          </div>
        </div>

        {/* Content with error handling */}
        <Suspense
          fallback={
            <>
              <ProductFiltersSkeleton />
              <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8">
                <ProductGridSkeleton count={6} />
              </div>
            </>
          }
        >
          <ProductContent category={category} search={search} sortBy={sortBy} />
        </Suspense>
      </main>

      <Footer />
    </div>
  );
}

// Next.js 16: Metadata dinámica para SEO (Agents-Ready)
export async function generateMetadata({ searchParams }: ProductosPageProps) {
  const params = await searchParams;
  const { category, search } = params;

  if (search) {
    return {
      title: `Búsqueda: ${search}`,
      description: `Resultados de búsqueda para "${search}" en YerbaXanaes`,
    };
  }

  if (category) {
    return {
      title: category.charAt(0).toUpperCase() + category.slice(1),
      description: `Explorá ${category} en YerbaXanaes: yerba agroecológica de Misiones, fraccionada en Villa del Rosario.`,
    };
  }

  return {
    title: "Productos",
    description:
      "Yerba agroecológica de Misiones fraccionada en Villa del Rosario, mates, bombillas y accesorios. Envíos a todo el país.",
  };
}
