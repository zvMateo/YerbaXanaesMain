import {
  Injectable,
  Logger,
  InternalServerErrorException,
  BadRequestException,
  NotFoundException,
  HttpException,
  HttpStatus,
  ServiceUnavailableException,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBrickPaymentDto } from './dto/create-brick-payment.dto';
import { BrickInitDto } from './dto/brick-init.dto';
import { OfflineCheckoutDto } from './dto/offline-checkout.dto';
import { CreatePaymentLinkDto } from './dto/create-payment-link.dto';
import {
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  Prisma,
  SalesChannel,
} from '@prisma/client';
import { MercadoPagoConfig, Preference } from 'mercadopago';
import { CouponsService } from '../coupons/coupons.service';
import { PaymentsSyncService } from './payments-sync.service';
import {
  IN_FULFILLMENT,
  PAYMENT_AT_RISK,
  paymentStatusAfterOrderStatus,
} from './payment-status';
import { ShippingService } from '../shipping/shipping.service';
import {
  CheckoutPricingService,
  type CheckoutQuote,
  type PricedLine,
} from '../checkout/checkout-pricing.service';
import { SettingsService } from '../settings/settings.service';
import { InventoryReservationService } from '../inventory/inventory-reservation.service';
import { fetchWithTimeout } from '../common/fetch-with-timeout';
import { NotificationsService } from '../notifications/notifications.service';

// MP corta el statement_descriptor a 13 caracteres (límite documentado
// en Checkout Pro /checkout/preferences). Valores más largos pueden
// rechazarse o truncarse de forma impredecible según la red de tarjeta.
const STATEMENT_DESCRIPTOR_MAX_LENGTH = 13;

// Timeouts de las llamadas a Mercado Pago. Cobrar es más lento que consultar,
// y el webhook tiene su propio reintento del lado de MP.
const MP_PAYMENT_TIMEOUT_MS = 15_000;
const MP_LOOKUP_TIMEOUT_MS = 10_000;
const DEFAULT_STATEMENT_DESCRIPTOR = 'YERBAXANAES';

// Tope de órdenes PENDING activas por email. El throttle por IP del controller
// no frena a quien rota IP/proxy; este límite evita que un mismo comprador
// acumule PENDING que reservan stock. Las expiradas las libera el cleanup.
const MAX_PENDING_ORDERS_PER_EMAIL = 5;

/**
 * Métricas devueltas por el cleanup de órdenes PENDING
 */
export type TransferInstructions = {
  alias: string | null;
  cbu: string | null;
  holder: string | null;
  bank: string | null;
  test?: boolean;
};

const PAYMENT_LINK_NOTES = 'Link de pago';
const DEFAULT_PAYMENT_LINK_TITLE = 'Pago YerbaXanaes';

export interface CleanupMetrics {
  checked: number; // Órdenes PENDING encontradas
  cancelled: number; // Órdenes canceladas exitosamente
  cancelledCart: number; // Carritos abandonados (sin mpPaymentId) cancelados
  cancelledPayment: number; // Esperando pago (con mpPaymentId) cancelados
  failed: number; // Intentos fallidos
  recovered: number; // Carritos que MP había cobrado sin avisar: pasan a PAID
  totalStockRestored: number; // Unidades totales de stock restauradas
  cartAbandonedTtlMinutes: number; // TTL aplicado a carritos abandonados
  pendingPaymentTtlMinutes: number; // TTL aplicado a órdenes esperando pago
  durationMs: number; // Tiempo total en milisegundos
  timestamp: Date;
}

// Diferencia tolerada entre lo cobrado por MP y el total, por redondeo.
const AMOUNT_TOLERANCE = 0.5;

/** Estados de una orden ya cobrada. */
const PAID_LIKE_STATUSES: OrderStatus[] = [
  OrderStatus.PAID,
  OrderStatus.PROCESSING,
  OrderStatus.SHIPPED,
  OrderStatus.DELIVERED,
];

/** mpStatus de una orden cuyo cobro quedó sin respuesta clara de MP. */
export const PAYMENT_CONFIRMATION_PENDING = 'payment_confirmation_pending';

/** mpStatus de una orden cancelada que igual recibió un pago aprobado. */
export const APPROVED_NEEDS_REFUND = 'approved_needs_refund';
/** mpStatus de una orden pagada por menos que su total. */
export const AMOUNT_MISMATCH = 'amount_mismatch';

/** Un aviso de MP que devuelve o retiene plata ya cobrada. */
const isReversal = (
  newStatus: OrderStatus | null,
  paymentStatus: PaymentStatus | null,
) =>
  newStatus === OrderStatus.REFUNDED ||
  (!!paymentStatus && PAYMENT_AT_RISK.includes(paymentStatus));

/** Estados terminales sin cobro sobre los que puede llegar un pago tardío. */
const isCancelledLike = (status: OrderStatus) =>
  status === OrderStatus.CANCELLED || status === OrderStatus.REJECTED;

/** Estado de Mercado Pago ya mapeado, listo para aplicar a una orden local. */
interface MercadoPagoUpdate {
  order: {
    id: string;
    status: OrderStatus;
    total: Prisma.Decimal | number;
    mpStatus?: string | null;
  };
  newStatus: OrderStatus;
  mpPaymentId?: string;
  mpRawStatus?: string;
  cancelReason: string;
  paidAmount?: number;
}

interface PreferenceItem {
  id: string;
  title: string;
  quantity: number;
  unit_price: number;
  currency_id: string;
}

/**
 * Items de la preferencia de Mercado Pago. La billetera cobra la suma de los
 * items, no `order.total`, así que tienen que sumar exactamente el total
 * cotizado: productos más envío menos cupón. MP no acepta precios negativos,
 * por eso con cupón (o si el detalle no cierra al centavo) va una sola línea
 * por el total.
 */
/**
 * Monto cobrado de una order de la Orders API (billetera): la suma de sus
 * pagos procesados. Los montos llegan como string ("15000.00"). Undefined si
 * todavía no hay pagos procesados, y entonces no se compara contra el total.
 */
export function paidAmountOfMpOrder(mpOrder: {
  transactions?: {
    payments?: { status?: string; amount?: string; paid_amount?: string }[];
  };
}): number | undefined {
  const processed = (mpOrder.transactions?.payments ?? []).filter(
    (payment) => payment.status === 'processed',
  );
  if (processed.length === 0) return undefined;
  const total = processed.reduce(
    (sum, payment) => sum + Number(payment.paid_amount ?? payment.amount),
    0,
  );
  return Number.isFinite(total) ? total : undefined;
}

export function buildPreferenceItems(
  quote: CheckoutQuote,
  titleFor: (line: PricedLine) => string,
): PreferenceItem[] {
  const itemized: PreferenceItem[] = quote.lines.map((line) => ({
    id: line.variantId,
    title: titleFor(line).slice(0, 250),
    quantity: line.quantity,
    unit_price: line.unitPrice,
    currency_id: 'ARS',
  }));
  if (quote.shippingCost > 0) {
    itemized.push({
      id: 'shipping',
      title: 'Envío',
      quantity: 1,
      unit_price: quote.shippingCost,
      currency_id: 'ARS',
    });
  }

  const itemizedTotal = itemized.reduce(
    (sum, item) => sum + item.quantity * item.unit_price,
    0,
  );
  if (
    quote.couponDiscount === 0 &&
    Math.abs(itemizedTotal - quote.total) < 0.01
  ) {
    return itemized;
  }

  return [
    {
      id: 'order',
      title: itemized
        .map((item) => item.title)
        .join(', ')
        .slice(0, 250),
      quantity: 1,
      unit_price: quote.total,
      currency_id: 'ARS',
    },
  ];
}

@Injectable()
export class PaymentsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly preferenceClient: Preference;
  private cleanupInterval: NodeJS.Timeout | null = null;
  private cleanupRunning = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly coupons: CouponsService,
    private readonly paymentsSync: PaymentsSyncService,
    private readonly shipping: ShippingService,
    private readonly pricing: CheckoutPricingService,
    private readonly settings: SettingsService,
    private readonly reservation: InventoryReservationService,
    private readonly notifications: NotificationsService,
  ) {
    const client = new MercadoPagoConfig({
      accessToken: this.config.get<string>('MP_ACCESS_TOKEN')!,
      options: { timeout: 10000 },
    });
    this.preferenceClient = new Preference(client);
  }

  onModuleInit() {
    const intervalMinutes = Math.max(
      1,
      Number(this.config.get('MP_PENDING_CLEANUP_INTERVAL_MINUTES') ?? 10),
    );

    this.cleanupInterval = setInterval(() => {
      // Una pasada lenta (búsquedas en MP) no se superpone con la siguiente.
      if (this.cleanupRunning) return;
      this.cleanupRunning = true;
      void this.cleanupExpiredPendingOrders().finally(() => {
        this.cleanupRunning = false;
      });
    }, intervalMinutes * 60_000);

    this.cleanupInterval.unref?.();
    this.logger.log(
      `Cleanup automático de ordenes PENDING iniciado (cada ${intervalMinutes} min)`,
    );
  }

  onModuleDestroy() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
  }

  /**
   * Descriptor que ve el comprador en el resumen de su tarjeta.
   * Toma MP_STATEMENT_DESCRIPTOR del env y lo recorta al límite de MP;
   * si está vacío o solo espacios, cae al default.
   */
  private getStatementDescriptor(): string {
    const raw = (
      this.config.get<string>('MP_STATEMENT_DESCRIPTOR') ||
      DEFAULT_STATEMENT_DESCRIPTOR
    ).trim();

    if (!raw) return DEFAULT_STATEMENT_DESCRIPTOR;

    if (raw.length > STATEMENT_DESCRIPTOR_MAX_LENGTH) {
      this.logger.warn(
        `MP_STATEMENT_DESCRIPTOR excede ${STATEMENT_DESCRIPTOR_MAX_LENGTH} caracteres ("${raw}"); se trunca`,
      );
    }

    return raw.slice(0, STATEMENT_DESCRIPTOR_MAX_LENGTH);
  }

  // -------------------------------------------------------
  // BRICK INIT — Crea orden + preferencia para Wallet y Cuotas
  // -------------------------------------------------------
  /**
   * Inicializa el Payment Brick con un preferenceId.
   * Esto habilita las opciones "Mercado Pago Wallet" y "Cuotas sin Tarjeta"
   * que el SDK oculta si no hay preferenceId en la inicialización.
   *
   * Flujo:
   * 1. Calcula monto real (items + envío - cupón)
   * 2. Crea la orden PENDING y decrementa stock
   * 3. Crea preferencia MP con external_reference = orderId y back_urls configurados
   * 4. Devuelve { preferenceId, orderId, amount }
   */
  /**
   * Los toggles de medios de pago del panel tienen que valer server-side.
   * Apagar "Efectivo" en el backoffice bloquea el cobro, no solo la UI de la
   * tienda: sin esto, un POST directo al API seguía creando la orden.
   *
   * Se llama desde los tres puntos de entrada públicos de cobro:
   * `offlineCheckout`, `brickInit` y `processBrickPayment`.
   */
  private async assertPaymentMethodEnabled(
    provider: PaymentProvider,
  ): Promise<void> {
    const storeSettings = await this.settings.get();

    if (provider === PaymentProvider.CASH && !storeSettings.paymentCash) {
      throw new BadRequestException(
        'El pago en efectivo no está disponible en este momento.',
      );
    }

    if (
      provider === PaymentProvider.TRANSFER &&
      !storeSettings.paymentTransfer
    ) {
      throw new BadRequestException(
        'El pago por transferencia no está disponible en este momento.',
      );
    }

    if (
      provider === PaymentProvider.MERCADOPAGO &&
      !storeSettings.paymentMercadoPago
    ) {
      throw new BadRequestException(
        'El pago con Mercado Pago no está disponible en este momento.',
      );
    }
  }

  async brickInit(dto: BrickInitDto): Promise<{
    preferenceId: string;
    orderId: string;
    amount: number;
  }> {
    await this.assertPaymentMethodEnabled(PaymentProvider.MERCADOPAGO);

    // El comprador cambió la entrega después de crear una orden: esa orden
    // congeló dirección y envío y ya no sirve. Se cancela (devuelve su stock)
    // antes de crear la nueva, así no compite por la última unidad ni cuenta
    // para el límite de órdenes pendientes por email.
    if (dto.replacesOrderId) {
      await this.cancelReplacedOrder(dto.replacesOrderId, dto.customerEmail);
    }

    // Rate-limit por email (complementa el throttle por IP del controller):
    // rechaza si el comprador ya tiene demasiadas órdenes PENDING activas.
    await this.assertPendingEmailRateLimit(dto.customerEmail);

    const frontendUrl = (
      this.config.get<string>('FRONTEND_URL') || 'http://localhost:3000'
    ).replace(/\/$/, '');
    const apiUrl = (
      this.config.get<string>('API_URL') || 'http://localhost:3001'
    ).replace(/\/$/, '');

    // 1. Cotizar en el server. dto.shippingCost no se lee: el precio del envio
    //    lo decide CheckoutPricingService, nunca el cliente.
    const quote = await this.pricing.quote({
      orderItems: dto.orderItems,
      deliveryType: dto.deliveryType === 'pickup' ? 'pickup' : 'shipping',
      shippingDeliveryType: dto.shippingDeliveryType as 'D' | 'S' | undefined,
      shippingZip: dto.shippingZip,
      shippingProductName: dto.shippingProductName,
      couponCode: dto.couponCode,
    });

    if (quote.couponError) {
      throw new BadRequestException(quote.couponError);
    }

    const finalAmount = quote.total;
    const shippingCost = quote.shippingCost;

    // 2. Crear orden PENDING (decrementa stock con row locks)
    const order = await this.createPendingOrder({
      customerEmail: dto.customerEmail,
      customerName: dto.customerName,
      customerPhone: dto.customerPhone,
      orderItems: dto.orderItems,
      totalAmount: finalAmount,
      deliveryType: dto.deliveryType,
      shippingStreetName: dto.shippingStreetName,
      shippingStreetNumber: dto.shippingStreetNumber,
      shippingFloor: dto.shippingFloor,
      shippingApartment: dto.shippingApartment,
      shippingAddress: dto.shippingAddress,
      shippingCity: dto.shippingCity,
      shippingProvinceCode: dto.shippingProvinceCode,
      shippingZip: dto.shippingZip,
      shippingCost,
      shippingProvider: dto.shippingProvider,
      shippingDeliveryType: dto.shippingDeliveryType,
      shippingAgencyCode: dto.shippingAgencyCode,
      notes: dto.notes,
      paymentProvider: PaymentProvider.MERCADOPAGO,
    });

    // Aplicar cupon a la orden si corresponde
    if (quote.couponId) {
      const { couponId, couponDiscount } = quote;
      await this.applyCouponOrCancel(order.id, couponId, couponDiscount);
    }

    // 3. Obtener info de los productos para los items de la preferencia
    const variantIds = dto.orderItems.map((i) => i.variantId);
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: variantIds } },
      include: { product: { select: { name: true } } },
    });
    const variantMap = new Map(variants.map((v) => [v.id, v]));
    const titleFor = (line: PricedLine) => {
      const variant = variantMap.get(line.variantId);
      return variant
        ? `${variant.product.name} — ${variant.name}`
        : line.productName;
    };

    const preferenceItems = buildPreferenceItems(quote, titleFor);

    // 4. Crear preferencia MP
    try {
      const preference = await this.preferenceClient.create({
        body: {
          items: preferenceItems,
          payer: { email: dto.customerEmail },
          back_urls: {
            success: `${frontendUrl}/checkout/success?orderId=${order.id}`,
            failure: `${frontendUrl}/checkout/failure?orderId=${order.id}`,
            pending: `${frontendUrl}/checkout/success?orderId=${order.id}&status=pending`,
          },
          ...(frontendUrl.startsWith('https')
            ? { auto_return: 'approved' as const }
            : {}),
          external_reference: order.id,
          notification_url: `${apiUrl}/payments/webhook`,
          statement_descriptor: this.getStatementDescriptor(),
          // binary_mode: false para permitir wallet y cuotas sin tarjeta (pueden quedar in_process)
          binary_mode: false,
          expires: true,
          expiration_date_from: new Date().toISOString(),
          expiration_date_to: new Date(
            Date.now() + 24 * 60 * 60 * 1000,
          ).toISOString(),
        },
        requestOptions: { idempotencyKey: `brick-init-${order.id}` },
      });

      this.logger.log(
        `Brick init OK: orden=${order.id} preferenceId=${preference.id} amount=${finalAmount}`,
      );

      return {
        preferenceId: preference.id!,
        orderId: order.id,
        amount: finalAmount,
      };
    } catch (error) {
      this.logger.error('Error creando preferencia en brick-init', error);
      await this.cancelPendingOrderWithStockRestore(
        order.id,
        'brick_init_preference_error',
        undefined,
        'PAYMENT_REJECTED',
      );
      throw new InternalServerErrorException(
        'Error al inicializar el pago con Mercado Pago',
      );
    }
  }

  async getOrderPaymentStatus(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        status: true,
        mpStatus: true,
        mpPaymentId: true,
        paymentProvider: true,
        deliveryType: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!order) {
      throw new NotFoundException(`Orden #${orderId} no encontrada`);
    }

    return {
      data: order,
      message: 'Estado de orden obtenido',
    };
  }

  // -------------------------------------------------------
  // PAYMENT BRICK (Unificado: tarjetas + ticket + billetera)
  // -------------------------------------------------------
  async processBrickPayment(dto: CreateBrickPaymentDto): Promise<{
    orderId: string;
    status: string;
    detail?: string;
    ticketUrl?: string;
    mpPaymentId?: string;
  }> {
    this.logger.log(
      `Iniciando Payment Brick para ${dto.formData?.payer?.email ?? 'wallet_purchase'} — método: ${dto.selectedPaymentMethod}`,
    );

    // El Brick es otra puerta de entrada a Mercado Pago, independiente de
    // brick-init: si el toggle está apagado, tampoco cobra por acá.
    await this.assertPaymentMethodEnabled(PaymentProvider.MERCADOPAGO);

    const supportedMethods = new Set([
      'credit_card',
      'debit_card',
      'prepaid_card',
      'ticket',
      'account_money',
      'wallet_purchase',
    ]);

    if (!supportedMethods.has(dto.selectedPaymentMethod)) {
      throw new BadRequestException(
        `Método de pago no soportado: ${dto.selectedPaymentMethod}`,
      );
    }

    // wallet_purchase no envía formData — la validación se omite para ese flujo
    if (dto.selectedPaymentMethod !== 'wallet_purchase') {
      this.validateBrickFormDataByMethod(dto);
    }

    const accessToken = this.config.get<string>('MP_ACCESS_TOKEN');
    if (!accessToken) {
      throw new InternalServerErrorException('Falta MP_ACCESS_TOKEN');
    }

    // 1. Resolver primero que orden se esta pagando. Si brick-init ya la creo,
    //    esa orden manda: sus items y su envio quedaron congelados y el body
    //    del cliente no puede redefinir que se esta comprando.
    const existing = dto.existingOrderId
      ? await this.prisma.order.findUnique({
          where: { id: dto.existingOrderId },
          select: {
            id: true,
            total: true,
            status: true,
            deletedAt: true,
            mpStatus: true,
            customerEmail: true,
            shippingCost: true,
            items: {
              select: { variantId: true, quantity: true, price: true },
            },
          },
        })
      : null;

    // Reintento sobre una orden que ya se cobró (por ejemplo, la respuesta
    // anterior se cortó en el navegador): se confirma sin cobrar otra vez.
    const retryEmail = dto.formData?.payer?.email?.trim().toLowerCase();
    if (
      existing &&
      !existing.deletedAt &&
      PAID_LIKE_STATUSES.includes(existing.status) &&
      retryEmail &&
      existing.customerEmail.trim().toLowerCase() === retryEmail
    ) {
      this.logger.warn(
        `Reintento de pago sobre la orden ya pagada ${existing.id}: no se cobra de nuevo`,
      );
      return {
        orderId: existing.id,
        status: 'approved' as const,
        detail: 'already_paid',
        mpPaymentId: undefined,
      };
    }

    const reusable =
      existing && !existing.deletedAt && existing.status === OrderStatus.PENDING
        ? existing
        : null;

    if (dto.existingOrderId && !reusable) {
      this.logger.warn(
        `brick-init order ${dto.existingOrderId} no disponible — creando nueva orden`,
      );
    }

    // El que paga tiene que ser el que creo la orden. Sin este chequeo,
    // conociendo un id ajeno se podia pagar la orden de otro comprador.
    // Va antes del try que cancela la orden: un rechazo no puede destruirla.
    const submittedEmail = dto.formData?.payer?.email?.trim().toLowerCase();
    if (
      reusable &&
      submittedEmail &&
      reusable.customerEmail.trim().toLowerCase() !== submittedEmail
    ) {
      this.logger.warn(
        `Intento de reutilizar la orden ${reusable.id} con otro email`,
      );
      throw new BadRequestException(
        'La orden no corresponde a este comprador.',
      );
    }

    // El intento anterior sobre esta orden terminó sin respuesta clara de
    // Mercado Pago. Antes de cobrar de nuevo se consulta si ese cobro existe:
    // una tarjeta o un monto distinto cambian la clave de idempotencia.
    if (reusable?.mpStatus === PAYMENT_CONFIRMATION_PENDING) {
      const lookup = await this.lookupMpPaymentsForOrder(reusable.id);
      if (lookup?.approved) {
        await this.applyMercadoPagoStatus({
          order: reusable,
          newStatus: OrderStatus.PAID,
          mpPaymentId: lookup.approved.id,
          mpRawStatus: lookup.approved.statusDetail,
          cancelReason: 'approved_payment_found',
          paidAmount: lookup.approved.amount,
        });
        return {
          orderId: reusable.id,
          status: 'approved' as const,
          detail: 'already_paid',
          mpPaymentId: lookup.approved.id,
        };
      }
      if (lookup === undefined || lookup.cardInProgress) {
        return {
          orderId: reusable.id,
          status: 'pending' as const,
          detail: PAYMENT_CONFIRMATION_PENDING,
          mpPaymentId: lookup?.cardInProgress?.id,
        };
      }
    }

    // 2. Cotizar en el server. Ni el transaction_amount ni el shippingCost del
    //    cliente entran en el calculo: solo se usan para detectar desfasajes.
    //    Para una orden ya persistida, los items y el envio salen de la base;
    //    lo unico que el paso de pago todavia puede agregar es el cupon.
    const quote = reusable
      ? await this.pricing.quoteExistingOrder({
          items: reusable.items.map((item) => ({
            quantity: item.quantity,
            price: Number(item.price),
          })),
          shippingCost: Number(reusable.shippingCost ?? 0),
          couponCode: dto.couponCode,
        })
      : await this.pricing.quote({
          orderItems: dto.orderItems,
          deliveryType: dto.deliveryType === 'pickup' ? 'pickup' : 'shipping',
          shippingDeliveryType: dto.shippingDeliveryType as
            'D' | 'S' | undefined,
          shippingZip: dto.shippingZip,
          shippingProductName: dto.shippingProductName,
          couponCode: dto.couponCode,
        });

    if (quote.couponError) {
      throw new BadRequestException(quote.couponError);
    }

    const shippingCost = quote.shippingCost;
    const couponValidation = quote.couponId
      ? { couponId: quote.couponId, discountAmount: quote.couponDiscount }
      : null;
    const finalAmount = quote.total;

    // Validar monto solo si el Brick envía formData (wallet_purchase no lo hace)
    const clientAmount = dto.formData
      ? Number(dto.formData.transaction_amount)
      : null;
    if (clientAmount !== null && Math.abs(clientAmount - finalAmount) > 0.01) {
      this.logger.warn(
        `Monto inconsistente en Brick: client=${clientAmount.toFixed(2)} server=${finalAmount.toFixed(2)}`,
      );
      throw new BadRequestException(
        reusable
          ? 'El total de tu pedido cambió. Recargá la página para volver a cotizarlo.'
          : 'El monto del pago cambió. Reintentá para recalcular el total.',
      );
    }

    const amountStr = finalAmount.toFixed(2);

    // 3. Reutilizar la orden de brick-init o crear una nueva
    //    (backward compat con métodos sin preferenceId).
    let order: { id: string; total: number | Prisma.Decimal; status: string };

    if (reusable) {
      // Aplicar cupón si viene en el submit y no fue aplicado en brick-init.
      // Es el caso normal: el input de cupón vive en el paso de pago, o sea
      // después de que brick-init ya creó la orden.
      if (couponValidation) {
        try {
          await this.prisma.$transaction(async (tx) => {
            await this.coupons.applyToOrderOnce(
              tx,
              reusable.id,
              couponValidation.couponId,
              couponValidation.discountAmount,
            );
          });
        } catch (error) {
          // Sin usos disponibles: no se cobra con un descuento que no quedó
          // registrado. Antes este catch se tragaba todo.
          if (error instanceof BadRequestException) throw error;
          // El cupón ya puede estar aplicado desde brick-init — loggear pero no fallar
          this.logger.warn(
            `Cupón ya aplicado o falla aplicándolo en orden ${reusable.id}`,
            error,
          );
        }
      }

      // El total se recalcula desde los items y el envio persistidos, asi que
      // solo puede moverse por el cupón. Notas y proveedor cambian porque el
      // cliente pudo pasar por transferencia o efectivo y volver a Mercado Pago.
      await this.prisma.order.update({
        where: { id: reusable.id },
        data: {
          total: finalAmount,
          ...(dto.notes ? { notes: dto.notes } : {}),
          paymentProvider: PaymentProvider.MERCADOPAGO,
        },
      });

      order = reusable;
      this.logger.log(
        `Reutilizando orden brick-init: ${order.id} — método: ${dto.selectedPaymentMethod}`,
      );
    } else {
      // Crear orden nueva (flujo sin brick-init / backward compat)
      order = await this.createPendingOrder({
        customerEmail: dto.formData?.payer?.email ?? '',
        customerName: dto.customerName,
        customerPhone: dto.customerPhone,
        orderItems: dto.orderItems,
        totalAmount: finalAmount,
        deliveryType: dto.deliveryType,
        shippingStreetName: dto.shippingStreetName,
        shippingStreetNumber: dto.shippingStreetNumber,
        shippingFloor: dto.shippingFloor,
        shippingApartment: dto.shippingApartment,
        shippingAddress: dto.shippingAddress,
        shippingCity: dto.shippingCity,
        shippingProvinceCode: dto.shippingProvinceCode,
        shippingZip: dto.shippingZip,
        shippingCost,
        shippingProvider: dto.shippingProvider,
        shippingDeliveryType: dto.shippingDeliveryType,
        shippingAgencyCode: dto.shippingAgencyCode,
        notes: dto.notes,
      });

      // Aplicar cupón a la orden si corresponde
      if (couponValidation) {
        await this.applyCouponOrCancel(
          order.id,
          couponValidation.couponId,
          couponValidation.discountAmount,
        );
      }

      this.logger.log(
        `Orden local creada: ${order.id} — método: ${dto.selectedPaymentMethod}`,
      );
    }

    try {
      // 3. Dispatch según el método de pago del brick
      if (
        dto.selectedPaymentMethod === 'credit_card' ||
        dto.selectedPaymentMethod === 'debit_card' ||
        dto.selectedPaymentMethod === 'prepaid_card'
      ) {
        return await this._processBrickCard(
          dto,
          order.id,
          amountStr,
          accessToken,
        );
      }

      if (dto.selectedPaymentMethod === 'ticket') {
        return await this._processBrickTicket(
          dto,
          order.id,
          amountStr,
          accessToken,
        );
      }

      if (dto.selectedPaymentMethod === 'account_money') {
        return await this._processBrickAccountMoney(
          dto,
          order.id,
          amountStr,
          accessToken,
        );
      }

      if (dto.selectedPaymentMethod === 'wallet_purchase') {
        // El pago fue procesado por MP internamente (wallet_purchase flow).
        // La orden queda PENDING hasta que el webhook de MP confirme.
        this.logger.log(
          `Wallet purchase iniciado para orden ${order.id} — esperando webhook`,
        );
        return {
          orderId: order.id,
          status: 'pending' as const,
          detail: 'wallet_purchase_pending',
          mpPaymentId: undefined,
        };
      }

      // Método desconocido: dejamos la orden PENDING para reconciliación
      this.logger.warn(
        `selectedPaymentMethod desconocido: ${String(dto.selectedPaymentMethod)}`,
      );
      return { orderId: order.id, status: 'pending' };
    } catch (error) {
      // Solo un rechazo explícito (BadRequestException) cancela la orden.
      // Timeout, caída de red, 5xx, una respuesta cortada o un error nuestro
      // después del cobro dejan el resultado en duda: cancelar hacía que el
      // reintento creara otra orden y cobrara dos veces. La orden queda
      // PENDING y marcada; el webhook, el reintento (que consulta antes de
      // cobrar) o el cleanup (que busca el pago en MP) la resuelven.
      if (!(error instanceof BadRequestException)) {
        this.logger.error(
          `Resultado de pago desconocido para la orden ${order.id}: queda PENDING`,
          error,
        );
        await this.prisma.order
          .update({
            where: { id: order.id },
            data: { mpStatus: PAYMENT_CONFIRMATION_PENDING },
          })
          .catch(() => undefined);
        return {
          orderId: order.id,
          status: 'pending' as const,
          detail: PAYMENT_CONFIRMATION_PENDING,
          mpPaymentId: undefined,
        };
      }

      // Rechazo explícito: revertimos
      await this.cancelPendingOrderWithStockRestore(
        order.id,
        'brick_payment_error',
        undefined,
        'PAYMENT_REJECTED',
      );
      throw error;
    }
  }

  private async _processBrickCard(
    dto: CreateBrickPaymentDto,
    orderId: string,
    amountStr: string,
    accessToken: string,
  ) {
    // formData siempre está presente para credit_card / debit_card (validado antes de llamar)
    const formData = dto.formData!;

    // Usamos /v1/payments (Payments API clásica) en lugar de /v1/orders porque:
    // la Orders API no acepta credenciales de test ("TEST-...").
    const mpPayload: Record<string, unknown> = {
      transaction_amount: parseFloat(amountStr),
      token: formData.token,
      payment_method_id: formData.payment_method_id,
      installments: formData.installments || 1,
      external_reference: orderId,
      description: 'Compra en YerbaXanaes',
      statement_descriptor: this.getStatementDescriptor(),
      binary_mode: true,
      payer: {
        email: formData.payer.email,
        ...(formData.payer.identification
          ? { identification: formData.payer.identification }
          : {}),
      },
    };

    if (formData.issuer_id && String(formData.issuer_id) !== '0') {
      mpPayload.issuer_id = parseInt(String(formData.issuer_id), 10);
    }

    // Forwarding de campos opcionales para enrutamiento de débito y anti-fraude
    if (formData.payment_method_option_id) {
      mpPayload.payment_method_option_id = formData.payment_method_option_id;
    }
    if (formData.processing_mode) {
      mpPayload.processing_mode = formData.processing_mode;
    }
    if (formData.additional_info) {
      mpPayload.additional_info = formData.additional_info;
    }

    const idempotencyKey = crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          orderId,
          amountStr,
          paymentMethodId: formData.payment_method_id,
        }),
      )
      .digest('hex');

    const response = await fetchWithTimeout(
      'https://api.mercadopago.com/v1/payments',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
          'X-Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(mpPayload),
      },
      MP_PAYMENT_TIMEOUT_MS,
    );

    // 5xx / 429: Mercado Pago pudo haber creado el pago igual. No es un
    // rechazo: la orden no se cancela (ver el catch de processBrickPayment).
    if (response.status >= 500 || response.status === 429) {
      throw new ServiceUnavailableException(
        `Mercado Pago respondió ${response.status} al cobrar`,
      );
    }

    const data = await response.json();

    if (!response.ok) {
      this.logger.error('Error MP /v1/payments (brick card)', data);
      await this.cancelPendingOrderWithStockRestore(
        orderId,
        'brick_card_rejected',
        undefined,
        'PAYMENT_REJECTED',
      );
      throw new BadRequestException({
        message: 'Error de MercadoPago al procesar la tarjeta',
        cause: data.cause || data,
      });
    }

    const mpStatus: string = data.status;
    const paymentDetail: string = data.status_detail;
    const cardMpPaymentId: string = String(data.id);

    if (mpStatus === 'approved') {
      await this.prisma.order.update({
        where: { id: orderId },
        data: { mpPaymentId: cardMpPaymentId },
      });
      await this.paymentsSync.updateOrderStatusWithAudit({
        orderId,
        newStatus: OrderStatus.PAID,
        source: 'CARD_PAYMENT_API',
        mpPaymentId: cardMpPaymentId,
        mpRawStatus: paymentDetail,
      });
      return {
        orderId,
        status: 'approved',
        detail: paymentDetail,
        mpPaymentId: cardMpPaymentId,
      };
    }

    if (mpStatus === 'rejected') {
      await this.cancelPendingOrderWithStockRestore(
        orderId,
        `brick_card_rejected_${paymentDetail}`,
        cardMpPaymentId,
        'PAYMENT_REJECTED',
      );
      throw new BadRequestException({
        message: 'Pago rechazado. Revisá los datos de tu tarjeta.',
        detail: paymentDetail,
      });
    }

    // in_process / pending (ej. revisión antifraude). mpStatus pisa la marca
    // payment_confirmation_pending de un intento anterior.
    await this.prisma.order.update({
      where: { id: orderId },
      data: {
        mpPaymentId: cardMpPaymentId,
        ...(paymentDetail ? { mpStatus: paymentDetail } : {}),
      },
    });
    return {
      orderId,
      status: mpStatus ?? 'pending',
      detail: paymentDetail,
      mpPaymentId: cardMpPaymentId,
    };
  }

  private async _processBrickTicket(
    dto: CreateBrickPaymentDto,
    orderId: string,
    amountStr: string,
    accessToken: string,
  ) {
    // formData siempre está presente para ticket (validado antes de llamar)
    const formData = dto.formData!;

    const ticketExpiration = new Date(
      Date.now() + 3 * 24 * 60 * 60 * 1000,
    ).toISOString();

    const mpPayload: Record<string, unknown> = {
      payment_method_id: formData.payment_method_id,
      transaction_amount: parseFloat(amountStr),
      description: 'Compra en YerbaXanaes',
      statement_descriptor: this.getStatementDescriptor(),
      date_of_expiration: ticketExpiration,
      external_reference: orderId,
      payer: {
        email: formData.payer.email,
        ...(formData.payer.identification
          ? { identification: formData.payer.identification }
          : {}),
      },
    };

    // Forwarding de additional_info para anti-fraude (incluido por el Brick con enableReviewStep)
    if (formData.additional_info) {
      mpPayload.additional_info = formData.additional_info;
    }

    const idempotencyKey = crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          orderId,
          amountStr,
          method: formData.payment_method_id,
        }),
      )
      .digest('hex');

    const response = await fetchWithTimeout(
      'https://api.mercadopago.com/v1/payments',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
          'X-Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(mpPayload),
      },
      MP_PAYMENT_TIMEOUT_MS,
    );

    // 5xx / 429: Mercado Pago pudo haber creado el pago igual. No es un
    // rechazo: la orden no se cancela (ver el catch de processBrickPayment).
    if (response.status >= 500 || response.status === 429) {
      throw new ServiceUnavailableException(
        `Mercado Pago respondió ${response.status} al cobrar`,
      );
    }

    const data = await response.json();

    if (!response.ok) {
      this.logger.error('Error MP /v1/payments (ticket)', data);
      throw new BadRequestException({
        message: 'Error al generar el comprobante de pago',
        cause: data.cause || data,
      });
    }

    // Ticket queda PENDING — el webhook confirmará cuando el usuario pague en Rapipago
    const ticketUrl = data.transaction_details?.external_resource_url;
    const mpPaymentId = String(data.id);

    await this.prisma.order.update({
      where: { id: orderId },
      data: { mpPaymentId },
    });

    this.logger.log(`Ticket generado para orden ${orderId}: ${ticketUrl}`);
    return { orderId, status: 'pending', ticketUrl, mpPaymentId };
  }

  private async _processBrickAccountMoney(
    dto: CreateBrickPaymentDto,
    orderId: string,
    amountStr: string,
    accessToken: string,
  ) {
    // formData siempre está presente para account_money (validado antes de llamar)
    const formData = dto.formData!;

    const mpPayload = {
      payment_method_id: 'account_money',
      transaction_amount: parseFloat(amountStr),
      description: 'Compra en YerbaXanaes',
      external_reference: orderId,
      payer: { email: formData.payer.email },
    };

    const idempotencyKey = crypto
      .createHash('sha256')
      .update(JSON.stringify({ orderId, amountStr, method: 'account_money' }))
      .digest('hex');

    const response = await fetchWithTimeout(
      'https://api.mercadopago.com/v1/payments',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
          'X-Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(mpPayload),
      },
      MP_PAYMENT_TIMEOUT_MS,
    );

    // 5xx / 429: Mercado Pago pudo haber creado el pago igual. No es un
    // rechazo: la orden no se cancela (ver el catch de processBrickPayment).
    if (response.status >= 500 || response.status === 429) {
      throw new ServiceUnavailableException(
        `Mercado Pago respondió ${response.status} al cobrar`,
      );
    }

    const data = await response.json();

    if (!response.ok) {
      this.logger.error('Error MP /v1/payments (account_money)', data);
      await this.cancelPendingOrderWithStockRestore(
        orderId,
        'brick_wallet_rejected',
        undefined,
        'PAYMENT_REJECTED',
      );
      throw new BadRequestException({
        message: 'Error al procesar el pago con billetera',
        cause: data.cause || data,
      });
    }

    const mpPaymentId = String(data.id);

    if (data.status === 'approved') {
      await this.prisma.order.update({
        where: { id: orderId },
        data: { mpPaymentId },
      });
      await this.paymentsSync.updateOrderStatusWithAudit({
        orderId,
        newStatus: OrderStatus.PAID,
        source: 'CARD_PAYMENT_API',
        mpPaymentId,
        mpRawStatus: data.status_detail,
      });
      return {
        orderId,
        status: 'approved',
        detail: data.status_detail,
        mpPaymentId,
      };
    }

    await this.prisma.order.update({
      where: { id: orderId },
      data: { mpPaymentId },
    });
    return {
      orderId,
      status: data.status ?? 'pending',
      detail: data.status_detail,
      mpPaymentId,
    };
  }

  /**
   * Pagos que Mercado Pago tiene para una orden (external_reference = id de la
   * orden). Red de seguridad para cuando el webhook no llegó o la respuesta
   * del cobro se cortó. `undefined` si no se pudo consultar: con eso no se
   * decide nada (ni cancelar ni volver a cobrar).
   */
  private async lookupMpPaymentsForOrder(orderId: string): Promise<
    | {
        approved?: { id: string; amount?: number; statusDetail?: string };
        approvedIds: string[];
        inProgress?: { id: string };
        cardInProgress?: { id: string };
      }
    | undefined
  > {
    try {
      const accessToken = this.config.get<string>('MP_ACCESS_TOKEN');
      const response = await fetchWithTimeout(
        `https://api.mercadopago.com/v1/payments/search?external_reference=${encodeURIComponent(orderId)}&sort=date_created&criteria=desc`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
        MP_LOOKUP_TIMEOUT_MS,
      );
      if (!response.ok) return undefined;
      const body = (await response.json()) as {
        results?: {
          id: number | string;
          status?: string;
          status_detail?: string;
          transaction_amount?: number;
          payment_type_id?: string;
        }[];
      };
      const results = body.results ?? [];
      const approvedResults = results.filter((p) => p.status === 'approved');
      const approved = approvedResults[0];
      const live = results.filter((p) =>
        ['in_process', 'pending', 'authorized'].includes(p.status ?? ''),
      );
      const inProgress = live[0];
      // Solo un cobro con tarjeta en revisión puede aprobarse solo después de
      // un reintento: un ticket de Rapipago pendiente no impide pagar con tarjeta.
      const cardInProgress = live.find((p) =>
        ['credit_card', 'debit_card', 'prepaid_card'].includes(
          p.payment_type_id ?? '',
        ),
      );
      return {
        approvedIds: approvedResults.map((p) => String(p.id)),
        ...(approved
          ? {
              approved: {
                id: String(approved.id),
                amount: Number.isFinite(Number(approved.transaction_amount))
                  ? Number(approved.transaction_amount)
                  : undefined,
                statusDetail: approved.status_detail,
              },
            }
          : {}),
        ...(inProgress ? { inProgress: { id: String(inProgress.id) } } : {}),
        ...(cardInProgress
          ? { cardInProgress: { id: String(cardInProgress.id) } }
          : {}),
      };
    } catch (error) {
      this.logger.warn(
        `No se pudo consultar los pagos de la orden ${orderId} en MP: ${error instanceof Error ? error.message : String(error)}`,
      );
      return undefined;
    }
  }

  /**
   * Aplica el cupón a una orden recién creada. Si otro comprador se quedó con
   * el último uso, la orden se cancela (devuelve su stock) antes de propagar
   * el error: si no, quedaba PENDING con el total descontado hasta el cleanup.
   */
  private async applyCouponOrCancel(
    orderId: string,
    couponId: string,
    discountAmount: number,
  ) {
    try {
      await this.prisma.$transaction(async (tx) => {
        await this.coupons.applyToOrder(tx, orderId, couponId, discountAmount);
      });
    } catch (error) {
      await this.cancelPendingOrderWithStockRestore(
        orderId,
        'coupon_not_applied',
        undefined,
        'PAYMENT_REJECTED',
      );
      throw error;
    }
  }

  /**
   * Cancela la orden que un checkout nuevo reemplaza. Solo si sigue PENDING,
   * es del mismo comprador y no tiene un pago en curso o en duda: esas las
   * resuelven el webhook o el cleanup, nunca un checkout nuevo.
   */
  private async cancelReplacedOrder(orderId: string, customerEmail: string) {
    const previous = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        status: true,
        deletedAt: true,
        customerEmail: true,
        mpPaymentId: true,
        mpStatus: true,
      },
    });
    if (
      !previous ||
      previous.deletedAt ||
      previous.status !== OrderStatus.PENDING ||
      previous.mpPaymentId ||
      previous.mpStatus === PAYMENT_CONFIRMATION_PENDING ||
      previous.customerEmail.trim().toLowerCase() !==
        customerEmail.trim().toLowerCase()
    ) {
      return;
    }
    await this.cancelPendingOrderWithStockRestore(
      previous.id,
      'replaced_by_new_checkout',
      undefined,
      'CLEANUP_TIMEOUT',
    );
  }

  async cleanupExpiredPendingOrders(ttlMinuteOverride?: number): Promise<{
    data: CleanupMetrics;
    message: string;
  }> {
    const startTime = Date.now();

    // Smart TTL:
    //  - Carritos abandonados (sin mpPaymentId todavía) → TTL corto (15 min default).
    //    El cliente cargó el carrito + brick-init pero nunca llegó a ingresar pago.
    //  - Esperando pago (con mpPaymentId asignado, ej. ticket/wallet) → TTL largo
    //    (24h default). El usuario tiene cupón Rapipago/Pago Fácil o desvió a MP wallet.
    //
    // Fallback retro-compat: si pasan override o existe MP_PENDING_ORDER_TTL_MINUTES,
    // se usa ese único valor para ambos buckets.
    const legacyTtl =
      ttlMinuteOverride ??
      (this.config.get('MP_PENDING_ORDER_TTL_MINUTES') != null
        ? Number(this.config.get('MP_PENDING_ORDER_TTL_MINUTES'))
        : undefined);

    const cartAbandonedTtl = Math.max(
      1,
      legacyTtl ??
        Number(this.config.get('MP_CART_ABANDONED_TTL_MINUTES') ?? 15),
    );
    const pendingPaymentTtl = Math.max(
      1,
      legacyTtl ??
        Number(this.config.get('MP_PENDING_PAYMENT_TTL_MINUTES') ?? 1440),
    );

    const now = Date.now();
    const cartCutoff = new Date(now - cartAbandonedTtl * 60_000);
    const paymentCutoff = new Date(now - pendingPaymentTtl * 60_000);

    // Transferencia / efectivo online: Luz confirma a mano. No usar el TTL
    // corto de carritos MP abandonados (sin mpPaymentId).
    const offlinePendingTtl = Math.max(
      1,
      Number(this.config.get('OFFLINE_PENDING_TTL_MINUTES') ?? 10080),
    );
    const offlineCutoff = new Date(now - offlinePendingTtl * 60_000);

    const expiredOrders = await this.prisma.order.findMany({
      where: {
        status: OrderStatus.PENDING,
        deletedAt: null,
        OR: [
          {
            paymentProvider: PaymentProvider.MERCADOPAGO,
            mpPaymentId: null,
            createdAt: { lte: cartCutoff },
            // notes es nullable y el carrito abandonado normal no trae nota.
            // Un NOT pelado se traduce a NOT (notes LIKE 'Link de pago%'),
            // que en Postgres da NULL cuando notes es NULL y descarta la fila.
            // Hay que admitir el NULL explicitamente.
            OR: [
              { notes: null },
              { NOT: { notes: { startsWith: PAYMENT_LINK_NOTES } } },
            ],
          },
          {
            paymentProvider: PaymentProvider.MERCADOPAGO,
            mpPaymentId: { not: null },
            createdAt: { lte: paymentCutoff },
          },
          {
            paymentProvider: PaymentProvider.MERCADOPAGO,
            mpPaymentId: null,
            notes: { startsWith: PAYMENT_LINK_NOTES },
            createdAt: { lte: paymentCutoff },
          },
          {
            paymentProvider: {
              in: [PaymentProvider.TRANSFER, PaymentProvider.CASH],
            },
            createdAt: { lte: offlineCutoff },
          },
        ],
      },
      select: {
        id: true,
        items: true,
        mpPaymentId: true,
        paymentProvider: true,
        status: true,
        total: true,
        mpStatus: true,
      },
      orderBy: { createdAt: 'asc' },
      take: 200,
    });

    let cancelled = 0;
    let cancelledCart = 0;
    let cancelledPayment = 0;
    let failed = 0;
    let recovered = 0;
    let lookupFailures = 0;
    let totalStockRestored = 0;

    // Procesar cada orden expirada
    for (const order of expiredOrders) {
      const isCart = order.mpPaymentId == null;
      const reason = isCart
        ? 'expired_cart_abandoned'
        : 'expired_pending_payment_timeout';
      try {
        // Un carrito de MP sin mpPaymentId pudo haberse cobrado igual (webhook
        // perdido, respuesta del cobro cortada). Se busca el pago en MP antes
        // de cancelarlo y devolver el stock.
        if (isCart && order.paymentProvider === PaymentProvider.MERCADOPAGO) {
          const lookup = await this.lookupMpPaymentsForOrder(order.id);
          if (lookup === undefined) {
            // Sin datos: se reintenta en la próxima pasada. Si MP no contesta
            // varias seguidas (caído, token mal), se corta la tanda para no
            // gastar la pasada esperando timeouts.
            lookupFailures += 1;
            if (lookupFailures >= 3) {
              this.logger.error(
                'Cleanup: Mercado Pago no responde a la búsqueda de pagos; se corta la tanda',
              );
              break;
            }
            continue;
          }
          lookupFailures = 0;
          if (lookup.approved) {
            await this.applyMercadoPagoStatus({
              order,
              newStatus: OrderStatus.PAID,
              mpPaymentId: lookup.approved.id,
              mpRawStatus: lookup.approved.statusDetail,
              cancelReason: 'approved_payment_found',
              paidAmount: lookup.approved.amount,
            });
            recovered += 1;
            continue;
          }
          if (lookup.inProgress) {
            // Pago en curso: pasa al plazo largo de "esperando pago".
            await this.prisma.order.update({
              where: { id: order.id },
              data: { mpPaymentId: lookup.inProgress.id },
            });
            continue;
          }
        }

        const wasCancelled = await this.cancelPendingOrderWithStockRestore(
          order.id,
          reason,
          undefined,
          'CLEANUP_TIMEOUT',
        );
        if (wasCancelled) {
          cancelled += 1;
          if (isCart) cancelledCart += 1;
          else cancelledPayment += 1;
          totalStockRestored += order.items.reduce(
            (sum, item) => sum + item.quantity,
            0,
          );
        }
      } catch (error) {
        failed += 1;
        this.logger.error(
          `Error cancelando orden expirada ${order.id}: ${error instanceof Error ? error.message : 'Unknown error'}`,
          'CleanupExpiredPending',
        );
      }
    }

    const durationMs = Date.now() - startTime;
    const metrics: CleanupMetrics = {
      checked: expiredOrders.length,
      cancelled,
      cancelledCart,
      cancelledPayment,
      failed,
      recovered,
      totalStockRestored,
      cartAbandonedTtlMinutes: cartAbandonedTtl,
      pendingPaymentTtlMinutes: pendingPaymentTtl,
      durationMs,
      timestamp: new Date(),
    };

    // Log estructurado para observabilidad
    if (expiredOrders.length > 0) {
      this.logger.log(
        {
          event: 'cleanup_pending_orders_executed',
          metrics,
          summary: `Cleanup completado: encontradas=${expiredOrders.length}, canceladas=${cancelled} (cart=${cancelledCart}, payment=${cancelledPayment}), fallidas=${failed}, stock_restaurado=${totalStockRestored}`,
        },
        'CleanupExpiredPending',
      );
    }

    return {
      data: metrics,
      message: 'Cleanup de ordenes pendientes ejecutado',
    };
  }

  // -------------------------------------------------------
  // WEBHOOK (Validación estricta de firma HMAC)
  // -------------------------------------------------------
  async handleWebhook(params: {
    body: any;
    signature: string;
    requestId: string;
    dataIdUrl: string;
    typeUrl: string;
  }) {
    const { signature, requestId, dataIdUrl, typeUrl } = params;
    // JSON.stringify keeps untrusted query values on one log line (no log injection).
    this.logger.log(
      `Webhook recibido: type=${JSON.stringify(typeUrl)}, id=${JSON.stringify(dataIdUrl)}`,
    );

    const webhookSecret = this.config.get<string>('MP_WEBHOOK_SECRET');

    // Rechazar si el secret no está configurado — lanzar error para que MP reintente
    if (!webhookSecret) {
      this.logger.error(
        'MP_WEBHOOK_SECRET no configurado — rechazando webhook',
      );
      throw new InternalServerErrorException('Webhook secret not configured');
    }

    // Rechazar si no viene firma
    if (!signature) {
      this.logger.warn('Webhook sin firma — rechazando');
      throw new BadRequestException('Missing webhook signature');
    }

    // 1. Validar HMAC según doc
    const parts = signature.split(',');
    let ts: string | undefined;
    let hash: string | undefined;

    for (const part of parts) {
      const [key, value] = part.split('=');
      if (key?.trim() === 'ts') ts = value?.trim();
      else if (key?.trim() === 'v1') hash = value?.trim();
    }

    if (!ts || !hash || !requestId || !dataIdUrl) {
      this.logger.warn('Webhook con metadatos de firma incompletos');
      throw new BadRequestException('Invalid webhook signature metadata');
    }

    // Assuramos que ts y hash son string — ya se validó arriba con el throw
    const tsNum = Number(ts);
    if (!Number.isFinite(tsNum)) {
      throw new BadRequestException('Invalid webhook signature timestamp');
    }

    // Ventana anti-replay: 5 minutos
    const nowSec = Math.floor(Date.now() / 1000);
    if (Math.abs(nowSec - tsNum) > 5 * 60) {
      this.logger.warn('Webhook rechazado por timestamp fuera de ventana');
      throw new BadRequestException('Expired webhook signature');
    }

    // El id va a la URL de MP: solo identificadores planos (payment numérico,
    // order alfanumérico tipo ORD01...). Evita path traversal / query injection.
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(dataIdUrl)) {
      this.logger.warn('Webhook con data.id de formato inválido — rechazando');
      throw new BadRequestException('Invalid webhook data id');
    }

    // Asegurar que el dataIdUrl esté en minúsculas (requisito de la doc)
    const dataIdLower = dataIdUrl.toLowerCase();

    const manifest = `id:${dataIdLower};request-id:${requestId};ts:${ts};`;
    const hmac = crypto
      .createHmac('sha256', webhookSecret)
      .update(manifest)
      .digest('hex');

    // Comparación en tiempo constante para evitar leaks
    if (
      hmac.length !== hash.length ||
      !crypto.timingSafeEqual(Buffer.from(hmac), Buffer.from(hash))
    ) {
      this.logger.warn('Firma HMAC inválida - rechazando webhook');
      throw new BadRequestException('Invalid webhook signature');
    }

    // 2. Deduplicación: evitar re-procesar retries duplicados del mismo webhook
    try {
      await this.prisma.webhookLog.create({
        data: { requestId, dataId: dataIdUrl, type: typeUrl },
      });
    } catch (error) {
      // Solo P2002 (@@unique([requestId, type])) significa "ya procesado".
      // Cualquier otro error de DB se propaga (500) para que MP reintente
      // en vez de perder la notificación como si fuera un duplicado.
      if ((error as { code?: string } | null)?.code !== 'P2002') {
        throw error;
      }
      this.logger.log(
        `Webhook duplicado ignorado: requestId=${requestId}, type=${typeUrl}, dataId=${dataIdUrl}`,
      );
      return { status: 'already_processed' };
    }

    // 3a. Tópico "payment" — Payments API (/v1/payments)
    //     Usado por: Payment Brick con tarjeta, billetera MP, tickets (Rapipago/Pago Fácil)
    if (typeUrl === 'payment' && dataIdUrl) {
      try {
        const accessToken = this.config.get<string>('MP_ACCESS_TOKEN');
        const response = await fetchWithTimeout(
          `https://api.mercadopago.com/v1/payments/${encodeURIComponent(dataIdUrl)}`,
          { headers: { Authorization: `Bearer ${accessToken}` } },
          MP_LOOKUP_TIMEOUT_MS,
        );

        if (!response.ok) {
          // Un 5xx o un rate limit de MP son transitorios: lanzamos para que
          // el catch descarte el dedup y MP reintente. Un 4xx no tiene
          // reintento útil, el pago no existe o no es de esta cuenta.
          if (response.status >= 500 || response.status === 429) {
            throw new ServiceUnavailableException(
              `Mercado Pago respondió ${response.status} al consultar el payment ${dataIdUrl}`,
            );
          }

          this.logger.error(
            `No se pudo fetchear el payment MP ${dataIdUrl} (HTTP ${response.status})`,
          );
          return { status: 'ok' };
        }

        const mpPayment = await response.json();
        const extRef: string | undefined = mpPayment.external_reference;

        if (!extRef) return { status: 'ok' };

        // Lectura para rutear (cancelar vs actualizar). NO bloqueamos acá: un
        // FOR UPDATE fuera de $transaction no sostiene el lock. La atomicidad
        // real (lock + re-verificación de estado + idempotencia + protección de
        // manualOverride) la garantizan cancelPendingOrderWithStockRestore y
        // updateOrderStatusWithAudit, cada una dentro de su propia transacción.
        const existing = await this.prisma.order.findUnique({
          where: { id: extRef },
        });

        if (!existing) {
          this.logger.warn(`Order local ${extRef} no encontrada`);
          return { status: 'ok' };
        }

        const newStatus = this.paymentsSync.mapMercadoPagoStatus(
          mpPayment.status,
          mpPayment.status_detail,
        );
        const paymentStatus = this.paymentsSync.mapMercadoPagoPaymentStatus(
          mpPayment.status,
          mpPayment.status_detail,
        );

        if (!newStatus && !paymentStatus) {
          this.logger.warn(
            `Webhook payment: estado MP desconocido '${mpPayment.status}' para orden ${extRef} — ignorado`,
          );
          return { status: 'ok' };
        }

        if (
          isReversal(newStatus, paymentStatus) &&
          (await this.isReversalOfOtherPayment(existing, String(mpPayment.id)))
        ) {
          this.logger.warn(
            `Reversión del pago ${mpPayment.id} ignorada: la orden ${extRef} sigue cubierta por otro pago aprobado`,
          );
          return { status: 'ok' };
        }

        if (newStatus) {
          const paidAmount = Number(mpPayment.transaction_amount);

          await this.applyMercadoPagoStatus({
            order: existing,
            newStatus,
            mpPaymentId: String(mpPayment.id),
            mpRawStatus: mpPayment.status_detail,
            cancelReason: `webhook_payment_${mpPayment.status}`,
            paidAmount: Number.isFinite(paidAmount) ? paidAmount : undefined,
          });
        }
        await this.recordPaymentReversal(existing.id, paymentStatus);

        this.logger.log(
          `Webhook payment procesado: Order ${extRef} → ${newStatus ?? 'sin cambio de pedido'} / cobro ${paymentStatus ?? 'sin cambio'} (MP status: ${mpPayment.status})`,
        );
      } catch (error) {
        this.logger.error(
          `Error procesando webhook payment ${dataIdUrl}`,
          error,
        );
        // Re-lanzamos para que MP reintente: un 200 acá significa "procesado"
        // y el pago quedaría sin acreditar para siempre. El log de dedup se
        // descarta primero, o el reintento se descarta como duplicado.
        await this.discardWebhookLog(requestId, typeUrl);
        throw error;
      }
    }

    // 3b. Tópico "order" — Orders API (/v1/orders)
    //     Usado por: wallet/preference del Payment Brick (wallet_purchase)
    if (typeUrl === 'order' && dataIdUrl) {
      try {
        const accessToken = this.config.get<string>('MP_ACCESS_TOKEN');
        // Ir a buscar el recurso Order a MercadoPago
        const response = await fetchWithTimeout(
          `https://api.mercadopago.com/v1/orders/${encodeURIComponent(dataIdUrl)}`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          },
          MP_LOOKUP_TIMEOUT_MS,
        );

        if (!response.ok) {
          // Igual que en el tópico payment: sólo los fallos transitorios
          // merecen que MP reintente.
          if (response.status >= 500 || response.status === 429) {
            throw new ServiceUnavailableException(
              `Mercado Pago respondió ${response.status} al consultar la order ${dataIdUrl}`,
            );
          }

          this.logger.error(
            `No se pudo fetchear la order MP ${dataIdUrl} (HTTP ${response.status})`,
          );
          return { status: 'ok' };
        }

        const mpOrder = await response.json();
        const extRef = mpOrder.external_reference;

        if (!extRef) return { status: 'ok' };

        // Lectura para rutear. NO bloqueamos acá: el lock real lo toman las
        // funciones de mutación dentro de su propia transacción (ver la nota
        // en el handler del tópico "payment").
        const existing = await this.prisma.order.findUnique({
          where: { id: extRef },
        });

        if (!existing) {
          this.logger.warn(`Order local ${extRef} no encontrada`);
          return { status: 'ok' };
        }

        // Mapear estado MP → nuestro OrderStatus
        const webhookMpPaymentId = mpOrder.transactions?.payments?.[0]?.id;
        const newStatus = this.paymentsSync.mapMercadoPagoStatus(
          mpOrder.status,
          mpOrder.status_detail,
        );
        const paymentStatus = this.paymentsSync.mapMercadoPagoPaymentStatus(
          mpOrder.status,
          mpOrder.status_detail,
        );

        if (!newStatus && !paymentStatus) {
          this.logger.warn(
            `Webhook: estado MP desconocido '${mpOrder.status}' para orden ${extRef} — ignorado`,
          );
          return { status: 'ok' };
        }

        if (newStatus) {
          await this.applyMercadoPagoStatus({
            order: existing,
            newStatus,
            mpPaymentId: webhookMpPaymentId,
            mpRawStatus: mpOrder.status_detail,
            cancelReason: `webhook_${mpOrder.status}`,
            paidAmount: paidAmountOfMpOrder(mpOrder),
          });
        }
        await this.recordPaymentReversal(existing.id, paymentStatus);
        this.logger.log(
          `Webhook procesado: Order ${extRef} → ${newStatus ?? 'sin cambio de pedido'} / cobro ${paymentStatus ?? 'sin cambio'}`,
        );
      } catch (error) {
        this.logger.error(`Error procesando webhook order ${dataIdUrl}`, error);
        // Ver la nota del tópico payment: sin esto el reintento de MP se
        // descarta como duplicado y la orden queda desincronizada.
        await this.discardWebhookLog(requestId, typeUrl);
        throw error;
      }
    }

    return { status: 'ok' };
  }

  /**
   * Aplica a la orden local un estado informado por Mercado Pago. Los tópicos
   * `payment` y `order`, el cleanup y los reintentos comparten este ruteo para
   * no desincronizarse. Un pago aprobado también deja el cobro en PAID, por
   * cualquiera de esos caminos.
   */
  private async applyMercadoPagoStatus(
    params: MercadoPagoUpdate,
  ): Promise<void> {
    await this.applyOrderStatusFromMercadoPago(params);
    if (params.newStatus === OrderStatus.PAID) {
      await this.paymentsSync.recordPaymentStatus(
        params.order.id,
        PaymentStatus.PAID,
      );
    }
  }

  /**
   * Un reembolso, reclamo o contracargo de un pago que no es el registrado en
   * la orden puede ser de un cobro duplicado (dos intentos aprobados). Si a la
   * orden le queda OTRO pago aprobado en MP, la reversión no es suya: antes
   * cerraba el pedido bueno, devolvía el stock y lo marcaba "no despachar".
   *
   * Solo para ids de la Payments API (numéricos), que se pueden comparar con
   * la búsqueda. Ante cualquier duda (sin id registrado, búsqueda caída) se
   * aplica la reversión como antes: perder un reembolso real es peor que una
   * falsa alarma. Por eso tampoco se pide reintento: un error permanente de la
   * búsqueda agotaría los reintentos de MP y la reversión se perdería.
   */
  private async isReversalOfOtherPayment(
    order: { id: string; mpPaymentId?: string | null },
    eventPaymentId: string,
  ): Promise<boolean> {
    if (
      !order.mpPaymentId ||
      order.mpPaymentId === eventPaymentId ||
      !/^\d+$/.test(eventPaymentId)
    ) {
      return false;
    }
    const lookup = await this.lookupMpPaymentsForOrder(order.id);
    if (lookup === undefined) {
      this.logger.warn(
        `No se pudo confirmar si la reversión del pago ${eventPaymentId} es de un duplicado (orden ${order.id}): se aplica`,
      );
      return false;
    }
    // Cualquier aprobado que no sea el pago revertido: con el índice de
    // búsqueda atrasado, el revertido puede seguir figurando como aprobado.
    return lookup.approvedIds.some((id) => id !== eventPaymentId);
  }

  /**
   * Reclamo, reembolso o contracargo: van al estado del cobro aunque la dueña
   * haya tocado el pedido. El aprobado ya lo registra applyMercadoPagoStatus.
   */
  private async recordPaymentReversal(
    orderId: string,
    paymentStatus: PaymentStatus | null,
  ): Promise<void> {
    if (!paymentStatus || paymentStatus === PaymentStatus.PAID) return;
    await this.paymentsSync.recordPaymentStatus(orderId, paymentStatus);
  }

  private async applyOrderStatusFromMercadoPago(
    params: MercadoPagoUpdate,
  ): Promise<void> {
    const { order, newStatus } = params;

    // Pedido en preparación o enviado: Mercado Pago no lo mueve ni devuelve
    // stock. Lo que pase con el cobro queda en paymentStatus y decide la dueña.
    if (IN_FULFILLMENT.includes(order.status)) {
      this.logger.log(
        `Order ${order.id} en ${order.status}: MP no mueve el pedido (${newStatus})`,
      );
      return;
    }

    if (newStatus === OrderStatus.PAID && isCancelledLike(order.status)) {
      await this.settleLateApproval(params);
      return;
    }

    // La dueña devolvió por MP un cobro que había quedado marcado para
    // reembolso: la orden pasa a REFUNDED y la marca se limpia.
    if (
      newStatus === OrderStatus.REFUNDED &&
      order.mpStatus === APPROVED_NEEDS_REFUND
    ) {
      await this.markFlaggedOrderRefunded(order.id, params);
      return;
    }

    // Un reembolso sobre una orden ya pagada SÍ tiene que procesarse: es
    // plata que vuelve al comprador y mercadería que vuelve al inventario.
    // Una cancelación no entra: un pago aprobado en MP no se cancela, así que
    // un 'cancelled' sobre algo ya cobrado es un evento viejo o de otro
    // intento de pago.
    const isReversal = newStatus === OrderStatus.REFUNDED;
    const alreadySettled =
      isCancelledLike(order.status) ||
      order.status === OrderStatus.REFUNDED ||
      (order.status === OrderStatus.PAID && !isReversal);

    if (alreadySettled) {
      this.logger.log(`Order ${order.id} sin cambios (${order.status})`);
      return;
    }

    if (
      (newStatus === OrderStatus.CANCELLED ||
        newStatus === OrderStatus.REFUNDED) &&
      order.status === OrderStatus.PENDING
    ) {
      // Rechazo / cancelación desde PENDING: restaurar stock + auditoría
      await this.cancelPendingOrderWithStockRestore(
        order.id,
        params.cancelReason,
        params.mpPaymentId,
        'WEBHOOK_MERCADOPAGO',
      );
      return;
    }

    const amount = this.checkPaidAmount(params);
    const updated = await this.paymentsSync.updateOrderStatusWithAudit({
      orderId: order.id,
      newStatus,
      source: 'WEBHOOK_MERCADOPAGO',
      mpPaymentId: params.mpPaymentId,
      mpRawStatus: amount.mpStatus,
      ...(amount.notes ? { notes: amount.notes } : {}),
    });

    // La lectura que ruteó fue sin lock: el cleanup pudo cancelar la orden
    // entre esa lectura y el update, que entonces no aplica. Si fue eso, el
    // pago sigue el camino de aprobación tardía en vez de perderse.
    if (!updated && newStatus === OrderStatus.PAID) {
      const current = await this.prisma.order.findUnique({
        where: { id: order.id },
        select: { status: true },
      });
      if (current && isCancelledLike(current.status)) {
        await this.settleLateApproval(params);
      }
    }
  }

  /**
   * Pago aprobado sobre una orden que ya estaba cancelada o rechazada. Es
   * plata cobrada: la orden se reactiva como PAID o queda visible para que la
   * dueña la reembolse. Descartarlo la escondía.
   */
  private async settleLateApproval(params: MercadoPagoUpdate): Promise<void> {
    const orderId = params.order.id;
    const outcome = await this.reinstateAsPaid(params);

    if (outcome === 'reinstated') {
      void this.notifications.notifyOrderPaidIfNeeded(orderId);
      return;
    }
    if (outcome === 'already_flagged') return;
    if (outcome === 'not_cancelled') {
      // Otro aviso concurrente ya la reactivó: el update es idempotente.
      const amount = this.checkPaidAmount(params);
      await this.paymentsSync.updateOrderStatusWithAudit({
        orderId,
        newStatus: OrderStatus.PAID,
        source: 'WEBHOOK_MERCADOPAGO',
        mpPaymentId: params.mpPaymentId,
        mpRawStatus: amount.mpStatus,
        ...(amount.notes ? { notes: amount.notes } : {}),
      });
      return;
    }
    await this.flagApprovedPaymentOnCancelledOrder(
      orderId,
      params.mpPaymentId,
      outcome,
    );
  }

  /**
   * Reactiva como PAID una orden que el sistema canceló pero Mercado Pago
   * cobró igual (carrito vencido por el cleanup, o un intento rechazado antes
   * en la misma preferencia). Reserva de nuevo el stock y pasa a PAID en la
   * misma transacción: si quedara PENDING en el medio, el cleanup podría
   * volver a cancelarla. No toca una orden que la dueña cambió a mano ni una
   * cuyo stock ya no alcanza.
   */
  private async reinstateAsPaid(
    params: MercadoPagoUpdate,
  ): Promise<
    | 'reinstated'
    | 'not_cancelled'
    | 'already_flagged'
    | 'manual_override'
    | 'stock_unavailable'
  > {
    const orderId = params.order.id;
    const amount = this.checkPaidAmount(params);

    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;

        const order = await tx.order.findUnique({
          where: { id: orderId },
          select: {
            status: true,
            mpStatus: true,
            manualOverrideAt: true,
            stockReleasedAt: true,
            paymentStatus: true,
            items: { select: { variantId: true, quantity: true } },
          },
        });

        if (!order || !isCancelledLike(order.status)) return 'not_cancelled';
        // Ya marcada para reembolso: la dueña puede haber devuelto la plata
        // por MP. Un aviso repetido no la reactiva sola; decide ella.
        if (order.mpStatus === APPROVED_NEEDS_REFUND) return 'already_flagged';
        if (order.manualOverrideAt) return 'manual_override';

        if (order.stockReleasedAt) {
          await this.reservation.reserve(tx, order.items);
          // La cancelación devolvió el uso del cupón: se cobró igual, cuenta.
          await this.coupons.recountForOrder(tx, orderId);
        }

        // Cobro y pedido en la misma escritura: sin ventana PAID/UNPAID.
        const nextPaymentStatus = paymentStatusAfterOrderStatus(
          OrderStatus.PAID,
          order.paymentStatus,
          PaymentProvider.MERCADOPAGO,
        );
        await tx.order.update({
          where: { id: orderId },
          data: {
            status: OrderStatus.PAID,
            deletedAt: null,
            stockReleasedAt: null,
            ...(nextPaymentStatus ? { paymentStatus: nextPaymentStatus } : {}),
            mpStatus: amount.mpStatus ?? null,
            ...(params.mpPaymentId ? { mpPaymentId: params.mpPaymentId } : {}),
          },
        });

        await tx.orderStateChange.create({
          data: {
            orderId,
            fromStatus: order.status,
            toStatus: OrderStatus.PAID,
            source: 'WEBHOOK_MERCADOPAGO',
            mpPaymentId: params.mpPaymentId ?? null,
            mpRawStatus: amount.mpStatus ?? null,
            reason: 'late_approval_reinstated',
            notes: amount.notes ?? null,
          },
        });

        return 'reinstated';
      });
    } catch (error) {
      // reserve() lanza BadRequestException si el stock no alcanza o la
      // variante ya no existe. Al salir de $transaction se revierte todo, sin
      // descuentos a medias.
      if (error instanceof BadRequestException) return 'stock_unavailable';
      throw error;
    }
  }

  /**
   * Deja visible en el backoffice una orden cancelada que recibió un pago
   * aprobado, marcada con mpStatus `approved_needs_refund`, para que la dueña
   * devuelva la plata o la reactive a mano.
   */
  private async flagApprovedPaymentOnCancelledOrder(
    orderId: string,
    mpPaymentId: string | undefined,
    cause: 'manual_override' | 'stock_unavailable',
  ) {
    this.logger.error(
      `Pago aprobado ${mpPaymentId ?? '(sin id)'} sobre la orden cancelada ${orderId} (${cause}): requiere reembolso`,
    );

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;

      const order = await tx.order.findUnique({
        where: { id: orderId },
        select: { status: true, mpStatus: true, mpPaymentId: true },
      });
      // Un aviso concurrente pudo reactivarla entre las dos transacciones.
      if (!order || !isCancelledLike(order.status)) return;
      // Mercado Pago avisa más de una vez por pago (created, updated): una
      // sola marca y una sola fila de auditoría por pago.
      if (
        order.mpStatus === APPROVED_NEEDS_REFUND &&
        (!mpPaymentId || order.mpPaymentId === mpPaymentId)
      ) {
        return;
      }

      await tx.order.update({
        where: { id: orderId },
        data: {
          deletedAt: null,
          ...(mpPaymentId ? { mpPaymentId } : {}),
          mpStatus: APPROVED_NEEDS_REFUND,
        },
      });

      await tx.orderStateChange.create({
        data: {
          orderId,
          fromStatus: order.status,
          toStatus: order.status,
          source: 'WEBHOOK_MERCADOPAGO',
          mpPaymentId: mpPaymentId ?? null,
          reason: `approved_payment_on_cancelled_order: ${cause}`,
        },
      });
    });
  }

  /** Reembolso de un cobro marcado `approved_needs_refund`: cierra la marca. */
  private async markFlaggedOrderRefunded(
    orderId: string,
    params: MercadoPagoUpdate,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;

      const order = await tx.order.findUnique({
        where: { id: orderId },
        select: { status: true, mpStatus: true },
      });
      if (order?.mpStatus !== APPROVED_NEEDS_REFUND) return;

      // El stock ya se devolvió al cancelarla: acá no se mueve inventario.
      await tx.order.update({
        where: { id: orderId },
        data: {
          status: OrderStatus.REFUNDED,
          mpStatus: params.mpRawStatus ?? 'refunded',
        },
      });

      await tx.orderStateChange.create({
        data: {
          orderId,
          fromStatus: order.status,
          toStatus: OrderStatus.REFUNDED,
          source: 'WEBHOOK_MERCADOPAGO',
          mpPaymentId: params.mpPaymentId ?? null,
          mpRawStatus: params.mpRawStatus ?? null,
          reason: 'refund_of_flagged_payment',
        },
      });
    });
  }

  /**
   * Defensa en profundidad: la preferencia y el Brick ya cobran el total del
   * server. Si igual llega menos, la orden se marca para que la dueña lo vea
   * antes de despachar; bloquear el PAID la dejaría en el limbo. El tópico
   * `payment` trae `transaction_amount`; el tópico `order` suma sus pagos
   * procesados (ver paidAmountOfMpOrder).
   */
  private checkPaidAmount(params: MercadoPagoUpdate): {
    mpStatus?: string;
    notes?: string;
  } {
    const expected = Number(params.order.total);
    const underpaid =
      params.newStatus === OrderStatus.PAID &&
      params.paidAmount !== undefined &&
      expected - params.paidAmount > AMOUNT_TOLERANCE;

    if (!underpaid) return { mpStatus: params.mpRawStatus };

    this.logger.error(
      `Monto cobrado menor al total en la orden ${params.order.id}: cobrado=${params.paidAmount} total=${expected}`,
    );
    return {
      mpStatus: AMOUNT_MISMATCH,
      notes: `Mercado Pago cobró ${params.paidAmount} y el total de la orden es ${expected} (status_detail: ${params.mpRawStatus ?? 'sin dato'})`,
    };
  }

  /**
   * Borra el registro de deduplicación de un webhook que no se pudo procesar,
   * para que el reintento de Mercado Pago no lo vea como duplicado.
   *
   * Si el borrado falla, el reintento se va a descartar igual: queda el log
   * de error y la reconciliación periódica como red de seguridad.
   */
  private async discardWebhookLog(requestId: string, type: string) {
    try {
      await this.prisma.webhookLog.delete({
        where: { requestId_type: { requestId, type } },
      });
    } catch (error) {
      this.logger.error(
        `No se pudo descartar el webhookLog ${requestId}/${type}: el reintento de MP se va a ignorar como duplicado`,
        error,
      );
    }
  }

  // -------------------------------------------------------
  // HELPER INTERNO: Cancela orden PENDING y restaura stock
  // -------------------------------------------------------
  async cancelPendingOrderWithStockRestore(
    orderId: string,
    reason: string,
    mpPaymentId?: string,
    auditSource?:
      | 'WEBHOOK_MERCADOPAGO'
      | 'CLEANUP_TIMEOUT'
      | 'PAYMENT_REJECTED'
      | 'MANUAL_OVERRIDE',
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id
        FROM "Order"
        WHERE id = ${orderId}
        FOR UPDATE
      `;

      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true },
      });

      if (!order || order.deletedAt || order.status !== OrderStatus.PENDING) {
        return false;
      }

      // Respetar manual override: si backoffice ya cambió esta orden, no tocarla
      if (auditSource === 'WEBHOOK_MERCADOPAGO' && order.manualOverrideAt) {
        this.logger.warn(
          `cancelPendingOrder: webhook ignorado para ${orderId} (tiene manualOverride)`,
        );
        return false;
      }

      const released = await this.reservation.release(tx, orderId, reason);
      // Nunca se cobró: el uso del cupón vuelve a estar disponible. Va atado a
      // la primera liberación del stock para no devolverlo dos veces.
      if (released) {
        await this.coupons.releaseForOrder(tx, orderId);
      }

      await tx.order.update({
        where: { id: orderId },
        data: {
          status: OrderStatus.CANCELLED,
          deletedAt: new Date(),
          mpStatus: reason,
          ...(mpPaymentId ? { mpPaymentId } : {}),
        },
      });

      // Auditoría atómica en la misma transacción
      if (auditSource) {
        await tx.orderStateChange.create({
          data: {
            orderId,
            fromStatus: order.status,
            toStatus: OrderStatus.CANCELLED,
            source: auditSource,
            mpPaymentId: mpPaymentId ?? null,
            reason,
          },
        });
      }

      return true;
    });
  }

  private validateBrickFormDataByMethod(dto: CreateBrickPaymentDto) {
    const method = dto.selectedPaymentMethod;

    // Este método solo se llama cuando formData no es undefined
    const formData = dto.formData!;
    const paymentMethodId = formData.payment_method_id;
    const token = formData.token?.trim();

    if (!formData.payer?.email) {
      throw new BadRequestException('El email del pagador es obligatorio');
    }

    if (
      (method === 'credit_card' ||
        method === 'debit_card' ||
        method === 'prepaid_card') &&
      !token
    ) {
      throw new BadRequestException(
        'Falta token de tarjeta para procesar el pago',
      );
    }

    if (method === 'account_money' && paymentMethodId !== 'account_money') {
      throw new BadRequestException(
        `payment_method_id inválido para account_money: ${paymentMethodId}`,
      );
    }

    if (method === 'ticket' && paymentMethodId === 'account_money') {
      throw new BadRequestException('payment_method_id inválido para ticket');
    }

    if (
      method !== 'ticket' &&
      method !== 'account_money' &&
      formData.installments != null &&
      formData.installments < 1
    ) {
      throw new BadRequestException('La cantidad de cuotas debe ser mayor a 0');
    }
  }

  // -------------------------------------------------------
  // CHECKOUT OFFLINE (transferencia / efectivo en retiro)
  // -------------------------------------------------------
  getTransferInfo(): {
    transferInstructions: TransferInstructions | null;
    test: boolean;
  } {
    const transferInstructions = this.getTransferInstructions();
    const test = Boolean(transferInstructions?.test);
    return {
      transferInstructions: test ? null : transferInstructions,
      test,
    };
  }

  async createPaymentLink(dto: CreatePaymentLinkDto): Promise<{
    initPoint: string;
    sandboxInitPoint: string | null;
    preferenceId: string;
    amount: number;
    title: string;
  }> {
    const frontendUrl = (
      this.config.get<string>('FRONTEND_URL') ||
      this.config.get<string>('NEXT_PUBLIC_SITE_URL') ||
      ''
    ).replace(/\/$/, '');
    const apiUrl = (
      this.config.get<string>('API_URL') || 'http://localhost:3001'
    ).replace(/\/$/, '');

    let orderId: string;
    let amount: number;
    let title: string;
    let payerEmail = dto.payerEmail?.trim() || undefined;
    let createdStandalone = false;

    if (dto.orderId) {
      const order = await this.prisma.order.findUnique({
        where: { id: dto.orderId },
        include: {
          items: {
            include: {
              variant: { include: { product: { select: { name: true } } } },
            },
          },
        },
      });
      if (!order || order.deletedAt) {
        throw new NotFoundException(`Orden #${dto.orderId} no encontrada`);
      }
      if (order.status === OrderStatus.PAID) {
        throw new BadRequestException('La orden ya está pagada');
      }
      if (order.status !== OrderStatus.PENDING) {
        throw new BadRequestException(
          'Solo se puede generar un link para órdenes pendientes',
        );
      }
      amount = Number(order.total);
      if (!Number.isFinite(amount) || amount < 1) {
        throw new BadRequestException('El monto de la orden no es válido');
      }
      orderId = order.id;
      title =
        dto.title?.trim() ||
        order.items[0]?.variant?.product?.name ||
        DEFAULT_PAYMENT_LINK_TITLE;
      payerEmail = payerEmail || order.customerEmail || undefined;
    } else {
      amount = Number(dto.amount);
      if (!Number.isFinite(amount) || amount < 1) {
        throw new BadRequestException(
          'Indicá un monto en ARS o una orden pendiente',
        );
      }
      title = dto.title?.trim() || DEFAULT_PAYMENT_LINK_TITLE;
      const order = await this.prisma.order.create({
        data: {
          customerEmail: payerEmail || 'pago@yerbaxanaes.local',
          customerName: title,
          total: amount,
          status: OrderStatus.PENDING,
          paymentProvider: PaymentProvider.MERCADOPAGO,
          channel: SalesChannel.STORE,
          notes: PAYMENT_LINK_NOTES,
          deliveryType: 'pickup',
        },
      });
      orderId = order.id;
      createdStandalone = true;
    }

    try {
      const preference = await this.preferenceClient.create({
        body: {
          items: [
            {
              id: orderId,
              title,
              quantity: 1,
              unit_price: amount,
              currency_id: 'ARS',
            },
          ],
          ...(payerEmail ? { payer: { email: payerEmail } } : {}),
          ...(frontendUrl
            ? {
                back_urls: {
                  success: `${frontendUrl}/checkout/success?orderId=${orderId}`,
                  failure: `${frontendUrl}/checkout/failure?orderId=${orderId}`,
                  pending: `${frontendUrl}/checkout/success?orderId=${orderId}&status=pending`,
                },
                ...(frontendUrl.startsWith('https')
                  ? { auto_return: 'approved' as const }
                  : {}),
              }
            : {}),
          external_reference: orderId,
          notification_url: `${apiUrl}/payments/webhook`,
          statement_descriptor: this.getStatementDescriptor(),
          binary_mode: false,
          expires: true,
          expiration_date_from: new Date().toISOString(),
          expiration_date_to: new Date(
            Date.now() + 24 * 60 * 60 * 1000,
          ).toISOString(),
        },
        requestOptions: { idempotencyKey: `payment-link-${orderId}` },
      });

      const initPoint = preference.init_point ?? null;
      const sandboxInitPoint = preference.sandbox_init_point ?? null;
      const link = initPoint || sandboxInitPoint;
      if (!preference.id || !link) {
        throw new InternalServerErrorException(
          'Mercado Pago no devolvió un link de pago',
        );
      }

      this.logger.log(
        `Payment link OK: orden=${orderId} preferenceId=${preference.id} amount=${amount}`,
      );

      return {
        initPoint: link,
        sandboxInitPoint,
        preferenceId: preference.id,
        amount,
        title,
      };
    } catch (error) {
      this.logger.error('Error creando link de pago MP', error);
      if (createdStandalone) {
        await this.cancelPendingOrderWithStockRestore(
          orderId,
          'payment_link_preference_error',
          undefined,
          'PAYMENT_REJECTED',
        );
      }
      if (error instanceof HttpException) throw error;
      throw new InternalServerErrorException(
        'Error al generar el link de Mercado Pago',
      );
    }
  }

  async offlineCheckout(dto: OfflineCheckoutDto): Promise<{
    orderId: string;
    total: number;
    paymentProvider: PaymentProvider;
    transferInstructions: TransferInstructions | null;
  }> {
    if (
      dto.paymentProvider !== PaymentProvider.CASH &&
      dto.paymentProvider !== PaymentProvider.TRANSFER
    ) {
      throw new BadRequestException('Método de pago offline inválido');
    }

    await this.assertPaymentMethodEnabled(dto.paymentProvider);

    if (
      dto.paymentProvider === PaymentProvider.CASH &&
      dto.deliveryType !== 'pickup'
    ) {
      throw new BadRequestException(
        'El pago en efectivo solo está disponible para retiro en el local',
      );
    }

    if (dto.paymentProvider === PaymentProvider.TRANSFER) {
      const transfer = this.getTransferInstructions();
      if (!transfer || transfer.test) {
        throw new BadRequestException(
          'La transferencia no está disponible por ahora. Pagá con Mercado Pago o efectivo en el local.',
        );
      }
    }

    await this.assertPendingEmailRateLimit(dto.customerEmail);

    // Igual que el camino de Mercado Pago: si la orden ya existe, sus items y
    // su envio mandan sobre el body. El email tiene que coincidir.
    const existing = dto.existingOrderId
      ? await this.prisma.order.findUnique({
          where: { id: dto.existingOrderId },
          select: {
            id: true,
            total: true,
            status: true,
            deletedAt: true,
            customerEmail: true,
            shippingCost: true,
            items: {
              select: { variantId: true, quantity: true, price: true },
            },
          },
        })
      : null;

    const reusable =
      existing &&
      !existing.deletedAt &&
      existing.status === OrderStatus.PENDING &&
      existing.customerEmail === dto.customerEmail
        ? existing
        : null;

    // Cotizacion server-side, igual que los caminos de Mercado Pago.
    const quote = reusable
      ? await this.pricing.quoteExistingOrder({
          items: reusable.items.map((item) => ({
            quantity: item.quantity,
            price: Number(item.price),
          })),
          shippingCost: Number(reusable.shippingCost ?? 0),
          couponCode: dto.couponCode,
        })
      : await this.pricing.quote({
          orderItems: dto.orderItems,
          deliveryType: dto.deliveryType === 'pickup' ? 'pickup' : 'shipping',
          shippingDeliveryType: dto.shippingDeliveryType as
            'D' | 'S' | undefined,
          shippingZip: dto.shippingZip,
          shippingProductName: dto.shippingProductName,
          couponCode: dto.couponCode,
        });

    if (quote.couponError) {
      throw new BadRequestException(quote.couponError);
    }

    const finalAmount = quote.total;
    const shippingCost = quote.shippingCost;
    const couponValidation = quote.couponId
      ? { couponId: quote.couponId, discountAmount: quote.couponDiscount }
      : null;

    let order: { id: string; total: number | Prisma.Decimal } | null = null;

    if (reusable) {
      order = await this.prisma.order.update({
        where: { id: reusable.id },
        data: {
          paymentProvider: dto.paymentProvider,
          total: finalAmount,
          ...(dto.notes ? { notes: dto.notes } : {}),
        },
      });

      if (couponValidation) {
        try {
          await this.prisma.$transaction(async (tx) => {
            await this.coupons.applyToOrderOnce(
              tx,
              reusable.id,
              couponValidation.couponId,
              couponValidation.discountAmount,
            );
          });
        } catch (error) {
          // Sin usos disponibles: no se cobra con un descuento que no quedó
          // registrado. Antes este catch se tragaba todo.
          if (error instanceof BadRequestException) throw error;
          this.logger.warn(
            `Cupón ya aplicado o falla aplicándolo en orden ${reusable.id}`,
            error,
          );
        }
      }

      this.logger.log(
        `Offline checkout reutiliza orden ${order.id} → ${dto.paymentProvider}`,
      );
    }

    if (!order) {
      order = await this.createPendingOrder({
        customerEmail: dto.customerEmail,
        customerName: dto.customerName,
        customerPhone: dto.customerPhone,
        orderItems: dto.orderItems,
        totalAmount: finalAmount,
        deliveryType: dto.deliveryType,
        shippingStreetName: dto.shippingStreetName,
        shippingStreetNumber: dto.shippingStreetNumber,
        shippingFloor: dto.shippingFloor,
        shippingApartment: dto.shippingApartment,
        shippingAddress: dto.shippingAddress,
        shippingCity: dto.shippingCity,
        shippingProvinceCode: dto.shippingProvinceCode,
        shippingZip: dto.shippingZip,
        shippingCost,
        shippingProvider: dto.shippingProvider,
        shippingDeliveryType: dto.shippingDeliveryType,
        shippingAgencyCode: dto.shippingAgencyCode,
        notes: dto.notes,
        paymentProvider: dto.paymentProvider,
      });

      if (couponValidation) {
        await this.applyCouponOrCancel(
          order.id,
          couponValidation.couponId,
          couponValidation.discountAmount,
        );
      }

      this.logger.log(
        `Offline checkout creó orden ${order.id} → ${dto.paymentProvider} PENDING`,
      );
    }

    const transferInstructions =
      dto.paymentProvider === PaymentProvider.TRANSFER
        ? this.getTransferInstructions()
        : null;

    // La orden ya está persistida y fuera de cualquier $transaction. Sin await:
    // un SMTP lento o caído no puede demorar ni cambiar la respuesta.
    if (transferInstructions && !transferInstructions.test) {
      void this.notifications.notifyTransferOrderCreated({
        orderId: order.id,
        total: Number(order.total),
        customerName: dto.customerName,
        customerEmail: dto.customerEmail,
        customerPhone: dto.customerPhone,
        deliveryType: dto.deliveryType,
        instructions: transferInstructions,
      });
    }

    return {
      orderId: order.id,
      total: Number(order.total),
      paymentProvider: dto.paymentProvider,
      transferInstructions,
    };
  }

  private getTransferInstructions(): TransferInstructions | null {
    const alias = this.config.get<string>('TRANSFER_ALIAS')?.trim() || null;
    const cbu = this.config.get<string>('TRANSFER_CBU')?.trim() || null;
    const holder = this.config.get<string>('TRANSFER_HOLDER')?.trim() || null;
    const bank = this.config.get<string>('TRANSFER_BANK')?.trim() || null;
    if (!alias && !cbu && !holder && !bank) return null;
    const blob = `${holder ?? ''} ${alias ?? ''}`.toLowerCase();
    return {
      alias,
      cbu,
      holder,
      bank,
      test: blob.includes('prueba'),
    };
  }

  private async assertPendingEmailRateLimit(customerEmail: string) {
    const activePending = await this.prisma.order.count({
      where: {
        customerEmail,
        status: OrderStatus.PENDING,
        deletedAt: null,
      },
    });
    if (activePending >= MAX_PENDING_ORDERS_PER_EMAIL) {
      throw new HttpException(
        'Demasiadas órdenes pendientes de pago para este email. ' +
          'Completá el pago de una o esperá a que expiren.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  // -------------------------------------------------------
  // HELPER INTERNO: Crear Orden y Descontar Stock
  // -------------------------------------------------------
  private async createPendingOrder(params: {
    customerEmail: string;
    customerName?: string;
    customerPhone?: string;
    orderItems: { variantId: string; quantity: number }[];
    totalAmount: number;
    deliveryType?: string;
    // Dirección estructurada (preferida)
    shippingStreetName?: string;
    shippingStreetNumber?: string;
    shippingFloor?: string;
    shippingApartment?: string;
    // Legacy single-string
    shippingAddress?: string;
    shippingCity?: string;
    shippingProvinceCode?: string;
    shippingZip?: string;
    shippingCost?: number;
    shippingProvider?: string;
    // Correo Argentino: D (domicilio) | S (sucursal)
    shippingDeliveryType?: string;
    shippingAgencyCode?: string;
    notes?: string;
    paymentProvider?: PaymentProvider;
  }) {
    return this.prisma.$transaction(async (tx) => {
      // La reserva vive en InventoryReservationService, junto a su liberacion:
      // decrementar y devolver stock son la misma logica en dos direcciones y
      // antes estaban escritas por separado en dos lugares de este archivo.
      const orderItemsData = await this.reservation.reserve(
        tx,
        params.orderItems,
      );

      return tx.order.create({
        data: {
          customerEmail: params.customerEmail,
          customerName: params.customerName,
          customerPhone: params.customerPhone,
          total: params.totalAmount,
          status: OrderStatus.PENDING,
          paymentProvider:
            params.paymentProvider ?? PaymentProvider.MERCADOPAGO,
          deliveryType: params.deliveryType || 'pickup',
          // Dirección estructurada
          shippingStreetName: params.shippingStreetName,
          shippingStreetNumber: params.shippingStreetNumber,
          shippingFloor: params.shippingFloor,
          shippingApartment: params.shippingApartment,
          // Legacy (mantener por compat con clientes viejos)
          shippingAddress: params.shippingAddress,
          shippingCity: params.shippingCity,
          shippingProvinceCode: params.shippingProvinceCode,
          shippingZip: params.shippingZip,
          shippingCost:
            params.shippingCost && params.shippingCost > 0
              ? params.shippingCost
              : null,
          shippingProvider: params.shippingProvider,
          // Correo: D/S + sucursal
          shippingDeliveryType: params.shippingDeliveryType,
          shippingAgencyCode: params.shippingAgencyCode,
          notes: params.notes,
          items: { create: orderItemsData },
        },
      });
    });
  }
}
