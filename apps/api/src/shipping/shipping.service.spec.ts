import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import {
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ShippingService } from './shipping.service';
import { PrismaService } from '../prisma/prisma.service';

describe('ShippingService', () => {
  let service: ShippingService;
  let configGet: jest.Mock;
  let prisma: { productVariant: { findMany: jest.Mock } };

  beforeEach(async () => {
    configGet = jest.fn();
    prisma = {
      productVariant: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'v1', weight: 500 },
          { id: 'v2', weight: null },
        ]),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ShippingService,
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: { get: configGet } },
      ],
    }).compile();

    service = module.get(ShippingService);
    // Evitar onModuleInit real
    jest
      .spyOn(service as any, 'initializeCorreoApi')
      .mockResolvedValue(undefined);
    global.fetch = jest.fn();
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  function mockCreds() {
    configGet.mockImplementation((key: string) => {
      const map: Record<string, string> = {
        CA_USER_TOKEN: 'user',
        CA_PASSWORD_TOKEN: 'pass',
        CA_CUSTOMER_ID: 'cust-1',
        CA_POSTAL_CODE_ORIGIN: '5963',
      };
      return map[key];
    });
  }

  describe('importShipping (guardas)', () => {
    const baseOrder = {
      id: 'order-1',
      status: 'PAID',
      deliveryType: 'shipping',
      correoImportedAt: null,
      shippingZip: '5000',
      items: [],
    };
    const givenOrder = (order: Record<string, unknown>) => {
      (prisma as any).order = {
        findUnique: jest.fn().mockResolvedValue(order),
      };
    };

    it('no importa una orden para retirar en el local', async () => {
      mockCreds();
      givenOrder({ ...baseOrder, deliveryType: 'pickup' });

      await expect(service.importShipping('order-1')).rejects.toThrow(
        /retirar en el local/,
      );
    });

    it('no importa una orden que todavía no se cobró', async () => {
      mockCreds();
      givenOrder({ ...baseOrder, status: 'PENDING' });

      await expect(service.importShipping('order-1')).rejects.toThrow(
        /solo se importan órdenes pagadas/,
      );
    });

    it.each([['IN_DISPUTE'], ['REFUNDED'], ['CHARGED_BACK']])(
      'no importa una orden con el cobro %s en Mercado Pago',
      async (paymentStatus) => {
        mockCreds();
        givenOrder({ ...baseOrder, status: 'PROCESSING', paymentStatus });

        await expect(service.importShipping('order-1')).rejects.toThrow(
          /no la despaches/,
        );
      },
    );

    it('rechaza un segundo import de la misma orden mientras el primero sigue en curso', async () => {
      mockCreds();
      let release!: () => void;
      (prisma as any).order = {
        findUnique: jest.fn().mockImplementation(
          () =>
            new Promise((resolve) => {
              release = () => resolve(null);
            }),
        ),
      };

      const first = service.importShipping('order-1');
      await expect(service.importShipping('order-1')).rejects.toThrow(
        ConflictException,
      );
      release();
      await expect(first).rejects.toThrow(NotFoundException);
    });
  });

  describe('getRates', () => {
    it('lanza ServiceUnavailable si no hay credenciales', async () => {
      configGet.mockReturnValue(undefined);
      await expect(
        service.getRates({
          postalCodeDestination: '5000',
          items: [{ variantId: 'v1', quantity: 1 }],
        }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });

    it('devuelve rates mapeadas en happy path', async () => {
      mockCreds();
      // getMiCorreoToken usa fetch a /token
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce({
          ok: true,
          json: () =>
            Promise.resolve({
              token: 'jwt-test',
              expires: new Date(Date.now() + 3600_000).toISOString(),
            }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: () =>
            Promise.resolve({
              rates: [
                {
                  deliveredType: 'D',
                  productType: 'CP',
                  productName: 'Clásico',
                  price: 2500,
                  deliveryTimeMin: '2',
                  deliveryTimeMax: '5',
                },
              ],
            }),
        });

      const result = await service.getRates({
        postalCodeDestination: '5000',
        items: [
          { variantId: 'v1', quantity: 2 },
          { variantId: 'v2', quantity: 1 },
        ],
      });

      expect(result.source).toBe('correo_argentino');
      // 2*500 + 1*600 default = 1600
      expect(result.packageWeightGrams).toBe(1600);
      expect(result.rates).toHaveLength(1);
      expect(result.rates[0].price).toBe(2500);
      expect(result.rates[0].deliveredType).toBe('D');
    });

    it('devuelve las tarifas de ambos tipos, sin filtrar por deliveredType', async () => {
      mockCreds();
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce({
          ok: true,
          json: () =>
            Promise.resolve({
              token: 'jwt-test',
              expires: new Date(Date.now() + 3600_000).toISOString(),
            }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: () =>
            Promise.resolve({
              rates: [
                {
                  deliveredType: 'S',
                  productType: 'CP',
                  productName: 'Clasico Sucursal',
                  price: 1800,
                  deliveryTimeMin: '2',
                  deliveryTimeMax: '5',
                },
                {
                  deliveredType: 'D',
                  productType: 'CP',
                  productName: 'Clasico Domicilio',
                  price: 2500,
                  deliveryTimeMin: '2',
                  deliveryTimeMax: '5',
                },
              ],
            }),
        });

      const result = await service.getRates({
        postalCodeDestination: '5000',
        items: [{ variantId: 'v1', quantity: 1 }],
      });

      // Contrato: getRates NO filtra. El consumidor esta obligado a hacerlo.
      expect(result.rates.map((r) => r.deliveredType).sort()).toEqual([
        'D',
        'S',
      ]);
    });

    it('ofrece solo las tarifas CP, el servicio con el que se importa el envío', async () => {
      mockCreds();
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce({
          ok: true,
          json: () =>
            Promise.resolve({
              token: 'jwt-test',
              expires: new Date(Date.now() + 3600_000).toISOString(),
            }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: () =>
            Promise.resolve({
              rates: [
                {
                  deliveredType: 'D',
                  productType: 'CP',
                  productName: 'Clasico Domicilio',
                  price: 2500,
                  deliveryTimeMin: '2',
                  deliveryTimeMax: '5',
                },
                {
                  deliveredType: 'D',
                  productType: 'EP',
                  productName: 'Expreso Domicilio',
                  price: 4100,
                  deliveryTimeMin: '1',
                  deliveryTimeMax: '2',
                },
                {
                  deliveredType: 'S',
                  productType: 'EP',
                  productName: 'Expreso Sucursal',
                  price: 3300,
                  deliveryTimeMin: '1',
                  deliveryTimeMax: '2',
                },
                {
                  deliveredType: 'S',
                  productType: 'CP',
                  productName: 'Clasico Sucursal',
                  price: 1800,
                  deliveryTimeMin: '2',
                  deliveryTimeMax: '5',
                },
              ],
            }),
        });

      const result = await service.getRates({
        postalCodeDestination: '5000',
        items: [{ variantId: 'v1', quantity: 1 }],
      });

      expect(result.rates.map((r) => r.productName)).toEqual([
        'Clasico Domicilio',
        'Clasico Sucursal',
      ]);
    });

    it('lanza ServiceUnavailable si MiCorreo rates falla', async () => {
      mockCreds();
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce({
          ok: true,
          json: () =>
            Promise.resolve({
              token: 'jwt',
              expires: new Date(Date.now() + 3600_000).toISOString(),
            }),
        })
        .mockResolvedValueOnce({
          ok: false,
          status: 500,
          json: () => Promise.resolve({ message: 'error', code: '500' }),
        });

      await expect(
        service.getRates({
          postalCodeDestination: '1000',
          items: [{ variantId: 'v1', quantity: 1 }],
        }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('peso del paquete', () => {
    /** Cotiza con estas variantes en la base y devuelve el peso enviado. */
    const quoteWeight = async (
      variants: unknown[],
      items: { variantId: string; quantity: number }[],
    ) => {
      mockCreds();
      prisma.productVariant.findMany.mockResolvedValue(variants);
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce({
          ok: true,
          json: () =>
            Promise.resolve({
              token: 'jwt-test',
              expires: new Date(Date.now() + 3600_000).toISOString(),
            }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve({ rates: [] }),
        });
      const result = await service.getRates({
        postalCodeDestination: '5000',
        items,
      });
      return result.packageWeightGrams;
    };

    const grams = (quantityRequired: number) => ({
      quantityRequired,
      inventoryItem: { unit: 'GRAMS' },
    });

    it('una variante a granel sin peso cargado usa los gramos de su receta', async () => {
      // Se calcula al cotizar: si la receta cambia, el envío la sigue.
      const weight = await quoteWeight(
        [{ id: 'v1', weight: null, ingredients: [grams(1000)] }],
        [{ variantId: 'v1', quantity: 2 }],
      );
      expect(weight).toBe(2000);
    });

    it('el peso cargado por la dueña manda sobre la receta', async () => {
      const weight = await quoteWeight(
        [{ id: 'v1', weight: 1050, ingredients: [grams(1000)] }],
        [{ variantId: 'v1', quantity: 1 }],
      );
      expect(weight).toBe(1050);
    });

    it('un insumo contado en unidades no se toma como gramos', async () => {
      const weight = await quoteWeight(
        [
          {
            id: 'v1',
            weight: null,
            ingredients: [
              { quantityRequired: 1, inventoryItem: { unit: 'UNITS' } },
            ],
          },
        ],
        [{ variantId: 'v1', quantity: 1 }],
      );
      expect(weight).toBe(600);
    });
  });
});
