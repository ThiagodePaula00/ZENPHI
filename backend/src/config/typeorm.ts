import type { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { AccountDeletion } from '../database/entities/account-deletion.entity.js';
import { AuthEvent } from '../database/entities/auth-event.entity.js';
import { AuthToken } from '../database/entities/auth-token.entity.js';
import { CartItem } from '../database/entities/cart-item.entity.js';
import { Cart } from '../database/entities/cart.entity.js';
import { Coupon } from '../database/entities/coupon.entity.js';
import { Favorite } from '../database/entities/favorite.entity.js';
import { HomeBanner } from '../database/entities/home-banner.entity.js';
import { HomeFavoriteProduct } from '../database/entities/home-favorite-product.entity.js';
import { HomeHeroSlide } from '../database/entities/home-hero-slide.entity.js';
import { HomeShowcaseItem } from '../database/entities/home-showcase-item.entity.js';
import { NewsletterSubscriber } from '../database/entities/newsletter-subscriber.entity.js';
import { OrderItem } from '../database/entities/order-item.entity.js';
import { OrderMessage } from '../database/entities/order-message.entity.js';
import { OrderReturn } from '../database/entities/order-return.entity.js';
import { OrderReturnItem } from '../database/entities/order-return-item.entity.js';
import { OrderStatusEvent } from '../database/entities/order-status-event.entity.js';
import { Order } from '../database/entities/order.entity.js';
import { PaymentEvent } from '../database/entities/payment-event.entity.js';
import { PaymentRefund } from '../database/entities/payment-refund.entity.js';
import { Payment } from '../database/entities/payment.entity.js';
import { Product } from '../database/entities/product.entity.js';
import { ProductImage } from '../database/entities/product-image.entity.js';
import { ProductVariant } from '../database/entities/product-variant.entity.js';
import { RefreshToken } from '../database/entities/refresh-token.entity.js';
import { StockAlert } from '../database/entities/stock-alert.entity.js';
import { StockReservation } from '../database/entities/stock-reservation.entity.js';
import { User } from '../database/entities/user.entity.js';

export const entities = [
  Product,
  ProductVariant,
  ProductImage,
  User,
  RefreshToken,
  AuthToken,
  AccountDeletion,
  AuthEvent,
  Cart,
  CartItem,
  Favorite,
  Coupon,
  NewsletterSubscriber,
  StockAlert,
  HomeHeroSlide,
  HomeBanner,
  HomeShowcaseItem,
  HomeFavoriteProduct,
  Order,
  OrderItem,
  OrderStatusEvent,
  StockReservation,
  Payment,
  PaymentEvent,
  PaymentRefund,
  OrderMessage,
  OrderReturn,
  OrderReturnItem,
];

const migrations = [
  new URL('../database/migrations/*.js', import.meta.url).pathname,
];

function required(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(
      `Variável de ambiente ${name} não definida. Copie backend/.env.example para backend/.env e preencha.`,
    );
  }

  return value;
}

export function databaseOptions(): TypeOrmModuleOptions {
  return {
    type: 'postgres',
    host: required('POSTGRES_HOST'),
    port: Number(process.env.POSTGRES_PORT ?? 5432),
    username: required('POSTGRES_USER'),
    password: required('POSTGRES_PASSWORD'),
    database: required('POSTGRES_DB'),
    entities,
    migrations,
    synchronize: false,
  };
}

export default new DataSource({
  ...(databaseOptions() as ConstructorParameters<typeof DataSource>[0]),
  entities,
  migrations,
});
