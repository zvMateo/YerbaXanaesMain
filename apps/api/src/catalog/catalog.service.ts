import {
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CreateCatalogDto } from './dto/create-catalog.dto';
import {
  UpdateCatalogDto,
  UpdateProductVariantDto,
} from './dto/update-catalog.dto';
import { CreateCategoryDto } from './dto/create-category.dto';
import { CatalogQueryDto } from './dto/catalog-query.dto';
import { PrismaService } from '../prisma/prisma.service';
import { CloudinaryService } from '../cloudinary/cloudinary.service';

const productInclude = {
  variants: {
    include: {
      ingredients: {
        include: { inventoryItem: true },
      },
      _count: {
        select: { orderItems: true },
      },
    },
  },
  category: true,
} satisfies Prisma.ProductInclude;

type ProductWithRelations = Prisma.ProductGetPayload<{
  include: typeof productInclude;
}>;

type VariantWithRelations = ProductWithRelations['variants'][number];

type IngredientWithRelations = VariantWithRelations['ingredients'][number];

// Las respuestas del catálogo salen también por GET /catalog y /catalog/:id
// (públicos): sin costos, ni de la variante ni del insumo de la receta.
type PublicIngredient = Omit<IngredientWithRelations, 'inventoryItem'> & {
  inventoryItem: Omit<IngredientWithRelations['inventoryItem'], 'costPrice'>;
};

type VariantWithComputedStock = Omit<
  VariantWithRelations,
  'stock' | 'costPrice' | 'ingredients'
> & {
  stock: number;
  isVirtualStock: boolean;
  ingredients: PublicIngredient[];
};

type ProductWithComputedStock = Omit<ProductWithRelations, 'variants'> & {
  variants: VariantWithComputedStock[];
};

type CatalogFilters = CatalogQueryDto & {
  includeInactive?: boolean;
};

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  // -------------------------------------------------------
  // CATEGORIES
  // -------------------------------------------------------

  async createCategory(dto: CreateCategoryDto) {
    const slug =
      dto.slug ||
      dto.name
        .toLowerCase()
        .replace(/ /g, '-')
        .replace(/[^\w-]+/g, '');

    // Verificar duplicados
    const existing = await this.prisma.category.findUnique({ where: { slug } });
    if (existing)
      throw new BadRequestException(
        `Ya existe una categoría con el slug '${slug}'`,
      );

    return this.prisma.category.create({
      data: {
        name: dto.name,
        slug,
      },
    });
  }

  async findAllCategories() {
    return this.prisma.category.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { products: true } } },
    });
  }

  // -------------------------------------------------------
  // PRODUCTS
  // -------------------------------------------------------

  async create(dto: CreateCatalogDto) {
    const slug = dto.name
      .toLowerCase()
      .replace(/ /g, '-')
      .replace(/[^\w-]+/g, '');

    // Verificar si la categoría existe
    const category = await this.prisma.category.findUnique({
      where: { id: dto.categoryId },
    });
    if (!category) {
      throw new BadRequestException('La categoría indicada no existe');
    }

    // TRANSACCIÓN: Todo o nada
    const newProduct = await this.prisma.$transaction(async (prisma) => {
      // 1. Crear Producto Base
      const product = await prisma.product.create({
        data: {
          name: dto.name,
          description: dto.description,
          slug: `${slug}-${Date.now()}`,
          categoryId: dto.categoryId,
          isActive: dto.isActive ?? true,
          isFeatured: dto.isFeatured ?? false,
          metaTitle: dto.metaTitle,
          metaDescription: dto.metaDescription,
          images: dto.images || [],
        },
      });

      // 2. Si hay variantes, crearlas
      if (dto.variants && dto.variants.length > 0) {
        for (const variantDto of dto.variants) {
          // Crear la Variante
          const variant = await prisma.productVariant.create({
            data: {
              productId: product.id,
              name: variantDto.name,
              price: variantDto.price,
              stock: variantDto.stock,
              sku: variantDto.sku,
              costPrice: variantDto.costPrice,
              weight: variantDto.weight,
            },
          });

          // 3. Si la variante tiene ingredientes (receta), crearlos
          if (variantDto.ingredients && variantDto.ingredients.length > 0) {
            const ingredientsData = variantDto.ingredients.map((ing) => ({
              variantId: variant.id,
              inventoryItemId: ing.inventoryItemId,
              quantityRequired: ing.quantityRequired,
            }));

            await prisma.variantIngredient.createMany({
              data: ingredientsData,
            });
          }
        }
      }

      // Retornar el producto completo
      const createdProduct = await prisma.product.findUnique({
        where: { id: product.id },
        include: productInclude,
      });

      if (!createdProduct) {
        throw new InternalServerErrorException(
          'No se pudo recuperar el producto recién creado',
        );
      }

      return createdProduct;
    });

    return this.mapProductWithStock(newProduct);
  }

  async findAll(filters: CatalogFilters = {}) {
    const where = this.buildProductWhere(filters);
    const orderBy = this.buildProductOrderBy(filters);

    const products = await this.prisma.product.findMany({
      where,
      include: productInclude,
      orderBy,
    });

    const mapped = products.map((product) => this.mapProductWithStock(product));
    const visibleByStock = filters.inStock
      ? mapped.filter((product) => this.productHasAvailableStock(product))
      : mapped;

    return this.sortProducts(visibleByStock, filters);
  }

  async findOne(idOrSlug: string) {
    const product = await this.prisma.product.findFirst({
      where: {
        isActive: true,
        images: { isEmpty: false },
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
      include: productInclude,
    });

    if (!product)
      throw new NotFoundException(`El producto '${idOrSlug}' no existe`);

    return this.mapProductWithStock(product);
  }

  private buildProductWhere(filters: CatalogFilters): Prisma.ProductWhereInput {
    const where: Prisma.ProductWhereInput = {};

    if (!filters.includeInactive) {
      where.isActive = true;
      where.images = { isEmpty: false };
    }

    const category = filters.category?.trim();
    if (category) {
      where.category = {
        OR: [{ id: category }, { slug: category }],
      };
    }

    const search = filters.search?.trim();
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { category: { name: { contains: search, mode: 'insensitive' } } },
        {
          variants: {
            some: { name: { contains: search, mode: 'insensitive' } },
          },
        },
      ];
    }

    const priceFilter: Prisma.DecimalFilter<'ProductVariant'> = {};
    if (filters.minPrice !== undefined) priceFilter.gte = filters.minPrice;
    if (filters.maxPrice !== undefined) priceFilter.lte = filters.maxPrice;
    if (Object.keys(priceFilter).length > 0) {
      where.variants = { some: { price: priceFilter } };
    }

    return where;
  }

  private buildProductOrderBy(
    filters: CatalogFilters,
  ): Prisma.ProductOrderByWithRelationInput {
    const order = filters.order ?? 'desc';

    if (filters.sortBy === 'name') {
      return { name: order };
    }

    return { createdAt: order };
  }

  private sortProducts(
    products: ProductWithComputedStock[],
    filters: CatalogFilters,
  ): ProductWithComputedStock[] {
    if (filters.sortBy !== 'price-asc' && filters.sortBy !== 'price-desc') {
      return products;
    }

    const direction = filters.sortBy === 'price-asc' ? 1 : -1;
    return [...products].sort((a, b) => {
      const aPrice = this.getLowestVariantPrice(a);
      const bPrice = this.getLowestVariantPrice(b);
      return (aPrice - bPrice) * direction;
    });
  }

  private getLowestVariantPrice(product: ProductWithComputedStock): number {
    if (product.variants.length === 0) return Number.POSITIVE_INFINITY;
    return Math.min(
      ...product.variants.map((variant) => Number(variant.price)),
    );
  }

  private productHasAvailableStock(product: ProductWithComputedStock): boolean {
    return product.variants.some((variant) => variant.stock > 0);
  }

  async update(id: string, updateCatalogDto: UpdateCatalogDto) {
    const { variants, ...productData } = updateCatalogDto;

    return this.prisma.$transaction(async (tx) => {
      // 1. Actualizar campos del producto
      const data: Prisma.ProductUncheckedUpdateInput = { ...productData };
      if (productData.images !== undefined) {
        data.images = productData.images;
      }
      if (productData.name) {
        data.slug = productData.name
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/\s+/g, '-')
          .replace(/[^a-z0-9-]/g, '');
      }

      await tx.product.update({ where: { id }, data });

      // 2. Variantes: se editan en el lugar por id (pueden tener ventas),
      //    las nuevas se crean y las quitadas se borran si no tienen ventas.
      if (variants !== undefined) {
        await this.syncVariants(tx, id, variants);
      }

      // 3. Retornar producto actualizado
      const product = await tx.product.findUnique({
        where: { id },
        include: productInclude,
      });

      if (!product) {
        throw new NotFoundException('El producto no existe');
      }

      return this.mapProductWithStock(product);
    });
  }

  /**
   * Reconciles the stored variants of a product with the edited list.
   * Variants keep their id, so order lines that reference them stay valid and
   * a price change does not need to delete anything.
   */
  private async syncVariants(
    tx: Prisma.TransactionClient,
    productId: string,
    variants: UpdateProductVariantDto[],
  ) {
    const existing = await tx.productVariant.findMany({
      where: { productId },
      select: { id: true, _count: { select: { orderItems: true } } },
    });
    const existingIds = new Set(existing.map((v) => v.id));
    const keptIds = new Set(variants.flatMap((v) => (v.id ? [v.id] : [])));

    const foreign = variants.find((v) => v.id && !existingIds.has(v.id));
    if (foreign) {
      throw new BadRequestException(
        'Una de las variantes no pertenece a este producto.',
      );
    }

    const removed = existing.filter((v) => !keptIds.has(v.id));
    if (removed.some((v) => v._count.orderItems > 0)) {
      throw new ConflictException(
        'No se puede eliminar una variante que ya tiene ventas. Podés cambiarle el precio, el stock o el nombre.',
      );
    }
    if (removed.length > 0) {
      const removedIds = removed.map((v) => v.id);
      await tx.variantIngredient.deleteMany({
        where: { variantId: { in: removedIds } },
      });
      await tx.productVariant.deleteMany({ where: { id: { in: removedIds } } });
    }

    for (const variantDto of variants) {
      const data = {
        name: variantDto.name,
        price: variantDto.price,
        sku: variantDto.sku,
        costPrice: variantDto.costPrice,
        weight: variantDto.weight,
        ...(variantDto.stock !== undefined ? { stock: variantDto.stock } : {}),
      };

      let variantId: string;
      if (variantDto.id) {
        variantId = variantDto.id;
        await tx.productVariant.update({ where: { id: variantId }, data });
        // Recipe sent → replace it. Not sent → keep the current one.
        if (variantDto.ingredients !== undefined) {
          await tx.variantIngredient.deleteMany({ where: { variantId } });
        }
      } else {
        const created = await tx.productVariant.create({
          data: { productId, ...data },
        });
        variantId = created.id;
      }

      if (variantDto.ingredients && variantDto.ingredients.length > 0) {
        await tx.variantIngredient.createMany({
          data: variantDto.ingredients.map((ing) => ({
            variantId,
            inventoryItemId: ing.inventoryItemId,
            quantityRequired: ing.quantityRequired,
          })),
        });
      }
    }
  }

  async remove(id: string) {
    // Primero verificamos que el producto exista
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product) throw new NotFoundException('El producto no existe');

    return this.prisma.$transaction(async (tx) => {
      const variants = await tx.productVariant.findMany({
        where: { productId: id },
        select: { id: true },
      });
      const variantIds = variants.map((v) => v.id);

      // Bloquear eliminación si alguna variante tiene órdenes asociadas
      if (variantIds.length > 0) {
        const orderedItem = await tx.orderItem.findFirst({
          where: { variantId: { in: variantIds } },
          select: { variantId: true },
        });
        if (orderedItem) {
          throw new ConflictException(
            'No se puede eliminar un producto que tiene órdenes asociadas. ' +
              'Desactivalo usando el campo "Activo" para que no aparezca en la tienda.',
          );
        }
      }

      // Eliminar ingredientes → variantes → producto (orden correcto de FKs)
      if (variantIds.length > 0) {
        await tx.variantIngredient.deleteMany({
          where: { variantId: { in: variantIds } },
        });
        await tx.productVariant.deleteMany({ where: { productId: id } });
      }
      return tx.product.delete({ where: { id } });
    });
  }

  async updateCategory(id: string, dto: CreateCategoryDto) {
    const slug = dto.slug
      ? dto.slug
          .toLowerCase()
          .replace(/\s+/g, '-')
          .replace(/[^a-z0-9-]/g, '')
      : dto.name
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/\s+/g, '-')
          .replace(/[^a-z0-9-]/g, '');

    return this.prisma.category.update({
      where: { id },
      data: { name: dto.name, slug },
    });
  }

  async removeCategory(id: string) {
    const count = await this.prisma.product.count({
      where: { categoryId: id },
    });
    if (count > 0) {
      throw new BadRequestException(
        `No se puede eliminar: tiene ${count} producto(s) asociado(s). Mové o eliminá los productos primero.`,
      );
    }
    return this.prisma.category.delete({ where: { id } });
  }

  // -------------------------------------------------------
  // IMAGES
  // -------------------------------------------------------

  async addImage(
    productId: string,
    fileBuffer: Buffer,
    mimetype: string,
    originalname: string,
  ) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
    });
    if (!product) throw new NotFoundException('El producto no existe');

    const url = await this.cloudinary.uploadImage(
      fileBuffer,
      mimetype,
      originalname,
    );

    const updatedProduct = await this.prisma.product.update({
      where: { id: productId },
      data: { images: { push: url } },
      include: productInclude,
    });

    return this.mapProductWithStock(updatedProduct);
  }

  async removeImage(productId: string, imageUrl: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
    });
    if (!product) throw new NotFoundException('El producto no existe');

    if (!product.images.includes(imageUrl)) {
      throw new BadRequestException('La imagen no pertenece a este producto');
    }

    const publicId = this.cloudinary.extractPublicId(imageUrl);
    if (publicId) {
      await this.cloudinary.deleteImage(publicId);
    }

    const updatedProduct = await this.prisma.product.update({
      where: { id: productId },
      data: {
        images: product.images.filter((img) => img !== imageUrl),
      },
      include: productInclude,
    });

    return this.mapProductWithStock(updatedProduct);
  }

  async toggleStatus(id: string, isActive: boolean) {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product) throw new NotFoundException('El producto no existe');

    const updated = await this.prisma.product.update({
      where: { id },
      data: { isActive },
      include: productInclude,
    });

    return this.mapProductWithStock(updated);
  }

  /**
   * MÉTODO MÁGICO: Calcula el stock real disponible basado en recetas
   */
  private mapProductWithStock(
    product: ProductWithRelations,
  ): ProductWithComputedStock {
    const variantsWithStock: VariantWithComputedStock[] = product.variants.map(
      ({ costPrice: _costPrice, ...variant }) => {
        let availableStock = 0;

        // 1. Si NO tiene ingredientes, usamos el stock manual (ej: Mate de Madera)
        if (!variant.ingredients || variant.ingredients.length === 0) {
          availableStock = variant.stock ?? 0;
        }
        // 2. Si TIENE ingredientes, calculamos cuánto podemos fabricar
        else {
          // Calculamos cuánto podemos hacer con CADA ingrediente
          const limits: number[] = variant.ingredients.map((ing) => {
            const rawStock = ing.inventoryItem.currentStock; // Stock de la bolsa madre (ej: 10000g)
            const required = ing.quantityRequired; // Cuánto usa esta variante (ej: 500g)

            if (required === 0) return Number.MAX_SAFE_INTEGER; // Evitar división por cero
            return Math.floor(rawStock / required);
          });

          // El stock real es el MÍNIMO de lo que permiten los ingredientes
          // (La cadena es tan fuerte como su eslabón más débil)
          availableStock = limits.length > 0 ? Math.min(...limits) : 0;
        }

        return {
          ...variant,
          ingredients: variant.ingredients.map(
            ({
              inventoryItem: { costPrice: _itemCostPrice, ...inventoryItem },
              ...ingredient
            }) => ({ ...ingredient, inventoryItem }),
          ),
          stock: availableStock, // SOBREESCRIBIMOS el stock visual con el calculado
          isVirtualStock: variant.ingredients.length > 0, // Flag para saber si es calculado
        };
      },
    );

    return {
      ...product,
      variants: variantsWithStock,
    };
  }
}
