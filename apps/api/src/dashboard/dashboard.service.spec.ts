import { Test, TestingModule } from '@nestjs/testing';
import { OrderStatus, PaymentStatus } from '@prisma/client';
import { DashboardService } from './dashboard.service';
import { PrismaService } from '../prisma/prisma.service';

describe('DashboardService.getAlerts', () => {
  let service: DashboardService;
  let prisma: {
    inventoryItem: { findMany: jest.Mock };
    order: { count: jest.Mock };
  };

  beforeEach(async () => {
    prisma = {
      inventoryItem: { findMany: jest.fn() },
      order: { count: jest.fn() },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DashboardService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get(DashboardService);
  });

  it('alerta stock con link a /inventario', async () => {
    prisma.inventoryItem.findMany.mockResolvedValue([
      { currentStock: 1, minStockAlert: 5 },
    ]);
    prisma.order.count
      .mockResolvedValueOnce(0) // pending
      .mockResolvedValueOnce(0); // paid today

    const alerts = await service.getAlerts();
    const stock = alerts.find((a) => a.title === 'Stock bajo');
    expect(stock).toBeDefined();
    expect(stock?.link).toBe('/inventario');
  });

  it('alerta pedidos pagados sin tracking', async () => {
    prisma.inventoryItem.findMany.mockResolvedValue([]);
    prisma.order.count.mockResolvedValueOnce(0).mockResolvedValueOnce(3);

    const alerts = await service.getAlerts();
    const ship = alerts.find((a) => a.title.includes('pagados para despachar'));
    expect(ship?.message).toContain('3');
    expect(ship?.link).toBe('/ordenes');
  });

  it('alerta pendientes de pago', async () => {
    prisma.inventoryItem.findMany.mockResolvedValue([]);
    prisma.order.count.mockImplementation(
      (args: { where?: { status?: OrderStatus } }) =>
        Promise.resolve(args?.where?.status === OrderStatus.PENDING ? 2 : 0),
    );

    const alerts = await service.getAlerts();
    expect(alerts.some((a) => a.title.includes('pendientes de pago'))).toBe(
      true,
    );
  });

  it('el aviso de pagados para despachar no cuenta cobros en riesgo', async () => {
    prisma.inventoryItem.findMany.mockResolvedValue([]);
    prisma.order.count.mockResolvedValue(0);

    await service.getAlerts();

    const toShip = prisma.order.count.mock.calls
      .map((c) => c[0].where)
      .find((w) => w.trackingNumber === null);
    expect(toShip.paymentStatus).toBe(PaymentStatus.PAID);
  });

  it('alerta los pedidos con el cobro en reclamo o revertido', async () => {
    prisma.inventoryItem.findMany.mockResolvedValue([]);
    prisma.order.count.mockImplementation(
      (args: { where?: { paymentStatus?: { in?: PaymentStatus[] } } }) =>
        Promise.resolve(args?.where?.paymentStatus?.in ? 2 : 0),
    );

    const alerts = await service.getAlerts();

    const risk = alerts.find((a) => a.type === 'error');
    expect(risk?.message).toContain('2');
    expect(risk?.link).toBe('/ordenes');
  });
});

describe('DashboardService.getMetrics', () => {
  // Una venta es un pedido vivo con el cobro en mano. Antes se sumaban todas
  // las órdenes: carritos abandonados, canceladas y reembolsadas.
  const SOLD = {
    status: {
      in: [
        OrderStatus.PAID,
        OrderStatus.PROCESSING,
        OrderStatus.SHIPPED,
        OrderStatus.DELIVERED,
      ],
    },
    paymentStatus: PaymentStatus.PAID,
  };

  it('solo cuenta como ventas los pedidos vivos con el cobro en mano', async () => {
    const prisma = {
      order: {
        aggregate: jest
          .fn()
          .mockResolvedValue({ _sum: { total: 0 }, _count: 0 }),
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      orderItem: { findMany: jest.fn().mockResolvedValue([]) },
      user: { count: jest.fn().mockResolvedValue(0) },
      inventoryItem: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DashboardService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    await module.get(DashboardService).getMetrics();

    // Ingresos de hoy, ayer, semana y mes.
    expect(prisma.order.aggregate).toHaveBeenCalledTimes(4);
    for (const [args] of prisma.order.aggregate.mock.calls) {
      expect(args.where).toMatchObject(SOLD);
    }
    // Gráficos semanal y por hora.
    for (const [args] of prisma.order.findMany.mock.calls) {
      expect(args.where).toMatchObject(SOLD);
    }
    // Ventas por categoría y productos más vendidos.
    expect(prisma.orderItem.findMany).toHaveBeenCalledTimes(2);
    for (const [args] of prisma.orderItem.findMany.mock.calls) {
      expect(args.where.order).toMatchObject(SOLD);
    }
    // Total de órdenes: vendidas, no carritos.
    const totals = prisma.order.count.mock.calls
      .map((c) => c[0]?.where)
      .filter((w) => w?.status !== OrderStatus.PENDING);
    expect(totals).toEqual([expect.objectContaining(SOLD)]);
  });
});
