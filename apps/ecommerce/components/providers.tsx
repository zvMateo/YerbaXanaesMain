"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { ReactNode, useEffect, useState } from "react";
import { Toaster, type ToasterProps } from "sonner";
import { CartDrawer } from "./cart-drawer";

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 1000 * 60 * 5,
            gcTime: 1000 * 60 * 30,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );
  const [position, setPosition] =
    useState<ToasterProps["position"]>("bottom-center");

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px)");
    const apply = () =>
      setPosition(mq.matches ? "bottom-right" : "top-center");
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  // reducedMotion="user": con "reducir movimiento" activado, toda animación de
  // motion/react sobre transform y layout (deslizamientos, resortes, escala)
  // salta directo al final; los fundidos de opacidad quedan. Los estilos atados
  // al scroll y los loops no son animaciones: cada uno respeta la preferencia
  // donde se declara.
  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        {children}
        <CartDrawer />
        <Toaster position={position} richColors={false} />
      </QueryClientProvider>
    </MotionConfig>
  );
}
