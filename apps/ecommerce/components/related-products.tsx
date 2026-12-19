import { Product } from "@repo/types";
import { ProductCard } from "./product-card";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { pickRelated } from "@/lib/related";

interface RelatedProductsProps {
  currentProduct: Product;
  products: Product[];
}

function RelatedRow({
  id,
  title,
  products,
  moreHref,
  moreLabel,
}: {
  id: string;
  title: string;
  products: Product[];
  moreHref?: string;
  moreLabel?: string;
}) {
  return (
    <section aria-labelledby={id}>
      <div className="mb-6 flex items-end justify-between gap-4 sm:mb-8">
        <h2 id={id} className="font-serif text-3xl text-ink sm:text-4xl">
          {title}
        </h2>
        {moreHref && moreLabel && (
          <Link
            href={moreHref}
            className="hidden min-h-11 items-center gap-2 font-bold text-tierra-700 transition-colors hover:text-ink md:inline-flex"
          >
            {moreLabel}
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        )}
      </div>

      {/* On phones the row scrolls sideways with snap; from sm up the cards
          wrap centered. Cards keep their quick add. */}
      <ul className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-6 pt-2 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:justify-center sm:overflow-visible sm:px-0 sm:pb-0 sm:pt-0 lg:gap-6 [&::-webkit-scrollbar]:hidden">
        {products.map((product, index) => (
          <li
            key={product.id}
            className="w-[68vw] max-w-[17rem] shrink-0 snap-start sm:w-64 xl:w-[17rem]"
          >
            <ProductCard product={product} index={index} />
          </li>
        ))}
      </ul>

      {moreHref && moreLabel && (
        <div className="mt-6 text-center md:hidden">
          <Link
            href={moreHref}
            className="inline-flex min-h-11 items-center gap-2 font-bold text-tierra-700 transition-colors hover:text-ink"
          >
            {moreLabel}
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
      )}
    </section>
  );
}

/**
 * Cross-sell rows under the product page: same-category products first and
 * complements after, in the same card language as the rest of the shop.
 */
export function RelatedProducts({
  currentProduct,
  products,
}: RelatedProductsProps) {
  const { similar, complementary } = pickRelated(currentProduct, products);

  if (similar.length === 0 && complementary.length === 0) return null;

  const categoryHref = `/productos?category=${currentProduct.category?.slug}`;
  const categoryName = currentProduct.category?.name;

  return (
    <div className="border-t border-ink/15 py-16 sm:py-20">
      <div className="mx-auto max-w-7xl space-y-16 px-4 sm:px-6 lg:px-8">
        {similar.length > 0 && (
          <RelatedRow
            id="related-similar-title"
            title="Productos similares"
            products={similar}
            moreHref={currentProduct.category?.slug ? categoryHref : undefined}
            moreLabel={categoryName ? `Ver más ${categoryName}` : undefined}
          />
        )}
        {complementary.length > 0 && (
          <RelatedRow
            id="related-complements-title"
            title="Para comprar con este producto"
            products={complementary}
          />
        )}
      </div>
    </div>
  );
}
