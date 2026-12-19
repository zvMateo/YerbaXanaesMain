/**
 * Piel de los campos de texto del checkout (inputs, selects, textarea).
 *
 * Borde shadow/60: más de 3:1 contra el blanco del campo y contra la tarjeta.
 * Placeholder shadow/70: más de 4.5:1. El foco lo dibuja solo el contorno
 * global de `:focus-visible` (globals.css, 8:1); sumarle un ring mostraba dos
 * indicadores a la vez.
 */
export const FIELD_SKIN =
  "border border-shadow/60 bg-white placeholder:text-shadow/70";
