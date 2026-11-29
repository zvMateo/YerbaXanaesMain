-- Estado del cobro separado del avance del pedido. Mercado Pago lo escribe
-- aunque la dueña haya cambiado el pedido a mano: un reclamo, un reembolso o
-- un contracargo sobre algo ya despachado deja de quedar tapado.

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('UNPAID', 'PAID', 'IN_DISPUTE', 'REFUNDED', 'CHARGED_BACK');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'UNPAID';

-- Backfill de órdenes históricas desde el estado del pedido.
--
-- Cobradas: las que siguen vivas después del pago, y las canceladas que igual
-- recibieron un pago aprobado y esperan reembolso (approved_needs_refund).
UPDATE "Order"
SET "paymentStatus" = 'PAID'
WHERE "status" IN ('PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED')
   OR "mpStatus" = 'approved_needs_refund';

-- Reembolsadas. Hasta hoy un contracargo también terminaba en REFUNDED: no hay
-- forma de distinguirlos desde los datos, así que quedan como reembolso.
UPDATE "Order"
SET "paymentStatus" = 'REFUNDED'
WHERE "status" = 'REFUNDED';
