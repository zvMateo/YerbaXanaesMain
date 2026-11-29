import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { OrderStatus, PaymentStatus } from '@prisma/client';
import { PaymentsSyncService } from './payments-sync.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { InventoryReservationService } from '../inventory/inventory-reservation.service';

/**
 * TESTS UNITARIOS: PaymentsSyncService
 *
 * Cubre:
 * 1. mapMercadoPagoStatus() — 10 estados MP + estado desconocido
 * 2. updateOrderStatusWithAudit() — idempotencia, override protection, audit trail
 * 3. manuallyOverrideOrderStatus() — delega correctamente a updateOrderStatusWithAudit
 * 4. reconcileOrdersWithMercadoPago() — skip override manual, sincroniza diferencias, métricas
 * 5. getOrderStateHistory() — retorna historial ordenado
 */
describe('PaymentsSyncService - Unit Tests', () => {
  let service: PaymentsSyncService;
  let prismaService: jest.Mocked<PrismaService>;
  let reservation: { reserve: jest.Mock; release: jest.Mock };

  const buildMockTx = (orderOverrides: Record<string, any> = {}) => ({
    $queryRaw: jest.fn().mockResolvedValue(null),
    order: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'order-1',
        status: OrderStatus.PENDING,
        manualOverrideAt: null,
        deletedAt: null,
        ...orderOverrides,
      }),
      update: jest.fn().mockResolvedValue({}),
    },
    orderStateChange: {
      create: jest.fn().mockResolvedValue({}),
    },
  });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsSyncService,
        {
          provide: PrismaService,
          useValue: {
            $transaction: jest.fn(),
            order: {
              findMany: jest.fn(),
              findUnique: jest.fn(),
              updateMany: jest.fn().mockResolvedValue({ count: 0 }),
            },
            orderStateChange: { findMany: jest.fn() },
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => {
              const config: Record<string, any> = {
                MP_ACCESS_TOKEN: 'test-token',
                MP_RECONCILIATION_INTERVAL_MINUTES: '5',
              };
              return config[key];
            }),
          },
        },
        {
          provide: NotificationsService,
          useValue: {
            notifyOrderPaidIfNeeded: jest.fn().mockResolvedValue(undefined),
            notifyPaymentAtRisk: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: InventoryReservationService,
          useValue: {
            reserve: jest.fn(),
            release: jest.fn().mockResolvedValue(true),
          },
        },
      ],
    }).compile();

    service = module.get<PaymentsSyncService>(PaymentsSyncService);
    prismaService = module.get(PrismaService);
    reservation = module.get(InventoryReservationService);

    // Evitar que onModuleInit arrange intervals en los tests
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  // ─────────────────────────────────────────────────────────────
  // mapMercadoPagoStatus()
  // ─────────────────────────────────────────────────────────────
  describe('mapMercadoPagoStatus()', () => {
    it.each([
      ['processed', OrderStatus.PAID],
      ['pending', OrderStatus.PENDING],
      ['in_process', OrderStatus.PENDING],
      ['authorized', OrderStatus.PENDING],
      ['rejected', OrderStatus.CANCELLED],
      ['cancelled', OrderStatus.CANCELLED],
      ['closed', OrderStatus.CANCELLED],
      ['expired', OrderStatus.CANCELLED],
      ['refunded', OrderStatus.REFUNDED],
    ])('"%s" → %s', (mpStatus, expected) => {
      expect(service.mapMercadoPagoStatus(mpStatus)).toBe(expected);
    });

    // Reclamos y contracargos son del cobro, no del pedido: no mueven el
    // estado ni devuelven stock (ver mapMercadoPagoPaymentStatus).
    it.each([['charged_back'], ['in_mediation']])(
      '"%s" no cambia el estado del pedido',
      (mpStatus) => {
        expect(service.mapMercadoPagoStatus(mpStatus)).toBeNull();
      },
    );

    it('estado desconocido → null (no crashea)', () => {
      expect(service.mapMercadoPagoStatus('unknown_state')).toBeNull();
    });

    it('es case-insensitive', () => {
      expect(service.mapMercadoPagoStatus('PROCESSED')).toBe(OrderStatus.PAID);
      expect(service.mapMercadoPagoStatus('Rejected')).toBe(
        OrderStatus.CANCELLED,
      );
    });
  });

  // ─────────────────────────────────────────────────────────────
  // mapMercadoPagoPaymentStatus()
  // ─────────────────────────────────────────────────────────────
  describe('mapMercadoPagoPaymentStatus()', () => {
    it.each([
      ['approved', undefined, PaymentStatus.PAID],
      ['processed', 'accredited', PaymentStatus.PAID],
      ['in_mediation', undefined, PaymentStatus.IN_DISPUTE],
      // Orders API: el reclamo en curso llega como charged_back/in_process.
      ['charged_back', 'in_process', PaymentStatus.IN_DISPUTE],
      ['charged_back', 'settled', PaymentStatus.CHARGED_BACK],
      // La doc de MP se contradice sobre quién cobra en reimbursed: queda como
      // contracargo, una falsa alarma es mejor que despachar sin cobro.
      ['charged_back', 'reimbursed', PaymentStatus.CHARGED_BACK],
      ['refunded', 'refunded', PaymentStatus.REFUNDED],
    ])('"%s/%s" → %s', (mpStatus, detail, expected) => {
      expect(service.mapMercadoPagoPaymentStatus(mpStatus, detail)).toBe(
        expected,
      );
    });

    it.each([['pending'], ['in_process'], ['rejected'], ['cancelled']])(
      '"%s" no cambia el estado del cobro',
      (mpStatus) => {
        expect(service.mapMercadoPagoPaymentStatus(mpStatus)).toBeNull();
      },
    );
  });

  // ─────────────────────────────────────────────────────────────
  // recordPaymentStatus()
  // ─────────────────────────────────────────────────────────────
  describe('recordPaymentStatus()', () => {
    let notifications: { notifyPaymentAtRisk: jest.Mock };

    beforeEach(() => {
      notifications = (service as any).notifications;
    });

    it('registra el contracargo desde cualquier cobro que no esté ya revertido', async () => {
      (prismaService.order.updateMany as jest.Mock).mockResolvedValue({
        count: 1,
      });
      (prismaService.order.findUnique as jest.Mock).mockResolvedValue({
        status: OrderStatus.SHIPPED,
      });

      const changed = await service.recordPaymentStatus(
        'order-1',
        PaymentStatus.CHARGED_BACK,
      );

      expect(changed).toBe(true);
      // Condicional en la base: un aviso viejo no pisa uno más nuevo.
      expect(prismaService.order.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'order-1',
          // UNPAID incluido: un contracargo prueba que hubo cobro aunque el
          // aprobado no haya llegado (aviso perdido o fuera de orden).
          paymentStatus: {
            in: [
              PaymentStatus.UNPAID,
              PaymentStatus.PAID,
              PaymentStatus.IN_DISPUTE,
            ],
          },
        },
        data: { paymentStatus: PaymentStatus.CHARGED_BACK },
      });
    });

    it('avisa a la dueña si el pedido ya está para despachar o enviado', async () => {
      (prismaService.order.updateMany as jest.Mock).mockResolvedValue({
        count: 1,
      });
      (prismaService.order.findUnique as jest.Mock).mockResolvedValue({
        status: OrderStatus.PROCESSING,
      });

      await service.recordPaymentStatus('order-1', PaymentStatus.IN_DISPUTE);

      expect(notifications.notifyPaymentAtRisk).toHaveBeenCalledWith(
        'order-1',
        PaymentStatus.IN_DISPUTE,
      );
    });

    it('avisa igual si no puede releer el pedido después de registrar el cambio', async () => {
      // El cambio ya quedó guardado: un reintento de MP no volvería a avisar.
      (prismaService.order.updateMany as jest.Mock).mockResolvedValue({
        count: 1,
      });
      (prismaService.order.findUnique as jest.Mock).mockRejectedValue(
        new Error('db down'),
      );

      await service.recordPaymentStatus('order-1', PaymentStatus.CHARGED_BACK);

      expect(notifications.notifyPaymentAtRisk).toHaveBeenCalledWith(
        'order-1',
        PaymentStatus.CHARGED_BACK,
      );
    });

    it('no avisa dos veces: un aviso repetido de MP no cambia nada', async () => {
      (prismaService.order.updateMany as jest.Mock).mockResolvedValue({
        count: 0,
      });

      const changed = await service.recordPaymentStatus(
        'order-1',
        PaymentStatus.CHARGED_BACK,
      );

      expect(changed).toBe(false);
      expect(notifications.notifyPaymentAtRisk).not.toHaveBeenCalled();
    });

    it('no avisa un reembolso que ya cerró el pedido', async () => {
      (prismaService.order.updateMany as jest.Mock).mockResolvedValue({
        count: 1,
      });
      (prismaService.order.findUnique as jest.Mock).mockResolvedValue({
        status: OrderStatus.REFUNDED,
      });

      await service.recordPaymentStatus('order-1', PaymentStatus.REFUNDED);

      expect(notifications.notifyPaymentAtRisk).not.toHaveBeenCalled();
    });

    it('un pago aprobado no genera aviso', async () => {
      (prismaService.order.updateMany as jest.Mock).mockResolvedValue({
        count: 1,
      });

      await service.recordPaymentStatus('order-1', PaymentStatus.PAID);

      expect(prismaService.order.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'order-1',
          paymentStatus: {
            in: [PaymentStatus.UNPAID, PaymentStatus.IN_DISPUTE],
          },
        },
        data: { paymentStatus: PaymentStatus.PAID },
      });
      expect(notifications.notifyPaymentAtRisk).not.toHaveBeenCalled();
    });
  });

  // ─────────────────────────────────────────────────────────────
  // updateOrderStatusWithAudit()
  // ─────────────────────────────────────────────────────────────
  describe('updateOrderStatusWithAudit()', () => {
    it('marca cobrada una orden sin cobro que pasa a PAID', async () => {
      const mockTx = buildMockTx({
        status: OrderStatus.PENDING,
        paymentStatus: PaymentStatus.UNPAID,
      });
      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation((fn: any) => fn(mockTx));

      await service.updateOrderStatusWithAudit({
        orderId: 'order-1',
        newStatus: OrderStatus.PAID,
        source: 'MANUAL_OVERRIDE',
        reason: 'transferencia recibida',
      });

      expect(mockTx.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: OrderStatus.PAID,
            paymentStatus: PaymentStatus.PAID,
          }),
        }),
      );
    });

    it.each([
      ['un pedido en preparación', { status: OrderStatus.PROCESSING }],
      [
        'un pedido que la dueña tocó a mano',
        { status: OrderStatus.PAID, manualOverrideAt: new Date() },
      ],
    ])(
      'la reconciliación no mueve %s (rechequeo con el lock tomado)',
      async (_label, order) => {
        const mockTx = buildMockTx(order);
        jest
          .spyOn(prismaService, '$transaction')
          .mockImplementation((fn: any) => fn(mockTx));

        const result = await service.updateOrderStatusWithAudit({
          orderId: 'order-1',
          newStatus: OrderStatus.REFUNDED,
          source: 'RECONCILIATION',
        });

        expect(result).toBe(false);
        expect(mockTx.order.update).not.toHaveBeenCalled();
        expect(reservation.release).not.toHaveBeenCalled();
      },
    );

    it('no borra un reembolso al volver a marcar PAID', async () => {
      const mockTx = buildMockTx({
        status: OrderStatus.REFUNDED,
        paymentStatus: PaymentStatus.REFUNDED,
      });
      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation((fn: any) => fn(mockTx));

      await service.updateOrderStatusWithAudit({
        orderId: 'order-1',
        newStatus: OrderStatus.PAID,
        source: 'MANUAL_OVERRIDE',
        reason: 'error',
      });

      const data = mockTx.order.update.mock.calls[0][0].data;
      expect(data).not.toHaveProperty('paymentStatus');
    });

    it('retorna false si la orden no existe', async () => {
      const mockTx = buildMockTx();
      mockTx.order.findUnique.mockResolvedValue(null);

      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation((fn: any) => fn(mockTx));

      const result = await service.updateOrderStatusWithAudit({
        orderId: 'nonexistent',
        newStatus: OrderStatus.PAID,
        source: 'WEBHOOK_MERCADOPAGO',
      });

      expect(result).toBe(false);
      expect(mockTx.order.update).not.toHaveBeenCalled();
      expect(mockTx.orderStateChange.create).not.toHaveBeenCalled();
    });

    it('retorna false si la orden tiene deletedAt (soft delete)', async () => {
      const mockTx = buildMockTx({ deletedAt: new Date() });

      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation((fn: any) => fn(mockTx));

      const result = await service.updateOrderStatusWithAudit({
        orderId: 'order-1',
        newStatus: OrderStatus.PAID,
        source: 'WEBHOOK_MERCADOPAGO',
      });

      expect(result).toBe(false);
    });

    it('IDEMPOTENCIA: retorna false si la orden ya tiene el estado target', async () => {
      const mockTx = buildMockTx({ status: OrderStatus.PAID });

      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation((fn: any) => fn(mockTx));

      const result = await service.updateOrderStatusWithAudit({
        orderId: 'order-1',
        newStatus: OrderStatus.PAID, // Mismo estado
        source: 'WEBHOOK_MERCADOPAGO',
      });

      expect(result).toBe(false);
      expect(mockTx.order.update).not.toHaveBeenCalled();
    });

    it('MANUAL OVERRIDE PROTECTION: webhook ignorado si existe manualOverrideAt', async () => {
      const mockTx = buildMockTx({
        status: OrderStatus.CANCELLED,
        manualOverrideAt: new Date(),
      });

      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation((fn: any) => fn(mockTx));

      const result = await service.updateOrderStatusWithAudit({
        orderId: 'order-1',
        newStatus: OrderStatus.PAID, // Webhook quiere cambiar a PAID
        source: 'WEBHOOK_MERCADOPAGO',
      });

      expect(result).toBe(false);
      expect(mockTx.order.update).not.toHaveBeenCalled();
    });

    it('actualización exitosa: actualiza estado y crea registro de auditoría', async () => {
      const mockTx = buildMockTx({ status: OrderStatus.PENDING });

      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation((fn: any) => fn(mockTx));

      const result = await service.updateOrderStatusWithAudit({
        orderId: 'order-1',
        newStatus: OrderStatus.PAID,
        source: 'WEBHOOK_MERCADOPAGO',
        mpPaymentId: 'mp-payment-123',
        mpRawStatus: 'processed',
      });

      expect(result).toBe(true);
      expect(mockTx.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'order-1' },
          data: expect.objectContaining({ status: OrderStatus.PAID }),
        }),
      );
      expect(mockTx.orderStateChange.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            orderId: 'order-1',
            fromStatus: OrderStatus.PENDING,
            toStatus: OrderStatus.PAID,
            source: 'WEBHOOK_MERCADOPAGO',
            mpPaymentId: 'mp-payment-123',
          }),
        }),
      );
    });

    it('devuelve el stock cuando el webhook lleva la orden a REFUNDED', async () => {
      const mockTx = buildMockTx({ status: OrderStatus.PAID });

      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation(async (fn: any) => fn(mockTx));

      await service.updateOrderStatusWithAudit({
        orderId: 'order-1',
        newStatus: OrderStatus.REFUNDED,
        source: 'WEBHOOK_MERCADOPAGO',
      });

      expect(reservation.release).toHaveBeenCalledWith(
        mockTx,
        'order-1',
        OrderStatus.REFUNDED,
      );
    });

    it('devuelve el stock cuando la orden se cancela desde el backoffice', async () => {
      const mockTx = buildMockTx({ status: OrderStatus.PAID });

      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation(async (fn: any) => fn(mockTx));

      await service.updateOrderStatusWithAudit({
        orderId: 'order-1',
        newStatus: OrderStatus.CANCELLED,
        source: 'MANUAL_OVERRIDE',
        changedByEmail: 'luz@yerbaxanaes.com',
      });

      expect(reservation.release).toHaveBeenCalled();
    });

    it('vuelve a reservar el stock al reactivar a mano una orden cancelada', async () => {
      // Sin esto, CANCELLED → PAID dejaba la orden activa con su mercadería
      // ya devuelta al inventario: se podía vender dos veces.
      const items = [{ variantId: 'var-1', quantity: 2 }];
      const mockTx = buildMockTx({
        status: OrderStatus.CANCELLED,
        stockReleasedAt: new Date(),
        items,
      });
      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation(async (fn: any) => fn(mockTx));

      await service.updateOrderStatusWithAudit({
        orderId: 'order-1',
        newStatus: OrderStatus.PAID,
        source: 'MANUAL_OVERRIDE',
      });

      expect(reservation.reserve).toHaveBeenCalledWith(mockTx, items);
      expect(mockTx.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ stockReleasedAt: null }),
        }),
      );
    });

    it('no devuelve stock en una transicion que no es terminal', async () => {
      const mockTx = buildMockTx({ status: OrderStatus.PAID });

      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation(async (fn: any) => fn(mockTx));

      await service.updateOrderStatusWithAudit({
        orderId: 'order-1',
        newStatus: OrderStatus.SHIPPED,
        source: 'MANUAL_OVERRIDE',
      });

      expect(reservation.release).not.toHaveBeenCalled();
    });

    it('no devuelve stock si el webhook fue ignorado por manual override', async () => {
      const mockTx = buildMockTx({
        status: OrderStatus.PAID,
        manualOverrideAt: new Date(),
      });

      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation(async (fn: any) => fn(mockTx));

      const result = await service.updateOrderStatusWithAudit({
        orderId: 'order-1',
        newStatus: OrderStatus.REFUNDED,
        source: 'WEBHOOK_MERCADOPAGO',
      });

      expect(result).toBe(false);
      expect(reservation.release).not.toHaveBeenCalled();
    });

    it('MANUAL_OVERRIDE: setea manualOverrideAt y manualOverrideReason', async () => {
      const mockTx = buildMockTx({ status: OrderStatus.PENDING });

      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation((fn: any) => fn(mockTx));

      await service.updateOrderStatusWithAudit({
        orderId: 'order-1',
        newStatus: OrderStatus.REJECTED,
        source: 'MANUAL_OVERRIDE',
        changedByEmail: 'admin@yerba.com',
        reason: 'Cliente canceló por teléfono',
      });

      expect(mockTx.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            manualOverrideAt: expect.any(Date),
            manualOverrideReason: 'Cliente canceló por teléfono',
          }),
        }),
      );
      expect(mockTx.orderStateChange.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            source: 'MANUAL_OVERRIDE',
            changedByEmail: 'admin@yerba.com',
            reason: 'Cliente canceló por teléfono',
          }),
        }),
      );
    });
  });

  // ─────────────────────────────────────────────────────────────
  // manuallyOverrideOrderStatus()
  // ─────────────────────────────────────────────────────────────
  describe('manuallyOverrideOrderStatus()', () => {
    it('delega a updateOrderStatusWithAudit con source=MANUAL_OVERRIDE', async () => {
      const spy = jest
        .spyOn(service, 'updateOrderStatusWithAudit')
        .mockResolvedValue(true);

      const result = await service.manuallyOverrideOrderStatus(
        'order-1',
        OrderStatus.REJECTED,
        'admin@yerba.com',
        'Fraude detectado',
      );

      expect(result).toBe(true);
      expect(spy).toHaveBeenCalledWith({
        orderId: 'order-1',
        newStatus: OrderStatus.REJECTED,
        source: 'MANUAL_OVERRIDE',
        reason: 'Fraude detectado',
        changedByEmail: 'admin@yerba.com',
        notes: 'Manual override desde backoffice por admin@yerba.com',
      });
    });
  });

  // ─────────────────────────────────────────────────────────────
  // reconcileOrdersWithMercadoPago()
  // ─────────────────────────────────────────────────────────────
  describe('reconcileOrdersWithMercadoPago()', () => {
    beforeEach(() => {
      global.fetch = jest.fn();
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('aborta y retorna 0s si MP_ACCESS_TOKEN no está configurado', async () => {
      // Reemplazar el ConfigService para este test
      const configGet = jest
        .spyOn((service as any).config, 'get')
        .mockReturnValue(undefined);

      const result = await service.reconcileOrdersWithMercadoPago();

      expect(result).toEqual({ reconciled: 0, updated: 0, errors: 0 });
      expect(global.fetch).not.toHaveBeenCalled();

      configGet.mockRestore();
    });

    it('omite órdenes con manualOverrideAt (respeta backoffice)', async () => {
      const manualOverrideOrder = {
        id: 'order-manual',
        status: OrderStatus.PENDING,
        mpPaymentId: 'mp-1',
        manualOverrideAt: new Date(), // ← tiene override
      };

      jest
        .spyOn(prismaService.order, 'findMany')
        .mockResolvedValue([manualOverrideOrder] as any);

      const result = await service.reconcileOrdersWithMercadoPago();

      expect(global.fetch).not.toHaveBeenCalled(); // Nunca consulta MP para esa orden
      expect(result).toEqual({ reconciled: 0, updated: 0, errors: 0 });
    });

    it('incluye las órdenes pagadas recientes para recuperar un reembolso perdido', async () => {
      jest.spyOn(prismaService.order, 'findMany').mockResolvedValue([]);

      await service.reconcileOrdersWithMercadoPago();

      const where = (prismaService.order.findMany as jest.Mock).mock.calls[0][0]
        .where;
      const paidBranch = where.OR.find(
        (branch: any) => branch.status === OrderStatus.PAID,
      );

      expect(paidBranch).toBeDefined();
      // Acotadas por fecha: las pagadas se acumulan para siempre y sin ventana
      // llenarían el batch, dejando sin reconciliar las PENDING.
      expect(paidBranch.createdAt.gte).toBeInstanceOf(Date);
      expect(where.OR).toEqual(
        expect.arrayContaining([
          {
            status: {
              in: [OrderStatus.PENDING, OrderStatus.PROCESSING],
            },
          },
        ]),
      );
    });

    it('actualiza órdenes donde el estado de MP difiere del local', async () => {
      const pendingOrder = {
        id: 'order-pending',
        status: OrderStatus.PENDING,
        mpPaymentId: 'mp-456',
        manualOverrideAt: null,
      };

      jest
        .spyOn(prismaService.order, 'findMany')
        .mockResolvedValue([pendingOrder] as any);

      // MP dice que el pago está PAID (processed)
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({
          status: 'processed',
          status_detail: 'accredited',
        }),
      });

      const updateSpy = jest
        .spyOn(service, 'updateOrderStatusWithAudit')
        .mockResolvedValue(true);

      const result = await service.reconcileOrdersWithMercadoPago();

      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          orderId: 'order-pending',
          newStatus: OrderStatus.PAID,
          source: 'RECONCILIATION',
          mpPaymentId: 'mp-456',
        }),
      );
      expect(result).toEqual({ reconciled: 1, updated: 1, errors: 0 });
    });

    it('registra un contracargo sobre un pedido enviado aunque la dueña lo haya tocado', async () => {
      const shippedOrder = {
        id: 'order-shipped',
        status: OrderStatus.SHIPPED,
        paymentStatus: PaymentStatus.PAID,
        mpPaymentId: 'mp-789',
        manualOverrideAt: new Date(),
      };
      jest
        .spyOn(prismaService.order, 'findMany')
        .mockResolvedValue([shippedOrder] as any);
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({
          status: 'charged_back',
          status_detail: 'settled',
        }),
      });
      const updateSpy = jest.spyOn(service, 'updateOrderStatusWithAudit');
      const recordSpy = jest
        .spyOn(service, 'recordPaymentStatus')
        .mockResolvedValue(true);

      const result = await service.reconcileOrdersWithMercadoPago();

      expect(recordSpy).toHaveBeenCalledWith(
        'order-shipped',
        PaymentStatus.CHARGED_BACK,
      );
      // El pedido no se mueve: ya salió, decide la dueña.
      expect(updateSpy).not.toHaveBeenCalled();
      expect(result).toEqual({ reconciled: 1, updated: 1, errors: 0 });
    });

    it('vigila un pedido en preparación que quedó sin cobro registrado', async () => {
      const processingOrder = {
        id: 'order-proc',
        status: OrderStatus.PROCESSING,
        paymentStatus: PaymentStatus.UNPAID,
        mpPaymentId: 'mp-321',
        manualOverrideAt: new Date(),
      };
      jest
        .spyOn(prismaService.order, 'findMany')
        .mockResolvedValue([processingOrder] as any);
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({
          status: 'approved',
          status_detail: 'accredited',
        }),
      });
      const recordSpy = jest
        .spyOn(service, 'recordPaymentStatus')
        .mockResolvedValue(true);

      await service.reconcileOrdersWithMercadoPago();

      expect(recordSpy).toHaveBeenCalledWith('order-proc', PaymentStatus.PAID);
    });

    it('no arranca una pasada mientras la anterior sigue corriendo', async () => {
      let releaseFirst!: (value: unknown[]) => void;
      jest.spyOn(prismaService.order, 'findMany').mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            releaseFirst = resolve;
          }) as any,
      );

      const first = service.reconcileOrdersWithMercadoPago();
      const second = await service.reconcileOrdersWithMercadoPago();
      releaseFirst([]);
      await first;

      expect(second).toEqual({ reconciled: 0, updated: 0, errors: 0 });
      expect(prismaService.order.findMany).toHaveBeenCalledTimes(1);
    });

    it('vigila el cobro de los pedidos recientes en preparación o enviados', async () => {
      jest.spyOn(prismaService.order, 'findMany').mockResolvedValue([]);

      await service.reconcileOrdersWithMercadoPago();

      const where = (prismaService.order.findMany as jest.Mock).mock.calls[0][0]
        .where;
      expect(where.OR).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            paymentStatus: {
              in: [PaymentStatus.PAID, PaymentStatus.IN_DISPUTE],
            },
            createdAt: { gte: expect.any(Date) },
          }),
        ]),
      );
    });

    it('no actualiza si el estado de MP coincide con el local', async () => {
      const paidOrder = {
        id: 'order-already-paid',
        status: OrderStatus.PENDING,
        mpPaymentId: 'mp-789',
        manualOverrideAt: null,
      };

      jest
        .spyOn(prismaService.order, 'findMany')
        .mockResolvedValue([paidOrder] as any);

      // MP también dice pending
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({
          status: 'pending',
          status_detail: 'waiting_transfer',
        }),
      });

      const updateSpy = jest
        .spyOn(service, 'updateOrderStatusWithAudit')
        .mockResolvedValue(true);

      const result = await service.reconcileOrdersWithMercadoPago();

      expect(updateSpy).not.toHaveBeenCalled(); // Mismo estado, no actualiza
      expect(result).toEqual({ reconciled: 1, updated: 0, errors: 0 });
    });

    it('cuenta errors si fetch de MP falla', async () => {
      const pendingOrder = {
        id: 'order-error',
        status: OrderStatus.PENDING,
        mpPaymentId: 'mp-err',
        manualOverrideAt: null,
      };

      jest
        .spyOn(prismaService.order, 'findMany')
        .mockResolvedValue([pendingOrder] as any);

      (global.fetch as jest.Mock).mockRejectedValue(
        new Error('Connection refused'),
      );

      const result = await service.reconcileOrdersWithMercadoPago();

      expect(result).toEqual({ reconciled: 0, updated: 0, errors: 1 });
    });

    it('cuenta errors si MP responde con status no-ok', async () => {
      const pendingOrder = {
        id: 'order-404',
        status: OrderStatus.PENDING,
        mpPaymentId: 'mp-notfound',
        manualOverrideAt: null,
      };

      jest
        .spyOn(prismaService.order, 'findMany')
        .mockResolvedValue([pendingOrder] as any);

      (global.fetch as jest.Mock).mockResolvedValue({
        ok: false, // 404 o 500 de MP
      });

      const result = await service.reconcileOrdersWithMercadoPago();

      expect(result).toEqual({ reconciled: 0, updated: 0, errors: 1 });
    });

    it('mezcla correctamente reconciled/updated/errors con múltiples órdenes', async () => {
      const orders = [
        {
          id: 'order-a',
          status: OrderStatus.PENDING,
          mpPaymentId: 'mp-a',
          manualOverrideAt: null,
        },
        {
          id: 'order-b',
          status: OrderStatus.PENDING,
          mpPaymentId: 'mp-b',
          manualOverrideAt: null,
        },
        {
          id: 'order-c',
          status: OrderStatus.PENDING,
          mpPaymentId: 'mp-c',
          manualOverrideAt: new Date(), // Skip por override
        },
      ];

      jest
        .spyOn(prismaService.order, 'findMany')
        .mockResolvedValue(orders as any);

      let fetchCount = 0;
      (global.fetch as jest.Mock).mockImplementation(() => {
        fetchCount++;
        if (fetchCount === 1) {
          // order-a: MP dice PAID → actualiza
          return Promise.resolve({
            ok: true,
            json: jest.fn().mockResolvedValue({ status: 'processed' }),
          });
        }
        // order-b: fetch error
        return Promise.reject(new Error('Timeout'));
      });

      jest.spyOn(service, 'updateOrderStatusWithAudit').mockResolvedValue(true);

      const result = await service.reconcileOrdersWithMercadoPago();

      // order-c skipped (manualOverride), order-a reconciled+updated, order-b error
      expect(result).toEqual({ reconciled: 1, updated: 1, errors: 1 });
    });
  });

  // ─────────────────────────────────────────────────────────────
  // getOrderStateHistory()
  // ─────────────────────────────────────────────────────────────
  describe('getOrderStateHistory()', () => {
    it('retorna historial ordenado por createdAt asc', async () => {
      const mockHistory = [
        {
          id: 'change-1',
          fromStatus: OrderStatus.PENDING,
          toStatus: OrderStatus.PAID,
          source: 'WEBHOOK_MERCADOPAGO',
          reason: null,
          changedByEmail: null,
          createdAt: new Date('2026-04-10T10:00:00Z'),
        },
        {
          id: 'change-2',
          fromStatus: OrderStatus.PAID,
          toStatus: OrderStatus.REJECTED,
          source: 'MANUAL_OVERRIDE',
          reason: 'Fraude',
          changedByEmail: 'admin@yerba.com',
          createdAt: new Date('2026-04-10T11:00:00Z'),
        },
      ];

      const findManySpy = jest
        .spyOn(prismaService.orderStateChange, 'findMany')
        .mockResolvedValue(mockHistory as any);

      const result = await service.getOrderStateHistory('order-1');

      expect(result).toHaveLength(2);
      expect(result[0].source).toBe('WEBHOOK_MERCADOPAGO');
      expect(result[1].source).toBe('MANUAL_OVERRIDE');
      expect(result[1].changedByEmail).toBe('admin@yerba.com');
      expect(findManySpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { orderId: 'order-1' },
          orderBy: { createdAt: 'asc' },
        }),
      );
    });

    it('retorna array vacío si no hay historial', async () => {
      jest
        .spyOn(prismaService.orderStateChange, 'findMany')
        .mockResolvedValue([]);

      const result = await service.getOrderStateHistory('order-sin-historial');

      expect(result).toEqual([]);
    });
  });
});
