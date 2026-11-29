import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OrderStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  InventoryReservationService,
  STOCK_RELEASING_STATUSES,
} from '../inventory/inventory-reservation.service';
import { fetchWithTimeout } from '../common/fetch-with-timeout';

// La reconciliación corre en batch y en background: un timeout corto evita
// que una orden lenta frene las 99 restantes del lote.
const MP_RECONCILIATION_TIMEOUT_MS = 5_000;

/**
 * PAYMENTS SYNC SERVICE
 *
 * Maneja toda la lógica de auditoría, mapeo de estados y reconciliación
 * con Mercado Pago. Garantiza que Mercado Pago es la fuente de verdad
 * pero respeta manual overrides desde backoffice.
 */
@Injectable()
export class PaymentsSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PaymentsSyncService.name);
  private reconciliationInterval: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
    private readonly reservation: InventoryReservationService,
  ) {}

  onModuleInit() {
    const intervalMinutes = Math.max(
      1,
      Number(this.config.get('MP_RECONCILIATION_INTERVAL_MINUTES') ?? 5),
    );

    this.reconciliationInterval = setInterval(() => {
      void this.reconcileOrdersWithMercadoPago();
    }, intervalMinutes * 60_000);

    this.reconciliationInterval.unref?.();
    this.logger.log(
      `Reconciliación automática con MP iniciada (cada ${intervalMinutes} min)`,
    );
  }

  onModuleDestroy() {
    if (this.reconciliationInterval) {
      clearInterval(this.reconciliationInterval);
      this.reconciliationInterval = null;
    }
  }

  /**
   * Mapea TODOS los estados posibles de Mercado Pago a nuestros OrderStatus
   *
   * MP puede devolver:
   * - approved       → PAID  (Payments API /v1/payments — tarjeta, billetera, ticket confirmado)
   * - processed      → PAID  (Orders API /v1/orders — wallet/preference del Brick)
   * - pending        → PENDING (offline payment, ancora no confirmado)
   * - in_process     → PENDING (en procesamiento, no completado)
   * - authorized     → PENDING (tarjeta autorizada, no capturada)
   * - rejected       → CANCELLED (rechazado)
   * - cancelled      → CANCELLED (cancelado)
   * - refunded       → REFUNDED (reembolsado)
   * - closed         → CANCELLED (cerrado sin completar)
   * - expired        → CANCELLED (expirado)
   */
  mapMercadoPagoStatus(
    mpStatus: string,
    mpStatusDetail?: string,
  ): OrderStatus | null {
    const status = mpStatus?.toLowerCase();

    switch (status) {
      // ✅ COMPLETADO
      // 'approved'  → Payments API (/v1/payments) — tarjetas, billetera MP, tickets confirmados
      // 'processed' → Orders API  (/v1/orders)  — wallet/preference del Brick
      case 'approved':
      case 'processed':
        return OrderStatus.PAID;

      // ⏳ PENDIENTE (múltiples razones)
      case 'pending':
        // Offline payment (Rapipago, OXXO, etc.) - esperando confirmación física
        return OrderStatus.PENDING;
      case 'in_process':
        // Procesándose pero no completado
        return OrderStatus.PENDING;
      case 'authorized':
        // Autorizado pero no capturado
        return OrderStatus.PENDING;

      // ❌ RECHAZADO / CANCELADO
      case 'rejected':
        return OrderStatus.CANCELLED;
      case 'cancelled':
        return OrderStatus.CANCELLED;
      case 'closed':
        return OrderStatus.CANCELLED;
      case 'expired':
        return OrderStatus.CANCELLED;

      // 🔄 REEMBOLSADO
      case 'refunded':
        return OrderStatus.REFUNDED;

      // 💳 CONTRACARGO: el comprador desconoció el consumo y el banco le
      // devolvió la plata. Se trata como reembolso porque el dinero salió
      // igual; sin esto el webhook caía en el default y la orden quedaba
      // como pagada para siempre.
      //
      // shortcut: comparte estado con el reembolso, así que también devuelve
      // el stock al inventario. En un contracargo el comprador suele quedarse
      // con la mercadería, así que eso puede inflar el inventario y hay que
      // ajustarlo a mano. Si pasa seguido, corresponde un estado propio.
      case 'charged_back':
        return OrderStatus.REFUNDED;

      default:
        this.logger.warn(
          `Estado desconocido de MP: '${mpStatus}' (detail: '${mpStatusDetail}')`,
        );
        return null;
    }
  }

  /**
   * Actualiza estado CON AUDITORÍA completa
   *
   * PROTECCIONES:
   * 1. Row-level lock (FOR UPDATE) para evitar race conditions
   * 2. Idempotencia: no actualiza si ya está en ese estado
   * 3. Manual override protection: webhook no revierte cambios manuales
   * 4. Atomicidad: estado + auditoría en misma transacción
   *
   * @returns true si se actualizó, false si no
   */
  async updateOrderStatusWithAudit(params: {
    orderId: string;
    newStatus: OrderStatus;
    source:
      | 'WEBHOOK_MERCADOPAGO'
      | 'CARD_PAYMENT_API'
      | 'MANUAL_OVERRIDE'
      | 'CLEANUP_TIMEOUT'
      | 'PAYMENT_REJECTED'
      | 'RECONCILIATION'
      | 'SYSTEM_ERROR';
    mpPaymentId?: string;
    mpRawStatus?: string;
    reason?: string;
    changedByEmail?: string;
    notes?: string;
  }): Promise<boolean> {
    const updated = await this.prisma.$transaction(async (tx) => {
      // 1. LOCK: Bloquea la fila para evitar race conditions
      await tx.$queryRaw`
        SELECT id
        FROM "Order"
        WHERE id = ${params.orderId}
        FOR UPDATE
      `;

      // 2. FETCH: Lee estado actual
      const order = await tx.order.findUnique({
        where: { id: params.orderId },
        select: {
          id: true,
          status: true,
          manualOverrideAt: true,
          deletedAt: true,
          stockReleasedAt: true,
          items: { select: { variantId: true, quantity: true } },
        },
      });

      if (!order || order.deletedAt) {
        this.logger.warn(`Order ${params.orderId} no existe o está eliminada`);
        return false;
      }

      // 3. IDEMPOTENCIA: No cambiar si ya está en ese estado
      if (order.status === params.newStatus) {
        this.logger.log(
          `Order ${params.orderId} ya tiene status ${params.newStatus}`,
        );
        return false;
      }

      // 4. MANUAL OVERRIDE PROTECTION: Si webhook intenta revertir override manual, IGNORAR
      if (
        params.source === 'WEBHOOK_MERCADOPAGO' &&
        order.manualOverrideAt !== null
      ) {
        this.logger.warn(
          `Webhook IGNORADO para ${params.orderId}: existe manualOverride anterior`,
        );
        return false;
      }

      // 5. STOCK: Los estados terminales devuelven la mercadería al inventario.
      //    Va después de las guardas (idempotencia y manual override) para no
      //    liberar en un cambio que se va a descartar, y dentro de la misma
      //    transacción que el update para que sea atómico con el estado.
      let reReserved = false;
      if (STOCK_RELEASING_STATUSES.includes(params.newStatus)) {
        await this.reservation.release(tx, params.orderId, params.newStatus);
      } else if (order.stockReleasedAt) {
        // Reactivar una orden que ya devolvió su mercadería (CANCELLED → PAID
        // a mano): el stock vuelve a salir. Si ya no alcanza, reserve() lanza
        // y el cambio entero se revierte en vez de vender dos veces.
        await this.reservation.reserve(tx, order.items);
        reReserved = true;
      }

      // 6. UPDATE: Actualiza estado + metadata
      await tx.order.update({
        where: { id: params.orderId },
        data: {
          status: params.newStatus,
          ...(params.mpPaymentId ? { mpPaymentId: params.mpPaymentId } : {}),
          ...(params.mpRawStatus ? { mpStatus: params.mpRawStatus } : {}),
          ...(reReserved ? { stockReleasedAt: null } : {}),
          // Mark manual override si viene de backoffice
          ...(params.source === 'MANUAL_OVERRIDE'
            ? {
                manualOverrideAt: new Date(),
                manualOverrideReason: params.reason,
              }
            : {}),
        },
      });

      // 7. AUDIT: Registra en tabla OrderStateChange
      await tx.orderStateChange.create({
        data: {
          orderId: params.orderId,
          fromStatus: order.status,
          toStatus: params.newStatus,
          source: params.source,
          mpPaymentId: params.mpPaymentId,
          mpRawStatus: params.mpRawStatus,
          reason: params.reason,
          changedByEmail: params.changedByEmail,
          notes: params.notes,
        },
      });

      this.logger.log(
        {
          event: 'order_status_updated_with_audit',
          orderId: params.orderId,
          from: order.status,
          to: params.newStatus,
          source: params.source,
          changedBy: params.changedByEmail,
        },
        'OrderStateAudit',
      );

      return true;
    });

    // Fuera de la tx: email fail-open (no revierte PAID)
    if (updated && params.newStatus === OrderStatus.PAID) {
      void this.notifications.notifyOrderPaidIfNeeded(params.orderId);
    }

    return updated;
  }

  /**
   * RECONCILIACIÓN AUTOMÁTICA: Sincroniza BD con MP
   *
   * Busca órdenes PENDING/PROCESSING que tienen mpPaymentId,
   * consulta estado actual en MP, y actualiza si diferente.
   *
   * EXCLUYE órdenes con manual override (respeta backoffice).
   *
   * Ejecuta cada 5 minutos (configurable)
   */
  async reconcileOrdersWithMercadoPago(): Promise<{
    reconciled: number;
    updated: number;
    errors: number;
  }> {
    this.logger.log('Iniciando reconciliación automática con Mercado Pago...');

    const accessToken = this.config.get<string>('MP_ACCESS_TOKEN');
    if (!accessToken) {
      this.logger.error(
        'MP_ACCESS_TOKEN no configurado - reconciliación abortada',
      );
      return { reconciled: 0, updated: 0, errors: 0 };
    }

    // Los reembolsos llegan sobre órdenes que ya están PAID, así que la pasada
    // periódica también las mira: es la red que recupera un webhook perdido.
    // Van acotadas por fecha porque las pagadas se acumulan para siempre y sin
    // ventana terminarían llenando el batch, dejando sin reconciliar justo las
    // PENDING, que son las urgentes.
    const paidLookbackDays = Math.max(
      1,
      Number(this.config.get('MP_PAID_RECONCILIATION_DAYS') ?? 30),
    );
    const paidCutoff = new Date(
      Date.now() - paidLookbackDays * 24 * 60 * 60_000,
    );

    // Buscar órdenes que necesitan reconciliar
    // shortcut: un solo batch para los dos grupos; si el volumen de pagadas
    // dentro de la ventana llegara a superar el take, hay que partirlo en dos
    // queries (pendientes primero) para que no se coman el lote.
    const ordersToReconcile = await this.prisma.order.findMany({
      where: {
        deletedAt: null,
        mpPaymentId: { not: null },
        OR: [
          { status: { in: [OrderStatus.PENDING, OrderStatus.PROCESSING] } },
          { status: OrderStatus.PAID, createdAt: { gte: paidCutoff } },
        ],
      },
      select: {
        id: true,
        status: true,
        mpPaymentId: true,
        manualOverrideAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 100, // Procesar en batches para no sobrecargar
    });

    let reconciled = 0,
      updated = 0,
      errors = 0;

    for (const order of ordersToReconcile) {
      // Skip si backoffice hizo override manual
      if (order.manualOverrideAt !== null) {
        continue;
      }

      try {
        // Fetch payment status desde Mercado Pago
        const response = await fetchWithTimeout(
          `https://api.mercadopago.com/v1/payments/${order.mpPaymentId}`,
          { headers: { Authorization: `Bearer ${accessToken}` } },
          MP_RECONCILIATION_TIMEOUT_MS,
        );

        if (!response.ok) {
          this.logger.warn(
            `No se pudo fetch payment ${order.mpPaymentId} desde MP`,
          );
          errors++;
          continue;
        }

        const mpPayment = await response.json();
        const newStatus = this.mapMercadoPagoStatus(
          mpPayment.status,
          mpPayment.status_detail,
        );

        reconciled++;

        // Si estado en MP difiere del local, actualizar
        if (newStatus && newStatus !== order.status) {
          const success = await this.updateOrderStatusWithAudit({
            orderId: order.id,
            newStatus,
            source: 'RECONCILIATION',
            mpPaymentId: order.mpPaymentId ?? undefined,
            mpRawStatus: mpPayment.status_detail,
            reason: `Reconciliation: MP tiene ${mpPayment.status} pero BD tenía ${order.status}`,
          });

          if (success) {
            updated++;
          }
        }
      } catch (error) {
        errors++;
        this.logger.error(
          `Error reconciliando orden ${order.id}: ${error instanceof Error ? error.message : 'Unknown'}`,
        );
      }
    }

    this.logger.log(
      {
        event: 'mercadopago_reconciliation_completed',
        reconciled,
        updated,
        errors,
        summary: `Reconciled ${reconciled} orders, updated ${updated}, errors ${errors}`,
      },
      'Reconciliation',
    );

    return { reconciled, updated, errors };
  }

  /**
   * MANUAL OVERRIDE desde backoffice
   *
   * Permite que tu clienta cambie estado manualmente y PREVIENE que webhook lo revert.
   * Auditable: queda registrado quién cambió y por qué.
   */
  async manuallyOverrideOrderStatus(
    orderId: string,
    newStatus: OrderStatus,
    changedByEmail: string,
    reason: string,
  ): Promise<boolean> {
    return this.updateOrderStatusWithAudit({
      orderId,
      newStatus,
      source: 'MANUAL_OVERRIDE',
      reason,
      changedByEmail,
      notes: `Manual override desde backoffice por ${changedByEmail}`,
    });
  }

  /**
   * GET: Historial de cambios de estado para una orden
   * Útil para debugging y auditoría
   */
  async getOrderStateHistory(orderId: string) {
    return this.prisma.orderStateChange.findMany({
      where: { orderId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        fromStatus: true,
        toStatus: true,
        source: true,
        reason: true,
        changedByEmail: true,
        createdAt: true,
      },
    });
  }
}
