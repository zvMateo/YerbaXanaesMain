"use client";

import { createContext, useContext, useRef, type ReactNode } from "react";
import {
  motion,
  useScroll,
  useTransform,
  type MotionValue,
} from "motion/react";

const HeroMotionContext = createContext<MotionValue<number> | null>(null);

export function HeroAnimations({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start start", "end start"],
  });
  const imageY = useTransform(scrollYProgress, [0, 1], [0, 110]);

  return (
    <HeroMotionContext.Provider value={imageY}>
      <div ref={ref} className={className}>
        {children}
      </div>
    </HeroMotionContext.Provider>
  );
}

// El parallax va siempre en el style (server y cliente renderizan lo mismo);
// con "reducir movimiento" lo anula el CSS, que pisa el transform en línea.
export function HeroParallaxMedia({ children }: { children: ReactNode }) {
  const imageY = useContext(HeroMotionContext);

  return (
    <motion.div
      className="absolute inset-x-0 -top-[18%] -bottom-[18%] motion-reduce:transform-none!"
      style={imageY ? { y: imageY } : undefined}
    >
      {children}
    </motion.div>
  );
}
