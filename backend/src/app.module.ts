import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AgentModule } from './agent/agent.module.js';
import { AppController } from './app.controller.js';
import { AuthModule } from './auth/auth.module.js';
import { CartModule } from './cart/cart.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { RateLimitModule } from './common/rate-limit.module.js';
import { databaseOptions } from './config/typeorm-options.js';
import { EmailModule } from './email/email.module.js';
import { FavoritesModule } from './favorites/favorites.module.js';
import { HealthController } from './health.controller.js';
import { HomeModule } from './home/home.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { PromotionsModule } from './promotions/promotions.module.js';
import { QueueModule } from './queue/queue.module.js';
import { ReturnsModule } from './returns/returns.module.js';
import { ReviewsModule } from './reviews/reviews.module.js';
import { RedisModule } from './redis/redis.module.js';
import { UploadsModule } from './uploads/uploads.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({ useFactory: databaseOptions }),
    RedisModule,
    RateLimitModule,
    CatalogModule,
    AuthModule,
    CartModule,
    FavoritesModule,
    UploadsModule,
    HomeModule,
    OrdersModule,
    ReturnsModule,
    PromotionsModule,
    ReviewsModule,
    QueueModule,
    EmailModule,
    AgentModule,
  ],
  controllers: [AppController, HealthController],
})
export class AppModule {}
