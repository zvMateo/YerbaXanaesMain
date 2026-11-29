import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { DiscountType, Prisma } from '@prisma/client';
import { CreateCouponDto } from './dto/create-coupon.dto';

export interface ValidateCouponResult {
  valid: true;
  couponId: string;
  discountType: DiscountType;
  discountValue: number;
  discountAmount: number;
}

@Injectable()
export class CouponsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateCouponDto) {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.coupon.findUnique({ where: { code } });
    if (existing) throw new BadRequestException('El código ya existe');

    return this.prisma.coupon.create({
      data: {
        code,
        discountType: dto.discountType,
        discountValue: dto.discountValue,
        minOrderAmount: dto.minOrderAmount,
        maxUses: dto.maxUses,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : undefined,
      },
    });
  }

  async findAll() {
    return this.prisma.coupon.findMany({
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { discounts: true } } },
    });
  }

  async toggleActive(id: string) {
    const coupon = await this.prisma.coupon.findUnique({ where: { id } });
    if (!coupon) throw new NotFoundException('Cupón no encontrado');
    return this.prisma.coupon.update({
      where: { id },
      data: { isActive: !coupon.isActive },
    });
  }

  async remove(id: string) {
    const coupon = await this.prisma.coupon.findUnique({ where: { id } });
    if (!coupon) throw new NotFoundException('Cupón no encontrado');
    return this.prisma.coupon.delete({ where: { id } });
  }

  /**
   * Validates a coupon code against an order amount.
   * Returns the discount to apply or throws BadRequestException.
   */
  async validate(
    code: string,
    orderAmount: number,
  ): Promise<ValidateCouponResult> {
    const coupon = await this.prisma.coupon.findUnique({
      where: { code: code.trim().toUpperCase() },
    });

    if (!coupon) throw new BadRequestException('Código de cupón inválido');
    if (!coupon.isActive)
      throw new BadRequestException('El cupón no está activo');
    if (coupon.expiresAt && coupon.expiresAt < new Date()) {
      throw new BadRequestException('El cupón ha expirado');
    }
    if (coupon.maxUses !== null && coupon.currentUses >= coupon.maxUses) {
      throw new BadRequestException('El cupón ha alcanzado su límite de usos');
    }
    if (
      coupon.minOrderAmount !== null &&
      orderAmount < Number(coupon.minOrderAmount)
    ) {
      throw new BadRequestException(
        `Monto mínimo para este cupón: $${Number(coupon.minOrderAmount)}`,
      );
    }

    const discountAmount =
      coupon.discountType === DiscountType.PERCENTAGE
        ? (orderAmount * Number(coupon.discountValue)) / 100
        : Math.min(Number(coupon.discountValue), orderAmount);

    return {
      valid: true,
      couponId: coupon.id,
      discountType: coupon.discountType,
      discountValue: Number(coupon.discountValue),
      discountAmount: Math.round(discountAmount * 100) / 100,
    };
  }

  /**
   * Called inside a transaction after the order is created.
   * Counts the use and records the discount. The count and the maxUses check
   * are one conditional UPDATE: validate() reads outside any lock, so two
   * buyers could otherwise both take the last use.
   */
  async applyToOrder(
    tx: Prisma.TransactionClient,
    orderId: string,
    couponId: string,
    discountAmount: number,
  ) {
    const counted = await tx.$executeRaw`
      UPDATE "Coupon"
      SET "currentUses" = "currentUses" + 1
      WHERE id = ${couponId}
        AND ("maxUses" IS NULL OR "currentUses" < "maxUses")
    `;
    if (counted === 0) {
      throw new BadRequestException('El cupón ha alcanzado su límite de usos');
    }
    await tx.orderDiscount.create({
      data: { orderId, couponId, discountAmount },
    });
  }

  /**
   * applyToOrder for an order that may already carry the coupon (brick-init
   * applied it before the payment step). Counting it again would collide
   * with its own use when it was the last one available.
   */
  async applyToOrderOnce(
    tx: Prisma.TransactionClient,
    orderId: string,
    couponId: string,
    discountAmount: number,
  ) {
    const existing = await tx.orderDiscount.findUnique({
      where: { orderId },
      select: { couponId: true },
    });
    if (existing) return;
    await this.applyToOrder(tx, orderId, couponId, discountAmount);
  }

  /**
   * Counts the use again when an order cancelled unpaid is reinstated because
   * Mercado Pago charged it after all (late approval). No maxUses check: the
   * discount was already charged.
   */
  async recountForOrder(tx: Prisma.TransactionClient, orderId: string) {
    const discount = await tx.orderDiscount.findUnique({
      where: { orderId },
      select: { couponId: true },
    });
    if (!discount) return;
    await tx.coupon.update({
      where: { id: discount.couponId },
      data: { currentUses: { increment: 1 } },
    });
  }

  /**
   * Gives back the coupon use of an order cancelled before being paid
   * (abandoned cart, rejected card), so the buyer can use it again.
   */
  async releaseForOrder(tx: Prisma.TransactionClient, orderId: string) {
    const discount = await tx.orderDiscount.findUnique({
      where: { orderId },
      select: { couponId: true },
    });
    if (!discount) return;
    await tx.coupon.updateMany({
      where: { id: discount.couponId, currentUses: { gt: 0 } },
      data: { currentUses: { decrement: 1 } },
    });
  }
}
