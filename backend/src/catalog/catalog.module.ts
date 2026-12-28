import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthModule } from '../auth/auth.module.js';
import { ProductImage } from '../database/entities/product-image.entity.js';
import { ProductVariant } from '../database/entities/product-variant.entity.js';
import { Product } from '../database/entities/product.entity.js';
import { PromotionsModule } from '../promotions/promotions.module.js';
import { AdminProductsController } from './admin-products.controller.js';
import { AdminProductsService } from './admin-products.service.js';
import { CategoriesController } from './categories.controller.js';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';
import { RecentProductsService } from './recent-products.service.js';
import { SearchService } from './search.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Product, ProductVariant, ProductImage]),
    AuthModule,
    PromotionsModule,
  ],
  controllers: [
    ProductsController,
    CategoriesController,
    AdminProductsController,
  ],
  providers: [
    ProductsService,
    AdminProductsService,
    RecentProductsService,
    SearchService,
  ],
  exports: [ProductsService, SearchService],
})
export class CatalogModule {}
