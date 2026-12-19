import Image from "next/image";

const MAX_GRAMS = 3000;
const PACK_WIDTH = 623;
const PACK_HEIGHT = 720;

/**
 * The shop's real kraft bag, cut out of the owner's photo, drawn at its
 * relative size so the sizes read as a row of bags that grow. `raised`
 * lifts the bag off its shadow: the size you picked.
 *
 * Decorative: the size name always sits next to it.
 */
export function PackImage({
  grams,
  raised = false,
  maxHeight = 56,
}: {
  grams: number | null;
  raised?: boolean;
  maxHeight?: number;
}) {
  const ratio = grams ? Math.min(grams, MAX_GRAMS) / MAX_GRAMS : 0.4;
  const scale = 0.45 + 0.55 * Math.pow(ratio, 0.6);
  const height = Math.round(maxHeight * scale);
  const width = Math.round(height * (PACK_WIDTH / PACK_HEIGHT));

  return (
    <Image
      src="/brand/pack.png"
      alt=""
      width={width}
      height={height}
      sizes={`${width}px`}
      draggable={false}
      className={`block shrink-0 select-none transition-[translate,filter] duration-300 ease-out motion-reduce:transition-none ${
        raised
          ? "-translate-y-1 drop-shadow-[0_9px_7px_rgba(28,42,28,0.32)]"
          : "drop-shadow-[0_4px_3px_rgba(28,42,28,0.26)]"
      }`}
    />
  );
}
