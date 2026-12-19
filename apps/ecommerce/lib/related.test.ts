// Run with: bun test lib/related.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Category, Product } from "@repo/types";
import { pickRelated } from "./related";

const category = (id: string, name: string, slug = name.toLowerCase()) =>
  ({ id, name, slug }) as Category;

const YERBAS = category("c1", "Yerbas", "yerbas");
const SABORIZADAS = category("c2", "Yerbas Saborizadas", "saborizadas");
const MATES = category("c3", "Mates", "mates");
const ACCESORIOS = category("c4", "Accesorios", "accesorios");

function product(id: string, cat: Category, stock = 5): Product {
  return {
    id,
    name: id,
    slug: id,
    isActive: true,
    isFeatured: false,
    images: [],
    categoryId: cat.id,
    category: cat,
    variants: [
      {
        id: `${id}-v`,
        name: "Unico",
        price: 1000,
        stock,
        productId: id,
      },
    ],
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };
}

test("similar row keeps the same category, minus the current and inactive ones", () => {
  const current = product("estacionada", YERBAS);
  const products = [
    current,
    product("organica", YERBAS),
    product("tradicional", YERBAS),
    { ...product("despalada", YERBAS), isActive: false },
    product("calabaza", MATES),
  ];

  const { similar, complementary } = pickRelated(current, products);
  assert.deepEqual(
    similar.map((p) => p.id),
    ["organica", "tradicional"],
  );
  assert.deepEqual(
    complementary.map((p) => p.id),
    ["calabaza"],
  );
});

test("in-stock products come first in both rows", () => {
  const current = product("estacionada", YERBAS);
  const products = [
    current,
    product("organica", YERBAS, 0),
    product("tradicional", YERBAS, 3),
    product("calabaza", MATES, 0),
    product("camionero", MATES, 2),
  ];

  const { similar, complementary } = pickRelated(current, products);
  assert.deepEqual(
    similar.map((p) => p.id),
    ["tradicional", "organica"],
  );
  assert.deepEqual(
    complementary.map((p) => p.id),
    ["camionero", "calabaza"],
  );
});

test("for a yerba, complements are mates and accessories before other yerbas", () => {
  const current = product("estacionada", YERBAS);
  const products = [
    current,
    product("organica", YERBAS),
    product("naranja", SABORIZADAS),
    product("set", ACCESORIOS),
    product("calabaza", MATES),
    product("bombilla", ACCESORIOS),
    product("camionero", MATES),
  ];

  const { complementary } = pickRelated(current, products);
  assert.deepEqual(
    complementary.map((p) => p.id),
    ["set", "calabaza", "bombilla", "camionero"],
  );
  // Another yerba category is still a complement candidate, just ranked last.
  const short = pickRelated(current, products, 1);
  assert.deepEqual(
    short.complementary.map((p) => p.id),
    ["set"],
  );
});

test("for a mate or accessory, complements are yerbas first", () => {
  const current = product("set", ACCESORIOS);
  const products = [
    current,
    product("bombilla", ACCESORIOS),
    product("calabaza", MATES),
    product("estacionada", YERBAS),
    product("naranja", SABORIZADAS),
    product("organica", YERBAS),
  ];

  const { similar, complementary } = pickRelated(current, products);
  assert.deepEqual(
    similar.map((p) => p.id),
    ["bombilla"],
  );
  assert.deepEqual(
    complementary.slice(0, 3).map((p) => p.id),
    ["estacionada", "naranja", "organica"],
  );
  assert.deepEqual(
    complementary.map((p) => p.id),
    ["estacionada", "naranja", "organica", "calabaza"],
  );
});

test("each row is capped at the limit", () => {
  const current = product("estacionada", YERBAS);
  const products = [
    current,
    ...Array.from({ length: 7 }, (_, i) => product(`y${i}`, YERBAS)),
    ...Array.from({ length: 7 }, (_, i) => product(`m${i}`, MATES)),
  ];

  const { similar, complementary } = pickRelated(current, products);
  assert.equal(similar.length, 4);
  assert.equal(complementary.length, 4);
});
