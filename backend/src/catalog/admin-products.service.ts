import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, QueryFailedError, Repository } from 'typeorm';

import { logEvent } from '../common/logging.js';
import { returningRows } from '../common/query.js';
import { ProductImage } from '../database/entities/product-image.entity.js';
import { ProductVariant } from '../database/entities/product-variant.entity.js';
import { Product } from '../database/entities/product.entity.js';
import type { ProductStatus } from '../database/enums.js';
import { NewsletterService } from '../promotions/newsletter.service.js';
import type {
  AdminImageDto,
  AdminListProductsDto,
  AdminVariantDto,
  CreateProductDto,
  RestockProductDto,
  UpdateProductDto,
} from './dto/admin-products.dto.js';

const LOW_STOCK_LIMIT = 5;

export type AdminStockStatus = 'in_stock' | 'low_stock' | 'out_of_stock';

export type AdminProductListItem = {
  id: string;
  slug: string;
  name: string;
  category: Product['category'];
  priceCents: number;
  compareAtPriceCents: number | null;
  isFeatured: boolean;
  status: ProductStatus;
  stockStatus: AdminStockStatus;
  stockTotal: number;
  variantCount: number;
  imageUrl: string | null;
  updatedAt: string;
};

export type AdminProductDetail = {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: Product['category'];
  priceCents: number;
  compareAtPriceCents: number | null;
  isFeatured: boolean;
  status: ProductStatus;
  stockStatus: AdminStockStatus;
  variants: {
    id: string;
    size: ProductVariant['size'];
    colorName: string;
    colorHex: string | null;
    sku: string;
    stockQuantity: number;
  }[];
  images: {
    id: string;
    url: string;
    alt: string;
    position: number;
    colorName: string | null;
  }[];
  createdAt: string;
  updatedAt: string;
};

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

function skuPart(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '')
    .toUpperCase();
}

function sameColor(a: string, b: string): boolean {
  return (
    a
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('pt-BR') ===
    b
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('pt-BR')
  );
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string } | undefined)?.code === '23505'
  );
}

function stockStatusFor(variants: ProductVariant[]): AdminStockStatus {
  const total = variants.reduce(
    (sum, variant) => sum + variant.stockQuantity,
    0,
  );

  if (total <= 0) return 'out_of_stock';
  if (
    total <= LOW_STOCK_LIMIT ||
    variants.some((variant) => variant.stockQuantity <= 3)
  ) {
    return 'low_stock';
  }

  return 'in_stock';
}

@Injectable()
export class AdminProductsService {
  constructor(
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    @InjectRepository(ProductVariant)
    private readonly variants: Repository<ProductVariant>,
    @InjectRepository(ProductImage)
    private readonly images: Repository<ProductImage>,
    private readonly dataSource: DataSource,
    private readonly newsletter: NewsletterService,
  ) {}

  async list(dto: AdminListProductsDto): Promise<{
    items: AdminProductListItem[];
    total: number;
    page: number;
    limit: number;
  }> {
    const query = this.products.createQueryBuilder('p');

    if (dto.q?.trim()) {
      query.andWhere(
        `(p.name ILIKE :q OR p.slug ILIKE :q OR EXISTS (
          SELECT 1 FROM product_variants sv
          WHERE sv.product_id = p.id AND sv.sku ILIKE :q
        ))`,
        { q: `%${dto.q.trim().replace(/[%_]/g, '\\$&')}%` },
      );
    }

    if (dto.status) {
      query.andWhere('p.status = :status', { status: dto.status });
    }

    if (dto.lowStock) {
      query.andWhere(
        `((SELECT COALESCE(SUM(v.stock_quantity), 0) FROM product_variants v
           WHERE v.product_id = p.id) <= :limit
          OR EXISTS (SELECT 1 FROM product_variants v
           WHERE v.product_id = p.id AND v.stock_quantity <= 3))`,
        { limit: LOW_STOCK_LIMIT },
      );
    }

    if (dto.outOfStock) {
      query.andWhere(
        `NOT EXISTS (
          SELECT 1 FROM product_variants v
           WHERE v.product_id = p.id AND v.stock_quantity > 0
        )`,
      );
    }

    if (dto.ordenar === 'nome') {
      query.orderBy('p.name', 'ASC');
    } else {
      query.orderBy('p.created_at', 'DESC');
    }

    const total = await query.getCount();

    query
      .offset((dto.page - 1) * dto.limit)
      .limit(dto.limit);

    const rows = await query.getMany();
    const ids = rows.map((row) => row.id);
    const [allVariants, allImages] =
      ids.length > 0
        ? await Promise.all([
            this.variants.find({ where: { productId: In(ids) } }),
            this.images.find({
              where: { productId: In(ids) },
              order: { position: 'ASC' },
            }),
          ])
        : [[], []];

    const items = rows.map((row) => {
      const productVariants = allVariants.filter(
        (variant) => variant.productId === row.id,
      );
      const cover = allImages.find((image) => image.productId === row.id);

      return {
        id: row.id,
        slug: row.slug,
        name: row.name,
        category: row.category,
        priceCents: row.priceCents,
        compareAtPriceCents: row.compareAtPriceCents,
        isFeatured: row.isFeatured,
        status: row.status,
        stockStatus: stockStatusFor(productVariants),
        stockTotal: productVariants.reduce(
          (sum, variant) => sum + variant.stockQuantity,
          0,
        ),
        variantCount: productVariants.length,
        imageUrl: cover?.url ?? null,
        updatedAt: row.updatedAt.toISOString(),
      };
    });

    return { items, total, page: dto.page, limit: dto.limit };
  }

  async detail(id: string): Promise<AdminProductDetail> {
    const product = await this.products.findOne({ where: { id } });

    if (!product) throw new NotFoundException('Produto não encontrado.');

    const [variants, images] = await Promise.all([
      this.variants.find({
        where: { productId: id },
        order: { size: 'ASC' },
      }),
      this.images.find({
        where: { productId: id },
        order: { position: 'ASC' },
      }),
    ]);

    return this.toDetail(product, variants, images);
  }

  async create(dto: CreateProductDto): Promise<AdminProductDetail> {
    if (
      dto.compareAtPriceCents !== null &&
      dto.compareAtPriceCents !== undefined &&
      dto.compareAtPriceCents <= dto.priceCents
    ) {
      throw new BadRequestException(
        'O preço original precisa ser maior que o preço com desconto.',
      );
    }

    try {
      const createdId = await this.dataSource.transaction(async (manager) => {
        const productRepo = manager.getRepository(Product);

        const slug = await this.resolveSlug(
          dto.slug ?? slugify(dto.name),
          null,
          manager,
        );
        const status = dto.status ?? 'active';
        const product = productRepo.create({
          slug,
          name: dto.name.trim(),
          description: dto.description?.trim() ?? '',
          category: dto.category,
          priceCents: dto.priceCents,
          compareAtPriceCents: dto.compareAtPriceCents ?? null,
          isFeatured: dto.isFeatured ?? false,
          isActive: status === 'active',
          status,
        });

        const saved = await productRepo.save(product);
        const savedVariants = await this.saveVariants(
          manager,
          saved.id,
          slug,
          dto.variants,
        );

        await this.saveImages(
          manager,
          saved.id,
          dto.images ?? [],
          savedVariants,
        );

        return saved.id;
      });

      const detail = await this.detail(createdId);

      if (dto.sendToNewsletter && detail.status === 'active') {
        await this.newsletter.queueProductAnnouncement(createdId);
      }

      return detail;
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      if (isUniqueViolation(error)) {
        throw new ConflictException('Já existe um produto ou SKU com esses dados.');
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateProductDto): Promise<AdminProductDetail> {
    try {
      const wasAvailable = await this.dataSource.transaction(async (manager) => {
        const locked = (await manager.query(
          `SELECT id FROM products WHERE id = $1 FOR UPDATE`,
          [id],
        )) as { id: string }[];

        if (!locked[0]) throw new NotFoundException('Produto não encontrado.');

        const productRepo = manager.getRepository(Product);
        const product = await productRepo.findOne({ where: { id } });

        if (!product) throw new NotFoundException('Produto não encontrado.');

        const currentVariants = await manager
          .getRepository(ProductVariant)
          .find({ where: { productId: id } });
        const wasAvailable =
          product.status === 'active' &&
          product.isActive &&
          currentVariants.some((variant) => variant.stockQuantity > 0);

        const nextName = dto.name?.trim() ?? product.name;
        const nextSlug =
          dto.slug !== undefined
            ? await this.resolveSlug(dto.slug, id, manager)
            : product.slug;
        const nextStatus = dto.status ?? product.status;
        const nextPrice = dto.priceCents ?? product.priceCents;
        const nextCompare =
          dto.compareAtPriceCents !== undefined
            ? dto.compareAtPriceCents
            : product.compareAtPriceCents;

        if (nextCompare !== null && nextCompare <= nextPrice) {
          throw new BadRequestException(
            'O preço original precisa ser maior que o preço com desconto.',
          );
        }

        product.name = nextName;
        product.slug = nextSlug;
        product.description = dto.description?.trim() ?? product.description;
        product.category = dto.category ?? product.category;
        product.priceCents = nextPrice;
        product.compareAtPriceCents = nextCompare;
        product.isFeatured = dto.isFeatured ?? product.isFeatured;
        product.status = nextStatus;
        product.isActive = nextStatus === 'active';

        await productRepo.save(product);

        let savedVariants: ProductVariant[];

        if (dto.variants) {
          savedVariants = await this.saveVariants(
            manager,
            id,
            nextSlug,
            dto.variants,
          );
        } else {
          savedVariants = await manager
            .getRepository(ProductVariant)
            .find({ where: { productId: id } });
        }

        if (dto.images) {
          await manager.getRepository(ProductImage).delete({ productId: id });
          await this.saveImages(manager, id, dto.images, savedVariants);
        }

        return wasAvailable;
      });

      const detail = await this.detail(id);
      const isAvailable =
        detail.status === 'active' &&
        detail.variants.some((variant) => variant.stockQuantity > 0);

      if (!wasAvailable && isAvailable) {
        await this.notifyRestock(id);
      }

      return detail;
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      if (error instanceof NotFoundException) throw error;
      if (isUniqueViolation(error)) {
        throw new ConflictException('Já existe um produto ou SKU com esses dados.');
      }
      throw error;
    }
  }

  async archive(id: string): Promise<AdminProductDetail> {
    const product = await this.products.findOne({ where: { id } });

    if (!product) throw new NotFoundException('Produto não encontrado.');

    product.status = 'archived';
    product.isActive = false;
    await this.products.save(product);

    return this.detail(id);
  }

  async restock(
    id: string,
    dto: RestockProductDto,
  ): Promise<{ product: AdminProductDetail; notifiedAlerts: number }> {
    const seen = new Set<string>();

    for (const item of dto.items) {
      if (seen.has(item.id)) {
        throw new BadRequestException('Variante repetida na reposição.');
      }
      seen.add(item.id);
    }

    const wasAvailable = await this.dataSource.transaction(async (manager) => {
      const productRows = (await manager.query(
        `SELECT id, status, is_active AS "isActive"
           FROM products
          WHERE id = $1
          FOR UPDATE`,
        [id],
      )) as { id: string; status: ProductStatus; isActive: boolean }[];
      const product = productRows[0];

      if (!product) throw new NotFoundException('Produto não encontrado.');

      const beforeRows = (await manager.query(
        `SELECT EXISTS(
           SELECT 1 FROM product_variants
            WHERE product_id = $1 AND stock_quantity > 0
         ) AS "hasStock"`,
        [id],
      )) as { hasStock: boolean }[];
      const hadStock = Boolean(beforeRows[0]?.hasStock);

      for (const item of dto.items) {
        const updated = returningRows(
          await manager.query(
            `UPDATE product_variants
                SET stock_quantity = stock_quantity + $3
              WHERE id = $1 AND product_id = $2
                AND stock_quantity <= 1000000 - $3
              RETURNING id`,
            [item.id, id, item.quantity],
          ),
        ) as { id: string }[];

        if (updated.length === 0) {
          const exists = (await manager.query(
            `SELECT 1 FROM product_variants
              WHERE id = $1 AND product_id = $2
              LIMIT 1`,
            [item.id, id],
          )) as unknown[];

          if (exists.length === 0) {
            throw new BadRequestException('Variante inválida para este produto.');
          }

          throw new BadRequestException(
            'Limite máximo de estoque atingido para uma variante.',
          );
        }
      }

      return product.status === 'active' && product.isActive && hadStock;
    });

    const product = await this.detail(id);
    const isAvailable =
      product.status === 'active' &&
      product.variants.some((variant) => variant.stockQuantity > 0);
    const notifiedAlerts =
      !wasAvailable && isAvailable ? await this.notifyRestock(id) : 0;

    return { product, notifiedAlerts };
  }

  /**
   * Permanently removes a product only when it has no order history. Products
   * sold before must be archived instead, so orders and reviews stay intact.
   */
  async remove(id: string): Promise<{ deleted: true }> {
    await this.dataSource.transaction(async (manager) => {
      const rows = (await manager.query(
        `SELECT id FROM products WHERE id = $1 FOR UPDATE`,
        [id],
      )) as { id: string }[];

      if (!rows[0]) throw new NotFoundException('Produto não encontrado.');

      // Serialize with checkout stock updates before checking order history.
      await manager.query(
        `SELECT id FROM product_variants WHERE product_id = $1 FOR UPDATE`,
        [id],
      );

      const orderRows = (await manager.query(
        `SELECT 1 FROM order_items WHERE product_id = $1 LIMIT 1`,
        [id],
      )) as unknown[];

      if (orderRows.length > 0) {
        throw new ConflictException(
          'Este produto já está em pedidos e não pode ser apagado. Arquive-o para tirá-lo da loja sem perder o histórico.',
        );
      }

      await manager.query(`DELETE FROM products WHERE id = $1`, [id]);
    });

    return { deleted: true };
  }

  private async notifyRestock(productId: string): Promise<number> {
    try {
      return await this.newsletter.notifyBackInStock(productId);
    } catch (error) {
      logEvent('warn', 'back_in_stock_notify_failed', {
        productId,
        error: error instanceof Error ? error.name : 'error',
      });
      return 0;
    }
  }

  private async resolveSlug(
    raw: string,
    ignoreId: string | null,
    manager: DataSource['manager'],
  ): Promise<string> {
    const base = slugify(raw) || 'produto';
    const repo = manager.getRepository(Product);

    for (let attempt = 0; attempt < 100; attempt += 1) {
      const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
      const existing = await repo.findOne({ where: { slug: candidate } });

      if (!existing || existing.id === ignoreId) return candidate;
    }

    throw new ConflictException('Não foi possível gerar um slug único.');
  }

  private async saveVariants(
    manager: DataSource['manager'],
    productId: string,
    slug: string,
    variants: AdminVariantDto[],
  ): Promise<ProductVariant[]> {
    const repo = manager.getRepository(ProductVariant);
    const existing = await repo.find({ where: { productId } });
    const existingById = new Map(existing.map((variant) => [variant.id, variant]));
    const keepIds = new Set<string>();
    const result: ProductVariant[] = [];
    const usedSkus = new Set<string>();

    for (const [index, dto] of variants.entries()) {
      const colorHex = dto.colorHex?.trim() || null;
      const baseSku = (
        dto.sku?.trim() ||
        `ZEN-${skuPart(slug)}-${dto.size.toUpperCase()}-${skuPart(dto.colorName)}-${index + 1}`
      )
        .toUpperCase()
        .slice(0, 64);
      let sku = baseSku;
      let suffix = 2;

      while (usedSkus.has(sku)) {
        const tail = `-${suffix}`;
        sku = `${baseSku.slice(0, 64 - tail.length)}${tail}`;
        suffix += 1;
      }
      usedSkus.add(sku);

      const current = dto.id ? existingById.get(dto.id) : undefined;

      if (dto.id && (!current || current.productId !== productId)) {
        throw new ConflictException('Variante inválida para este produto.');
      }

      const variant = current ?? repo.create({ productId });

      variant.size = dto.size;
      variant.colorName = dto.colorName.trim();
      variant.colorHex = colorHex;
      variant.sku = sku;
      variant.stockQuantity = dto.stockQuantity;

      const saved = await repo.save(variant);

      if (saved.id) keepIds.add(saved.id);
      result.push(saved);
    }

    const removeIds = existing
      .filter((variant) => !keepIds.has(variant.id))
      .map((variant) => variant.id);

    if (removeIds.length > 0) {
      // Cart items and favorites cascade from the deleted variants.
      await repo.delete({ id: In(removeIds) });
    }

    return result;
  }

  private async saveImages(
    manager: DataSource['manager'],
    productId: string,
    images: AdminImageDto[],
    variants: ProductVariant[],
  ): Promise<void> {
    const repo = manager.getRepository(ProductImage);

    for (const [position, dto] of images.entries()) {
      const matched = dto.colorName
        ? variants.find((variant) => sameColor(variant.colorName, dto.colorName as string))
        : undefined;

      await repo.save(
        repo.create({
          productId,
          variantId: matched?.id ?? null,
          url: dto.url,
          alt: dto.alt?.trim().slice(0, 160) ?? '',
          position,
        }),
      );
    }
  }

  private toDetail(
    product: Product,
    variants: ProductVariant[],
    images: ProductImage[],
  ): AdminProductDetail {
    const colorByVariant = new Map(
      variants.map((variant) => [variant.id, variant.colorName]),
    );

    return {
      id: product.id,
      slug: product.slug,
      name: product.name,
      description: product.description,
      category: product.category,
      priceCents: product.priceCents,
      compareAtPriceCents: product.compareAtPriceCents,
      isFeatured: product.isFeatured,
      status: product.status,
      stockStatus: stockStatusFor(variants),
      variants: variants.map((variant) => ({
        id: variant.id,
        size: variant.size,
        colorName: variant.colorName,
        colorHex: variant.colorHex,
        sku: variant.sku,
        stockQuantity: variant.stockQuantity,
      })),
      images: images.map((image) => ({
        id: image.id,
        url: image.url,
        alt: image.alt,
        position: image.position,
        colorName: image.variantId
          ? (colorByVariant.get(image.variantId) ?? null)
          : null,
      })),
      createdAt: product.createdAt.toISOString(),
      updatedAt: product.updatedAt.toISOString(),
    };
  }
}
