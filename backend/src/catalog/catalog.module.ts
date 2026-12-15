import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ProductImage } from '../database/entities/product-image.entity.js';
import { ProductVariant } from '../database/entities/product-variant.entity.js';
import { Product } from '../database/entities/product.entity.js';
import { CategoriesController } from './categories.controller.js';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Product, ProductVariant, ProductImage])],
  controllers: [ProductsController, CategoriesController],
  providers: [ProductsService],
})
export class CatalogModule {}
