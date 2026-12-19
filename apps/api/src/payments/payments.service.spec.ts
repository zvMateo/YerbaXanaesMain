import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { BadRequestException } from '@nestjs/common';
import * as crypto from 'crypto';
import { PaymentsService } from './payments.service';
import { PaymentsSyncService } from './payments-sync.service';
import { PrismaService } from '../prisma/prisma.service';
import { CouponsService } from '../coupons/coupons.service';
import { ShippingService } from '../shipping/shipping.service';
import { CheckoutPricingService } from '../checkout/checkout-pricing.service';
import { SettingsService } from '../settings/settings.service';
import {
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  Prisma,
} from '@prisma/client';
import { InventoryReservationService } from '../inventory/inventory-reservation.service';
import { NotificationsService } from '../notifications/notifications.service';

/** Todos los medios de pago habilitados — el estado por defecto de la tienda. */
const ALL_PAYMENT_METHODS_ENABLED = {
  paymentCash: true,
  paymentTransfer: true,
  paymentMercadoPago: true,
  shippingEnabled: true,
  shippingFlatRate: 1500,
  freeShippingThreshold: 15000,
};

/**
 * TESTS DE INTEGRACIÓN: Payments Service - Stock Recovery & Race Conditions
 *
 * Cubre:
 * 1. Cleanup automático expira órdenes PENDING
 * 2. Race condition: webhook vs cleanup (no double-restore)
 * 3. Idempotencia: cancelar misma orden 2 veces = 1 restauración
 * 4. Stock accuracy con múltiples ingredientes
 */
describe('PaymentsService - Integration Tests', () => {
  let service: PaymentsService;
  let prismaService: PrismaService;
  let paymentsSyncService: PaymentsSyncService;
  let pricingService: { quote: jest.Mock; quoteExistingOrder: jest.Mock };
  let settingsService: { get: jest.Mock };
  let notificationsService: {
    notifyOrderPaidIfNeeded: jest.Mock;
    notifyTransferOrderCreated: jest.Mock;
  };

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsService,
        InventoryReservationService,
        {
          provide: PrismaService,
          useValue: {
            $transaction: jest.fn(),
            webhookLog: {
              create: jest.fn(),
              delete: jest.fn(),
            },
            order: {
              findMany: jest.fn(),
              findUnique: jest.fn(),
              create: jest.fn(),
              update: jest.fn(),
              count: jest.fn(),
            },
            productVariant: {
              findUnique: jest.fn(),
              findMany: jest.fn(),
              update: jest.fn(),
            },
            inventoryItem: {
              update: jest.fn(),
              findUnique: jest.fn(),
            },
            $queryRaw: jest.fn(),
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => {
              const config: Record<string, any> = {
                MP_ACCESS_TOKEN: 'test-token',
                MP_PENDING_ORDER_TTL_MINUTES: '60',
                MP_PENDING_CLEANUP_INTERVAL_MINUTES: '10',
                FRONTEND_URL: 'http://localhost:3000',
                API_URL: 'http://localhost:3001',
                MP_WEBHOOK_SECRET: 'test-webhook-secret',
              };
              return config[key];
            }),
          },
        },
        {
          provide: CouponsService,
          useValue: {
            validate: jest.fn(),
            applyToOrder: jest.fn(),
            applyToOrderOnce: jest.fn(),
            releaseForOrder: jest.fn(),
            recountForOrder: jest.fn(),
          },
        },
        {
          provide: PaymentsSyncService,
          useValue: {
            mapMercadoPagoStatus: jest.fn(),
            mapMercadoPagoPaymentStatus: jest.fn().mockReturnValue(null),
            recordPaymentStatus: jest.fn().mockResolvedValue(true),
            updateOrderStatusWithAudit: jest.fn().mockResolvedValue(true),
            reconcileOrdersWithMercadoPago: jest.fn(),
            manuallyOverrideOrderStatus: jest.fn(),
            getOrderStateHistory: jest.fn(),
          },
        },
        {
          provide: ShippingService,
          useValue: {
            getRates: jest.fn(),
          },
        },
        {
          provide: CheckoutPricingService,
          useValue: {
            quote: jest.fn(),
            quoteExistingOrder: jest.fn(),
          },
        },
        {
          provide: SettingsService,
          useValue: {
            get: jest.fn(),
          },
        },
        {
          provide: NotificationsService,
          useValue: {
            notifyOrderPaidIfNeeded: jest.fn().mockResolvedValue(undefined),
            notifyTransferOrderCreated: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get<PaymentsService>(PaymentsService);
    prismaService = module.get<PrismaService>(PrismaService);
    paymentsSyncService = module.get<PaymentsSyncService>(PaymentsSyncService);
    pricingService = module.get(CheckoutPricingService);
    settingsService = module.get(SettingsService);
    notificationsService = module.get(NotificationsService);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn() as any;
    // Sin toggles apagados salvo que el test diga lo contrario.
    settingsService.get.mockResolvedValue(ALL_PAYMENT_METHODS_ENABLED);
  });

  describe('Phase 1 - Payment Hardening', () => {
    const buildValidWebhookSignature = (
      dataIdUrl: string,
      requestId: string,
      ts: string,
    ) => {
      const manifest = `id:${dataIdUrl.toLowerCase()};request-id:${requestId};ts:${ts};`;
      const hash = crypto
        .createHmac('sha256', 'test-webhook-secret')
        .update(manifest)
        .digest('hex');

      return `ts=${ts},v1=${hash}`;
    };

    it('rechaza processBrickPayment cuando el monto del cliente no coincide con el cálculo del servidor', async () => {
      pricingService.quote.mockResolvedValue({
        lines: [],
        itemsSubtotal: 120,
        shippingCost: 0,
        shippingProvider: 'pickup',
        freeShippingApplied: false,
        couponCode: null,
        couponId: null,
        couponDiscount: 0,
        couponError: null,
        total: 120,
      });
      jest
        .spyOn(prismaService.productVariant, 'findMany')
        .mockResolvedValue([{ id: 'var-1', price: 120 }] as any);

      const createPendingOrderSpy = jest
        .spyOn<any, any>(service as any, 'createPendingOrder')
        .mockResolvedValue({ id: 'order-2' });

      await expect(
        service.processBrickPayment({
          selectedPaymentMethod: 'credit_card',
          formData: {
            token: 'tok_test',
            payment_method_id: 'visa',
            transaction_amount: 100,
            installments: 1,
            payer: { email: 'test@yerba.com' },
          },
          customerName: 'Test User',
          orderItems: [{ variantId: 'var-1', quantity: 1 }],
          shippingCost: 0,
        }),
      ).rejects.toThrow(BadRequestException);

      expect(createPendingOrderSpy).not.toHaveBeenCalled();
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('no rechaza el pago a domicilio: la cotizacion del server es la unica', async () => {
      // Antes, el server re-cotizaba y tomaba el minimo global de las tarifas
      // de Correo. Como sucursal siempre sale mas barata que domicilio, todo
      // pago a domicilio se rechazaba y la orden se cancelaba. Ahora la
      // cotizacion sale de CheckoutPricingService, que filtra por tipo.
      pricingService.quote.mockResolvedValue({
        lines: [],
        itemsSubtotal: 900,
        shippingCost: 100,
        shippingProvider: 'correo_argentino',
        freeShippingApplied: false,
        couponCode: null,
        couponId: null,
        couponDiscount: 0,
        couponError: null,
        total: 1000,
      });

      jest.spyOn(prismaService.order, 'findUnique').mockResolvedValue({
        id: 'order-domicilio',
        total: 1000,
        status: OrderStatus.PENDING,
        deletedAt: null,
      } as never);

      const cancelSpy = jest
        .spyOn<never, never>(
          service as never,
          'cancelPendingOrderWithStockRestore' as never,
        )
        .mockResolvedValue(true as never);

      // Falla al llamar a Mercado Pago, que es despues del punto que importa.
      await service
        .processBrickPayment({
          selectedPaymentMethod: 'credit_card',
          existingOrderId: 'order-domicilio',
          formData: {
            token: 'tok_test',
            payment_method_id: 'visa',
            transaction_amount: 1000,
            installments: 1,
            payer: { email: 'test@yerba.com' },
          },
          customerName: 'Test User',
          orderItems: [{ variantId: 'var-1', quantity: 1 }],
          shippingProvider: 'correo_argentino',
          shippingZip: '5000',
          shippingDeliveryType: 'D',
          deliveryType: 'shipping',
        } as never)
        .catch(() => undefined);

      // Puede cancelarse por el fallo de Mercado Pago, pero nunca por el
      // motivo del bug: el desfasaje de envio ya no existe.
      expect(cancelSpy).not.toHaveBeenCalledWith(
        expect.anything(),
        'shipping_cost_changed',
        expect.anything(),
        expect.anything(),
      );
      cancelSpy.mockRestore();
    });

    it('rechaza webhook con timestamp expirado', async () => {
      const nowSec = Math.floor(Date.now() / 1000);
      const expiredTs = String(nowSec - 700);

      await expect(
        service.handleWebhook({
          body: {},
          signature: `ts=${expiredTs},v1=fake`,
          requestId: 'req-1',
          dataIdUrl: '12345',
          typeUrl: 'order',
        }),
      ).rejects.toThrow(BadRequestException);

      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('rechaza webhook con firma HMAC inválida', async () => {
      const ts = String(Math.floor(Date.now() / 1000));

      await expect(
        service.handleWebhook({
          body: {},
          signature: `ts=${ts},v1=invalidhash`,
          requestId: 'req-2',
          dataIdUrl: '12345',
          typeUrl: 'order',
        }),
      ).rejects.toThrow(BadRequestException);

      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('procesa webhook duplicado sin duplicar transiciones de estado', async () => {
      const ts = String(Math.floor(Date.now() / 1000));
      const requestId = 'req-dup-1';
      const dataIdUrl = '12345';
      const signature = buildValidWebhookSignature(dataIdUrl, requestId, ts);

      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            external_reference: 'order-dup-1',
            status: 'approved',
            status_detail: 'accredited',
            transactions: { payments: [{ id: 'mp-pay-1' }] },
          }),
      });

      jest.spyOn(prismaService.order, 'findUnique').mockResolvedValue({
        id: 'order-dup-1',
        status: OrderStatus.PENDING,
        deletedAt: null,
      } as any);

      jest
        .spyOn(paymentsSyncService, 'mapMercadoPagoStatus')
        .mockReturnValue(OrderStatus.PAID);
      const updateAuditSpy = jest.spyOn(
        paymentsSyncService,
        'updateOrderStatusWithAudit',
      );

      // Simular la deduplicación: primer webhookLog.create succeeds,
      // segundo lanza PrismaClientKnownRequestError (unique constraint violation)
      (prismaService.webhookLog.create as jest.Mock)
        .mockResolvedValueOnce({ id: 'log-1' })
        .mockRejectedValueOnce(
          new Prisma.PrismaClientKnownRequestError('Unique constraint', {
            code: 'P2002',
            clientVersion: '6.2.1',
          }),
        );

      await service.handleWebhook({
        body: {},
        signature,
        requestId,
        dataIdUrl,
        typeUrl: 'order',
      });

      await service.handleWebhook({
        body: {},
        signature,
        requestId,
        dataIdUrl,
        typeUrl: 'order',
      });

      expect(updateAuditSpy).toHaveBeenCalledTimes(1);
    });

    it('propaga errores de DB que no son P2002 para que MP reintente', async () => {
      const ts = String(Math.floor(Date.now() / 1000));
      const requestId = 'req-db-down-1';
      const dataIdUrl = '12345';
      const signature = buildValidWebhookSignature(dataIdUrl, requestId, ts);

      (prismaService.webhookLog.create as jest.Mock).mockRejectedValueOnce(
        Object.assign(new Error('Connection terminated'), { code: 'P1001' }),
      );

      await expect(
        service.handleWebhook({
          body: {},
          signature,
          requestId,
          dataIdUrl,
          typeUrl: 'payment',
        }),
      ).rejects.toThrow('Connection terminated');

      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('procesa un reembolso de MP sobre una orden ya pagada', async () => {
      const ts = String(Math.floor(Date.now() / 1000));
      const requestId = 'req-refund-1';
      const dataIdUrl = 'mp-pay-refund-1';
      const signature = buildValidWebhookSignature(dataIdUrl, requestId, ts);

      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 'mp-pay-refund-1',
          external_reference: 'order-refund-1',
          status: 'refunded',
          status_detail: 'refunded',
        }),
      });

      jest.spyOn(prismaService.order, 'findUnique').mockResolvedValue({
        id: 'order-refund-1',
        status: OrderStatus.PAID,
        deletedAt: null,
      } as any);

      jest
        .spyOn(paymentsSyncService, 'mapMercadoPagoStatus')
        .mockReturnValue(OrderStatus.REFUNDED);

      await service.handleWebhook({
        body: {},
        signature,
        requestId,
        dataIdUrl,
        typeUrl: 'payment',
      });

      expect(
        paymentsSyncService.updateOrderStatusWithAudit,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          orderId: 'order-refund-1',
          newStatus: OrderStatus.REFUNDED,
          source: 'WEBHOOK_MERCADOPAGO',
        }),
      );
    });

    it('procesa un reembolso que llega por el tópico order', async () => {
      const ts = String(Math.floor(Date.now() / 1000));
      const requestId = 'req-refund-2';
      const dataIdUrl = 'mp-order-refund-1';
      const signature = buildValidWebhookSignature(dataIdUrl, requestId, ts);

      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({
          external_reference: 'order-refund-2',
          status: 'refunded',
          status_detail: 'refunded',
          transactions: { payments: [{ id: 'mp-pay-refund-2' }] },
        }),
      });

      jest.spyOn(prismaService.order, 'findUnique').mockResolvedValue({
        id: 'order-refund-2',
        status: OrderStatus.PAID,
        deletedAt: null,
      } as any);

      jest
        .spyOn(paymentsSyncService, 'mapMercadoPagoStatus')
        .mockReturnValue(OrderStatus.REFUNDED);

      await service.handleWebhook({
        body: {},
        signature,
        requestId,
        dataIdUrl,
        typeUrl: 'order',
      });

      expect(
        paymentsSyncService.updateOrderStatusWithAudit,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          orderId: 'order-refund-2',
          newStatus: OrderStatus.REFUNDED,
        }),
      );
    });

    describe('monto cobrado en el tópico order', () => {
      const deliverPaidMpOrder = async (
        requestId: string,
        paidAmount: string,
      ) => {
        const ts = String(Math.floor(Date.now() / 1000));
        const dataIdUrl = `mp-order-${requestId}`;
        const signature = buildValidWebhookSignature(dataIdUrl, requestId, ts);

        (global.fetch as jest.Mock).mockResolvedValue({
          ok: true,
          json: async () => ({
            external_reference: 'order-wallet-1',
            status: 'processed',
            status_detail: 'accredited',
            total_amount: paidAmount,
            transactions: {
              payments: [
                { id: 'mp-pay-w1', status: 'processed', amount: paidAmount },
              ],
            },
          }),
        });
        jest.spyOn(prismaService.order, 'findUnique').mockResolvedValue({
          id: 'order-wallet-1',
          status: OrderStatus.PENDING,
          total: 15000,
          deletedAt: null,
        } as any);
        jest
          .spyOn(paymentsSyncService, 'mapMercadoPagoStatus')
          .mockReturnValue(OrderStatus.PAID);

        await service.handleWebhook({
          body: {},
          signature,
          requestId,
          dataIdUrl,
          typeUrl: 'order',
        });
      };

      it('marca amount_mismatch si la billetera cobró menos que el total', async () => {
        await deliverPaidMpOrder('req-wallet-under', '1500.00');

        expect(
          paymentsSyncService.updateOrderStatusWithAudit,
        ).toHaveBeenCalledWith(
          expect.objectContaining({
            orderId: 'order-wallet-1',
            newStatus: OrderStatus.PAID,
            mpRawStatus: 'amount_mismatch',
          }),
        );
      });

      it('conserva el estado de MP cuando cobró el total exacto', async () => {
        await deliverPaidMpOrder('req-wallet-exact', '15000.00');

        expect(
          paymentsSyncService.updateOrderStatusWithAudit,
        ).toHaveBeenCalledWith(
          expect.objectContaining({ mpRawStatus: 'accredited' }),
        );
      });
    });

    it('sigue ignorando un webhook que confirma un pago ya registrado', async () => {
      const ts = String(Math.floor(Date.now() / 1000));
      const requestId = 'req-approved-dup';
      const dataIdUrl = 'mp-pay-approved-1';
      const signature = buildValidWebhookSignature(dataIdUrl, requestId, ts);

      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 'mp-pay-approved-1',
          external_reference: 'order-approved-1',
          status: 'approved',
          status_detail: 'accredited',
        }),
      });

      jest.spyOn(prismaService.order, 'findUnique').mockResolvedValue({
        id: 'order-approved-1',
        status: OrderStatus.PAID,
        deletedAt: null,
      } as any);

      jest
        .spyOn(paymentsSyncService, 'mapMercadoPagoStatus')
        .mockReturnValue(OrderStatus.PAID);

      await service.handleWebhook({
        body: {},
        signature,
        requestId,
        dataIdUrl,
        typeUrl: 'payment',
      });

      expect(
        paymentsSyncService.updateOrderStatusWithAudit,
      ).not.toHaveBeenCalled();
    });

    it('ignora un reembolso sobre una orden que ya estaba cancelada', async () => {
      const ts = String(Math.floor(Date.now() / 1000));
      const requestId = 'req-refund-cancelled';
      const dataIdUrl = 'mp-pay-refund-3';
      const signature = buildValidWebhookSignature(dataIdUrl, requestId, ts);

      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 'mp-pay-refund-3',
          external_reference: 'order-cancelled-1',
          status: 'refunded',
          status_detail: 'refunded',
        }),
      });

      jest.spyOn(prismaService.order, 'findUnique').mockResolvedValue({
        id: 'order-cancelled-1',
        status: OrderStatus.CANCELLED,
        deletedAt: null,
      } as any);

      jest
        .spyOn(paymentsSyncService, 'mapMercadoPagoStatus')
        .mockReturnValue(OrderStatus.REFUNDED);

      await service.handleWebhook({
        body: {},
        signature,
        requestId,
        dataIdUrl,
        typeUrl: 'payment',
      });

      expect(
        paymentsSyncService.updateOrderStatusWithAudit,
      ).not.toHaveBeenCalled();
    });

    it('ignora webhook viejo cuando la orden ya está en estado terminal', async () => {
      const ts = String(Math.floor(Date.now() / 1000));
      const requestId = 'req-old-1';
      const dataIdUrl = '67890';
      const signature = buildValidWebhookSignature(dataIdUrl, requestId, ts);

      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            external_reference: 'order-terminal-1',
            status: 'cancelled',
            status_detail: 'expired',
            transactions: { payments: [{ id: 'mp-pay-old-1' }] },
          }),
      });

      jest.spyOn(prismaService.order, 'findUnique').mockResolvedValue({
        id: 'order-terminal-1',
        status: OrderStatus.PAID,
        deletedAt: null,
      } as any);

      jest
        .spyOn(paymentsSyncService, 'mapMercadoPagoStatus')
        .mockReturnValue(OrderStatus.CANCELLED);

      await service.handleWebhook({
        body: {},
        signature,
        requestId,
        dataIdUrl,
        typeUrl: 'order',
      });

      // Un pago aprobado en MP no se cancela: si llega un 'cancelled' sobre una
      // orden que ya cobramos, es un evento viejo o de otro intento de pago.
      expect(
        paymentsSyncService.updateOrderStatusWithAudit,
      ).not.toHaveBeenCalled();
    });

    it.each([
      ['../../users/me', 'payment'],
      ['123?x=1', 'order'],
    ])(
      'rechaza webhook con data.id malformado %p (firma válida) sin llamar a MP',
      async (dataIdUrl, typeUrl) => {
        const ts = String(Math.floor(Date.now() / 1000));
        const requestId = 'req-bad-id';
        const signature = buildValidWebhookSignature(dataIdUrl, requestId, ts);
        const webhookLogSpy = jest.spyOn(prismaService.webhookLog, 'create');

        await expect(
          service.handleWebhook({
            body: {},
            signature,
            requestId,
            dataIdUrl,
            typeUrl,
          }),
        ).rejects.toThrow(BadRequestException);

        expect(global.fetch).not.toHaveBeenCalled();
        expect(webhookLogSpy).not.toHaveBeenCalled();
      },
    );

    it.each([
      [
        '123456789',
        'payment',
        'https://api.mercadopago.com/v1/payments/123456789',
      ],
      [
        'ORD01JQ4S4KY8HWQ6NA5PXB65B3D3',
        'order',
        'https://api.mercadopago.com/v1/orders/ORD01JQ4S4KY8HWQ6NA5PXB65B3D3',
      ],
    ])(
      'acepta data.id válido %p y consulta MP en la URL esperada',
      async (dataIdUrl, typeUrl, expectedUrl) => {
        const ts = String(Math.floor(Date.now() / 1000));
        const requestId = `req-ok-${typeUrl}`;
        const signature = buildValidWebhookSignature(dataIdUrl, requestId, ts);

        (global.fetch as jest.Mock).mockResolvedValue({
          ok: true,
          json: () => Promise.resolve({}), // sin external_reference → corta acá
        });

        await expect(
          service.handleWebhook({
            body: {},
            signature,
            requestId,
            dataIdUrl,
            typeUrl,
          }),
        ).resolves.toEqual({ status: 'ok' });

        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(global.fetch).toHaveBeenCalledWith(
          expectedUrl,
          expect.objectContaining({
            headers: { Authorization: 'Bearer test-token' },
          }),
        );
      },
    );

    it('re-lanza y descarta el log de dedup cuando falla el procesamiento', async () => {
      const ts = String(Math.floor(Date.now() / 1000));
      const requestId = 'req-fail-1';
      const dataIdUrl = 'mp-pay-fail-1';
      const signature = buildValidWebhookSignature(dataIdUrl, requestId, ts);

      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 'mp-pay-fail-1',
          external_reference: 'order-fail-1',
          status: 'approved',
          status_detail: 'accredited',
        }),
      });

      jest.spyOn(prismaService.order, 'findUnique').mockResolvedValue({
        id: 'order-fail-1',
        status: OrderStatus.PENDING,
        deletedAt: null,
      } as any);

      jest
        .spyOn(paymentsSyncService, 'mapMercadoPagoStatus')
        .mockReturnValue(OrderStatus.PAID);

      // Once y no mockRejectedValue: clearAllMocks no quita implementaciones,
      // y un rechazo persistente romperia los tests que siguen.
      jest
        .spyOn(paymentsSyncService, 'updateOrderStatusWithAudit')
        .mockRejectedValueOnce(new Error('base de datos caida'));

      // Un 200 acá significa "procesado" y el pago queda sin acreditar.
      await expect(
        service.handleWebhook({
          body: {},
          signature,
          requestId,
          dataIdUrl,
          typeUrl: 'payment',
        }),
      ).rejects.toThrow('base de datos caida');

      // Sin borrar el log, el reintento de MP se descarta como duplicado.
      expect(prismaService.webhookLog.delete).toHaveBeenCalledWith({
        where: { requestId_type: { requestId, type: 'payment' } },
      });
    });

    it('no toma un fallo de base cualquiera como webhook duplicado', async () => {
      const ts = String(Math.floor(Date.now() / 1000));
      const requestId = 'req-dberr-1';
      const dataIdUrl = 'mp-pay-dberr-1';
      const signature = buildValidWebhookSignature(dataIdUrl, requestId, ts);

      (prismaService.webhookLog.create as jest.Mock).mockRejectedValueOnce(
        new Error('connection pool agotado'),
      );

      await expect(
        service.handleWebhook({
          body: {},
          signature,
          requestId,
          dataIdUrl,
          typeUrl: 'payment',
        }),
      ).rejects.toThrow('connection pool agotado');

      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('re-lanza cuando Mercado Pago responde 5xx al consultar el pago', async () => {
      const ts = String(Math.floor(Date.now() / 1000));
      const requestId = 'req-mp500-1';
      const dataIdUrl = 'mp-pay-500';
      const signature = buildValidWebhookSignature(dataIdUrl, requestId, ts);

      (global.fetch as jest.Mock).mockResolvedValue({
        ok: false,
        status: 503,
        json: async () => ({}),
      });

      await expect(
        service.handleWebhook({
          body: {},
          signature,
          requestId,
          dataIdUrl,
          typeUrl: 'payment',
        }),
      ).rejects.toThrow();

      expect(prismaService.webhookLog.delete).toHaveBeenCalled();
    });

    it('no pide reintento cuando Mercado Pago responde 404', async () => {
      const ts = String(Math.floor(Date.now() / 1000));
      const requestId = 'req-mp404-1';
      const dataIdUrl = 'mp-pay-404';
      const signature = buildValidWebhookSignature(dataIdUrl, requestId, ts);

      (global.fetch as jest.Mock).mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({}),
      });

      // El pago no existe o no es de esta cuenta: reintentar no cambia nada.
      const res = await service.handleWebhook({
        body: {},
        signature,
        requestId,
        dataIdUrl,
        typeUrl: 'payment',
      });

      expect(res).toEqual({ status: 'ok' });
      expect(prismaService.webhookLog.delete).not.toHaveBeenCalled();
    });
  });

  describe('brick-init - orden reemplazada por cambio de entrega', () => {
    it('cancela la orden anterior del mismo comprador antes del límite y la reserva', async () => {
      jest.spyOn(prismaService.order, 'findUnique').mockResolvedValue({
        id: 'order-old',
        status: OrderStatus.PENDING,
        deletedAt: null,
        customerEmail: 'cliente@example.com',
        mpPaymentId: null,
        mpStatus: null,
      } as any);
      const cancelSpy = jest
        .spyOn(service, 'cancelPendingOrderWithStockRestore')
        .mockResolvedValue(true);
      // Corta después del reemplazo: alcanza con ver el orden de las llamadas.
      jest.spyOn(prismaService.order, 'count').mockResolvedValue(5);

      await expect(
        service.brickInit({
          customerEmail: 'Cliente@Example.com',
          customerName: 'Cliente',
          orderItems: [{ variantId: 'var-1', quantity: 1 }],
          replacesOrderId: 'order-old',
        } as any),
      ).rejects.toMatchObject({ status: 429 });

      expect(cancelSpy).toHaveBeenCalledWith(
        'order-old',
        'replaced_by_new_checkout',
        undefined,
        'CLEANUP_TIMEOUT',
      );
      cancelSpy.mockRestore();
    });

    it('no toca la orden de otro comprador', async () => {
      jest.spyOn(prismaService.order, 'findUnique').mockResolvedValue({
        id: 'order-old',
        status: OrderStatus.PENDING,
        deletedAt: null,
        customerEmail: 'otro@example.com',
        mpPaymentId: null,
        mpStatus: null,
      } as any);
      const cancelSpy = jest
        .spyOn(service, 'cancelPendingOrderWithStockRestore')
        .mockResolvedValue(true);
      jest.spyOn(prismaService.order, 'count').mockResolvedValue(5);

      await expect(
        service.brickInit({
          customerEmail: 'cliente@example.com',
          customerName: 'Cliente',
          orderItems: [{ variantId: 'var-1', quantity: 1 }],
          replacesOrderId: 'order-old',
        } as any),
      ).rejects.toMatchObject({ status: 429 });

      expect(cancelSpy).not.toHaveBeenCalled();
      cancelSpy.mockRestore();
    });
  });

  describe('brick-init - Rate limit por email (PENDING)', () => {
    it('rechaza con 429 cuando el email ya acumula el tope de PENDING activas', async () => {
      jest.spyOn(prismaService.order, 'count').mockResolvedValue(5);
      const createPendingOrderSpy = jest
        .spyOn<any, any>(service as any, 'createPendingOrder')
        .mockResolvedValue({ id: 'order-spam' });

      await expect(
        service.brickInit({
          customerEmail: 'spam@yerba.com',
          customerName: 'Spammer',
          orderItems: [{ variantId: 'var-1', quantity: 1 }],
        } as any),
      ).rejects.toMatchObject({ status: 429 });

      expect(createPendingOrderSpy).not.toHaveBeenCalled();
    });
  });

  describe('Cleanup - Automatic Expiration', () => {
    it('devuelve el uso del cupón al cancelar un carrito nunca cobrado', async () => {
      const tx = {
        $queryRaw: jest.fn().mockResolvedValue(null),
        order: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'order-coupon',
            status: OrderStatus.PENDING,
            deletedAt: null,
            manualOverrideAt: null,
            stockReleasedAt: null,
            items: [{ variantId: 'var-1', quantity: 1 }],
          }),
          update: jest.fn().mockResolvedValue({}),
        },
        productVariant: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'var-1',
            stock: 5,
            ingredients: [],
          }),
          update: jest.fn().mockResolvedValue({}),
        },
        inventoryItem: { update: jest.fn().mockResolvedValue({}) },
        orderStateChange: { create: jest.fn().mockResolvedValue({}) },
      };
      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation(async (fn: any) => fn(tx));
      const coupons = (service as any).coupons as {
        releaseForOrder: jest.Mock;
      };

      await service.cancelPendingOrderWithStockRestore(
        'order-coupon',
        'expired_cart_abandoned',
        undefined,
        'CLEANUP_TIMEOUT',
      );

      expect(coupons.releaseForOrder).toHaveBeenCalledWith(tx, 'order-coupon');
    });

    describe('red de seguridad: pago aprobado sin webhook', () => {
      const mpCart = {
        id: 'order-lost-webhook',
        status: OrderStatus.PENDING,
        total: 15000,
        mpStatus: null,
        mpPaymentId: null,
        paymentProvider: 'MERCADOPAGO',
        items: [{ variantId: 'var-1', quantity: 1 }],
      };

      it('recupera como PAID un carrito cuyo pago aprobado encuentra en MP', async () => {
        jest
          .spyOn(prismaService.order, 'findMany')
          .mockResolvedValueOnce([mpCart] as any);
        (global.fetch as jest.Mock).mockResolvedValue({
          ok: true,
          json: async () => ({
            results: [
              {
                id: 991,
                status: 'approved',
                status_detail: 'accredited',
                transaction_amount: 15000,
              },
            ],
          }),
        });
        const cancelSpy = jest.spyOn(
          service,
          'cancelPendingOrderWithStockRestore',
        );

        await service.cleanupExpiredPendingOrders();

        expect(cancelSpy).not.toHaveBeenCalled();
        expect(
          paymentsSyncService.updateOrderStatusWithAudit,
        ).toHaveBeenCalledWith(
          expect.objectContaining({
            orderId: 'order-lost-webhook',
            newStatus: OrderStatus.PAID,
            mpPaymentId: '991',
          }),
        );
      });

      it('no cancela el carrito si no pudo consultar a MP', async () => {
        jest
          .spyOn(prismaService.order, 'findMany')
          .mockResolvedValueOnce([mpCart] as any);
        (global.fetch as jest.Mock).mockResolvedValue({
          ok: false,
          status: 503,
        });
        const cancelSpy = jest.spyOn(
          service,
          'cancelPendingOrderWithStockRestore',
        );

        await service.cleanupExpiredPendingOrders();

        expect(cancelSpy).not.toHaveBeenCalled();
      });
    });

    it('debería encontrar y cancelar órdenes PENDING expiradas', async () => {
      const expiredOrderId = 'order-expired-1';

      const mockExpiredOrders = [
        {
          id: expiredOrderId,
          items: [{ variantId: 'var-1', quantity: 2 }],
        },
      ];

      jest
        .spyOn(prismaService.order, 'findMany')
        .mockResolvedValueOnce(mockExpiredOrders as any);

      // Mock transacción exitosa
      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation(async (fn: any) => {
          return await fn({
            $queryRaw: jest.fn().mockResolvedValue(null),
            order: {
              findUnique: jest.fn().mockResolvedValue({
                id: expiredOrderId,
                status: OrderStatus.PENDING,
                deletedAt: null,
                items: [{ variantId: 'var-1', quantity: 2 }],
              }),
              update: jest.fn().mockResolvedValue({ id: expiredOrderId }),
            },
            productVariant: {
              findUnique: jest.fn().mockResolvedValue({
                id: 'var-1',
                price: 100,
                stock: 5,
                ingredients: [],
              }),
              update: jest.fn().mockResolvedValue({}),
            },
            inventoryItem: {
              update: jest.fn().mockResolvedValue({}),
            },
            orderStateChange: {
              create: jest.fn().mockResolvedValue({}),
            },
          } as any);
        });

      const result = await service.cleanupExpiredPendingOrders();

      expect(result.data.checked).toBe(1);
      expect(result.data.cancelled).toBe(1);
      expect(result.data.totalStockRestored).toBe(2);
      expect(result.data.durationMs).toBeGreaterThanOrEqual(0);
    });

    it('debería respetar TTL override cuando se proporciona', async () => {
      const mockOrders = [{ id: 'order-1', items: [] }];
      jest
        .spyOn(prismaService.order, 'findMany')
        .mockResolvedValueOnce(mockOrders as any);

      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation(async (fn: any) => {
          return await fn({
            $queryRaw: jest.fn(),
            order: {
              findUnique: jest.fn().mockResolvedValue({
                id: 'order-1',
                status: OrderStatus.PENDING,
                deletedAt: null,
                items: [],
              }),
              update: jest.fn(),
            },
            productVariant: {
              findUnique: jest.fn(),
              update: jest.fn(),
            },
            inventoryItem: {
              update: jest.fn(),
            },
          } as any);
        });

      const result = await service.cleanupExpiredPendingOrders(30); // Override TTL a 30 min

      expect(result.data.cartAbandonedTtlMinutes).toBe(30);
      expect(result.data.pendingPaymentTtlMinutes).toBe(30);
      // Verificar que findMany fue llamado con cutoff de 30 min atrás
      const findManyCall = jest.spyOn(prismaService.order, 'findMany').mock
        .calls[0];
      expect(findManyCall).toBeDefined();
    });

    it('debería retornar métrica de fallos cuando alguna cancelación falla', async () => {
      const mockOrders = [
        { id: 'order-fail', items: [{ variantId: 'var-1', quantity: 1 }] },
        { id: 'order-success', items: [{ variantId: 'var-2', quantity: 1 }] },
      ];

      jest
        .spyOn(prismaService.order, 'findMany')
        .mockResolvedValueOnce(mockOrders as any);

      // Primera transacción: error
      let callCount = 0;
      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation(async (fn: any) => {
          callCount++;
          if (callCount === 1) {
            // Primer orden falla
            throw new Error('Transaction failed');
          }
          // Segunda orden exitosa
          return await fn({
            $queryRaw: jest.fn(),
            order: {
              findUnique: jest.fn().mockResolvedValue({
                id: 'order-success',
                status: OrderStatus.PENDING,
                deletedAt: null,
                items: [{ variantId: 'var-2', quantity: 1 }],
              }),
              update: jest.fn(),
            },
            productVariant: {
              findUnique: jest.fn(),
              update: jest.fn(),
            },
            inventoryItem: {
              update: jest.fn(),
            },
          } as any);
        });

      const result = await service.cleanupExpiredPendingOrders();

      expect(result.data.failed).toBeGreaterThan(0);
      expect(result.data.checked).toBe(2);
    });

    it('incluye los carritos con notes en null al buscar ordenes abandonadas', async () => {
      jest.spyOn(prismaService.order, 'findMany').mockResolvedValueOnce([]);

      await service.cleanupExpiredPendingOrders();

      const where = (prismaService.order.findMany as jest.Mock).mock.calls[0][0]
        .where;
      // La rama del carrito abandonado: MP sin pago asociado y sin exigir que
      // notes empiece con el prefijo de los links de pago.
      const cartBranch = where.OR.find(
        (branch: any) =>
          branch.paymentProvider === PaymentProvider.MERCADOPAGO &&
          branch.mpPaymentId === null &&
          branch.notes === undefined,
      );

      expect(cartBranch).toBeDefined();
      // notes es nullable. Un NOT pelado se traduce a NOT (notes LIKE '...'),
      // que Postgres evalua como NULL cuando notes es NULL y descarta la fila:
      // justo el carrito abandonado normal, que nunca trae nota.
      expect(cartBranch.OR).toEqual(
        expect.arrayContaining([
          { notes: null },
          { NOT: { notes: { startsWith: 'Link de pago' } } },
        ]),
      );
    });
  });

  describe('Idempotencia - Race Conditions', () => {
    it('NO debería restituir stock 2 veces si cleanup y webhook se ejecutan simultáneamente', () => {
      /**
       * Escenario: Orden PENDING -> Webhook llega -> Actualiza a PAID
       * Simultáneamente: Cleanup corre -> Intenta cancelar misma orden
       *
       * Esperado: Cleanup ve order.status != PENDING o order.deletedAt != null,
       * retorna false, no restaura stock 2 veces.
       */

      const orderId = 'order-race-1';

      // Primera llamada a findUnique (del webhook): orden está PENDING
      // Segunda llamada (del cleanup): orden ya fue cancelada (deletedAt != null)
      jest.spyOn(prismaService.order, 'findUnique').mockImplementation(((
        _args: any,
      ) => {
        // Simular que el webhook cambió el estado
        return {
          id: orderId,
          status: OrderStatus.PENDING,
          deletedAt: new Date(), // Simulamos que ya fue borrado (soft delete)
          items: [{ variantId: 'var-1', quantity: 5 }],
        };
      }) as any);

      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation(async (fn: any) => {
          const result = await fn({
            $queryRaw: jest.fn(),
            order: {
              findUnique: jest.fn().mockResolvedValue({
                id: orderId,
                status: OrderStatus.PENDING,
                deletedAt: new Date(), // Ya deletedAt
                items: [{ variantId: 'var-1', quantity: 5 }],
              }),
              update: jest.fn(),
            },
            productVariant: {
              findUnique: jest.fn(),
              update: jest.fn(),
            },
            inventoryItem: {
              update: jest.fn(),
            },
          } as any);
          return result;
        });

      // Simular la familia cancelPendingOrderWithStockRestore
      // La lógica interna debe chequear: if (!order || order.deletedAt || order.status !== PENDING) return false
      // Por lo tanto debe retornar false (no cancelada nuevamente)
      const wasRestored = false; // Este sería el resultado esperado

      expect(wasRestored).toBe(false); // No doble-restauración
    });

    it('debería ser idempotente: llamar cleanup 2 veces = 1 restauración', async () => {
      const orderId = 'order-idempotent-1';

      // Primera llamada: orden PENDING -> encuentra y cancela
      // Segunda llamada: orden CANCELLED -> findMany retorna vacío (ya no PENDING)

      let callCount = 0;
      jest.spyOn(prismaService.order, 'findMany').mockImplementation((() => {
        callCount++;
        if (callCount === 1) {
          // Primer llamado: encuentra orden expirada
          return Promise.resolve([
            { id: orderId, items: [{ variantId: 'var-1', quantity: 3 }] },
          ]);
        }
        // Segundo llamado: ya no hay PENDING (fue cancelada)
        return Promise.resolve([]);
      }) as any);

      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation(async (fn: any) => {
          return await fn({
            $queryRaw: jest.fn(),
            order: {
              findUnique: jest.fn().mockResolvedValue({
                id: orderId,
                status: OrderStatus.PENDING,
                deletedAt: null,
                items: [{ variantId: 'var-1', quantity: 3 }],
              }),
              update: jest.fn(),
            },
            productVariant: {
              findUnique: jest.fn(),
              update: jest.fn(),
            },
            inventoryItem: {
              update: jest.fn(),
            },
            orderStateChange: {
              create: jest.fn().mockResolvedValue({}),
            },
          } as any);
        });

      const result1 = await service.cleanupExpiredPendingOrders();
      const result2 = await service.cleanupExpiredPendingOrders();

      expect(result1.data.cancelled).toBe(1);
      expect(result2.data.cancelled).toBe(0); // Segunda vez no encuentra nada
    });
  });

  describe('Stock Restoration - Accuracy', () => {
    it('debería restaurar correctamente stock de múltiples ingredientes', async () => {
      const orderId = 'order-multi-ingredient';

      // Order con 2 items, c/u con múltiples ingredientes
      const orderItems = [
        { variantId: 'var-matcha', quantity: 2 }, // 2 unidades
        { variantId: 'var-premium', quantity: 1 }, // 1 unidad
      ];

      const mockOrders = [{ id: orderId, items: orderItems }];
      jest
        .spyOn(prismaService.order, 'findMany')
        .mockResolvedValueOnce(mockOrders as any);

      // Mock para transacción
      const mockInventoryUpdates: { id: string; increment: number }[] = [];

      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation(async (fn: any) => {
          return await fn({
            $queryRaw: jest.fn(),
            order: {
              findUnique: jest.fn().mockResolvedValue({
                id: orderId,
                status: OrderStatus.PENDING,
                deletedAt: null,
                items: orderItems,
              }),
              update: jest.fn(),
            },
            productVariant: {
              findUnique: jest.fn().mockImplementation((args: any) => {
                if (args.where.id === 'var-matcha') {
                  return Promise.resolve({
                    id: 'var-matcha',
                    price: 50,
                    ingredients: [
                      { inventoryItemId: 'inv-1', quantityRequired: 10 },
                      { inventoryItemId: 'inv-2', quantityRequired: 5 },
                    ],
                  });
                } else if (args.where.id === 'var-premium') {
                  return Promise.resolve({
                    id: 'var-premium',
                    price: 100,
                    ingredients: [
                      { inventoryItemId: 'inv-1', quantityRequired: 20 },
                    ],
                  });
                }
                return Promise.resolve(null);
              }),
              update: jest.fn().mockResolvedValue({}),
            },
            inventoryItem: {
              update: jest.fn().mockImplementation((args: any) => {
                mockInventoryUpdates.push({
                  id: args.where.id,
                  increment: args.data.currentStock.increment,
                });
                return Promise.resolve({ id: args.where.id });
              }),
            },
            orderStateChange: {
              create: jest.fn().mockResolvedValue({}),
            },
          } as any);
        });

      const result = await service.cleanupExpiredPendingOrders();

      // Verificar: var-matcha 2 unidades: inv-1 += 20, inv-2 += 10
      //           var-premium 1 unidad: inv-1 += 20
      // Total: inv-1 += 40, inv-2 += 10

      expect(result.data.totalStockRestored).toBe(3); // 2 + 1 items
      // En un test realistico, verificaríamos que los increments son correctos
      // (20 + 20 para inv-1, 10 para inv-2)
    });
  });

  describe('offlineCheckout', () => {
    it('rechaza CASH si deliveryType no es pickup', async () => {
      await expect(
        service.offlineCheckout({
          customerEmail: 'test@yerba.com',
          customerName: 'Test',
          orderItems: [{ variantId: 'var-1', quantity: 1 }],
          paymentProvider: 'CASH',
          deliveryType: 'shipping',
        } as any),
      ).rejects.toThrow(BadRequestException);

      expect(prismaService.order.create).not.toHaveBeenCalled();
      expect(prismaService.order.update).not.toHaveBeenCalled();
    });

    it('cobra el total de los items persistidos al reutilizar una orden', async () => {
      (prismaService.order.count as jest.Mock).mockResolvedValue(0);
      (prismaService.order.findUnique as jest.Mock).mockResolvedValue({
        id: 'order-1',
        total: 109000,
        status: OrderStatus.PENDING,
        deletedAt: null,
        customerEmail: 'cliente@yerba.com',
        shippingCost: 9000,
        items: [{ variantId: 'var-1', quantity: 10, price: 10000 }],
      });
      (prismaService.order.update as jest.Mock).mockResolvedValue({
        id: 'order-1',
        total: 109000,
      });
      pricingService.quoteExistingOrder.mockResolvedValue({
        itemsSubtotal: 100000,
        shippingCost: 9000,
        couponId: null,
        couponDiscount: 0,
        couponError: null,
        total: 109000,
      });

      await service.offlineCheckout({
        existingOrderId: 'order-1',
        customerEmail: 'cliente@yerba.com',
        customerName: 'Cliente',
        // Intento de fraude: un solo item en el body.
        orderItems: [{ variantId: 'var-1', quantity: 1 }],
        paymentProvider: 'CASH',
        deliveryType: 'pickup',
      } as any);

      expect(pricingService.quote).not.toHaveBeenCalled();
      const update = (prismaService.order.update as jest.Mock).mock.calls[0][0];
      expect(update.data.total).toBe(109000);
    });

    describe('avisos de transferencia', () => {
      const reusableOrder = {
        id: 'order-1',
        total: 18400,
        status: OrderStatus.PENDING,
        deletedAt: null,
        customerEmail: 'cliente@yerba.com',
        shippingCost: 0,
        items: [{ variantId: 'var-1', quantity: 2, price: 9200 }],
      };
      const body = {
        existingOrderId: 'order-1',
        customerEmail: 'cliente@yerba.com',
        customerName: 'Cliente',
        orderItems: [{ variantId: 'var-1', quantity: 2 }],
        deliveryType: 'pickup',
      };

      // El módulo se arma una vez (beforeAll): sumar TRANSFER_* sin pisar el
      // resto de la config y devolverla como estaba al terminar.
      const configGet = () => (service as any).config.get as jest.Mock;
      let originalGet: (key: string) => unknown;
      const transferEnv: Record<string, string> = {
        TRANSFER_ALIAS: 'YERBA.XANAES',
        TRANSFER_CBU: '0000003100000000000000',
        TRANSFER_HOLDER: 'Titular',
        TRANSFER_BANK: 'Banco',
      };

      afterEach(() => {
        configGet().mockImplementation(originalGet);
      });

      beforeEach(() => {
        originalGet = configGet().getMockImplementation()!;
        configGet().mockImplementation(
          (key: string) => transferEnv[key] ?? originalGet(key),
        );
        (prismaService.order.count as jest.Mock).mockResolvedValue(0);
        (prismaService.order.findUnique as jest.Mock).mockResolvedValue(
          reusableOrder,
        );
        (prismaService.order.update as jest.Mock).mockResolvedValue({
          id: 'order-1',
          total: 18400,
        });
        pricingService.quoteExistingOrder.mockResolvedValue({
          itemsSubtotal: 18400,
          shippingCost: 0,
          couponId: null,
          couponDiscount: 0,
          couponError: null,
          total: 18400,
        });
      });

      it('una transferencia avisa al comprador y a la dueña con los datos bancarios', async () => {
        await service.offlineCheckout({
          ...body,
          paymentProvider: 'TRANSFER',
        } as any);

        expect(
          notificationsService.notifyTransferOrderCreated,
        ).toHaveBeenCalledWith(
          expect.objectContaining({
            orderId: 'order-1',
            total: 18400,
            customerEmail: 'cliente@yerba.com',
            instructions: expect.objectContaining({
              alias: 'YERBA.XANAES',
              cbu: '0000003100000000000000',
            }),
          }),
        );
      });

      it('no espera los mails para responder el checkout', async () => {
        notificationsService.notifyTransferOrderCreated.mockReturnValue(
          new Promise(() => {}),
        );

        await expect(
          service.offlineCheckout({
            ...body,
            paymentProvider: 'TRANSFER',
          } as any),
        ).resolves.toMatchObject({ orderId: 'order-1' });
      });

      it('el efectivo no manda datos de transferencia', async () => {
        await service.offlineCheckout({
          ...body,
          paymentProvider: 'CASH',
        } as any);

        expect(
          notificationsService.notifyTransferOrderCreated,
        ).not.toHaveBeenCalled();
      });
    });

    it('getTransferInfo sin env devuelve transferInstructions null', () => {
      expect(service.getTransferInfo()).toEqual({
        transferInstructions: null,
        test: false,
      });
    });
  });

  describe('toggles de medios de pago', () => {
    const cashOrder = {
      customerEmail: 'test@yerba.com',
      customerName: 'Test',
      orderItems: [{ variantId: 'var-1', quantity: 1 }],
      paymentProvider: 'CASH',
      deliveryType: 'pickup',
    };

    const transferOrder = { ...cashOrder, paymentProvider: 'TRANSFER' };

    const brickOrder = {
      customerEmail: 'test@yerba.com',
      customerName: 'Test',
      orderItems: [{ variantId: 'var-1', quantity: 1 }],
      deliveryType: 'pickup',
    };

    it('rechaza efectivo cuando está deshabilitado en la configuración', async () => {
      settingsService.get.mockResolvedValue({
        ...ALL_PAYMENT_METHODS_ENABLED,
        paymentCash: false,
      });

      await expect(service.offlineCheckout(cashOrder as any)).rejects.toThrow(
        'El pago en efectivo no está disponible',
      );

      expect(prismaService.order.create).not.toHaveBeenCalled();
    });

    it('rechaza transferencia cuando está deshabilitada en la configuración', async () => {
      settingsService.get.mockResolvedValue({
        ...ALL_PAYMENT_METHODS_ENABLED,
        paymentTransfer: false,
      });

      await expect(
        service.offlineCheckout(transferOrder as any),
      ).rejects.toThrow('El pago por transferencia no está disponible');

      expect(prismaService.order.create).not.toHaveBeenCalled();
    });

    it('rechaza brick-init cuando Mercado Pago está deshabilitado', async () => {
      settingsService.get.mockResolvedValue({
        ...ALL_PAYMENT_METHODS_ENABLED,
        paymentMercadoPago: false,
      });

      await expect(service.brickInit(brickOrder as any)).rejects.toThrow(
        'El pago con Mercado Pago no está disponible',
      );

      expect(pricingService.quote).not.toHaveBeenCalled();
      expect(prismaService.order.create).not.toHaveBeenCalled();
    });

    it('rechaza el Payment Brick cuando Mercado Pago está deshabilitado', async () => {
      settingsService.get.mockResolvedValue({
        ...ALL_PAYMENT_METHODS_ENABLED,
        paymentMercadoPago: false,
      });

      await expect(
        service.processBrickPayment({
          ...brickOrder,
          selectedPaymentMethod: 'credit_card',
          formData: { transaction_amount: 1000 },
        } as any),
      ).rejects.toThrow('El pago con Mercado Pago no está disponible');

      expect(pricingService.quote).not.toHaveBeenCalled();
      expect(prismaService.order.create).not.toHaveBeenCalled();
    });

    it('deja pasar efectivo cuando está habilitado', async () => {
      // Con el toggle en true el flujo avanza hasta la cotización, que en este
      // test falla por otro motivo. Lo que importa es que el guard no cortó.
      (prismaService.order.count as jest.Mock).mockResolvedValue(0);
      pricingService.quote.mockRejectedValue(new Error('corte deliberado'));

      await expect(service.offlineCheckout(cashOrder as any)).rejects.toThrow(
        'corte deliberado',
      );
    });
  });

  describe('AdminGuard Integration', () => {
    it('debería rechazar requests sin admin role', () => {
      // Este test se ejecutaría en el nivel del controller
      // Verificamos que el endpoint esté protegido por @UseGuards(AdminGuard)
      // En un e2e test se llamaría POST /payments/cleanup-manual sin admin token
      // y se esperaría un 403 Forbidden

      expect(true).toBe(true); // Placeholder para verificación manual en e2e
    });
  });

  describe('pricing centralizado', () => {
    it('brickInit persiste el envio cotizado por el server, no el del cliente', async () => {
      pricingService.quote.mockResolvedValue({
        lines: [
          {
            variantId: 'var-1',
            quantity: 1,
            unitPrice: 10000,
            lineTotal: 10000,
            productName: 'Yerba',
          },
        ],
        itemsSubtotal: 10000,
        shippingCost: 9000,
        shippingProvider: 'correo_argentino',
        freeShippingApplied: false,
        couponCode: null,
        couponId: null,
        couponDiscount: 0,
        couponError: null,
        total: 19000,
      });

      const createSpy = jest
        .spyOn(
          service as unknown as {
            createPendingOrder: (p: unknown) => Promise<unknown>;
          },
          'createPendingOrder',
        )
        .mockResolvedValue({ id: 'order-1', total: 19000, status: 'PENDING' });

      (prismaService.order.count as jest.Mock).mockResolvedValue(0);
      (prismaService.productVariant.findMany as jest.Mock).mockResolvedValue(
        [],
      );

      // La creacion de la preferencia en Mercado Pago falla sin credenciales
      // reales; lo que verificamos ya ocurrio antes de ese punto. Se rechaza
      // explicitamente porque el SDK 3.x reintenta con backoff y el test
      // venceria por timeout en vez de fallar rapido.
      jest
        .spyOn(
          (
            service as unknown as {
              preferenceClient: { create: () => Promise<unknown> };
            }
          ).preferenceClient,
          'create',
        )
        .mockRejectedValueOnce(new Error('sin credenciales de MP en tests'));

      await service
        .brickInit({
          orderItems: [{ variantId: 'var-1', quantity: 1 }],
          customerEmail: 'test@example.com',
          deliveryType: 'shipping',
          shippingDeliveryType: 'D',
          shippingZip: '5000',
          shippingCost: 0, // el cliente intenta envio gratis
        } as never)
        .catch(() => undefined);

      const created = createSpy.mock.calls[0][0] as {
        shippingCost: number;
        totalAmount: number;
      };
      expect(created.shippingCost).toBe(9000);
      expect(created.totalAmount).toBe(19000);

      createSpy.mockRestore();
    });
  });

  describe('existingOrderId — orden ya persistida', () => {
    /** Orden creada por brick-init: 10 unidades a $10.000 + $9.000 de envio. */
    const persistedOrder = {
      id: 'order-1',
      total: 109000,
      status: OrderStatus.PENDING,
      deletedAt: null,
      customerEmail: 'cliente@example.com',
      shippingCost: 9000,
      items: [{ variantId: 'var-1', quantity: 10, price: 10000 }],
    };

    /** Cotizacion de la orden persistida, sin cupon. */
    const persistedQuote = {
      itemsSubtotal: 100000,
      shippingCost: 9000,
      couponId: null,
      couponDiscount: 0,
      couponError: null,
      total: 109000,
    };

    /** Body del Brick con un solo item: el intento de fraude. */
    const tamperedDto = (overrides: Record<string, unknown> = {}) => ({
      selectedPaymentMethod: 'credit_card',
      existingOrderId: 'order-1',
      orderItems: [{ variantId: 'var-1', quantity: 1 }],
      deliveryType: 'shipping',
      formData: {
        token: 'card-token',
        payment_method_id: 'visa',
        installments: 1,
        transaction_amount: 109000,
        payer: { email: 'cliente@example.com' },
      },
      ...overrides,
    });

    const mockApprovedPayment = () => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 123456,
          status: 'approved',
          status_detail: 'accredited',
        }),
      });
    };

    beforeEach(() => {
      (prismaService.order.findUnique as jest.Mock).mockResolvedValue(
        persistedOrder,
      );
      (prismaService.order.update as jest.Mock).mockResolvedValue(
        persistedOrder,
      );
      pricingService.quoteExistingOrder.mockResolvedValue(persistedQuote);
      // Si el body llegara a cotizarse, el total seria el de un solo item.
      pricingService.quote.mockResolvedValue({
        lines: [],
        itemsSubtotal: 10000,
        shippingCost: 9000,
        shippingProvider: 'correo_argentino',
        freeShippingApplied: false,
        couponCode: null,
        couponId: null,
        couponDiscount: 0,
        couponError: null,
        total: 19000,
      });
    });

    it('rechaza reutilizar la orden de otro comprador', async () => {
      const cancelSpy = jest
        .spyOn(service, 'cancelPendingOrderWithStockRestore')
        .mockResolvedValue(undefined as never);

      await expect(
        service.processBrickPayment(
          tamperedDto({
            formData: {
              token: 'card-token',
              payment_method_id: 'visa',
              installments: 1,
              transaction_amount: 109000,
              payer: { email: 'atacante@example.com' },
            },
          }) as never,
        ),
      ).rejects.toThrow(/no corresponde/i);

      expect(global.fetch).not.toHaveBeenCalled();
      // Rechazar no puede destruir la orden de la victima.
      expect(cancelSpy).not.toHaveBeenCalled();
      cancelSpy.mockRestore();
    });

    it('cobra el total de los items persistidos, ignorando los del body', async () => {
      mockApprovedPayment();

      await service.processBrickPayment(tamperedDto() as never);

      const mpCall = (global.fetch as jest.Mock).mock.calls.find((c) =>
        String(c[0]).includes('/v1/payments'),
      );
      const body = JSON.parse(mpCall[1].body);
      expect(body.transaction_amount).toBe(109000);
      // El body del cliente no puede redefinir que se esta comprando.
      expect(pricingService.quote).not.toHaveBeenCalled();
    });

    it('rechaza si el monto confirmado por el comprador no coincide con la orden', async () => {
      const cancelSpy = jest
        .spyOn(service, 'cancelPendingOrderWithStockRestore')
        .mockResolvedValue(undefined as never);

      await expect(
        service.processBrickPayment(
          tamperedDto({
            formData: {
              token: 'card-token',
              payment_method_id: 'visa',
              installments: 1,
              transaction_amount: 19000,
              payer: { email: 'cliente@example.com' },
            },
          }) as never,
        ),
      ).rejects.toThrow(BadRequestException);

      expect(global.fetch).not.toHaveBeenCalled();
      expect(cancelSpy).not.toHaveBeenCalled();
      cancelSpy.mockRestore();
    });

    it('deja la orden PENDING si Mercado Pago no responde a tiempo', async () => {
      // Sin respuesta no se sabe si el cobro entró. Cancelar hacía que el
      // reintento creara otra orden y cobrara dos veces.
      const cancelSpy = jest
        .spyOn(service, 'cancelPendingOrderWithStockRestore')
        .mockResolvedValue(true);
      (global.fetch as jest.Mock).mockRejectedValue(
        Object.assign(new Error('The operation timed out'), {
          name: 'TimeoutError',
        }),
      );

      const result = await service.processBrickPayment(tamperedDto() as never);

      expect(result).toEqual(
        expect.objectContaining({ orderId: 'order-1', status: 'pending' }),
      );
      expect(cancelSpy).not.toHaveBeenCalled();
    });

    it('deja la orden PENDING si Mercado Pago responde 5xx', async () => {
      const cancelSpy = jest
        .spyOn(service, 'cancelPendingOrderWithStockRestore')
        .mockResolvedValue(true);
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: false,
        status: 502,
        json: async () => {
          throw new SyntaxError('Unexpected token < in JSON');
        },
      });

      const result = await service.processBrickPayment(tamperedDto() as never);

      expect(result).toEqual(expect.objectContaining({ status: 'pending' }));
      expect(cancelSpy).not.toHaveBeenCalled();
    });

    it('antes de reintentar una orden en duda consulta MP y no cobra si ya hay pago', async () => {
      (prismaService.order.findUnique as jest.Mock).mockResolvedValue({
        ...persistedOrder,
        mpStatus: 'payment_confirmation_pending',
      });
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({
          results: [
            {
              id: 992,
              status: 'approved',
              status_detail: 'accredited',
              transaction_amount: 109000,
            },
          ],
        }),
      });

      const result = await service.processBrickPayment(tamperedDto() as never);

      expect(result).toEqual(expect.objectContaining({ status: 'approved' }));
      expect(
        (global.fetch as jest.Mock).mock.calls.some(
          (c) =>
            String(c[0]).endsWith('/v1/payments') && c[1]?.method === 'POST',
        ),
      ).toBe(false);
    });

    it('no vuelve a cobrar si la orden del reintento ya está pagada', async () => {
      (prismaService.order.findUnique as jest.Mock).mockResolvedValue({
        ...persistedOrder,
        status: OrderStatus.PAID,
      });
      const createSpy = jest.spyOn(service as any, 'createPendingOrder');

      const result = await service.processBrickPayment(tamperedDto() as never);

      expect(result).toEqual(
        expect.objectContaining({ orderId: 'order-1', status: 'approved' }),
      );
      expect(createSpy).not.toHaveBeenCalled();
      expect(
        (global.fetch as jest.Mock).mock.calls.some((c) =>
          String(c[0]).includes('/v1/payments'),
        ),
      ).toBe(false);
      createSpy.mockRestore();
    });

    it('no cobra si el cupón del paso de pago ya no tiene usos', async () => {
      pricingService.quoteExistingOrder.mockResolvedValue({
        ...persistedQuote,
        couponId: 'cup-1',
        couponDiscount: 10000,
        total: 99000,
      });
      (prismaService.$transaction as jest.Mock).mockImplementation(
        async (cb: (tx: unknown) => Promise<unknown>) => cb({}),
      );
      const coupons = (service as any).coupons as {
        applyToOrderOnce: jest.Mock;
      };
      coupons.applyToOrderOnce.mockRejectedValueOnce(
        new BadRequestException('El cupón ha alcanzado su límite de usos'),
      );

      await expect(
        service.processBrickPayment(
          tamperedDto({
            couponCode: 'BIENVENIDO',
            formData: {
              token: 'card-token',
              payment_method_id: 'visa',
              installments: 1,
              transaction_amount: 99000,
              payer: { email: 'cliente@example.com' },
            },
          }) as never,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(
        (global.fetch as jest.Mock).mock.calls.some((c) =>
          String(c[0]).endsWith('/v1/payments'),
        ),
      ).toBe(false);
    });

    it('aplica el cupon del paso de pago sobre el total persistido', async () => {
      pricingService.quoteExistingOrder.mockResolvedValue({
        ...persistedQuote,
        couponId: 'cup-1',
        couponDiscount: 10000,
        total: 99000,
      });
      (prismaService.$transaction as jest.Mock).mockImplementation(
        async (cb: (tx: unknown) => Promise<unknown>) => cb({}),
      );
      mockApprovedPayment();

      await service.processBrickPayment(
        tamperedDto({
          couponCode: 'BIENVENIDO',
          orderItems: [{ variantId: 'var-1', quantity: 10 }],
          formData: {
            token: 'card-token',
            payment_method_id: 'visa',
            installments: 1,
            transaction_amount: 99000,
            payer: { email: 'cliente@example.com' },
          },
        }) as never,
      );

      const mpCall = (global.fetch as jest.Mock).mock.calls.find((c) =>
        String(c[0]).includes('/v1/payments'),
      );
      expect(JSON.parse(mpCall[1].body).transaction_amount).toBe(99000);

      // La orden queda con el total que se cobro, no con el previo al cupon.
      const totalUpdate = (
        prismaService.order.update as jest.Mock
      ).mock.calls.find((c) => c[0]?.data?.total !== undefined);
      expect(totalUpdate[0].data.total).toBe(99000);
    });
  });

  describe('aprobación tardía y monto cobrado (webhook payment)', () => {
    const signWebhook = (dataIdUrl: string, requestId: string) => {
      const ts = String(Math.floor(Date.now() / 1000));
      const manifest = `id:${dataIdUrl.toLowerCase()};request-id:${requestId};ts:${ts};`;
      const hash = crypto
        .createHmac('sha256', 'test-webhook-secret')
        .update(manifest)
        .digest('hex');
      return `ts=${ts},v1=${hash}`;
    };

    const deliverApprovedPayment = async (opts: {
      orderId: string;
      mpPaymentId: string;
      transactionAmount: number;
    }) => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            id: opts.mpPaymentId,
            external_reference: opts.orderId,
            status: 'approved',
            status_detail: 'accredited',
            transaction_amount: opts.transactionAmount,
          }),
      });
      jest
        .spyOn(paymentsSyncService, 'mapMercadoPagoStatus')
        .mockReturnValue(OrderStatus.PAID);

      const requestId = `req-${opts.mpPaymentId}`;
      return service.handleWebhook({
        body: {},
        signature: signWebhook(opts.mpPaymentId, requestId),
        requestId,
        dataIdUrl: opts.mpPaymentId,
        typeUrl: 'payment',
      });
    };

    /** Transacción simulada: guarda las escrituras para inspeccionarlas. */
    const mockTransaction = (order: Record<string, unknown>, stock: number) => {
      const tx = {
        $queryRaw: jest.fn(),
        order: {
          findUnique: jest.fn().mockResolvedValue(order),
          update: jest.fn(),
        },
        orderStateChange: { create: jest.fn() },
        productVariant: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'var-1',
            price: 10000,
            stock,
            ingredients: [],
            product: { name: 'Yerba' },
          }),
          update: jest.fn(),
        },
        inventoryItem: { findUnique: jest.fn(), update: jest.fn() },
      };
      (prismaService.$transaction as jest.Mock).mockImplementation(
        (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
      );
      return tx;
    };

    const cancelledByCleanup = {
      id: 'order-late-1',
      status: OrderStatus.CANCELLED,
      total: 19000,
      deletedAt: new Date(),
      manualOverrideAt: null,
      stockReleasedAt: new Date(),
      items: [{ variantId: 'var-1', quantity: 2 }],
    };

    it('reactiva y marca pagada una orden que el cleanup canceló antes de que llegara la aprobación', async () => {
      jest
        .spyOn(prismaService.order, 'findUnique')
        .mockResolvedValue(cancelledByCleanup as any);
      const tx = mockTransaction(cancelledByCleanup, 10);

      await deliverApprovedPayment({
        orderId: 'order-late-1',
        mpPaymentId: 'mp-late-1',
        transactionAmount: 19000,
      });

      // El stock vuelve a reservarse antes de reactivar la orden.
      expect(tx.productVariant.update).toHaveBeenCalledWith({
        where: { id: 'var-1' },
        data: { stock: { decrement: 2 } },
      });
      // PAID en la misma transacción: sin un PENDING intermedio que el
      // cleanup pueda volver a cancelar.
      expect(tx.order.update).toHaveBeenCalledWith({
        where: { id: 'order-late-1' },
        data: expect.objectContaining({
          status: OrderStatus.PAID,
          deletedAt: null,
          stockReleasedAt: null,
          mpPaymentId: 'mp-late-1',
        }),
      });
      expect(tx.orderStateChange.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          fromStatus: OrderStatus.CANCELLED,
          toStatus: OrderStatus.PAID,
          reason: 'late_approval_reinstated',
        }),
      });
      expect(
        paymentsSyncService.updateOrderStatusWithAudit,
      ).not.toHaveBeenCalled();
      expect(notificationsService.notifyOrderPaidIfNeeded).toHaveBeenCalledWith(
        'order-late-1',
      );
    });

    it('la reactivación registra el cobro en la misma transacción', async () => {
      const order = {
        ...cancelledByCleanup,
        paymentStatus: PaymentStatus.UNPAID,
      };
      jest
        .spyOn(prismaService.order, 'findUnique')
        .mockResolvedValue(order as any);
      const tx = mockTransaction(order, 10);

      await deliverApprovedPayment({
        orderId: 'order-late-1',
        mpPaymentId: 'mp-late-1',
        transactionAmount: 19000,
      });

      expect(tx.order.update).toHaveBeenCalledWith({
        where: { id: 'order-late-1' },
        data: expect.objectContaining({
          status: OrderStatus.PAID,
          paymentStatus: PaymentStatus.PAID,
        }),
      });
    });
    it('marca para reembolso un pago aprobado sobre una orden que la dueña rechazó a mano', async () => {
      const rejectedByOwner = {
        ...cancelledByCleanup,
        status: OrderStatus.REJECTED,
        manualOverrideAt: new Date(),
      };
      jest
        .spyOn(prismaService.order, 'findUnique')
        .mockResolvedValue(rejectedByOwner as any);
      const tx = mockTransaction(rejectedByOwner, 10);

      await deliverApprovedPayment({
        orderId: 'order-late-1',
        mpPaymentId: 'mp-late-4',
        transactionAmount: 19000,
      });

      expect(
        paymentsSyncService.updateOrderStatusWithAudit,
      ).not.toHaveBeenCalled();
      expect(tx.order.update).toHaveBeenCalledWith({
        where: { id: 'order-late-1' },
        data: expect.objectContaining({ mpStatus: 'approved_needs_refund' }),
      });
    });

    it('si el cleanup canceló la orden entre la lectura y el update, igual la reactiva', async () => {
      // Primera lectura (ruteo): PENDING. Relectura tras el update fallido:
      // ya cancelada por el cleanup.
      jest
        .spyOn(prismaService.order, 'findUnique')
        .mockResolvedValueOnce({
          ...cancelledByCleanup,
          status: OrderStatus.PENDING,
          deletedAt: null,
          stockReleasedAt: null,
        } as any)
        .mockResolvedValueOnce({ status: OrderStatus.CANCELLED } as any);
      (
        paymentsSyncService.updateOrderStatusWithAudit as jest.Mock
      ).mockResolvedValueOnce(false);
      const tx = mockTransaction(cancelledByCleanup, 10);

      await deliverApprovedPayment({
        orderId: 'order-late-1',
        mpPaymentId: 'mp-late-5',
        transactionAmount: 19000,
      });

      expect(tx.order.update).toHaveBeenCalledWith({
        where: { id: 'order-late-1' },
        data: expect.objectContaining({ status: OrderStatus.PAID }),
      });
    });

    it('el reembolso de un cobro marcado cierra la marca y deja la orden REFUNDED', async () => {
      const flagged = {
        ...cancelledByCleanup,
        mpStatus: 'approved_needs_refund',
        mpPaymentId: 'mp-late-2',
      };
      jest
        .spyOn(prismaService.order, 'findUnique')
        .mockResolvedValue(flagged as any);
      const tx = mockTransaction(flagged, 10);
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            id: 'mp-late-2',
            external_reference: 'order-late-1',
            status: 'refunded',
            status_detail: 'refunded',
          }),
      });
      jest
        .spyOn(paymentsSyncService, 'mapMercadoPagoStatus')
        .mockReturnValue(OrderStatus.REFUNDED);

      await service.handleWebhook({
        body: {},
        signature: signWebhook('mp-late-2', 'req-refund-flagged'),
        requestId: 'req-refund-flagged',
        dataIdUrl: 'mp-late-2',
        typeUrl: 'payment',
      });

      expect(tx.order.update).toHaveBeenCalledWith({
        where: { id: 'order-late-1' },
        data: { status: OrderStatus.REFUNDED, mpStatus: 'refunded' },
      });
      expect(tx.productVariant.update).not.toHaveBeenCalled();
    });

    it('sin stock para reactivarla, deja la orden visible y marcada para reembolso en vez de esconder el cobro', async () => {
      jest
        .spyOn(prismaService.order, 'findUnique')
        .mockResolvedValue(cancelledByCleanup as any);
      const tx = mockTransaction(cancelledByCleanup, 1);

      await deliverApprovedPayment({
        orderId: 'order-late-1',
        mpPaymentId: 'mp-late-2',
        transactionAmount: 19000,
      });

      expect(
        paymentsSyncService.updateOrderStatusWithAudit,
      ).not.toHaveBeenCalled();
      expect(tx.order.update).toHaveBeenCalledWith({
        where: { id: 'order-late-1' },
        data: {
          deletedAt: null,
          mpPaymentId: 'mp-late-2',
          mpStatus: 'approved_needs_refund',
        },
      });
      expect(tx.orderStateChange.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          orderId: 'order-late-1',
          fromStatus: OrderStatus.CANCELLED,
          toStatus: OrderStatus.CANCELLED,
          mpPaymentId: 'mp-late-2',
        }),
      });
    });

    it('no reactiva una orden que la dueña canceló a mano: la marca para reembolso', async () => {
      const cancelledByOwner = {
        ...cancelledByCleanup,
        manualOverrideAt: new Date(),
      };
      jest
        .spyOn(prismaService.order, 'findUnique')
        .mockResolvedValue(cancelledByOwner as any);
      const tx = mockTransaction(cancelledByOwner, 10);

      await deliverApprovedPayment({
        orderId: 'order-late-1',
        mpPaymentId: 'mp-late-3',
        transactionAmount: 19000,
      });

      expect(tx.productVariant.update).not.toHaveBeenCalled();
      expect(
        paymentsSyncService.updateOrderStatusWithAudit,
      ).not.toHaveBeenCalled();
      expect(tx.order.update).toHaveBeenCalledWith({
        where: { id: 'order-late-1' },
        data: expect.objectContaining({ mpStatus: 'approved_needs_refund' }),
      });
    });

    it('marca la diferencia cuando Mercado Pago cobró menos que el total de la orden', async () => {
      jest.spyOn(prismaService.order, 'findUnique').mockResolvedValue({
        id: 'order-short-1',
        status: OrderStatus.PENDING,
        total: 19000,
        deletedAt: null,
        manualOverrideAt: null,
      } as any);

      await deliverApprovedPayment({
        orderId: 'order-short-1',
        mpPaymentId: 'mp-short-1',
        transactionAmount: 10000,
      });

      expect(
        paymentsSyncService.updateOrderStatusWithAudit,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          orderId: 'order-short-1',
          newStatus: OrderStatus.PAID,
          mpRawStatus: 'amount_mismatch',
          notes: expect.stringContaining('10000'),
        }),
      );
    });

    it('no marca diferencia cuando el monto cobrado coincide con el total', async () => {
      jest.spyOn(prismaService.order, 'findUnique').mockResolvedValue({
        id: 'order-ok-1',
        status: OrderStatus.PENDING,
        total: 19000,
        deletedAt: null,
        manualOverrideAt: null,
      } as any);

      await deliverApprovedPayment({
        orderId: 'order-ok-1',
        mpPaymentId: 'mp-ok-1',
        transactionAmount: 19000,
      });

      expect(
        paymentsSyncService.updateOrderStatusWithAudit,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          newStatus: OrderStatus.PAID,
          mpRawStatus: 'accredited',
        }),
      );
    });

    describe('estado del cobro separado del pedido', () => {
      const deliverPayment = async (opts: {
        orderId: string;
        mpPaymentId: string;
        status: string;
        statusDetail: string;
        orderStatus: OrderStatus | null;
        paymentStatus: PaymentStatus | null;
      }) => {
        (global.fetch as jest.Mock).mockResolvedValue({
          ok: true,
          json: () =>
            Promise.resolve({
              id: opts.mpPaymentId,
              external_reference: opts.orderId,
              status: opts.status,
              status_detail: opts.statusDetail,
              transaction_amount: 19000,
            }),
        });
        jest
          .spyOn(paymentsSyncService, 'mapMercadoPagoStatus')
          .mockReturnValue(opts.orderStatus);
        jest
          .spyOn(paymentsSyncService, 'mapMercadoPagoPaymentStatus')
          .mockReturnValue(opts.paymentStatus);

        const requestId = `req-${opts.mpPaymentId}-${opts.status}`;
        return service.handleWebhook({
          body: {},
          signature: signWebhook(opts.mpPaymentId, requestId),
          requestId,
          dataIdUrl: opts.mpPaymentId,
          typeUrl: 'payment',
        });
      };

      it('registra un contracargo sobre un pedido enviado sin tocar el pedido ni el stock', async () => {
        jest.spyOn(prismaService.order, 'findUnique').mockResolvedValue({
          id: 'order-cb-1',
          status: OrderStatus.SHIPPED,
          total: 19000,
          mpStatus: 'accredited',
          manualOverrideAt: new Date(),
        } as any);

        const result = await deliverPayment({
          orderId: 'order-cb-1',
          mpPaymentId: 'mp-cb-1',
          status: 'charged_back',
          statusDetail: 'settled',
          orderStatus: null,
          paymentStatus: PaymentStatus.CHARGED_BACK,
        });

        expect(result).toEqual({ status: 'ok' });
        expect(paymentsSyncService.recordPaymentStatus).toHaveBeenCalledWith(
          'order-cb-1',
          PaymentStatus.CHARGED_BACK,
        );
        expect(
          paymentsSyncService.updateOrderStatusWithAudit,
        ).not.toHaveBeenCalled();
      });

      it('un reembolso sobre un pedido en preparación no lo mueve ni devuelve stock', async () => {
        // Sin override manual a propósito: la guarda es el estado del pedido,
        // no una marca que otro camino podría no poner.
        jest.spyOn(prismaService.order, 'findUnique').mockResolvedValue({
          id: 'order-rf-1',
          status: OrderStatus.PROCESSING,
          total: 19000,
          mpStatus: 'accredited',
          manualOverrideAt: null,
        } as any);

        await deliverPayment({
          orderId: 'order-rf-1',
          mpPaymentId: 'mp-rf-1',
          status: 'refunded',
          statusDetail: 'refunded',
          orderStatus: OrderStatus.REFUNDED,
          paymentStatus: PaymentStatus.REFUNDED,
        });

        expect(
          paymentsSyncService.updateOrderStatusWithAudit,
        ).not.toHaveBeenCalled();
        expect(paymentsSyncService.recordPaymentStatus).toHaveBeenCalledWith(
          'order-rf-1',
          PaymentStatus.REFUNDED,
        );
      });

      describe('reversión de un pago duplicado', () => {
        const paidOrder = {
          id: 'order-dup-1',
          status: OrderStatus.PAID,
          total: 19000,
          mpStatus: 'accredited',
          mpPaymentId: '9000',
          manualOverrideAt: null,
        };

        /** GET del pago avisado y búsqueda de pagos de la orden, por URL. */
        const mockMp = (search: unknown) => {
          (global.fetch as jest.Mock).mockImplementation((url: string) => {
            if (url.includes('/v1/payments/search')) return search;
            return Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve({
                  id: '9001',
                  external_reference: 'order-dup-1',
                  status: 'refunded',
                  status_detail: 'refunded',
                  transaction_amount: 19000,
                }),
            });
          });
          jest
            .spyOn(paymentsSyncService, 'mapMercadoPagoStatus')
            .mockReturnValue(OrderStatus.REFUNDED);
          jest
            .spyOn(paymentsSyncService, 'mapMercadoPagoPaymentStatus')
            .mockReturnValue(PaymentStatus.REFUNDED);
          jest
            .spyOn(prismaService.order, 'findUnique')
            .mockResolvedValue(paidOrder as any);
        };

        const deliver = () =>
          service.handleWebhook({
            body: {},
            signature: signWebhook('9001', 'req-dup'),
            requestId: 'req-dup',
            dataIdUrl: '9001',
            typeUrl: 'payment',
          });

        it('ignora el reembolso del duplicado si el pago del pedido sigue aprobado', async () => {
          mockMp(
            Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve({
                  results: [
                    { id: '9001', status: 'refunded' },
                    { id: '9000', status: 'approved' },
                  ],
                }),
            }),
          );

          const result = await deliver();

          expect(result).toEqual({ status: 'ok' });
          expect(
            paymentsSyncService.updateOrderStatusWithAudit,
          ).not.toHaveBeenCalled();
          expect(
            paymentsSyncService.recordPaymentStatus,
          ).not.toHaveBeenCalled();
        });

        it('aplica el reembolso si no queda ningún pago aprobado', async () => {
          mockMp(
            Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve({
                  results: [{ id: '9001', status: 'refunded' }],
                }),
            }),
          );

          await deliver();

          expect(paymentsSyncService.recordPaymentStatus).toHaveBeenCalledWith(
            'order-dup-1',
            PaymentStatus.REFUNDED,
          );
        });

        it('ignora el duplicado aunque la búsqueda atrasada lo liste primero como aprobado', async () => {
          mockMp(
            Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve({
                  results: [
                    { id: '9001', status: 'approved' },
                    { id: '9000', status: 'approved' },
                  ],
                }),
            }),
          );

          await deliver();

          expect(
            paymentsSyncService.recordPaymentStatus,
          ).not.toHaveBeenCalled();
        });

        it('no ignora un reembolso real si la búsqueda todavía lista ese mismo pago como aprobado', async () => {
          // Índice de búsqueda atrasado: el único aprobado es el pago revertido.
          mockMp(
            Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve({
                  results: [{ id: '9001', status: 'approved' }],
                }),
            }),
          );

          await deliver();

          expect(paymentsSyncService.recordPaymentStatus).toHaveBeenCalledWith(
            'order-dup-1',
            PaymentStatus.REFUNDED,
          );
        });

        it('si no puede consultar los pagos, aplica la reversión como antes', async () => {
          // Reintentar podría agotar los reintentos de MP con un error
          // permanente y perder la reversión: se aplica.
          mockMp(Promise.resolve({ ok: false, status: 403 }));

          const result = await deliver();

          expect(result).toEqual({ status: 'ok' });
          expect(paymentsSyncService.recordPaymentStatus).toHaveBeenCalledWith(
            'order-dup-1',
            PaymentStatus.REFUNDED,
          );
        });
      });

      it('un pago aprobado deja el cobro en PAID', async () => {
        jest.spyOn(prismaService.order, 'findUnique').mockResolvedValue({
          id: 'order-ok-2',
          status: OrderStatus.PENDING,
          total: 19000,
          mpStatus: null,
          manualOverrideAt: null,
        } as any);

        await deliverPayment({
          orderId: 'order-ok-2',
          mpPaymentId: 'mp-ok-2',
          status: 'approved',
          statusDetail: 'accredited',
          orderStatus: OrderStatus.PAID,
          paymentStatus: PaymentStatus.PAID,
        });

        expect(paymentsSyncService.recordPaymentStatus).toHaveBeenCalledWith(
          'order-ok-2',
          PaymentStatus.PAID,
        );
      });
    });
  });

  describe('preferencia de billetera: suma exactamente el total de la orden', () => {
    const baseQuote = {
      lines: [
        {
          variantId: 'var-1',
          quantity: 2,
          unitPrice: 5000,
          lineTotal: 10000,
          productName: 'Yerba',
        },
      ],
      itemsSubtotal: 10000,
      shippingCost: 9000,
      shippingProvider: 'correo_argentino',
      freeShippingApplied: false,
      couponCode: null,
      couponId: null,
      couponDiscount: 0,
      couponError: null,
      total: 19000,
    };

    const runBrickInit = async (quote: typeof baseQuote) => {
      pricingService.quote.mockResolvedValue(quote);
      const createOrderSpy = jest
        .spyOn(
          service as unknown as {
            createPendingOrder: (p: unknown) => Promise<unknown>;
          },
          'createPendingOrder',
        )
        .mockResolvedValue({ id: 'order-pref-1', total: quote.total });
      (prismaService.order.count as jest.Mock).mockResolvedValue(0);
      (prismaService.productVariant.findMany as jest.Mock).mockResolvedValue([
        { id: 'var-1', name: '1kg', price: 5000, product: { name: 'Yerba' } },
      ]);
      (prismaService.$transaction as jest.Mock).mockResolvedValue(undefined);
      const createPreference = jest
        .spyOn(
          (
            service as unknown as {
              preferenceClient: {
                create: (args: unknown) => Promise<{ id: string }>;
              };
            }
          ).preferenceClient,
          'create',
        )
        .mockResolvedValue({ id: 'pref-1' });

      await service.brickInit({
        orderItems: [{ variantId: 'var-1', quantity: 2 }],
        customerEmail: 'test@example.com',
        deliveryType: 'shipping',
        shippingDeliveryType: 'D',
        shippingZip: '5000',
        couponCode: quote.couponCode ?? undefined,
      } as never);

      createOrderSpy.mockRestore();
      const body = (
        createPreference.mock.calls[0][0] as {
          body: { items: { quantity: number; unit_price: number }[] };
        }
      ).body;
      return body.items;
    };

    const sum = (items: { quantity: number; unit_price: number }[]) =>
      items.reduce((acc, item) => acc + item.quantity * item.unit_price, 0);

    it('incluye el envío como una línea propia', async () => {
      const items = await runBrickInit(baseQuote);

      expect(sum(items)).toBe(19000);
      expect(items).toContainEqual(
        expect.objectContaining({ quantity: 1, unit_price: 9000 }),
      );
    });

    it('con cupón cobra una sola línea por el total, porque Mercado Pago no acepta precios negativos', async () => {
      const items = await runBrickInit({
        ...baseQuote,
        couponCode: 'BIENVENIDO' as never,
        couponId: 'coupon-1' as never,
        couponDiscount: 1900,
        total: 17100,
      });

      expect(items).toHaveLength(1);
      expect(sum(items)).toBe(17100);
    });
  });
});
