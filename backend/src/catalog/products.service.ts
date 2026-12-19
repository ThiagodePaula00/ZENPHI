import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { ProductImage } from '../database/entities/product-image.entity.js';
import { Product } from '../database/entities/product.entity.js';
import { ProductVariant } from '../database/entities/product-variant.entity.js';
import {
  PRODUCT_SIZES,
  type ProductCategory,
  type ProductSize,
} from '../database/enums.js';
import type { ListProductsDto } from './dto/list-products.dto.js';

export type ProductVariantSummary = {
  id: string;
  size: ProductSize;
  colorName: string;
  colorHex: string | null;
  stockQuantity: number;
};

export type ProductListItem = {
  id: string;
  slug: string;
  name: string;
  category: ProductCategory;
  priceCents: number;
  compareAtPriceCents: number | null;
  isFeatured: boolean;
  imageUrl: string | null;
  imageAlt: string;
  images: { url: string; alt: string; colorName: string | null }[];
  sizes: ProductSize[];
  colors: { name: string; hex: string | null }[];
  hasStock: boolean;
  variants: ProductVariantSummary[];
};

export type ProductDetail = Omit<ProductListItem, 'variants'> & {
  description: string;
  variants: (ProductVariantSummary & { sku: string })[];
};

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    @InjectRepository(ProductVariant)
    private readonly variants: Repository<ProductVariant>,
    @InjectRepository(ProductImage)
    private readonly images: Repository<ProductImage>,
  ) {}

  async list(dto: ListProductsDto): Promise<{
    items: ProductListItem[];
    total: number;
    page: number;
    limit: number;
  }> {
    const query = this.products
      .createQueryBuilder('p')
      .where("p.status = 'active' AND p.is_active = true");

    if (dto.categoria) {
      query.andWhere('p.category = :categoria', { categoria: dto.categoria });
    }

    if (dto.destaque !== undefined) {
      query.andWhere('p.is_featured = :destaque', { destaque: dto.destaque });
    }

    if (dto.promo === true) {
      query.andWhere('p.compare_at_price_cents IS NOT NULL');
    }

    if (dto.promo === false) {
      query.andWhere('p.compare_at_price_cents IS NULL');
    }

    if (dto.tamanho || dto.cor) {
      const conditions = ['v.product_id = p.id', 'v.stock_quantity > 0'];
      const parameters: Record<string, string> = {};

      if (dto.tamanho) {
        conditions.push('v.size = :tamanho');
        parameters.tamanho = dto.tamanho;
      }

      if (dto.cor) {
        conditions.push('lower(v.color_name) = lower(:cor)');
        parameters.cor = dto.cor;
      }

      query.andWhere(
        `EXISTS (SELECT 1 FROM product_variants v WHERE ${conditions.join(' AND ')})`,
        parameters,
      );
    }

    if (dto.ordenar === 'preco-asc') {
      query.orderBy('p.price_cents', 'ASC').addOrderBy('p.created_at', 'DESC');
    } else if (dto.ordenar === 'preco-desc') {
      query.orderBy('p.price_cents', 'DESC').addOrderBy('p.created_at', 'DESC');
    } else {
      query.orderBy('p.created_at', 'DESC');
    }

    const total = await query.getCount();

    query
      .offset((dto.page - 1) * dto.limit)
      .limit(dto.limit);

    const rows = await query.getMany();
    const items = await this.withVariants(rows);

    return { items, total, page: dto.page, limit: dto.limit };
  }

  async findBySlug(slug: string): Promise<ProductDetail> {
    const product = await this.products.findOne({
      where: { slug, status: 'active', isActive: true },
    });

    if (!product) {
      throw new NotFoundException('Produto não encontrado');
    }

    const [variants, images] = await Promise.all([
      this.variants.find({
        where: { productId: product.id },
        order: { size: 'ASC' },
      }),
      this.images.find({
        where: { productId: product.id },
        order: { position: 'ASC' },
      }),
    ]);

    const base = this.toListItem(product, variants, images);

    return {
      ...base,
      description: product.description,
      variants: variants.map((variant) => ({
        id: variant.id,
        size: variant.size,
        colorName: variant.colorName,
        colorHex: variant.colorHex,
        sku: variant.sku,
        stockQuantity: variant.stockQuantity,
      })),
    };
  }

  /** Id of an active, visible product by slug, or null. */
  async findActiveId(slug: string): Promise<string | null> {
    const product = await this.products.findOne({
      where: { slug, status: 'active', isActive: true },
      select: { id: true },
    });

    return product?.id ?? null;
  }

  /**
   * Public card DTOs for the given ids, keeping the requested order and only
   * active/visible products. Used to hydrate recently viewed ids.
   */
  async listPublicByIds(ids: string[]): Promise<ProductListItem[]> {
    if (ids.length === 0) return [];

    const rows = await this.products.find({
      where: { id: In(ids), status: 'active', isActive: true },
    });
    const items = await this.withVariants(rows);
    const byId = new Map(items.map((item) => [item.id, item]));

    return ids
      .map((id) => byId.get(id))
      .filter((item): item is ProductListItem => Boolean(item));
  }

  private async withVariants(
    rows: Product[],
  ): Promise<ProductListItem[]> {
    if (rows.length === 0) return [];

    const ids = rows.map((row) => row.id);

    const [variants, images] = await Promise.all([
      this.variants.find({
        where: { productId: In(ids) },
        order: { size: 'ASC' },
      }),
      this.images.find({
        where: { productId: In(ids) },
        order: { position: 'ASC' },
      }),
    ]);

    return rows.map((row) =>
      this.toListItem(
        row,
        variants.filter((variant) => variant.productId === row.id),
        images.filter((image) => image.productId === row.id),
      ),
    );
  }

  private toImageList(
    images: ProductImage[],
    variants: ProductVariant[],
  ): { url: string; alt: string; colorName: string | null }[] {
    const colorByVariant = new Map(
      variants.map((variant) => [variant.id, variant.colorName]),
    );

    return images.map((image) => ({
      url: image.url,
      alt: image.alt,
      colorName: image.variantId
        ? (colorByVariant.get(image.variantId) ?? null)
        : null,
    }));
  }

  private toListItem(
    product: Product,
    variants: ProductVariant[],
    images: ProductImage[],
  ): ProductListItem {
    const withStock = variants.filter(
      (variant) => variant.stockQuantity > 0,
    );

    const sizes = PRODUCT_SIZES.filter((size) =>
      withStock.some((variant) => variant.size === size),
    );

    const colors: { name: string; hex: string | null }[] = [];

    for (const variant of withStock) {
      const exists = colors.some(
        (color) =>
          color.name.toLocaleLowerCase('pt-BR') ===
          variant.colorName.toLocaleLowerCase('pt-BR'),
      );

      if (!exists) {
        colors.push({ name: variant.colorName, hex: variant.colorHex });
      }
    }

    return {
      id: product.id,
      slug: product.slug,
      name: product.name,
      category: product.category,
      priceCents: product.priceCents,
      compareAtPriceCents: product.compareAtPriceCents,
      isFeatured: product.isFeatured,
      imageUrl: images[0]?.url ?? null,
      imageAlt: images[0]?.alt ?? product.name,
      images: this.toImageList(images, variants),
      sizes: [...sizes],
      colors,
      hasStock: withStock.length > 0,
      variants: variants.map((variant) => ({
        id: variant.id,
        size: variant.size,
        colorName: variant.colorName,
        colorHex: variant.colorHex,
        stockQuantity: variant.stockQuantity,
      })),
    };
  }
}
