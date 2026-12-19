import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { OrderStatus, PaymentStatus } from '@prisma/client';
import { OrdersService } from './orders.service';
import { PrismaService } from '../prisma/prisma.service';
import { CouponsService } from '../coupons/coupons.service';
import { PaymentsService } from '../payments/payments.service';
import { NotificationsService } from '../notifications/notifications.service';
import { InventoryReservationService } from '../inventory/inventory-reservation.service';

/**
 * TESTS UNITARIOS: OrdersService - liberacion de stock en transiciones manuales
 *
 * El backoffice puede llevar una orden ya pagada a CANCELLED, REFUNDED o
 * REJECTED, y puede borrarla. Todos esos caminos tienen que devolver la
 * mercaderia al inventario; el resto de las transiciones no.
 */
describe('OrdersService - liberacion de stock', () => {
  let service: OrdersService;
  let prismaService: any;
  let reservation: { reserve: jest.Mock; release: jest.Mock };

  /** El cliente de transaccion que ve el callback de `$transaction`. */
  const buildMockTx = (order: Record<string, any> | null) => ({
    $queryRaw: jest.fn().mockResolvedValue(null),
    order: {
      findUnique: jest.fn().mockResolvedValue(order),
      update: jest.fn().mockResolvedValue({ id: order?.id }),
    },
    orderStateChange: {
      create: jest.fn().mockResolvedValue({}),
    },
  });

  /** Deja lista la orden que el service va a encontrar dentro y fuera de la tx. */
  const givenOrder = (order: Record<string, any>) => {
    const tx = buildMockTx(order);
    prismaService.order.findUnique.mockResolvedValue(order);
    prismaService.$transaction.mockImplementation(async (fn: any) => fn(tx));
    return tx;
  };

  const paidOrder = (id: string) => ({
    id,
    status: OrderStatus.PAID,
    deletedAt: null,
    manualOverrideAt: null,
    stockReleasedAt: null,
  });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrdersService,
        {
          provide: PrismaService,
          useValue: {
            $transaction: jest.fn(),
            order: {
              findUnique: jest.fn(),
              update: jest.fn(),
            },
          },
        },
        {
          provide: CouponsService,
          useValue: { validate: jest.fn(), applyToOrder: jest.fn() },
        },
        {
          provide: PaymentsService,
          useValue: {
            cancelPendingOrderWithStockRestore: jest
              .fn()
              .mockResolvedValue(true),
          },
        },
        {
          provide: NotificationsService,
          useValue: { notifyOrderPaidIfNeeded: jest.fn() },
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

    service = module.get<OrdersService>(OrdersService);
    prismaService = module.get(PrismaService);
    reservation = module.get(InventoryReservationService);
  });

  describe('create (venta manual)', () => {
    it('reserva el stock con el servicio compartido y congela sus precios', async () => {
      const tx = {
        order: {
          create: jest.fn().mockResolvedValue({
            id: 'order-1',
            status: OrderStatus.PAID,
            items: [],
          }),
        },
      };
      prismaService.$transaction.mockImplementation(async (fn: any) => fn(tx));
      reservation.reserve.mockResolvedValue([
        { variantId: 'var-a', quantity: 2, price: 4200 },
        { variantId: 'var-b', quantity: 1, price: 6500 },
      ]);

      await service.create({
        paymentMethod: 'CASH',
        items: [
          { variantId: 'var-a', quantity: 2 },
          { variantId: 'var-b', quantity: 1 },
        ],
      } as never);

      // Un solo camino de reserva: el mismo orden de locks que el checkout
      // online, así una venta manual y una compra web no se traban.
      expect(reservation.reserve).toHaveBeenCalledWith(tx, [
        { variantId: 'var-a', quantity: 2 },
        { variantId: 'var-b', quantity: 1 },
      ]);
      const data = tx.order.create.mock.calls[0][0].data;
      expect(Number(data.total)).toBe(14900);
      expect(
        data.items.create.map((i: { price: unknown }) => Number(i.price)),
      ).toEqual([4200, 6500]);
      // Efectivo: se cobra al registrar la venta.
      expect(data.paymentStatus).toBe(PaymentStatus.PAID);
    });

    it('una venta por transferencia queda sin cobrar hasta que la dueña la confirme', async () => {
      const tx = {
        order: {
          create: jest.fn().mockResolvedValue({
            id: 'order-2',
            status: OrderStatus.PENDING,
            items: [],
          }),
        },
      };
      prismaService.$transaction.mockImplementation(async (fn: any) => fn(tx));
      reservation.reserve.mockResolvedValue([
        { variantId: 'var-a', quantity: 1, price: 4200 },
      ]);

      await service.create({
        paymentMethod: 'TRANSFER',
        items: [{ variantId: 'var-a', quantity: 1 }],
      } as never);

      const data = tx.order.create.mock.calls[0][0].data;
      expect(data.paymentStatus).toBe(PaymentStatus.UNPAID);
    });
  });

  describe('update', () => {
    it('confirmar a mano una transferencia deja el cobro en PAID', async () => {
      const tx = givenOrder({
        ...paidOrder('order-t'),
        status: OrderStatus.PENDING,
        paymentStatus: PaymentStatus.UNPAID,
      });

      await service.update('order-t', { status: 'PAID' });

      expect(tx.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'PAID',
            paymentStatus: PaymentStatus.PAID,
          }),
        }),
      );
    });

    it('avanzar a mano una transferencia sin "Marcar pagado" también la cuenta como cobrada', async () => {
      const tx = givenOrder({
        ...paidOrder('order-t2'),
        status: OrderStatus.PENDING,
        paymentProvider: 'TRANSFER',
        paymentStatus: PaymentStatus.UNPAID,
      });

      await service.update('order-t2', { status: 'PROCESSING' });

      expect(tx.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ paymentStatus: PaymentStatus.PAID }),
        }),
      );
    });

    it('avanzar a mano un pedido de Mercado Pago no inventa el cobro', async () => {
      // El cobro de MP lo confirma MP (webhook o reconciliación).
      const tx = givenOrder({
        ...paidOrder('order-mp'),
        status: OrderStatus.PENDING,
        paymentProvider: 'MERCADOPAGO',
        paymentStatus: PaymentStatus.UNPAID,
      });

      await service.update('order-mp', { status: 'PROCESSING' });

      const data = tx.order.update.mock.calls[0][0].data;
      expect(data).not.toHaveProperty('paymentStatus');
    });

    it('devuelve el stock al cancelar una orden ya pagada', async () => {
      givenOrder(paidOrder('order-1'));

      await service.update('order-1', { status: 'CANCELLED' });

      expect(reservation.release).toHaveBeenCalledWith(
        expect.anything(),
        'order-1',
        'CANCELLED',
      );
    });

    it('vuelve a reservar el stock al reactivar una orden cancelada', async () => {
      const items = [{ variantId: 'var-1', quantity: 2 }];
      const tx = givenOrder({
        ...paidOrder('order-9'),
        status: OrderStatus.CANCELLED,
        stockReleasedAt: new Date(),
        items,
      });

      await service.update('order-9', { status: 'PAID' });

      expect(reservation.reserve).toHaveBeenCalledWith(tx, items);
      expect(tx.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ stockReleasedAt: null }),
        }),
      );
    });

    it('devuelve el stock al reembolsar', async () => {
      givenOrder(paidOrder('order-2'));

      await service.update('order-2', { status: 'REFUNDED' });

      expect(reservation.release).toHaveBeenCalledWith(
        expect.anything(),
        'order-2',
        'REFUNDED',
      );
    });

    it('devuelve el stock al marcar la orden como rechazada', async () => {
      givenOrder(paidOrder('order-3'));

      await service.update('order-3', { status: 'REJECTED' });

      expect(reservation.release).toHaveBeenCalled();
    });

    it('no devuelve stock al pasar de pagada a enviada', async () => {
      givenOrder(paidOrder('order-4'));

      await service.update('order-4', { status: 'SHIPPED' });

      expect(reservation.release).not.toHaveBeenCalled();
    });

    it('no devuelve stock cuando solo se edita la nota', async () => {
      givenOrder(paidOrder('order-5'));

      await service.update('order-5', { note: 'Llamar antes de entregar' });

      expect(reservation.release).not.toHaveBeenCalled();
    });

    it('audita el cambio de estado en OrderStateChange', async () => {
      const tx = givenOrder(paidOrder('order-6'));

      await service.update('order-6', { status: 'REFUNDED' });

      expect(tx.orderStateChange.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          orderId: 'order-6',
          fromStatus: OrderStatus.PAID,
          toStatus: OrderStatus.REFUNDED,
          source: 'MANUAL_OVERRIDE',
        }),
      });
    });

    it('sigue delegando en payments la cancelacion de una orden pendiente', async () => {
      givenOrder({
        id: 'order-7',
        status: OrderStatus.PENDING,
        deletedAt: null,
        manualOverrideAt: null,
        stockReleasedAt: null,
      });
      jest.spyOn(service, 'findOne').mockResolvedValue({} as any);

      await service.update('order-7', { status: 'CANCELLED' });

      // Ese camino ya libera stock adentro de payments; no debe hacerlo dos veces.
      expect(reservation.release).not.toHaveBeenCalled();
    });

    it('falla si la orden desaparece entre la lectura y la transaccion', async () => {
      prismaService.order.findUnique.mockResolvedValue(paidOrder('order-8'));
      const tx = buildMockTx(null);
      prismaService.$transaction.mockImplementation(async (fn: any) => fn(tx));

      await expect(
        service.update('order-8', { status: 'REFUNDED' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('remove', () => {
    it('devuelve el stock antes de marcar la orden como eliminada', async () => {
      const tx = givenOrder(paidOrder('order-9'));

      await service.remove('order-9');

      expect(reservation.release).toHaveBeenCalledWith(
        expect.anything(),
        'order-9',
        'ORDER_DELETED',
      );
      expect(tx.order.update).toHaveBeenCalledWith({
        where: { id: 'order-9' },
        data: { deletedAt: expect.any(Date) },
      });
    });

    it('no vuelve a devolver stock si la orden ya estaba eliminada', async () => {
      givenOrder({
        id: 'order-10',
        status: OrderStatus.CANCELLED,
        deletedAt: new Date(),
        stockReleasedAt: new Date(),
      });

      await service.remove('order-10');

      expect(reservation.release).not.toHaveBeenCalled();
    });
  });
});
