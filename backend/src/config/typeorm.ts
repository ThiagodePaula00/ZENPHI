import type { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { Product } from '../database/entities/product.entity.js';
import { ProductImage } from '../database/entities/product-image.entity.js';
import { ProductVariant } from '../database/entities/product-variant.entity.js';

export const entities = [Product, ProductVariant, ProductImage];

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
