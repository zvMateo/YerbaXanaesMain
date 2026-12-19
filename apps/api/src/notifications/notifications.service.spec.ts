import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { OrderStatus, PaymentStatus } from '@prisma/client';
import { NotificationsService } from './notifications.service';
import { PrismaService } from '../prisma/prisma.service';

describe('NotificationsService', () => {
  let service: NotificationsService;
  let prisma: {
    order: {
      updateMany: jest.Mock;
      findUnique: jest.Mock;
    };
    storeSettings: { findUnique: jest.Mock };
  };
  let configGet: jest.Mock;

  beforeEach(async () => {
    configGet = jest.fn();
    prisma = {
      order: {
        updateMany: jest.fn(),
        findUnique: jest.fn(),
      },
      storeSettings: { findUnique: jest.fn() },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: { get: configGet } },
      ],
    }).compile();

    service = module.get(NotificationsService);
    global.fetch = jest.fn();
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('no envía si no puede claim (ya notificado o no PAID)', async () => {
    prisma.order.updateMany.mockResolvedValue({ count: 0 });
    await service.notifyOrderPaidIfNeeded('order-1');
    expect(prisma.order.findUnique).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  const paidOrder = {
    id: 'order-1',
    status: OrderStatus.PAID,
    total: 1000,
    customerName: 'Ana',
    customerEmail: 'ana@test.com',
    customerPhone: '111',
    deliveryType: 'shipping',
    shippingCity: 'Córdoba',
    shippingZip: '5000',
    items: [
      {
        quantity: 1,
        price: 1000,
        variant: { name: '1kg', product: { name: 'Yerba' } },
      },
    ],
  };

  it('envía a dueña y comprador cuando hay RESEND_API_KEY', async () => {
    prisma.order.updateMany.mockResolvedValue({ count: 1 });
    prisma.order.findUnique.mockResolvedValue(paidOrder);
    configGet.mockImplementation((key: string) => {
      const map: Record<string, string> = {
        ORDER_NOTIFY_EMAIL: 'duena@test.com',
        RESEND_API_KEY: 're_test',
        EMAIL_FROM: 'YerbaXanaes <hola@test.com>',
      };
      return map[key];
    });
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      text: () => Promise.resolve(''),
    });

    await service.notifyOrderPaidIfNeeded('order-1');

    expect(global.fetch).toHaveBeenCalledTimes(2);
    const bodies = (global.fetch as jest.Mock).mock.calls.map((c) =>
      JSON.parse(c[1].body as string),
    );
    const tos = bodies.map((b: { to: string[] }) => b.to[0]).sort();
    expect(tos).toEqual(['ana@test.com', 'duena@test.com']);
  });

  it('avisa solo a la dueña cuando el cobro de un pedido enviado se revierte', async () => {
    prisma.order.findUnique.mockResolvedValue({
      ...paidOrder,
      status: OrderStatus.SHIPPED,
    });
    configGet.mockImplementation((key: string) => {
      const map: Record<string, string> = {
        ORDER_NOTIFY_EMAIL: 'duena@test.com',
        RESEND_API_KEY: 're_test',
        EMAIL_FROM: 'YerbaXanaes <hola@test.com>',
      };
      return map[key];
    });
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      text: () => Promise.resolve(''),
    });

    await service.notifyPaymentAtRisk('order-1', PaymentStatus.CHARGED_BACK);

    // Al comprador no se le escribe por esto.
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse(
      (global.fetch as jest.Mock).mock.calls[0][1].body as string,
    );
    expect(body.to).toEqual(['duena@test.com']);
    expect(body.subject).toContain('Contracargo');
    // Ya salió: la indicación es sumar la devolución, no frenar el envío.
    expect(body.text).toContain('Devolución recibida');
  });

  it('usa SMTP cuando no hay Resend pero hay SMTP_*', async () => {
    prisma.order.updateMany.mockResolvedValue({ count: 1 });
    prisma.order.findUnique.mockResolvedValue(paidOrder);
    configGet.mockImplementation((key: string) => {
      const map: Record<string, string> = {
        ORDER_NOTIFY_EMAIL: 'duena@test.com',
        SMTP_HOST: 'smtp.gmail.com',
        SMTP_PORT: '465',
        SMTP_USER: 'tienda@gmail.com',
        SMTP_PASS: 'app-password-16',
        EMAIL_FROM: 'YerbaXanaes <tienda@gmail.com>',
      };
      return map[key];
    });

    const sendMail = jest.fn().mockResolvedValue({ messageId: '1' });
    // Inyectar transport mock
    (service as any).smtpTransport = { sendMail };

    await service.notifyOrderPaidIfNeeded('order-1');

    expect(sendMail).toHaveBeenCalledTimes(2);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('corta un SMTP colgado antes de que la tienda deje de esperar (30 s)', () => {
    configGet.mockImplementation((key: string) => {
      const map: Record<string, string> = {
        SMTP_HOST: 'smtp.gmail.com',
        SMTP_PORT: '465',
        SMTP_USER: 'tienda@gmail.com',
        SMTP_PASS: 'app-password-16',
      };
      return map[key];
    });

    const { options } = (service as any).getSmtpTransport().transporter;

    // Dos mails seguidos (dueña y comprador) tienen que entrar en 30 s.
    expect(options.connectionTimeout).toBeLessThanOrEqual(10_000);
    expect(options.greetingTimeout).toBeLessThanOrEqual(10_000);
    expect(options.socketTimeout).toBeLessThanOrEqual(10_000);
  });

  it('sin Resend ni SMTP no llama fetch (log only)', async () => {
    prisma.order.updateMany.mockResolvedValue({ count: 1 });
    prisma.order.findUnique.mockResolvedValue({
      ...paidOrder,
      customerName: null,
      customerEmail: 'c@test.com',
      items: [],
    });
    configGet.mockImplementation((key: string) =>
      key === 'ORDER_NOTIFY_EMAIL' ? 'duena@test.com' : undefined,
    );

    await service.notifyOrderPaidIfNeeded('order-1');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  describe('pedido por transferencia', () => {
    const transferOrder = {
      orderId: 'a1b2c3d4-0000-0000-0000-000000000000',
      total: 18400,
      customerName: '<b>Ana</b>',
      customerEmail: 'ana@test.com',
      customerPhone: '351 555-1234',
      deliveryType: 'pickup',
      instructions: {
        alias: 'YERBA.XANAES',
        cbu: '0000003100000000000000',
        holder: 'Titular',
        bank: 'Banco',
      },
    };

    const withResend = () =>
      configGet.mockImplementation((key: string) => {
        const map: Record<string, string> = {
          ORDER_NOTIFY_EMAIL: 'duena@test.com',
          RESEND_API_KEY: 're_test',
          EMAIL_FROM: 'YerbaXanaes <hola@test.com>',
        };
        return map[key];
      });

    const sentBodies = () =>
      (global.fetch as jest.Mock).mock.calls.map((c) =>
        JSON.parse(c[1].body as string),
      );

    it('le manda al comprador los datos para transferir y a la dueña el aviso', async () => {
      withResend();
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        status: 200,
        text: () => Promise.resolve(''),
      });

      await service.notifyTransferOrderCreated(transferOrder);

      const bodies = sentBodies();
      const buyer = bodies.find((b) => b.to[0] === 'ana@test.com');
      const owner = bodies.find((b) => b.to[0] === 'duena@test.com');
      expect(buyer).toBeDefined();
      expect(owner).toBeDefined();
      for (const value of [
        'YERBA.XANAES',
        '0000003100000000000000',
        'A1B2C3D4',
        '$18.400',
      ]) {
        expect(buyer.text).toContain(value);
        expect(buyer.html).toContain(value);
      }
      expect(buyer.text).toContain('comprobante');
      expect(owner.subject).toContain('A1B2C3D4');
      expect(owner.text).toContain('$18.400');
      expect(owner.html).toContain('&lt;b&gt;Ana&lt;/b&gt;');
      expect(owner.html).not.toContain('<b>Ana</b>');
    });

    it('no promete más días de reserva de los que hay', async () => {
      configGet.mockImplementation((key: string) => {
        const map: Record<string, string> = {
          ORDER_NOTIFY_EMAIL: 'duena@test.com',
          RESEND_API_KEY: 're_test',
          OFFLINE_PENDING_TTL_MINUTES: '2000', // 1,4 días
        };
        return map[key];
      });
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        status: 200,
        text: () => Promise.resolve(''),
      });

      await service.notifyTransferOrderCreated(transferOrder);

      const buyer = sentBodies().find((b) => b.to[0] === 'ana@test.com');
      expect(buyer.text).toContain('Te reservamos el pedido 1 día.');
      expect(buyer.text).not.toContain('1 días');
    });

    it('no lanza si el mail no sale: el pedido ya está creado', async () => {
      withResend();
      (global.fetch as jest.Mock).mockRejectedValue(new Error('smtp down'));

      await expect(
        service.notifyTransferOrderCreated(transferOrder),
      ).resolves.toBeUndefined();
    });
  });

  describe('solicitud de arrepentimiento', () => {
    const notice = {
      code: 'ARR-7K2Q9Z',
      fullName: '<b>Ana</b>',
      email: 'ana@test.com',
      phone: '351 555-1234',
      orderNumber: 'A1B2C3D4',
      reason: 'No era el tamaño <script>',
      requestedAt: new Date('2026-11-29T15:00:00Z'),
    };

    const withResend = () =>
      configGet.mockImplementation((key: string) => {
        const map: Record<string, string> = {
          ORDER_NOTIFY_EMAIL: 'duena@test.com',
          RESEND_API_KEY: 're_test',
          EMAIL_FROM: 'YerbaXanaes <hola@test.com>',
        };
        return map[key];
      });

    const resendAnswers = (ok: boolean) =>
      (global.fetch as jest.Mock).mockResolvedValue({
        ok,
        status: ok ? 200 : 500,
        text: () => Promise.resolve(''),
      });

    const sentBodies = () =>
      (global.fetch as jest.Mock).mock.calls.map((c) =>
        JSON.parse(c[1].body as string),
      );

    it('le avisa a la dueña con el código, los datos del comprador y la entrada escapada', async () => {
      withResend();
      resendAnswers(true);

      await service.notifyWithdrawalRequest(notice);

      const [body] = sentBodies();
      expect(body.to).toEqual(['duena@test.com']);
      expect(body.subject).toContain('ARR-7K2Q9Z');
      for (const value of [
        'A1B2C3D4',
        'ana@test.com',
        '351 555-1234',
        'No era el tamaño',
      ]) {
        expect(body.text).toContain(value);
        expect(body.html).toContain(value);
      }
      expect(body.html).toContain('&lt;b&gt;Ana&lt;/b&gt;');
      expect(body.html).not.toContain('<script>');
    });

    it('muestra la hora de recepción en formato de 24 horas, sin ambigüedad', async () => {
      withResend();
      resendAnswers(true);

      await service.notifyWithdrawalRequest({
        ...notice,
        requestedAt: new Date('2026-11-29T18:44:13Z'),
      });

      const [body] = sentBodies();
      expect(body.text).toContain('15:44:13');
      expect(body.html).toContain('15:44:13');
    });

    it('falla, en vez de solo loguear, si no hay proveedor de email', async () => {
      configGet.mockImplementation((key: string) =>
        key === 'ORDER_NOTIFY_EMAIL' ? 'duena@test.com' : undefined,
      );

      await expect(service.notifyWithdrawalRequest(notice)).rejects.toThrow();
    });

    it('falla si no hay email de la dueña configurado', async () => {
      configGet.mockImplementation((key: string) =>
        key === 'RESEND_API_KEY' ? 're_test' : undefined,
      );
      prisma.storeSettings.findUnique.mockResolvedValue(null);

      await expect(service.notifyWithdrawalRequest(notice)).rejects.toThrow();
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('falla si el proveedor rechaza el aviso a la dueña', async () => {
      withResend();
      resendAnswers(false);

      await expect(service.notifyWithdrawalRequest(notice)).rejects.toThrow();
    });

    it('le confirma al comprador el código y el plazo para arrepentirse', async () => {
      withResend();
      resendAnswers(true);

      await service.confirmWithdrawalRequest(notice);

      const [body] = sentBodies();
      expect(body.to).toEqual(['ana@test.com']);
      expect(body.subject).toContain('ARR-7K2Q9Z');
      for (const value of ['ARR-7K2Q9Z', '10 días corridos', 'Ley 24.240']) {
        expect(body.text).toContain(value);
        expect(body.html).toContain(value);
      }
      expect(body.html).toContain('&lt;b&gt;Ana&lt;/b&gt;');
    });
  });
});
