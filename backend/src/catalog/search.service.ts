import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { ProductVariant } from '../database/entities/product-variant.entity.js';
import { Product } from '../database/entities/product.entity.js';
import type { SearchProductsDto } from './dto/search-products.dto.js';
import {
  colorsMatch,
  parseSearchQuery,
  scoreProductName,
} from './product-search.js';
import { ProductsService, type ProductListItem } from './products.service.js';

export type SearchResult = {
  items: ProductListItem[];
  total: number;
  page: number;
  limit: number;
  color: string | null;
};

/**
 * Catalog text search. Small catalog: products are scored in memory with
 * normalized tokens, optional color filter and typo tolerance.
 */
@Injectable()
export class SearchService {
  constructor(
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    @InjectRepository(ProductVariant)
    private readonly variants: Repository<ProductVariant>,
    private readonly catalog: ProductsService,
  ) {}

  async search(input: SearchProductsDto): Promise<SearchResult> {
    const rows = await this.products.find({
      where: { status: 'active', isActive: true },
      select: {
        id: true,
        name: true,
        category: true,
        priceCents: true,
        compareAtPriceCents: true,
        isFeatured: true,
        createdAt: true,
      },
    });

    if (rows.length === 0) {
      return { items: [], total: 0, page: input.page, limit: input.limit, color: null };
    }

    const variants = await this.variants.find({
      where: { productId: In(rows.map((row) => row.id)) },
      select: {
        productId: true,
        colorName: true,
        size: true,
        stockQuantity: true,
      },
    });
    const knownColors = Array.from(new Set(variants.map((v) => v.colorName)));
    const parsed = parseSearchQuery(input.q, knownColors);

    if (!parsed.color && parsed.terms.length === 0) {
      return { items: [], total: 0, page: input.page, limit: input.limit, color: null };
    }

    const colorsByProduct = new Map<string, string[]>();
    const sizesByProduct = new Map<string, Set<string>>();

    for (const variant of variants) {
      const list = colorsByProduct.get(variant.productId) ?? [];

      list.push(variant.colorName);
      colorsByProduct.set(variant.productId, list);

      if (variant.stockQuantity > 0) {
        const sizes = sizesByProduct.get(variant.productId) ?? new Set<string>();

        sizes.add(variant.size);
        sizesByProduct.set(variant.productId, sizes);
      }
    }

    const scored: {
      id: string;
      score: number;
      featured: number;
      time: number;
      price: number;
    }[] = [];

    for (const row of rows) {
      if (input.categoria && row.category !== input.categoria) continue;

      if (
        input.destaque !== undefined &&
        row.isFeatured !== input.destaque
      ) {
        continue;
      }

      if (input.promo === true && row.compareAtPriceCents === null) continue;
      if (input.promo === false && row.compareAtPriceCents !== null) continue;

      if (input.tamanho) {
        const sizes = sizesByProduct.get(row.id);

        if (!sizes?.has(input.tamanho)) continue;
      }

      if (parsed.color) {
        const colors = colorsByProduct.get(row.id) ?? [];

        if (!colors.some((color) => colorsMatch(color, parsed.color as string))) {
          continue;
        }
      }

      const score = scoreProductName(row.name, parsed.terms);

      if (score === null) continue;

      scored.push({
        id: row.id,
        score,
        featured: row.isFeatured ? 0 : 1,
        time: new Date(row.createdAt).getTime(),
        price: row.priceCents,
      });
    }

    if (input.ordenar === 'preco-asc') {
      scored.sort(
        (a, b) =>
          a.price - b.price ||
          a.score - b.score ||
          a.featured - b.featured ||
          b.time - a.time,
      );
    } else if (input.ordenar === 'preco-desc') {
      scored.sort(
        (a, b) =>
          b.price - a.price ||
          a.score - b.score ||
          a.featured - b.featured ||
          b.time - a.time,
      );
    } else {
      scored.sort(
        (a, b) =>
          a.score - b.score || a.featured - b.featured || b.time - a.time,
      );
    }

    const total = scored.length;
    const start = (input.page - 1) * input.limit;
    const ids = scored
      .slice(start, start + input.limit)
      .map((entry) => entry.id);
    const items = await this.catalog.listPublicByIds(ids);

    return {
      items,
      total,
      page: input.page,
      limit: input.limit,
      color: parsed.color,
    };
  }
}
