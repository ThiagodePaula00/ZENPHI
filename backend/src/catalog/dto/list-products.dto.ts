import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Min } from 'class-validator';

import {
  PRODUCT_CATEGORIES,
  PRODUCT_SIZES,
  type ProductCategory,
  type ProductSize,
} from '../../database/enums.js';

export const PRODUCT_ORDERS = ['recentes', 'preco-asc', 'preco-desc'] as const;

export type ProductOrder = (typeof PRODUCT_ORDERS)[number];

function toBoolean({ value }: { value: unknown }): unknown {
  if (value === 'true' || value === true) return true;
  if (value === 'false' || value === false) return false;

  return value;
}

export class ListProductsDto {
  @IsOptional()
  @IsIn([...PRODUCT_CATEGORIES])
  categoria?: ProductCategory;

  @IsOptional()
  @IsIn([...PRODUCT_SIZES])
  tamanho?: ProductSize;

  @IsOptional()
  @IsString()
  @Length(1, 40)
  cor?: string;

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  destaque?: boolean;

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  promo?: boolean;

  @IsOptional()
  @IsIn([...PRODUCT_ORDERS])
  ordenar: ProductOrder = 'recentes';

  @IsOptional()
  @Transform(({ value }) => {
    const parsed = Number(value);

    if (!Number.isFinite(parsed) || parsed < 1) return value;

    return Math.floor(parsed);
  })
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Transform(({ value }) => {
    const parsed = Number(value);

    if (!Number.isFinite(parsed)) return value;

    return Math.min(60, Math.max(1, Math.floor(parsed)));
  })
  @IsInt()
  @Min(1)
  limit = 24;
}
