import { INestApplication, Logger, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import request from 'supertest';
import type { Server } from 'http';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateWithdrawalRequestDto } from './dto/create-withdrawal-request.dto';
import { WithdrawalRequestsController } from './withdrawal-requests.controller';
import { WithdrawalRequestsService } from './withdrawal-requests.service';

const validBody = {
  fullName: 'Ana Pérez',
  email: 'ana@test.com',
  phone: '351 555-1234',
  orderNumber: 'A1B2C3D4',
  reason: 'Llegó un producto distinto al que pedí',
};

describe('POST /withdrawal-requests', () => {
  let app: INestApplication;
  let notifications: {
    notifyWithdrawalRequest: jest.Mock;
    confirmWithdrawalRequest: jest.Mock;
  };

  beforeEach(async () => {
    notifications = {
      notifyWithdrawalRequest: jest.fn().mockResolvedValue(undefined),
      confirmWithdrawalRequest: jest.fn().mockResolvedValue(undefined),
    };
    const module = await Test.createTestingModule({
      controllers: [WithdrawalRequestsController],
      providers: [
        WithdrawalRequestsService,
        { provide: NotificationsService, useValue: notifications },
      ],
    }).compile();

    app = module.createNestApplication();
    // Same settings as the global pipe in main.ts.
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await app.close();
  });

  const post = (body: object) =>
    request(app.getHttpServer() as Server)
      .post('/withdrawal-requests')
      .send(body);

  it('answers 201 with an ARR- code and emails the owner and the buyer', async () => {
    const res = await post(validBody).expect(201);

    expect(res.body).toEqual({
      data: { code: expect.stringMatching(/^ARR-[A-Z0-9]{6}$/) },
      message: expect.any(String),
    });
    const { code } = res.body.data;
    expect(notifications.notifyWithdrawalRequest).toHaveBeenCalledWith({
      ...validBody,
      code,
      requestedAt: expect.any(Date),
    });
    expect(notifications.confirmWithdrawalRequest).toHaveBeenCalledWith(
      expect.objectContaining({ email: validBody.email, code }),
    );
  });

  it('answers 503 pointing to WhatsApp and sends no confirmation when the owner email fails', async () => {
    notifications.notifyWithdrawalRequest.mockRejectedValue(
      new Error('SMTP down'),
    );

    const res = await post(validBody).expect(503);

    expect(res.body).toEqual({
      statusCode: 503,
      message: expect.stringContaining('WhatsApp'),
      error: 'Service Unavailable',
    });
    expect(notifications.confirmWithdrawalRequest).not.toHaveBeenCalled();
  });

  it('still answers 201 with the code when only the buyer email fails', async () => {
    notifications.confirmWithdrawalRequest.mockRejectedValue(
      new Error('mailbox full'),
    );

    const res = await post(validBody).expect(201);

    expect(res.body.data.code).toMatch(/^ARR-[A-Z0-9]{6}$/);
  });

  it('rejects an invalid body with 400 before sending any email', async () => {
    await post({ ...validBody, email: 'no-es-un-email' }).expect(400);
    const res = await post({ ...validBody, isAdmin: true }).expect(400);

    expect(res.body).toMatchObject({ statusCode: 400, error: 'Bad Request' });
    expect(notifications.notifyWithdrawalRequest).not.toHaveBeenCalled();
  });
});

describe('CreateWithdrawalRequestDto', () => {
  const invalidProperties = async (body: object) => {
    const errors = await validate(
      plainToInstance(CreateWithdrawalRequestDto, body),
      { whitelist: true, forbidNonWhitelisted: true },
    );
    return errors.map((error) => error.property);
  };

  it('accepts a body without the optional phone and reason', async () => {
    expect(
      await invalidProperties({
        fullName: 'Ana',
        email: 'ana@test.com',
        orderNumber: '1',
      }),
    ).toEqual([]);
  });

  it.each([
    ['fullName', { fullName: 'A' }],
    ['fullName', { fullName: '   ' }],
    ['fullName', { fullName: 'A'.repeat(121) }],
    ['email', { email: 'ana@' }],
    ['phone', { phone: '1'.repeat(41) }],
    ['orderNumber', { orderNumber: '' }],
    ['orderNumber', { orderNumber: '1'.repeat(41) }],
    ['reason', { reason: 'x'.repeat(1001) }],
    ['isAdmin', { isAdmin: true }],
  ])('rejects an invalid %s', async (property, patch) => {
    expect(await invalidProperties({ ...validBody, ...patch })).toEqual([
      property,
    ]);
  });
});

describe('CreateWithdrawalRequestDto messages', () => {
  it('explains every validation error in Spanish', async () => {
    const errors = await validate(
      plainToInstance(CreateWithdrawalRequestDto, {
        fullName: '',
        email: 'ana@',
        phone: '1'.repeat(41),
        orderNumber: '',
        reason: 'x'.repeat(1001),
      }),
    );
    const messages = errors.flatMap((error) =>
      Object.values(error.constraints ?? {}),
    );

    expect(messages).toEqual(
      expect.arrayContaining([
        'Ingresá tu nombre (entre 2 y 120 caracteres)',
        'Ingresá un email válido',
        'El teléfono puede tener hasta 40 caracteres',
        'Ingresá el número de pedido (hasta 40 caracteres)',
        'El motivo puede tener hasta 1000 caracteres',
      ]),
    );
    for (const message of messages) {
      expect(message).not.toMatch(/must|should/);
    }
  });
});
