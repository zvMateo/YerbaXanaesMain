"use client";

import { useEffect, useRef, type ReactNode } from "react";
import {
  animate,
  inView,
  motion,
  useMotionValue,
  useReducedMotion,
} from "motion/react";

const revealEase = [0.22, 1, 0.36, 1] as const;

export type RevealVariant = "rise" | "fade" | "slide" | "soft";

function offsetFor(variant: RevealVariant) {
  switch (variant) {
    case "rise":
      return { x: 0, y: 28 };
    case "fade":
      return { x: 0, y: 16 };
    case "slide":
      return { x: 36, y: 0 };
    case "soft":
      return { x: 0, y: 10 };
  }
}

function transitionFor(variant: RevealVariant, index: number) {
  switch (variant) {
    case "rise":
      return { duration: 0.55, delay: index * 0.08, ease: revealEase };
    case "fade":
      return { duration: 0.7, delay: index * 0.04, ease: revealEase };
    case "slide":
      return { duration: 0.6, delay: index * 0.06, ease: revealEase };
    case "soft":
      return { duration: 0.4, ease: revealEase };
  }
}

// Llega quieto desde el server y la primera render del cliente es idéntica
// (nada depende de la preferencia de movimiento ni del viewport). Después de
// hidratar, solo lo que todavía está debajo del viewport se corre y entra al
// verse; lo que ya se ve queda quieto. Con "reducir movimiento" no se mueve.
function useReveal(variant: RevealVariant, index: number, amount: number) {
  const ref = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion() === true;
  const x = useMotionValue(0);
  const y = useMotionValue(0);

  useEffect(() => {
    const el = ref.current;
    if (!el || reduceMotion) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    const offset = offsetFor(variant);
    x.set(offset.x);
    y.set(offset.y);
    return inView(
      el,
      () => {
        const transition = transitionFor(variant, index);
        animate(x, 0, transition);
        animate(y, 0, transition);
      },
      { amount },
    );
  }, [variant, index, amount, reduceMotion, x, y]);

  return { ref, style: { x, y } };
}

export function SectionReveal({
  children,
  className,
  variant = "rise",
}: {
  children: ReactNode;
  className?: string;
  variant?: RevealVariant;
}) {
  const { ref, style } = useReveal(variant, 0, 0.15);

  return (
    <motion.div
      ref={ref}
      data-home-reveal
      className={`home-reveal ${className ?? ""}`.trim()}
      style={style}
    >
      {children}
    </motion.div>
  );
}

export function RevealItem({
  children,
  className,
  index = 0,
  variant = "rise",
}: {
  children: ReactNode;
  className?: string;
  index?: number;
  variant?: RevealVariant;
}) {
  const { ref, style } = useReveal(variant, index, 0.12);

  return (
    <motion.div
      ref={ref}
      data-home-reveal
      className={`home-reveal ${className ?? ""}`.trim()}
      style={style}
    >
      {children}
    </motion.div>
  );
}
