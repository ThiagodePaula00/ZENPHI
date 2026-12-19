import { Controller, Get } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Product } from '../database/entities/product.entity.js';
import {
  CATEGORY_LABELS,
  PRODUCT_CATEGORIES,
  type ProductCategory,
} from '../database/enums.js';

@Controller('categories')
export class CategoriesController {
  constructor(
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
  ) {}

  @Get()
  async list() {
    const rows: { category: ProductCategory; count: string }[] =
      await this.products
        .createQueryBuilder('p')
        .select('p.category', 'category')
        .addSelect('count(*)', 'count')
        .where("p.status = 'active' AND p.is_active = true")
        .groupBy('p.category')
        .getRawMany();

    return PRODUCT_CATEGORIES.map((value) => ({
      value,
      label: CATEGORY_LABELS[value],
      count: Number(rows.find((row) => row.category === value)?.count ?? 0),
    }));
  }
}
