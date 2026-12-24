import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';

import {
  PRODUCT_CATEGORIES,
  PRODUCT_SIZES,
  type ProductCategory,
  type ProductSize,
} from '../../database/enums.js';
import {
  PRODUCT_ORDERS,
  type ProductOrder,
} from './list-products.dto.js';

export const SEARCH_MAX_LIMIT = 24;

function toBoolean({ value }: { value: unknown }): unknown {
  if (value === 'true' || value === true) return true;
  if (value === 'false' || value === false) return false;

  return value;
}

export class SearchProductsDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 80)
  q!: string;

  @IsOptional()
  @IsIn([...PRODUCT_CATEGORIES])
  categoria?: ProductCategory;

  @IsOptional()
  @IsIn([...PRODUCT_SIZES])
  tamanho?: ProductSize;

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
  ordenar?: ProductOrder;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    const parsed = Number(value);

    if (!Number.isFinite(parsed) || parsed < 1) return value;

    return Math.floor(parsed);
  })
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    const parsed = Number(value);

    if (!Number.isFinite(parsed)) return value;

    return Math.min(SEARCH_MAX_LIMIT, Math.max(1, Math.floor(parsed)));
  })
  @IsInt()
  @Min(1)
  @Max(SEARCH_MAX_LIMIT)
  limit = 24;
}
