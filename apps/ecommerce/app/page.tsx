import { Header } from "@/components/header";
import { Hero } from "@/components/hero";
import { Footer } from "@/components/footer";
import { ProductCard } from "@/components/product-card";
import {
  AboutBand,
  AgroSection,
  CategoryStrip,
  DeliverySection,
  KitsBand,
  MateGives,
  OriginRoute,
  YerbaGuide,
} from "@/components/home/sections";
import {
  getProducts,
  getCategories,
  getFreeShippingThreshold,
} from "@/lib/api";
import { brand } from "@/lib/brand";
import { isYerbaCategory } from "@/lib/related";
import type { Product } from "@repo/types";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://yerbaxanaes.com";

// --- Structured Data ---
function OrganizationSchema() {
  const sameAs = [brand.social.instagram, brand.social.facebook].filter(
    (u): u is string => Boolean(u),
  );

  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: brand.businessName,
        url: SITE_URL,
        logo: {
          "@type": "ImageObject",
          url: `${SITE_URL}/brand/logo.png`,
        },
        description:
          "Yerba mate agroecológica de Misiones, directo del productor, fraccionada en Villa del Rosario, Córdoba. Mates y accesorios. Envíos a todo el país.",
        email: brand.email,
        address: {
          "@type": "PostalAddress",
          addressLocality: brand.city,
          addressRegion: brand.region,
          addressCountry: "AR",
        },
        ...(sameAs.length > 0 ? { sameAs } : {}),
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: SITE_URL,
        name: brand.businessName,
        publisher: { "@id": `${SITE_URL}/#organization` },
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: `${SITE_URL}/productos?search={search_term_string}`,
          },
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };

  return (
    <script
      type="application/ld+json"
      // Escapamos "<" para que ningún valor (incl. data dinámica futura) pueda
      // cerrar el <script> ni inyectar markup. Patrón recomendado por Next.js.
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(schema).replace(/</g, "\\u003c"),
      }}
    />
  );
}

/** The yerba that opens the home: featured first, then the one with most sizes in stock. */
function pickHeroProduct(products: Product[]): Product | null {
  const yerbas = products.filter(
    (p) =>
      isYerbaCategory(p.category) &&
      (p.variants ?? []).some((v) => v.stock > 0),
  );
  const sizes = (p: Product) =>
    (p.variants ?? []).filter((v) => v.stock > 0).length;
  const ranked = [...yerbas].sort(
    (a, b) =>
      Number(b.isFeatured) - Number(a.isFeatured) || sizes(b) - sizes(a),
  );
  return ranked[0] ?? null;
}

/** Kits, combos and sets the owner lists as products; only those in stock. */
function isKit(product: Product): boolean {
  return /\b(kits?|combos?|sets?)\b/i.test(
    `${product.name} ${product.category?.name ?? ""}`,
  );
}

function FeaturedProducts({ products }: { products: Product[] }) {
  if (products.length === 0) return null;
  return (
    <section
      className="bg-ground py-16 sm:py-24"
      aria-labelledby="featured-title"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-end justify-between gap-4">
          <h2
            id="featured-title"
            className="font-serif text-4xl text-ink sm:text-5xl"
          >
            Lo más elegido
          </h2>
          <Link
            href="/productos"
            className="inline-flex min-h-11 shrink-0 items-center gap-2 font-bold text-ink underline decoration-tierra-600 decoration-2 underline-offset-8 hover:text-tierra-700"
          >
            Ver todo
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-4">
          {products.map((product, index) => (
            <ProductCard key={product.id} product={product} index={index} />
          ))}
        </div>
      </div>
    </section>
  );
}

// --- Main Page ---
export default async function Home() {
  const [allProducts, categories, freeShippingFrom] = await Promise.all([
    getProducts({ inStock: true }),
    getCategories(),
    getFreeShippingThreshold(),
  ]);
  const heroProduct = pickHeroProduct(allProducts);
  const rest = allProducts.filter((p) => p.id !== heroProduct?.id);
  const featuredByFlag = rest.filter((p) => p.isFeatured);
  const featured = (featuredByFlag.length > 0 ? featuredByFlag : rest).slice(
    0,
    4,
  );
  const kits = allProducts.filter(isKit).slice(0, 3);
  const yerbaCategory = categories.find((c) => isYerbaCategory(c));
  const yerbaHref = yerbaCategory
    ? `/productos?category=${yerbaCategory.slug}`
    : "/productos";

  return (
    <div className="min-h-screen flex flex-col overflow-x-clip">
      <OrganizationSchema />
      <Header />
      <main className="flex-1">
        <Hero freeShippingFrom={freeShippingFrom} featured={heroProduct} />
        <CategoryStrip categories={categories} />
        <FeaturedProducts products={featured} />
        <KitsBand kits={kits} />
        <AboutBand />
        <OriginRoute />
        <AgroSection />
        <YerbaGuide yerbaHref={yerbaHref} />
        <MateGives />
        <DeliverySection freeShippingFrom={freeShippingFrom} />
      </main>
      <Footer />
    </div>
  );
}
