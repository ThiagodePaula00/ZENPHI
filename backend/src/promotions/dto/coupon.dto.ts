import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

import { COUPON_DISCOUNT_TYPES, type CouponDiscountType } from '../../database/entities/coupon.entity.js';

function normalizeCode({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim().toUpperCase() : value;
}

const CODE_PATTERN = /^[A-Z0-9_-]+$/;

export class CreateCouponDto {
  @Transform(normalizeCode)
  @IsString()
  @MinLength(3)
  @MaxLength(40)
  @Matches(CODE_PATTERN, {
    message: 'Código inválido. Use letras, números, hífen ou sublinhado.',
  })
  code!: string;

  @IsIn([...COUPON_DISCOUNT_TYPES], { message: 'Tipo de desconto inválido.' })
  discountType!: CouponDiscountType;

  @Type(() => Number)
  @IsInt({ message: 'Valor do desconto inválido.' })
  @Min(1, { message: 'Valor do desconto inválido.' })
  @Max(100_000_000, { message: 'Valor do desconto inválido.' })
  discountValue!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Valor mínimo inválido.' })
  @Min(0)
  @Max(100_000_000)
  minOrderCents?: number;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null && value !== undefined)
  @Type(() => Number)
  @IsInt({ message: 'Limite de usos inválido.' })
  @Min(1)
  @Max(1_000_000)
  maxUses?: number | null;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null && value !== undefined)
  @IsISO8601({}, { message: 'Validade inválida.' })
  expiresAt?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateCouponDto {
  @IsOptional()
  @Transform(normalizeCode)
  @IsString()
  @MinLength(3)
  @MaxLength(40)
  @Matches(CODE_PATTERN, {
    message: 'Código inválido. Use letras, números, hífen ou sublinhado.',
  })
  code?: string;

  @IsOptional()
  @IsIn([...COUPON_DISCOUNT_TYPES], { message: 'Tipo de desconto inválido.' })
  discountType?: CouponDiscountType;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Valor do desconto inválido.' })
  @Min(1, { message: 'Valor do desconto inválido.' })
  @Max(100_000_000, { message: 'Valor do desconto inválido.' })
  discountValue?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Valor mínimo inválido.' })
  @Min(0)
  @Max(100_000_000)
  minOrderCents?: number;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null && value !== undefined)
  @Type(() => Number)
  @IsInt({ message: 'Limite de usos inválido.' })
  @Min(1)
  @Max(1_000_000)
  maxUses?: number | null;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null && value !== undefined)
  @IsISO8601({}, { message: 'Validade inválida.' })
  expiresAt?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
