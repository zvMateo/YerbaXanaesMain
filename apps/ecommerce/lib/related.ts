import type { Category, Product } from "@repo/types";

/** True for the plain and the flavoured yerba categories. */
export function isYerbaCategory(category?: Category): boolean {
  return Boolean(
    category && /yerba/i.test(`${category.slug} ${category.name}`),
  );
}

function isYerbaProduct(product: Product): boolean {
  return isYerbaCategory(product.category);
}

function categoryText(product: Product): string {
  return `${product.category?.slug ?? ""} ${product.category?.name ?? ""}`;
}

function hasStock(product: Product): boolean {
  return (product.variants ?? []).some((variant) => (variant.stock || 0) > 0);
}

export interface RelatedGroups {
  /** Same-category products, for the "Productos similares" row. */
  similar: Product[];
  /** Other-category products that round out the order. */
  complementary: Product[];
}

/**
 * Splits the catalog for the product page's two cross-sell rows. In-stock
 * products come first and the catalog order is kept inside each group.
 *
 * Complements always come from other categories: when the product is a yerba,
 * mates and accessories rank before other yerbas (which belong to the similar
 * row anyway); for mates and accessories, yerbas come first.
 */
export function pickRelated(
  current: Product,
  products: Product[],
  limit = 4,
): RelatedGroups {
  const candidates = products
    .filter((product) => product.id !== current.id && product.isActive)
    .sort((a, b) => Number(hasStock(b)) - Number(hasStock(a)));

  const similar = candidates
    .filter((product) => product.categoryId === current.categoryId)
    .slice(0, limit);

  const shown = new Set(similar.map((product) => product.id));
  const currentIsYerba = isYerbaProduct(current);
  const rank = (product: Product): number => {
    const yerba = isYerbaProduct(product);
    if (!currentIsYerba) return yerba ? 0 : 1;
    if (yerba) return 1;
    return /mate|bombilla|accesorio/i.test(categoryText(product)) ? 0 : 1;
  };

  const complementary = candidates
    .filter(
      (product) =>
        !shown.has(product.id) && product.categoryId !== current.categoryId,
    )
    .map((product, index) => ({ product, index }))
    .sort((a, b) => rank(a.product) - rank(b.product) || a.index - b.index)
    .map(({ product }) => product)
    .slice(0, limit);

  return { similar, complementary };
}
