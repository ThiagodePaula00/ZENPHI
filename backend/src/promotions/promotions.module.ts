import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthModule } from '../auth/auth.module.js';
import { Coupon } from '../database/entities/coupon.entity.js';
import { NewsletterSubscriber } from '../database/entities/newsletter-subscriber.entity.js';
import { StockAlert } from '../database/entities/stock-alert.entity.js';
import { EmailModule } from '../email/email.module.js';
import { AdminCouponsController } from './admin-coupons.controller.js';
import { AdminNewsletterController } from './admin-newsletter.controller.js';
import { CouponsService } from './coupons.service.js';
import { NewsletterController } from './newsletter.controller.js';
import { NewsletterService } from './newsletter.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Coupon, NewsletterSubscriber, StockAlert]),
    AuthModule,
    EmailModule,
  ],
  controllers: [
    NewsletterController,
    AdminCouponsController,
    AdminNewsletterController,
  ],
  providers: [CouponsService, NewsletterService],
  exports: [CouponsService, NewsletterService],
})
export class PromotionsModule {}
