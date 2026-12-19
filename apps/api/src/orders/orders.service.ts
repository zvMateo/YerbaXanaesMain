import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderDto } from './dto/update-order.dto';
import { PrismaService } from '../prisma/prisma.service';
import { CouponsService } from '../coupons/coupons.service';
import { PaymentsService } from '../payments/payments.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  InventoryReservationService,
  STOCK_RELEASING_STATUSES,
} from '../inventory/inventory-reservation.service';
import {
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  Prisma,
} from '@prisma/client';
import { paymentStatusAfterOrderStatus } from '../payments/payment-status';

function composeShippingAddressDisplay(dto: CreateOrderDto): string | null {
  const street = [
    dto.shippingStreetName?.trim(),
    dto.shippingStreetNumber?.trim(),
  ]
    .filter(Boolean)
    .join(' ');
  const extras = [
    dto.shippingFloor?.trim() ? `Piso ${dto.shippingFloor.trim()}` : '',
    dto.shippingApartment?.trim()
      ? `Depto ${dto.shippingApartment.trim()}`
      : '',
  ]
    .filter(Boolean)
    .join(' ');
  const composed = [street, extras].filter(Boolean).join(', ');
  if (composed) return composed;
  const legacy = dto.shippingAddress?.trim();
  return legacy || null;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly coupons: CouponsService,
    private readonly payments: PaymentsService,
    private readonly notifications: NotificationsService,
    private readonly reservation: InventoryReservationService,
  ) {}

  async create(dto: CreateOrderDto) {
    // Validar cupón ANTES de la transacción (lectura externa segura)
    // La validación final se hace dentro de la tx para evitar race conditions
    let couponValidation: Awaited<
      ReturnType<CouponsService['validate']>
    > | null = null;
    if (dto.couponCode) {
      // We'll get the amount after calculating; use a placeholder — re-validate inside tx
      // For now just check the coupon exists & is active
      await this.coupons.validate(dto.couponCode, 0).catch((e) => {
        // If it fails due to amount, ignore (we check again inside tx with real amount)
        if (!e.message?.includes('Monto mínimo')) throw e;
      });
    }

    // -------------------------------------------------------------
    // TRANSACCIÓN: Asegura consistencia de Stock
    // -------------------------------------------------------------
    const order = await this.prisma.$transaction(async (tx) => {
      // Misma reserva que el checkout online: un solo orden de locks para
      // todas las ventas, así una venta manual y una compra web simultáneas
      // no se traban. Devuelve los precios congelados de cada línea.
      const lines = await this.reservation.reserve(tx, dto.items);
      const totalAmount = lines.reduce(
        (sum, line) => sum + line.price * line.quantity,
        0,
      );
      const orderItemsData = lines.map((line) => ({
        variantId: line.variantId,
        quantity: line.quantity,
        price: new Prisma.Decimal(line.price),
      }));

      // 3. Crear la Orden Final
      // Mapeamos el payment method del DTO (si existe) al Provider de DB
      const paymentMethodStr = (dto.paymentMethod as any)?.toString();
      const paymentProvider =
        paymentMethodStr === 'CASH'
          ? PaymentProvider.CASH
          : paymentMethodStr === 'TRANSFER'
            ? PaymentProvider.TRANSFER
            : PaymentProvider.MERCADOPAGO;

      // El type de channel puede venir como enum o string, validamos si existe
      // Prisma lo acepta casteado a cualquier tipo dentro del enum
      const salesChannel = dto.channel as any;

      // Total con envío incluido
      const shippingCost = dto.shippingCost ? Number(dto.shippingCost) : 0;
      const subtotalWithShipping = totalAmount + shippingCost;

      // Aplicar cupón si viene en el DTO
      if (dto.couponCode) {
        couponValidation = await this.coupons.validate(
          dto.couponCode,
          subtotalWithShipping,
        );
      }

      const discount = couponValidation?.discountAmount ?? 0;
      const totalWithShipping = Math.max(0, subtotalWithShipping - discount);

      const order = await tx.order.create({
        data: {
          userId: dto.userId,
          customerName: dto.customerName,
          customerEmail: dto.customerEmail || dto.customerPhone || 'anonimo',
          customerPhone: dto.customerPhone,
          channel: salesChannel ?? 'ONLINE',
          notes: dto.notes,
          paymentProvider: paymentProvider,
          // Efectivo en feria/local: se considera cobrado al registrar.
          // Transferencia queda PENDING hasta que la dueña confirme el depósito.
          status:
            paymentProvider === PaymentProvider.CASH
              ? OrderStatus.PAID
              : OrderStatus.PENDING,
          paymentStatus:
            paymentProvider === PaymentProvider.CASH
              ? PaymentStatus.PAID
              : PaymentStatus.UNPAID,
          total: totalWithShipping,
          ...(paymentProvider === PaymentProvider.CASH
            ? { notifiedPaidAt: null }
            : {}),
          // Datos de entrega
          deliveryType: dto.deliveryType || 'pickup',
          shippingStreetName: dto.shippingStreetName?.trim() || null,
          shippingStreetNumber: dto.shippingStreetNumber?.trim() || null,
          shippingFloor: dto.shippingFloor?.trim() || null,
          shippingApartment: dto.shippingApartment?.trim() || null,
          shippingAddress: composeShippingAddressDisplay(dto),
          shippingCity: dto.shippingCity?.trim() || null,
          shippingProvinceCode: dto.shippingProvinceCode?.trim() || null,
          shippingDeliveryType:
            dto.shippingDeliveryType === 'S'
              ? 'S'
              : dto.shippingDeliveryType === 'D'
                ? 'D'
                : null,
          shippingAgencyCode: dto.shippingAgencyCode?.trim() || null,
          shippingZip: dto.shippingZip?.trim() || null,
          shippingCost: shippingCost > 0 ? shippingCost : null,
          shippingProvider: dto.shippingProvider,
          items: {
            create: orderItemsData,
          },
        },
        include: { items: true },
      });

      // Registrar descuento e incrementar usos del cupón
      if (couponValidation) {
        await this.coupons.applyToOrder(
          tx,
          order.id,
          couponValidation.couponId,
          couponValidation.discountAmount,
        );
      }

      return order;
    });

    // Venta en efectivo: notificar PAID (fail-open)
    if (order.status === OrderStatus.PAID) {
      void this.notifications.notifyOrderPaidIfNeeded(order.id);
    }

    return order;
  }

  findAll() {
    return this.prisma.order.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'desc' },
      include: {
        items: {
          include: {
            variant: {
              include: {
                product: true,
              },
            },
          },
        },
        user: true,
      },
    });
  }

  findOne(id: string) {
    return this.prisma.order.findFirst({
      where: { id, deletedAt: null },
      include: {
        items: {
          include: {
            variant: {
              include: {
                product: true,
              },
            },
          },
        },
        user: true,
      },
    });
  }

  async update(id: string, updateOrderDto: UpdateOrderDto) {
    // Extraemos campos con lógica especial / no actualizables en una transición directa

    const { status, note } = updateOrderDto;

    const existing = await this.prisma.order.findUnique({
      where: { id },
      select: { status: true, deletedAt: true, manualOverrideAt: true },
    });

    if (!existing) {
      throw new NotFoundException(`Orden ${id} no encontrada`);
    }

    // Idempotencia: si pidieron cancelar y ya está cancelada/soft-deleted, OK silencioso.
    if (
      status === 'CANCELLED' &&
      (existing.status === OrderStatus.CANCELLED || existing.deletedAt)
    ) {
      return this.prisma.order.findUnique({ where: { id } });
    }

    // Resto de operaciones sobre órdenes soft-deleted no se permiten.
    if (existing.deletedAt) {
      throw new BadRequestException(
        `Orden ${id} está cancelada/eliminada y no se puede modificar`,
      );
    }

    // Transición PENDING → CANCELLED: delegar a payments para restaurar stock + audit
    if (status === 'CANCELLED' && existing.status === OrderStatus.PENDING) {
      const cancelled = await this.payments.cancelPendingOrderWithStockRestore(
        id,
        note?.trim() || 'backoffice_manual_cancel',
        undefined,
        'MANUAL_OVERRIDE',
      );

      if (!cancelled) {
        throw new BadRequestException(
          'No se pudo cancelar la orden (estado ya cambió o tiene override manual)',
        );
      }

      return this.findOne(id);
    }

    // Cambio de status libre (PAID, REJECTED, REFUNDED, etc.).
    // Va en transacción porque llevar una orden a un estado terminal devuelve
    // mercadería al inventario, y eso tiene que ser atómico con el cambio de
    // estado: si falla el update, el stock no puede quedar devuelto.
    return this.prisma.$transaction(async (tx) => {
      // Relectura bajo lock: `existing` se leyó fuera de la transacción y para
      // la auditoría hace falta el estado real de origen.
      await tx.$queryRaw`
        SELECT id
        FROM "Order"
        WHERE id = ${id}
        FOR UPDATE
      `;

      const current = await tx.order.findUnique({
        where: { id },
        select: {
          id: true,
          status: true,
          stockReleasedAt: true,
          paymentStatus: true,
          paymentProvider: true,
          items: { select: { variantId: true, quantity: true } },
        },
      });

      if (!current) {
        throw new NotFoundException(`Orden ${id} no encontrada`);
      }

      const patch: Prisma.OrderUpdateInput = {};
      if (status && STOCK_RELEASING_STATUSES.includes(status)) {
        await this.reservation.release(tx, id, status);
      } else if (status && current.stockReleasedAt) {
        // Reactivar una orden que ya devolvió su mercadería (CANCELLED → PAID):
        // el stock vuelve a salir, o el cambio falla si ya no alcanza.
        await this.reservation.reserve(tx, current.items);
        patch.stockReleasedAt = null;
      }

      if (status) {
        patch.status = status;
        patch.manualOverrideAt = new Date();
        const nextPaymentStatus = paymentStatusAfterOrderStatus(
          status,
          current.paymentStatus,
          current.paymentProvider,
        );
        if (nextPaymentStatus) patch.paymentStatus = nextPaymentStatus;
      }
      if (note !== undefined) {
        patch.notes = note;
      }

      const updated = await tx.order.update({ where: { id }, data: patch });

      if (status) {
        await tx.orderStateChange.create({
          data: {
            orderId: id,
            fromStatus: current.status,
            toStatus: status,
            source: 'MANUAL_OVERRIDE',
            reason: note?.trim() || 'backoffice_status_change',
          },
        });
      }

      return updated;
    });
  }

  /**
   * Soft delete. Devuelve el stock antes de archivar la orden: una orden
   * borrada no la va a liberar nadie después. `release()` es idempotente, así
   * que borrar algo ya cancelado no duplica la devolución.
   */
  remove(id: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id
        FROM "Order"
        WHERE id = ${id}
        FOR UPDATE
      `;

      const current = await tx.order.findUnique({
        where: { id },
        select: { id: true, deletedAt: true },
      });

      if (!current) {
        throw new NotFoundException(`Orden ${id} no encontrada`);
      }

      if (current.deletedAt) {
        return tx.order.findUnique({ where: { id } });
      }

      await this.reservation.release(tx, id, 'ORDER_DELETED');

      return tx.order.update({
        where: { id },
        data: { deletedAt: new Date() },
      });
    });
  }

  // -------------------------------------------------------------
  // VALIDACIÓN: Verifica stock disponible SIN crear la orden
  // Usado antes del checkout para mostrar errores al usuario
  // -------------------------------------------------------------
  async validateStock(items: { variantId: string; quantity: number }[]) {
    const results = await Promise.all(
      items.map(async (item) => {
        const variant = await this.prisma.productVariant.findUnique({
          where: { id: item.variantId },
          include: {
            product: { select: { name: true } },
            ingredients: {
              include: { inventoryItem: true },
            },
          },
        });

        if (!variant) {
          return {
            variantId: item.variantId,
            valid: false,
            productName: 'Producto no encontrado',
            requested: item.quantity,
            available: 0,
            error: 'Producto no encontrado',
          };
        }

        // Si tiene receta (ingredientes), calculamos stock máximo posible
        if (variant.ingredients && variant.ingredients.length > 0) {
          // Stock máximo = cuántas unidades podemos hacer con el inventario actual
          let maxUnitsPossible = Infinity;

          for (const ingredient of variant.ingredients) {
            const unitsFromThisIngredient = Math.floor(
              ingredient.inventoryItem.currentStock /
                ingredient.quantityRequired,
            );
            maxUnitsPossible = Math.min(
              maxUnitsPossible,
              unitsFromThisIngredient,
            );
          }

          const hasStock = maxUnitsPossible >= item.quantity;

          return {
            variantId: item.variantId,
            productName: variant.product.name,
            variantName: variant.name,
            valid: hasStock,
            requested: item.quantity,
            available: maxUnitsPossible,
            error: hasStock
              ? null
              : `Solo podemos elaborar ${maxUnitsPossible} unidades`,
            isVirtualStock: true,
          };
        } else {
          // Stock directo
          const hasStock = (variant.stock || 0) >= item.quantity;

          return {
            variantId: item.variantId,
            productName: variant.product.name,
            variantName: variant.name,
            valid: hasStock,
            requested: item.quantity,
            available: variant.stock || 0,
            error: hasStock ? null : `Stock insuficiente`,
            isVirtualStock: false,
          };
        }
      }),
    );

    const allValid = results.every((r) => r.valid);
    const invalidItems = results.filter((r) => !r.valid);

    return {
      valid: allValid,
      items: results,
      errors: invalidItems.map((item) => ({
        product: item.productName,
        variant: item.variantName,
        requested: item.requested,
        available: item.available,
        message: item.error,
      })),
      canProceed: allValid,
    };
  }
}
