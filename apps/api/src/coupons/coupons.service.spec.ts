import { Test } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { CouponsService } from './coupons.service';
import { PrismaService } from '../prisma/prisma.service';

describe('CouponsService - usos del cupón', () => {
  let service: CouponsService;

  const buildTx = (countedRows: number) => ({
    $executeRaw: jest.fn().mockResolvedValue(countedRows),
    orderDiscount: {
      create: jest.fn().mockResolvedValue({}),
      findUnique: jest.fn().mockResolvedValue({ couponId: 'cup-1' }),
    },
    coupon: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
  });

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [CouponsService, { provide: PrismaService, useValue: {} }],
    }).compile();
    service = moduleRef.get(CouponsService);
  });

  it('cuenta el uso y registra el descuento cuando quedan usos', async () => {
    const tx = buildTx(1);

    await service.applyToOrder(tx as never, 'order-1', 'cup-1', 1500);

    expect(tx.$executeRaw).toHaveBeenCalled();
    expect(tx.orderDiscount.create).toHaveBeenCalledWith({
      data: { orderId: 'order-1', couponId: 'cup-1', discountAmount: 1500 },
    });
  });

  it('rechaza el último uso si otro comprador ya lo tomó', async () => {
    // El UPDATE condicionado no tocó filas: currentUses ya llegó a maxUses.
    const tx = buildTx(0);

    await expect(
      service.applyToOrder(tx as never, 'order-1', 'cup-1', 1500),
    ).rejects.toThrow(BadRequestException);
    expect(tx.orderDiscount.create).not.toHaveBeenCalled();
  });

  it('no vuelve a contar el cupón de una orden que ya lo tiene aplicado', async () => {
    // brick-init ya contó el uso: reaplicarlo en el pago chocaba con su propio
    // conteo cuando era el último uso disponible.
    const tx = buildTx(1);

    await service.applyToOrderOnce(tx as never, 'order-1', 'cup-1', 1500);

    expect(tx.$executeRaw).not.toHaveBeenCalled();
    expect(tx.orderDiscount.create).not.toHaveBeenCalled();
  });

  it('devuelve el uso del cupón de una orden cancelada sin cobrarse', async () => {
    const tx = buildTx(1);

    await service.releaseForOrder(tx as never, 'order-1');

    expect(tx.coupon.updateMany).toHaveBeenCalledWith({
      where: { id: 'cup-1', currentUses: { gt: 0 } },
      data: { currentUses: { decrement: 1 } },
    });
  });

  it('no hace nada si la orden no usó cupón', async () => {
    const tx = buildTx(1);
    tx.orderDiscount.findUnique.mockResolvedValue(null);

    await service.releaseForOrder(tx as never, 'order-1');

    expect(tx.coupon.updateMany).not.toHaveBeenCalled();
  });
});
