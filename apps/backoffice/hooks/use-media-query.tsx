import { useCallback, useSyncExternalStore } from "react";

/**
 * Lee una media query sin estado ni efecto propio.
 *
 * La version anterior tenia `matches` en las dependencias del efecto, asi que
 * cada cambio de la query volvia a correr el efecto y re-suscribia el listener.
 * useSyncExternalStore es la API de React para leer de una fuente externa y de
 * paso resuelve la hidratacion: en el servidor no hay `window`.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    [query],
  );

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false, // server and hydration render, as the old initial state
  );
}
