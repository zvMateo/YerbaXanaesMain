import { z } from "zod";

// Solicitud de arrepentimiento (Ley 24.240, art. 34). Los límites replican el
// DTO de POST /withdrawal-requests en la API: si cambian allá, cambian acá.
// Los valores se recortan antes de validar, así lo que pasa el formulario
// también pasa la API, y los opcionales vacíos no se envían.
const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .optional()
    .transform((value) => value || undefined);

export const withdrawalSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, "Ingresá tu nombre y apellido")
    .min(2, "El nombre debe tener al menos 2 caracteres")
    .max(120, "El nombre puede tener hasta 120 caracteres"),

  email: z
    .string()
    .trim()
    .min(1, "Ingresá tu email")
    .pipe(z.email("Ingresá un email válido, por ejemplo nombre@correo.com")),

  phone: optionalText(40, "El teléfono puede tener hasta 40 caracteres"),

  orderNumber: z
    .string()
    .trim()
    .min(1, "Ingresá el número de pedido")
    .max(40, "El número de pedido puede tener hasta 40 caracteres"),

  reason: optionalText(1000, "El motivo puede tener hasta 1000 caracteres"),
});

export type WithdrawalFormValues = z.input<typeof withdrawalSchema>;
export type WithdrawalRequest = z.output<typeof withdrawalSchema>;
