import type { ReactNode } from "react";

/**
 * A photo framed the way the logo rings its mate: the greca on all four
 * sides, on label cream (or paper greca on ink for dark bands). The side
 * bands stop short of the corners so the top and bottom bands run whole.
 */
export function GrecaFrame({
  children,
  className = "",
  tone = "ink",
}: {
  children: ReactNode;
  className?: string;
  tone?: "ink" | "paper";
}) {
  const color = tone === "ink" ? "text-ink" : "text-ground";
  const ground = tone === "ink" ? "bg-label" : "bg-ink";
  return (
    <div className={`relative ${ground} p-6 sm:p-7 ${className}`}>
      <span aria-hidden="true" className={`greca absolute inset-x-0 top-0 h-4 sm:h-5 ${color}`} />
      <span aria-hidden="true" className={`greca absolute inset-x-0 bottom-0 h-4 sm:h-5 ${color}`} />
      <span aria-hidden="true" className={`greca-v absolute inset-y-4 left-0 w-4 sm:inset-y-5 sm:w-5 ${color}`} />
      <span aria-hidden="true" className={`greca-v absolute inset-y-4 right-0 w-4 sm:inset-y-5 sm:w-5 ${color}`} />
      <div className="relative h-full w-full overflow-hidden">{children}</div>
    </div>
  );
}
