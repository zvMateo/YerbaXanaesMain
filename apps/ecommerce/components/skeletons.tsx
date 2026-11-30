"use client";

// Skeleton para tarjeta de producto
export function ProductCardSkeleton() {
  return (
    <div className="bg-card rounded-2xl overflow-hidden border border-border">
      {/* Imagen */}
      <div className="aspect-square bg-muted animate-pulse" />

      {/* Contenido */}
      <div className="p-4 space-y-3">
        {/* Categoría */}
        <div className="h-4 bg-muted rounded animate-pulse w-1/3" />

        {/* Título */}
        <div className="h-6 bg-muted rounded animate-pulse" />

        {/* Precio y stock */}
        <div className="flex items-center justify-between">
          <div className="h-6 bg-muted rounded animate-pulse w-24" />
          <div className="h-4 bg-muted rounded animate-pulse w-16" />
        </div>

        {/* Botón */}
        <div className="h-10 bg-muted rounded-full animate-pulse" />
      </div>
    </div>
  );
}

// Skeleton para grid de productos
export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {Array.from({ length: count }).map((_, i) => (
        <ProductCardSkeleton key={i} />
      ))}
    </div>
  );
}

// Skeleton para página de producto detalle
export function ProductDetailSkeleton() {
  return (
    <div className="grid lg:grid-cols-2 gap-8 lg:gap-12 mb-16">
      {/* Imagen */}
      <div className="aspect-square bg-muted rounded-2xl animate-pulse" />

      {/* Info */}
      <div className="space-y-6">
        {/* Categoría */}
        <div className="h-5 bg-muted rounded animate-pulse w-32" />

        {/* Título */}
        <div className="h-10 bg-muted rounded animate-pulse" />
        <div className="h-10 bg-muted rounded animate-pulse w-2/3" />

        {/* Descripción */}
        <div className="space-y-2">
          <div className="h-4 bg-muted rounded animate-pulse" />
          <div className="h-4 bg-muted rounded animate-pulse" />
          <div className="h-4 bg-muted rounded animate-pulse w-3/4" />
        </div>

        {/* Variantes */}
        <div className="space-y-3 pt-4">
          <div className="h-5 bg-muted rounded animate-pulse w-32" />
          <div className="flex gap-3">
            <div className="h-14 bg-muted rounded-xl animate-pulse w-24" />
            <div className="h-14 bg-muted rounded-xl animate-pulse w-24" />
            <div className="h-14 bg-muted rounded-xl animate-pulse w-24" />
          </div>
        </div>

        {/* Precio y botón */}
        <div className="pt-4 space-y-4">
          <div className="h-8 bg-muted rounded animate-pulse w-32" />
          <div className="h-14 bg-muted rounded-full animate-pulse" />
        </div>
      </div>
    </div>
  );
}

// Skeleton para filtros: misma forma que la barra real (búsqueda, categorías,
// orden y conteo) para que no salte el layout al cargar.
export function ProductFiltersSkeleton() {
  return (
    <div className="border-b border-border">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-4">
        <div className="flex flex-col lg:flex-row gap-4 lg:items-center lg:justify-between">
          <div className="h-11 w-full max-w-md bg-muted rounded-full animate-pulse" />
          <div className="flex items-center gap-3">
            <div className="hidden md:block h-11 w-20 bg-muted rounded-full animate-pulse" />
            <div className="hidden md:block h-11 w-24 bg-muted rounded-full animate-pulse" />
            <div className="h-11 w-40 bg-muted rounded-full animate-pulse" />
          </div>
        </div>
        <div className="mt-4 h-5 w-40 bg-muted rounded animate-pulse" />
      </div>
    </div>
  );
}

// Skeleton para checkout
export function CheckoutSkeleton() {
  return (
    <div className="max-w-4xl mx-auto space-y-8">
      {/* Steps */}
      <div className="flex justify-between">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex items-center">
            <div className="w-10 h-10 bg-stone-200 rounded-full animate-pulse" />
            {i < 3 && <div className="w-16 sm:w-24 h-1 bg-stone-200 mx-2" />}
          </div>
        ))}
      </div>

      {/* Form */}
      <div className="bg-white rounded-2xl shadow-lg p-6 sm:p-8 space-y-6">
        <div className="h-8 bg-stone-200 rounded animate-pulse w-2/3" />

        <div className="space-y-4">
          <div className="h-12 bg-stone-200 rounded animate-pulse" />
          <div className="h-12 bg-stone-200 rounded animate-pulse" />
          <div className="h-12 bg-stone-200 rounded animate-pulse" />
        </div>

        <div className="flex justify-between pt-6">
          <div className="h-12 bg-stone-200 rounded animate-pulse w-24" />
          <div className="h-12 bg-stone-200 rounded-full animate-pulse w-32" />
        </div>
      </div>
    </div>
  );
}
