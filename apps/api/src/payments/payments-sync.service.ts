import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OrderStatus, PaymentStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  InventoryReservationService,
  STOCK_RELEASING_STATUSES,
} from '../inventory/inventory-reservation.service';
import { fetchWithTimeout } from '../common/fetch-with-timeout';
import {
  IN_FULFILLMENT,
  LIVE_ORDER_STATUSES,
  PAYMENT_AT_RISK,
  PAYMENT_STATUS_FROM,
  paymentStatusAfterOrderStatus,
} from './payment-status';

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
  // Con MP lento una pasada (100 órdenes × 5 s) supera el intervalo: sin esto
  // se solapaban y duplicaban las consultas.
  private reconcileRunning = false;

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
   * - in_mediation / charged_back → null: son del cobro, no del pedido
   *   (ver mapMercadoPagoPaymentStatus). No mueven el estado ni el stock.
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

      // ⚖️ RECLAMO / CONTRACARGO: van a paymentStatus. En un contracargo el
      // comprador suele quedarse con la mercadería, así que devolver stock
      // inflaba el inventario; la dueña lo suma con "Devolución recibida".
      case 'in_mediation':
      case 'charged_back':
        return null;

      default:
        this.logger.warn(
          `Estado desconocido de MP: '${mpStatus}' (detail: '${mpStatusDetail}')`,
        );
        return null;
    }
  }

  /**
   * Mapea un estado de Mercado Pago al estado del COBRO. Null cuando el aviso
   * no cambia el cobro (pendiente, rechazado de un intento, etc.).
   *
   * - approved / processed            → PAID
   * - in_mediation                    → IN_DISPUTE (Payments API)
   * - charged_back + in_process       → IN_DISPUTE (Orders API: reclamo en curso)
   * - charged_back + settled/otro     → CHARGED_BACK
   * - refunded                        → REFUNDED
   *
   * charged_back/reimbursed queda como CHARGED_BACK: la doc de MP lo describe
   * a la vez como plata para el vendedor y para el comprador. Una falsa alarma
   * (la dueña lo revisa en MP) es mejor que despachar sin cobro.
   */
  mapMercadoPagoPaymentStatus(
    mpStatus: string,
    mpStatusDetail?: string,
  ): PaymentStatus | null {
    switch (mpStatus?.toLowerCase()) {
      case 'approved':
      case 'processed':
        return PaymentStatus.PAID;
      case 'in_mediation':
        return PaymentStatus.IN_DISPUTE;
      case 'charged_back':
        return mpStatusDetail?.toLowerCase() === 'in_process'
          ? PaymentStatus.IN_DISPUTE
          : PaymentStatus.CHARGED_BACK;
      case 'refunded':
        return PaymentStatus.REFUNDED;
      default:
        return null;
    }
  }

  /**
   * Registra el estado del cobro informado por Mercado Pago. No lo frena un
   * cambio manual del pedido: es justo el caso que antes quedaba tapado.
   *
   * El UPDATE es condicional (PAYMENT_STATUS_FROM), así que es atómico e
   * idempotente sin lock: un aviso repetido no cambia nada ni avisa dos veces.
   *
   * @returns true si el cobro cambió
   */
  async recordPaymentStatus(
    orderId: string,
    next: PaymentStatus,
  ): Promise<boolean> {
    const { count } = await this.prisma.order.updateMany({
      where: { id: orderId, paymentStatus: { in: PAYMENT_STATUS_FROM[next] } },
      data: { paymentStatus: next },
    });
    if (count === 0) return false;

    this.logger.log(
      { event: 'order_payment_status_updated', orderId, paymentStatus: next },
      'OrderStateAudit',
    );

    if (PAYMENT_AT_RISK.includes(next)) {
      // Se mira el estado después del cambio: un reembolso que la dueña hizo
      // desde MP sobre un pedido sin preparar ya lo cerró (REFUNDED) y no
      // hace falta avisarle de algo que hizo ella. Si la relectura falla se
      // avisa igual: el cambio ya quedó guardado y un reintento de MP no
      // volvería a avisar.
      let shouldNotify = true;
      try {
        const order = await this.prisma.order.findUnique({
          where: { id: orderId },
          select: { status: true },
        });
        shouldNotify = !!order && LIVE_ORDER_STATUSES.includes(order.status);
      } catch (error) {
        this.logger.error(
          `No se pudo releer la orden ${orderId} tras registrar ${next}: se avisa igual`,
          error instanceof Error ? error.stack : error,
        );
      }
      if (shouldNotify) {
        this.logger.warn(`Cobro en riesgo (${next}) en la orden ${orderId}`);
        void this.notifications.notifyPaymentAtRisk(orderId, next);
      }
    }

    return true;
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
          paymentStatus: true,
          paymentProvider: true,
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

      // 4. MANUAL OVERRIDE PROTECTION: Mercado Pago (webhook o reconciliación)
      //    no revierte un cambio manual ni mueve un pedido en preparación o
      //    enviado. Se rechequea acá, con el lock tomado: la lectura previa de
      //    quien llama puede ser vieja.
      const fromMercadoPago =
        params.source === 'WEBHOOK_MERCADOPAGO' ||
        params.source === 'RECONCILIATION';
      if (
        fromMercadoPago &&
        (order.manualOverrideAt !== null ||
          IN_FULFILLMENT.includes(order.status))
      ) {
        this.logger.warn(
          `${params.source} IGNORADO para ${params.orderId}: override manual o pedido en ${order.status}`,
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
      const nextPaymentStatus = paymentStatusAfterOrderStatus(
        params.newStatus,
        order.paymentStatus,
        order.paymentProvider,
      );
      await tx.order.update({
        where: { id: params.orderId },
        data: {
          status: params.newStatus,
          ...(params.mpPaymentId ? { mpPaymentId: params.mpPaymentId } : {}),
          ...(params.mpRawStatus ? { mpStatus: params.mpRawStatus } : {}),
          ...(reReserved ? { stockReleasedAt: null } : {}),
          ...(nextPaymentStatus ? { paymentStatus: nextPaymentStatus } : {}),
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
    if (this.reconcileRunning) {
      this.logger.warn('Reconciliación anterior todavía en curso: se saltea');
      return { reconciled: 0, updated: 0, errors: 0 };
    }
    this.reconcileRunning = true;
    try {
      return await this.reconcileBatch();
    } finally {
      this.reconcileRunning = false;
    }
  }

  private async reconcileBatch(): Promise<{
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
          // Reclamos y contracargos llegan sobre pedidos ya en preparación o
          // enviados, casi siempre tocados a mano: de esos se vigila el cobro.
          {
            paymentStatus: {
              in: [PaymentStatus.PAID, PaymentStatus.IN_DISPUTE],
            },
            createdAt: { gte: paidCutoff },
          },
          // Pedido en preparación o enviado sin cobro registrado (la dueña lo
          // avanzó antes de que llegara el aprobado): se busca el cobro.
          {
            status: { in: IN_FULFILLMENT },
            paymentStatus: PaymentStatus.UNPAID,
            createdAt: { gte: paidCutoff },
          },
        ],
      },
      select: {
        id: true,
        status: true,
        mpPaymentId: true,
        manualOverrideAt: true,
        paymentStatus: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 100, // Procesar en batches para no sobrecargar
    });

    let reconciled = 0,
      updated = 0,
      errors = 0;

    for (const order of ordersToReconcile) {
      // El pedido se sincroniza solo si nadie lo tocó a mano y no está en
      // preparación o enviado. El cobro se vigila siempre que haya algo
      // cobrado que pueda revertirse.
      const syncOrder =
        order.manualOverrideAt === null &&
        !IN_FULFILLMENT.includes(order.status);
      const watchPayment =
        order.paymentStatus === PaymentStatus.PAID ||
        order.paymentStatus === PaymentStatus.IN_DISPUTE ||
        (order.paymentStatus === PaymentStatus.UNPAID &&
          IN_FULFILLMENT.includes(order.status));
      if (!syncOrder && !watchPayment) {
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
        const newStatus = syncOrder
          ? this.mapMercadoPagoStatus(mpPayment.status, mpPayment.status_detail)
          : null;
        const paymentStatus = this.mapMercadoPagoPaymentStatus(
          mpPayment.status,
          mpPayment.status_detail,
        );

        reconciled++;
        let changed = false;

        // Si estado en MP difiere del local, actualizar
        if (newStatus && newStatus !== order.status) {
          changed = await this.updateOrderStatusWithAudit({
            orderId: order.id,
            newStatus,
            source: 'RECONCILIATION',
            mpPaymentId: order.mpPaymentId ?? undefined,
            mpRawStatus: mpPayment.status_detail,
            reason: `Reconciliation: MP tiene ${mpPayment.status} pero BD tenía ${order.status}`,
          });
        }

        if (paymentStatus && paymentStatus !== order.paymentStatus) {
          const recorded = await this.recordPaymentStatus(
            order.id,
            paymentStatus,
          );
          changed = recorded || changed;
        }

        if (changed) {
          updated++;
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
