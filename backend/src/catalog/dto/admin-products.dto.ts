import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import {
  PRODUCT_CATEGORIES,
  PRODUCT_SIZES,
  PRODUCT_STATUSES,
  type ProductCategory,
  type ProductSize,
  type ProductStatus,
} from '../../database/enums.js';

export const ADMIN_PRODUCT_ORDERS = ['recentes', 'nome'] as const;
export type AdminProductOrder = (typeof ADMIN_PRODUCT_ORDERS)[number];

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const UPLOAD_URL_PATTERN =
  /^(?:\/uploads|https:\/\/[^\s/$.?#][^\s]*)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;
export const HEX_PATTERN = /^#[0-9a-fA-F]{6}$/;

function toBoolean({ value }: { value: unknown }): unknown {
  if (value === 'true' || value === true) return true;
  if (value === 'false' || value === false) return false;

  return value;
}

function toInt({ value }: { value: unknown }): unknown {
  if (value === '' || value === null || value === undefined) return value;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : value;
}

export class AdminListProductsDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @IsIn([...PRODUCT_STATUSES])
  status?: ProductStatus;

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  lowStock?: boolean;

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  outOfStock?: boolean;

  @IsOptional()
  @IsIn([...ADMIN_PRODUCT_ORDERS])
  ordenar: AdminProductOrder = 'recentes';

  @IsOptional()
  @Transform(({ value }) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : 1;
  })
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Transform(({ value }) => {
    const parsed = Number(value);
    return Number.isFinite(parsed)
      ? Math.min(60, Math.max(1, Math.floor(parsed)))
      : 20;
  })
  @IsInt()
  @Min(1)
  @Max(60)
  limit = 20;
}

export class AdminVariantDto {
  @IsOptional()
  @IsUUID('4')
  id?: string;

  @IsIn([...PRODUCT_SIZES], { message: 'Tamanho inválido.' })
  size!: ProductSize;

  @IsString()
  @MinLength(1)
  @MaxLength(40)
  colorName!: string;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null && value !== '')
  @Matches(HEX_PATTERN, { message: 'Cor hexadecimal inválida.' })
  colorHex?: string | null;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  sku?: string;

  @IsInt()
  @Min(0)
  @Max(1_000_000)
  stockQuantity!: number;
}

export class AdminImageDto {
  @IsString()
  @Matches(UPLOAD_URL_PATTERN, { message: 'Endereço de imagem inválido.' })
  url!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  alt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  colorName?: string | null;
}

export class CreateProductDto {
  @IsString()
  @MinLength(2)
  @MaxLength(140)
  name!: string;

  @IsOptional()
  @IsString()
  @Matches(SLUG_PATTERN, {
    message: 'Slug inválido. Use letras minúsculas, números e hífen.',
  })
  @MaxLength(140)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsIn([...PRODUCT_CATEGORIES], { message: 'Categoria inválida.' })
  category!: ProductCategory;

  @IsInt()
  @Min(0)
  @Max(100_000_000)
  priceCents!: number;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null && value !== undefined)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  compareAtPriceCents?: number | null;

  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;

  @IsOptional()
  @IsIn([...PRODUCT_STATUSES], { message: 'Status inválido.' })
  status?: ProductStatus;

  @IsOptional()
  @IsBoolean()
  sendToNewsletter?: boolean;

  @IsArray()
  @ArrayMinSize(1, { message: 'Informe pelo menos uma variante.' })
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => AdminVariantDto)
  variants!: AdminVariantDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => AdminImageDto)
  images?: AdminImageDto[];
}

export class UpdateProductDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(140)
  name?: string;

  @IsOptional()
  @IsString()
  @Matches(SLUG_PATTERN, {
    message: 'Slug inválido. Use letras minúsculas, números e hífen.',
  })
  @MaxLength(140)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsIn([...PRODUCT_CATEGORIES], { message: 'Categoria inválida.' })
  category?: ProductCategory;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  priceCents?: number;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null && value !== undefined)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  compareAtPriceCents?: number | null;

  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;

  @IsOptional()
  @IsIn([...PRODUCT_STATUSES], { message: 'Status inválido.' })
  status?: ProductStatus;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1, { message: 'Informe pelo menos uma variante.' })
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => AdminVariantDto)
  variants?: AdminVariantDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => AdminImageDto)
  images?: AdminImageDto[];
}

export class AdminProductIdParamDto {
  @IsUUID('4')
  id!: string;
}

export class RestockItemDto {
  @IsUUID('4', { message: 'Variante inválida.' })
  id!: string;

  @IsInt({ message: 'Quantidade inválida.' })
  @Min(1, { message: 'Quantidade inválida.' })
  @Max(1_000_000, { message: 'Quantidade inválida.' })
  quantity!: number;
}

export class RestockProductDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Informe pelo menos uma variante.' })
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => RestockItemDto)
  items!: RestockItemDto[];
}

export { toInt };
