import { OrderStatus, PaymentStatus } from '@prisma/client';

/*
 * Reglas del estado del cobro (Order.paymentStatus), separado del avance del
 * pedido (Order.status). Puras y sin dependencias, para que pagos, pedidos y
 * envíos las compartan sin importarse entre sí.
 */

/**
 * Desde qué estado de cobro se llega a cada uno. Un aviso viejo o repetido de
 * MP no puede pisar uno más nuevo: un 'approved' que llega tarde no borra un
 * reembolso ni un contracargo. Un reclamo o una reversión sí entran desde
 * UNPAID: prueban que hubo cobro aunque el aprobado se haya perdido o llegue
 * después, y descartarlos dejaba el caso sin aviso.
 */
export const PAYMENT_STATUS_FROM: Record<PaymentStatus, PaymentStatus[]> = {
  [PaymentStatus.UNPAID]: [],
  [PaymentStatus.PAID]: [PaymentStatus.UNPAID, PaymentStatus.IN_DISPUTE],
  [PaymentStatus.IN_DISPUTE]: [PaymentStatus.UNPAID, PaymentStatus.PAID],
  [PaymentStatus.REFUNDED]: [
    PaymentStatus.UNPAID,
    PaymentStatus.PAID,
    PaymentStatus.IN_DISPUTE,
  ],
  [PaymentStatus.CHARGED_BACK]: [
    PaymentStatus.UNPAID,
    PaymentStatus.PAID,
    PaymentStatus.IN_DISPUTE,
  ],
};

/** Cobros en reclamo o revertidos: la mercadería no debería salir. */
export const PAYMENT_AT_RISK: PaymentStatus[] = [
  PaymentStatus.IN_DISPUTE,
  PaymentStatus.REFUNDED,
  PaymentStatus.CHARGED_BACK,
];

/**
 * Pedidos que la dueña ya está preparando o despachó. Mercado Pago no los
 * mueve: lo que pase con el cobro va a paymentStatus y decide ella.
 */
export const IN_FULFILLMENT: OrderStatus[] = [
  OrderStatus.PROCESSING,
  OrderStatus.SHIPPED,
  OrderStatus.DELIVERED,
];

/**
 * Estado del cobro que sigue a un cambio de estado del pedido. Pasar a PAID
 * es cobrar (tarjeta aprobada, transferencia o efectivo confirmados por la
 * dueña); nunca pisa un reembolso o un reclamo. Undefined = no cambia.
 */
export function paymentStatusAfterOrderStatus(
  newStatus: OrderStatus,
  current: PaymentStatus,
): PaymentStatus | undefined {
  return newStatus === OrderStatus.PAID && current === PaymentStatus.UNPAID
    ? PaymentStatus.PAID
    : undefined;
}

/**
 * Pedidos vivos: cobrados con mercadería por salir o ya salida. Un cobro en
 * riesgo sobre ellos se avisa, y son los únicos que cuentan como venta.
 */
export const LIVE_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.PAID,
  ...IN_FULFILLMENT,
];
