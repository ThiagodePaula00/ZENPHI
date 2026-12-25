import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, QueryFailedError, Repository } from 'typeorm';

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
  UpdateProductDto,
} from './dto/admin-products.dto.js';

const LOW_STOCK_LIMIT = 5;

export type AdminProductListItem = {
  id: string;
  slug: string;
  name: string;
  category: Product['category'];
  priceCents: number;
  compareAtPriceCents: number | null;
  isFeatured: boolean;
  status: ProductStatus;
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
      const hadStock = await this.hasAnyStock(id);

      await this.dataSource.transaction(async (manager) => {
        const productRepo = manager.getRepository(Product);
        const product = await productRepo.findOne({ where: { id } });

        if (!product) throw new NotFoundException('Produto não encontrado.');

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
      });

      const detail = await this.detail(id);
      const hasStock = await this.hasAnyStock(id);

      if (!hadStock && hasStock && detail.status === 'active') {
        await this.newsletter.notifyBackInStock(id);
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

  private async hasAnyStock(productId: string): Promise<boolean> {
    const rows = (await this.dataSource.query(
      `SELECT EXISTS(
         SELECT 1 FROM product_variants
          WHERE product_id = $1 AND stock_quantity > 0
       ) AS "hasStock"`,
      [productId],
    )) as { hasStock: boolean }[];

    return Boolean(rows[0]?.hasStock);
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
