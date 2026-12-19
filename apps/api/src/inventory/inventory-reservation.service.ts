import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { OrderStatus, Prisma } from '@prisma/client';

/**
 * Estados en los que la mercadería vuelve al inventario.
 *
 * Vive acá y no en cada servicio porque hoy lo consultan tres caminos
 * distintos (backoffice, borrado de orden y webhook de MP); duplicar la lista
 * es la forma segura de que uno se olvide de un estado.
 */
export const STOCK_RELEASING_STATUSES: OrderStatus[] = [
  OrderStatus.CANCELLED,
  OrderStatus.REFUNDED,
  OrderStatus.REJECTED,
];

/** Línea de orden con el precio congelado al momento de reservar. */
export interface ReservedLine {
  variantId: string;
  quantity: number;
  price: number;
}

/** Cantidad pedida a una fila de inventario, con el nombre para el error. */
interface Demand {
  needed: number;
  name: string;
}

function addDemand(
  demand: Map<string, Demand>,
  id: string,
  quantity: number,
  name: string,
) {
  const current = demand.get(id);
  demand.set(id, { needed: (current?.needed ?? 0) + quantity, name });
}

/**
 * Único lugar donde el inventario se reserva y se libera.
 *
 * El stock de una variante puede venir de dos lados: de su propia columna
 * `stock`, o de los `InventoryItem` que consume su receta. Antes cada camino
 * que cancelaba una orden reimplementaba esa distinción, y algunos ni
 * devolvían el stock. Acá vive una sola vez, en las dos direcciones.
 *
 * Ambos métodos reciben el `TransactionClient`: quien llama abre la
 * transacción, porque reservar o liberar siempre acompaña otra escritura
 * (crear la orden, cambiarle el estado) que tiene que ser atómica con esto.
 */
@Injectable()
export class InventoryReservationService {
  private readonly logger = new Logger(InventoryReservationService.name);

  /**
   * Descuenta el inventario de cada línea y devuelve el snapshot de precios
   * para persistir en la orden.
   *
   * No recibe `orderId` porque la reserva ocurre antes de que la orden exista:
   * si el stock no alcanza, no hay orden que crear.
   */
  async reserve(
    tx: Prisma.TransactionClient,
    items: { variantId: string; quantity: number }[],
  ): Promise<ReservedLine[]> {
    const lines: ReservedLine[] = [];
    // Lo que pide la orden a cada fila, sumado: dos variantes pueden salir
    // del mismo insumo (500g y 1kg de la misma yerba a granel).
    const inventoryDemand = new Map<string, Demand>();
    const variantDemand = new Map<string, Demand>();

    for (const item of items) {
      const variant = await tx.productVariant.findUnique({
        where: { id: item.variantId },
        include: {
          ingredients: { include: { inventoryItem: true } },
          product: { select: { name: true } },
        },
      });

      if (!variant) {
        throw new BadRequestException(
          `Variante ${item.variantId} no encontrada`,
        );
      }

      lines.push({
        variantId: item.variantId,
        quantity: item.quantity,
        price: Number(variant.price),
      });

      if (variant.ingredients.length > 0) {
        for (const ingredient of variant.ingredients) {
          addDemand(
            inventoryDemand,
            ingredient.inventoryItemId,
            ingredient.quantityRequired * item.quantity,
            ingredient.inventoryItem.name,
          );
        }
      } else {
        addDemand(
          variantDemand,
          variant.id,
          item.quantity,
          variant.product.name,
        );
      }
    }

    // Locks en un orden fijo (insumos y después variantes, cada grupo por
    // id): dos checkouts con los mismos productos en distinto orden se
    // esperan en vez de trabarse en un deadlock. NO KEY UPDATE alcanza porque
    // solo cambia el stock, y no choca con el lock de clave foránea que toma
    // una edición de receta al insertar VariantIngredient.
    const inventoryIds = [...inventoryDemand.keys()].sort();
    const variantIds = [...variantDemand.keys()].sort();
    for (const id of inventoryIds) {
      await tx.$queryRaw`SELECT id FROM "InventoryItem" WHERE id = ${id} FOR NO KEY UPDATE`;
    }
    for (const id of variantIds) {
      await tx.$queryRaw`SELECT id FROM "ProductVariant" WHERE id = ${id} FOR NO KEY UPDATE`;
    }

    for (const id of inventoryIds) {
      const { needed, name } = inventoryDemand.get(id)!;
      const locked = await tx.inventoryItem.findUnique({ where: { id } });
      if (!locked || locked.currentStock < needed) {
        throw new BadRequestException(`Stock insuficiente de '${name}'.`);
      }
      await tx.inventoryItem.update({
        where: { id },
        data: { currentStock: { decrement: needed } },
      });
    }

    for (const id of variantIds) {
      const { needed, name } = variantDemand.get(id)!;
      const locked = await tx.productVariant.findUnique({ where: { id } });
      if ((locked?.stock ?? 0) < needed) {
        throw new BadRequestException(`Stock insuficiente de '${name}'.`);
      }
      await tx.productVariant.update({
        where: { id },
        data: { stock: { decrement: needed } },
      });
    }

    return lines;
  }

  /**
   * Devuelve al inventario el stock que la orden tenía reservado.
   *
   * Es idempotente: `stockReleasedAt` marca que ya se devolvió, así que
   * cancelar dos veces (webhook y cleanup pisándose, o un reintento) no
   * duplica la devolución. Devuelve `false` cuando no hizo nada.
   *
   * No escribe `OrderStateChange`: el cambio de estado lo hace y lo audita
   * quien llama, y duplicar la fila de auditoría ensucia el historial.
   */
  async release(
    tx: Prisma.TransactionClient,
    orderId: string,
    reason: string,
  ): Promise<boolean> {
    // El lock va antes de la lectura: sin él, dos liberaciones concurrentes
    // leen ambas stockReleasedAt en null y devuelven el stock dos veces.
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;

    const order = await tx.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        stockReleasedAt: true,
        items: { select: { variantId: true, quantity: true } },
      },
    });

    if (!order) {
      this.logger.warn(`release: orden ${orderId} no encontrada`);
      return false;
    }

    if (order.stockReleasedAt) {
      this.logger.log(
        `release: orden ${orderId} ya había devuelto stock, se ignora (${reason})`,
      );
      return false;
    }

    const inventoryReturn = new Map<string, number>();
    const variantReturn = new Map<string, number>();
    for (const item of order.items) {
      const variant = await tx.productVariant.findUnique({
        where: { id: item.variantId },
        include: { ingredients: true },
      });

      // Variante borrada después de la venta: no hay a dónde devolver.
      if (!variant) {
        this.logger.warn(
          `release: variante ${item.variantId} de la orden ${orderId} ya no existe`,
        );
        continue;
      }

      if (variant.ingredients.length > 0) {
        for (const ingredient of variant.ingredients) {
          const id = ingredient.inventoryItemId;
          inventoryReturn.set(
            id,
            (inventoryReturn.get(id) ?? 0) +
              ingredient.quantityRequired * item.quantity,
          );
        }
      } else {
        variantReturn.set(
          variant.id,
          (variantReturn.get(variant.id) ?? 0) + item.quantity,
        );
      }
    }

    // Mismo orden fijo que reserve(): cada update toma el lock de su fila.
    for (const id of [...inventoryReturn.keys()].sort()) {
      await tx.inventoryItem.update({
        where: { id },
        data: { currentStock: { increment: inventoryReturn.get(id)! } },
      });
    }
    for (const id of [...variantReturn.keys()].sort()) {
      await tx.productVariant.update({
        where: { id },
        data: { stock: { increment: variantReturn.get(id)! } },
      });
    }

    await tx.order.update({
      where: { id: orderId },
      data: { stockReleasedAt: new Date() },
    });

    this.logger.log(
      `release: stock devuelto de la orden ${orderId} (${reason})`,
    );
    return true;
  }
}
