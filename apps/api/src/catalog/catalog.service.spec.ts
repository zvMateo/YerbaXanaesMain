import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { CatalogService } from './catalog.service';
import { PrismaService } from '../prisma/prisma.service';
import { CloudinaryService } from '../cloudinary/cloudinary.service';

describe('CatalogService.update — variants', () => {
  let service: CatalogService;
  let prisma: { $transaction: jest.Mock };

  const product = {
    id: 'prod-1',
    name: 'Yerba',
    images: [],
    category: null,
    variants: [],
  };

  /** Simulated transaction; `existing` are the variants already stored. */
  const mockTransaction = (
    existing: { id: string; _count: { orderItems: number } }[],
  ) => {
    const tx = {
      product: {
        update: jest.fn(),
        findUnique: jest.fn().mockResolvedValue(product),
      },
      productVariant: {
        findMany: jest.fn().mockResolvedValue(existing),
        update: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'var-new' }),
        deleteMany: jest.fn(),
      },
      variantIngredient: {
        deleteMany: jest.fn(),
        createMany: jest.fn(),
      },
      orderItem: { findFirst: jest.fn() },
    };
    prisma.$transaction.mockImplementation(
      (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
    );
    return tx;
  };

  beforeEach(async () => {
    prisma = { $transaction: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CatalogService,
        { provide: PrismaService, useValue: prisma },
        { provide: CloudinaryService, useValue: {} },
      ],
    }).compile();
    service = module.get(CatalogService);
  });

  it('edits the price of a variant that already has sales instead of replacing it', async () => {
    const tx = mockTransaction([{ id: 'var-1', _count: { orderItems: 3 } }]);

    await service.update('prod-1', {
      variants: [{ id: 'var-1', name: '1kg', price: 9500 }],
    });

    expect(tx.productVariant.update).toHaveBeenCalledWith({
      where: { id: 'var-1' },
      data: expect.objectContaining({ name: '1kg', price: 9500 }),
    });
    expect(tx.productVariant.deleteMany).not.toHaveBeenCalled();
    expect(tx.productVariant.create).not.toHaveBeenCalled();
  });

  it('leaves stock untouched when the form does not send it', async () => {
    const tx = mockTransaction([{ id: 'var-1', _count: { orderItems: 0 } }]);

    await service.update('prod-1', {
      variants: [{ id: 'var-1', name: '1kg', price: 9500 }],
    });

    const data = (
      tx.productVariant.update.mock.calls[0][0] as {
        data: Record<string, unknown>;
      }
    ).data;
    expect(data).not.toHaveProperty('stock');
  });

  it('creates variants without id and deletes removed ones that have no sales', async () => {
    const tx = mockTransaction([
      { id: 'var-1', _count: { orderItems: 2 } },
      { id: 'var-old', _count: { orderItems: 0 } },
    ]);

    await service.update('prod-1', {
      variants: [
        { id: 'var-1', name: '1kg', price: 9500 },
        { name: '500g', price: 5000, stock: 8 },
      ],
    });

    expect(tx.productVariant.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        productId: 'prod-1',
        name: '500g',
        price: 5000,
        stock: 8,
      }),
    });
    expect(tx.productVariant.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['var-old'] } },
    });
  });

  it('refuses to delete a variant that has sales', async () => {
    mockTransaction([
      { id: 'var-1', _count: { orderItems: 0 } },
      { id: 'var-sold', _count: { orderItems: 1 } },
    ]);

    await expect(
      service.update('prod-1', {
        variants: [{ id: 'var-1', name: '1kg', price: 9500 }],
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects a variant id that belongs to another product', async () => {
    mockTransaction([{ id: 'var-1', _count: { orderItems: 0 } }]);

    await expect(
      service.update('prod-1', {
        variants: [{ id: 'var-of-other-product', name: 'x', price: 1 }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('replaces the recipe of an edited bulk variant', async () => {
    const tx = mockTransaction([{ id: 'var-1', _count: { orderItems: 4 } }]);

    await service.update('prod-1', {
      variants: [
        {
          id: 'var-1',
          name: '1kg',
          price: 9500,
          ingredients: [{ inventoryItemId: 'inv-1', quantityRequired: 1000 }],
        },
      ],
    });

    expect(tx.variantIngredient.deleteMany).toHaveBeenCalledWith({
      where: { variantId: 'var-1' },
    });
    expect(tx.variantIngredient.createMany).toHaveBeenCalledWith({
      data: [
        {
          variantId: 'var-1',
          inventoryItemId: 'inv-1',
          quantityRequired: 1000,
        },
      ],
    });
  });
});

describe('CatalogService — public catalog payload', () => {
  let service: CatalogService;
  let prisma: { product: { findMany: jest.Mock; findFirst: jest.Mock } };

  // What Prisma returns for productInclude: cost prices on the variant and on
  // the inventory item behind each recipe ingredient.
  const storedProduct = {
    id: 'prod-1',
    name: 'Yerba',
    slug: 'yerba',
    images: ['https://img/1.jpg'],
    category: { id: 'cat-1', name: 'Yerbas', slug: 'yerbas' },
    variants: [
      {
        id: 'var-bulk',
        name: '1kg',
        price: 9500,
        stock: null,
        costPrice: 4100,
        ingredients: [
          {
            id: 'ing-1',
            variantId: 'var-bulk',
            inventoryItemId: 'inv-1',
            quantityRequired: 1000,
            inventoryItem: {
              id: 'inv-1',
              name: 'Yerba a granel',
              currentStock: 5000,
              unit: 'GRAMS',
              costPrice: 3.9,
            },
          },
        ],
        _count: { orderItems: 2 },
      },
      {
        id: 'var-pack',
        name: 'Mate',
        price: 12000,
        stock: 7,
        costPrice: 6000,
        ingredients: [],
        _count: { orderItems: 0 },
      },
    ],
  };

  beforeEach(async () => {
    prisma = {
      product: {
        findMany: jest.fn().mockResolvedValue([storedProduct]),
        findFirst: jest.fn().mockResolvedValue(storedProduct),
      },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CatalogService,
        { provide: PrismaService, useValue: prisma },
        { provide: CloudinaryService, useValue: {} },
      ],
    }).compile();
    service = module.get(CatalogService);
  });

  it('GET /catalog never serializes a cost price, at any depth', async () => {
    const payload = await service.findAll({});

    expect(JSON.stringify(payload)).not.toContain('costPrice');
    expect(payload[0].variants.map((v) => v.stock)).toEqual([5, 7]);
  });

  it('GET /catalog/:id never serializes a cost price, at any depth', async () => {
    const payload = await service.findOne('yerba');

    expect(JSON.stringify(payload)).not.toContain('costPrice');
    expect(payload.variants[0].ingredients[0].inventoryItem.name).toBe(
      'Yerba a granel',
    );
  });
});
