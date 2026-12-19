import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthModule } from '../auth/auth.module.js';
import { HomeBanner } from '../database/entities/home-banner.entity.js';
import { HomeFavoriteProduct } from '../database/entities/home-favorite-product.entity.js';
import { HomeHeroSlide } from '../database/entities/home-hero-slide.entity.js';
import { HomeShowcaseItem } from '../database/entities/home-showcase-item.entity.js';
import { ProductImage } from '../database/entities/product-image.entity.js';
import { ProductVariant } from '../database/entities/product-variant.entity.js';
import { Product } from '../database/entities/product.entity.js';
import { AdminHomeController, HomeController } from './home.controller.js';
import { HomeService } from './home.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      HomeHeroSlide,
      HomeBanner,
      HomeShowcaseItem,
      HomeFavoriteProduct,
      Product,
      ProductVariant,
      ProductImage,
    ]),
    AuthModule,
  ],
  controllers: [HomeController, AdminHomeController],
  providers: [HomeService],
})
export class HomeModule {}
