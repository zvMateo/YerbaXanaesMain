/** Mapea códigos de error de MP a mensajes en español comprensibles */
export function mapMpErrorToSpanish(raw: string): string {
  const map: Record<string, string> = {
    cc_rejected_insufficient_amount: "Fondos insuficientes en la tarjeta",
    cc_rejected_bad_filled_card_number: "Número de tarjeta incorrecto",
    cc_rejected_bad_filled_date: "Fecha de vencimiento incorrecta",
    cc_rejected_bad_filled_security_code:
      "Código de seguridad (CVV) incorrecto",
    cc_rejected_bad_filled_other: "Revisá los datos de la tarjeta",
    cc_rejected_call_for_authorize:
      "Comunicate con tu banco para autorizar el pago",
    cc_rejected_card_disabled: "La tarjeta está deshabilitada",
    cc_rejected_duplicated_payment: "Este pago ya fue procesado anteriormente",
    cc_rejected_high_risk:
      "El pago fue rechazado por seguridad. Probá con otra tarjeta",
    cc_rejected_max_attempts:
      "Superaste el límite de intentos. Probá más tarde",
    cc_rejected_other_reason:
      "El banco rechazó el pago. Comunicate con tu banco",
    pending_review_manual: "El pago está en revisión. Te avisamos por email",
    pending_contingency: "El pago está siendo procesado. Te avisamos por email",
  };

  for (const [code, message] of Object.entries(map)) {
    if (raw.toLowerCase().includes(code)) return message;
  }

  return raw || "Revisá los datos e intentá de nuevo";
}

/**
 * Texto para el comprador cuando POST /payments/brick rechaza el pago.
 * La API manda un `message` genérico y el `status_detail` de MP en `detail`:
 * el detalle dice el motivo real (fondos insuficientes, banco), pero un código
 * que no conocemos nunca se muestra crudo.
 */
export function rejectionMessage(body: {
  message?: string;
  detail?: string;
}): string {
  if (body.detail) {
    const mapped = mapMpErrorToSpanish(body.detail);
    if (mapped !== body.detail) return mapped;
  }
  return body.message || "Error al procesar el pago";
}
