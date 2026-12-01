"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "motion/react";
import { Search, SlidersHorizontal, X, ChevronDown } from "lucide-react";
import { Category } from "@repo/types";

interface ProductFiltersProps {
  categories: Category[];
  totalProducts: number;
}

// Generative UI: Filtros adaptativos que responden a contexto
export function ProductFilters({
  categories,
  totalProducts,
}: ProductFiltersProps) {
  const { replace } = useRouter();
  const searchParams = useSearchParams();
  // Queries this component wrote to the URL. Their navigations can land after
  // the user kept typing, so they must not overwrite the local state.
  const ownQueries = useRef(new Set<string>());

  // Agents-Ready: Estado sincronizado con URL para shareable links
  const [search, setSearch] = useState(searchParams.get("search") || "");
  const [selectedCategory, setSelectedCategory] = useState(
    searchParams.get("category") || "",
  );
  const [sortBy, setSortBy] = useState(
    searchParams.get("sortBy") || "createdAt",
  );
  const [showFilters, setShowFilters] = useState(false);

  // Navigation from outside this component (e.g. the "Ver todos los productos"
  // link in the empty state) changes the URL without remounting it: re-sync.
  useEffect(() => {
    const current = sortedQuery(searchParams);
    if (ownQueries.current.delete(current)) return;
    setSearch(searchParams.get("search") || "");
    setSelectedCategory(searchParams.get("category") || "");
    setSortBy(searchParams.get("sortBy") || "createdAt");
  }, [searchParams]);

  // Human-Core: Debounce natural para búsqueda
  useEffect(() => {
    const timer = setTimeout(() => {
      const params = new URLSearchParams();

      if (search) params.set("search", search);
      if (selectedCategory) params.set("category", selectedCategory);
      // createdAt is the API default: keep it out of the URL.
      if (sortBy && sortBy !== "createdAt") params.set("sortBy", sortBy);

      const next = sortedQuery(params);
      if (next === sortedQuery(new URLSearchParams(window.location.search))) {
        return;
      }
      ownQueries.current.add(next);
      // replace, not push: refining a filter must not pile up Back entries.
      replace(next ? `/productos?${next}` : "/productos", { scroll: false });
    }, 300); // 300ms delay feels organic

    return () => clearTimeout(timer);
  }, [search, selectedCategory, sortBy, replace]);

  const clearFilters = () => {
    setSearch("");
    setSelectedCategory("");
    setSortBy("createdAt");
  };

  const hasActiveFilters = search || selectedCategory;

  // Sticky solo en desktop: en el celular, header + barra se comían casi un
  // tercio de la pantalla al scrollear; ahí la barra queda arriba del listado.
  return (
    <div className="bg-ground border-b border-ink/15 lg:sticky lg:top-[5.25rem] z-40">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-4">
        {/* Main Filter Bar */}
        <div className="flex flex-col lg:flex-row gap-4 lg:items-center lg:justify-between">
          {/* Search - Generative: Predicción contextual */}
          <div className="relative flex-1 max-w-md">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-shadow/70"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Buscar productos"
              placeholder="Buscar yerba, mates, bombillas..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`${FIELD_CLASS} w-full pl-10 pr-11 [&::-webkit-search-cancel-button]:hidden`}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Borrar búsqueda"
                className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-full text-shadow/70 hover:text-shadow"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Right Side Controls */}
          <div className="flex items-center gap-3">
            {/* Category Pills - Generative UI: Solo muestra categorías con productos */}
            <div className="hidden md:flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedCategory("")}
                aria-pressed={!selectedCategory}
                className={pillClass(!selectedCategory)}
              >
                Todos
              </button>
              {categories.slice(0, 4).map((category) => (
                <button
                  type="button"
                  key={category.id}
                  onClick={() => setSelectedCategory(category.slug)}
                  aria-pressed={selectedCategory === category.slug}
                  className={pillClass(selectedCategory === category.slug)}
                >
                  {category.name}
                </button>
              ))}
              {categories.length > 4 && (
                <span className="text-sm text-shadow/75">
                  +{categories.length - 4} más
                </span>
              )}
            </div>

            {/* Sort Dropdown */}
            <div className="relative">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Ordenar productos"
                className={`${FIELD_CLASS} appearance-none pl-4 pr-10 cursor-pointer`}
              >
                <option value="createdAt">Más nuevos</option>
                <option value="price-asc">Precio: menor a mayor</option>
                <option value="price-desc">Precio: mayor a menor</option>
                <option value="name">Nombre</option>
              </select>
              <ChevronDown
                className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-shadow/70 pointer-events-none"
                aria-hidden="true"
              />
            </div>

            {/* Mobile Filter Toggle */}
            <button
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              aria-label="Filtrar por categoría"
              aria-expanded={showFilters}
              aria-controls="mobile-category-filters"
              className="lg:hidden inline-flex h-11 w-11 items-center justify-center rounded-md border border-ink/40 bg-label text-ink hover:border-ink transition-colors"
            >
              <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
            </button>

            {/* Clear Filters - Generative: Aparece solo cuando hay filtros */}
            <AnimatePresence>
              {hasActiveFilters && (
                <motion.button
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  onClick={clearFilters}
                  type="button"
                  className="inline-flex min-h-11 items-center gap-1.5 px-3 py-2 text-sm text-yerba-700 hover:text-shadow font-medium"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  Limpiar
                </motion.button>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Results Count - Agents-Ready: Información estructurada */}
        <div className="mt-4 flex items-center justify-between">
          <p className="text-sm text-shadow/75">
            {totalProducts === 0 ? (
              "No se encontraron productos"
            ) : (
              <>
                Mostrando{" "}
                <span className="font-medium text-shadow">
                  {totalProducts}
                </span>{" "}
                productos
                {selectedCategory && (
                  <span>
                    {" "}
                    en{" "}
                    <span className="font-medium text-yerba-700">
                      {
                        categories.find((c) => c.slug === selectedCategory)
                          ?.name
                      }
                    </span>
                  </span>
                )}
              </>
            )}
          </p>
        </div>

        {/* Mobile Filters Panel */}
        <AnimatePresence>
          {showFilters && (
            <motion.div
              id="mobile-category-filters"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="lg:hidden overflow-hidden"
            >
              <div className="py-4 border-t border-border mt-4 space-y-3">
                <p className="text-sm font-medium text-shadow">Categorías</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedCategory("")}
                    aria-pressed={!selectedCategory}
                    className={pillClass(!selectedCategory)}
                  >
                    Todos
                  </button>
                  {categories.map((category) => (
                    <button
                      type="button"
                      key={category.id}
                      onClick={() => setSelectedCategory(category.slug)}
                      aria-pressed={selectedCategory === category.slug}
                      className={pillClass(selectedCategory === category.slug)}
                    >
                      {category.name}
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

// Search and sort share one field style: card fill and a palm border that
// keeps 3:1 against the cream bar, so the controls read as fields.
const FIELD_CLASS =
  "min-h-11 py-2.5 bg-label border border-ink/40 rounded-md text-base text-ink placeholder:text-stone-600 focus:outline-none focus:ring-2 focus:ring-ink focus:border-transparent transition-colors";

function pillClass(active: boolean): string {
  return `inline-flex min-h-11 items-center px-4 py-2 rounded-full font-bold transition-colors ${
    active ? "bg-ink text-label" : "border border-ink/40 text-ink hover:border-ink hover:bg-label"
  }`;
}

/** Order-independent query string, so "a=1&b=2" equals "b=2&a=1". */
function sortedQuery(params: URLSearchParams): string {
  const copy = new URLSearchParams(params);
  copy.sort();
  return copy.toString();
}
