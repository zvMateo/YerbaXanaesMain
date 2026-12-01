"use client";

import { useId } from "react";
import { motion } from "motion/react";

const MAX_GRAMS = 3000;

/**
 * A yerba pack drawn at its relative size, so the sizes read as a row of
 * bags that grow. `filled` pours yerba into it: the size you picked.
 */
export function PackGlyph({
  grams,
  filled,
  maxHeight = 56,
}: {
  grams: number | null;
  filled: boolean;
  maxHeight?: number;
}) {
  const ratio = grams ? Math.min(grams, MAX_GRAMS) / MAX_GRAMS : 0.4;
  const scale = 0.45 + 0.55 * Math.pow(ratio, 0.6);
  const height = Math.round(maxHeight * scale);
  const width = Math.round(height * (40 / 56));
  // useId's format changes across React versions; keep only url()-safe chars.
  const clipId = `pack-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  return (
    <svg
      viewBox="0 0 40 56"
      width={width}
      height={height}
      aria-hidden="true"
      className="block shrink-0"
    >
      <defs>
        <clipPath id={clipId}>
          <path d="M4 12h32v40a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
        </clipPath>
      </defs>
      {/* Body, then the yerba poured in, then the folded top and the label. */}
      <path
        d="M4 12h32v40a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"
        fill="var(--color-label)"
      />
      <g clipPath={`url(#${clipId})`}>
        <motion.rect
          x="0"
          width="40"
          height="44"
          fill="var(--color-monte-400)"
          initial={false}
          animate={{ y: filled ? 18 : 56 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        />
      </g>
      <path
        d="M4 12h32v40a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"
        fill="none"
        stroke="var(--color-ink)"
        strokeWidth="2"
      />
      <path
        d="M6 12 8.5 3h23L34 12"
        fill="var(--color-canchada-300)"
        stroke="var(--color-ink)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <rect
        x="10"
        y="24"
        width="20"
        height="13"
        rx="1"
        fill="var(--color-label)"
        stroke="var(--color-ink)"
        strokeWidth="1.5"
      />
      <path d="M13 30.5h14" stroke="var(--color-tierra-600)" strokeWidth="1.5" />
    </svg>
  );
}
