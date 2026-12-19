import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { CartModule } from './cart/cart.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { databaseOptions } from './config/typeorm.js';
import { EmailModule } from './email/email.module.js';
import { FavoritesModule } from './favorites/favorites.module.js';
import { HomeModule } from './home/home.module.js';
import { JobsModule } from './queue/jobs.module.js';
import { QueueModule } from './queue/queue.module.js';
import { RedisModule } from './redis/redis.module.js';
import { UploadsModule } from './uploads/uploads.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({ useFactory: databaseOptions }),
    RedisModule,
    CatalogModule,
    AuthModule,
    CartModule,
    FavoritesModule,
    UploadsModule,
    HomeModule,
    QueueModule,
    EmailModule,
    JobsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
