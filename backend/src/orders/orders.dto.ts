import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

import {
  ORDER_STATUSES,
  PAYMENT_METHODS,
  type OrderStatus,
  type PaymentMethod,
} from '../database/enums.js';

function digitsOnly(value: unknown): unknown {
  return typeof value === 'string' ? value.replace(/[\s-]/g, '') : value;
}

export class CardDto {
  @Transform(({ value }) => digitsOnly(value))
  @IsString({ message: 'Número do cartão inválido.' })
  @Matches(/^\d{13,19}$/, { message: 'Número do cartão inválido.' })
  number!: string;

  @IsString({ message: 'Informe o nome impresso no cartão.' })
  @Length(2, 120, { message: 'Nome no cartão inválido.' })
  holderName!: string;

  @Type(() => Number)
  @IsInt({ message: 'Mês de validade inválido.' })
  @Min(1, { message: 'Mês de validade inválido.' })
  @Max(12, { message: 'Mês de validade inválido.' })
  expMonth!: number;

  @Type(() => Number)
  @IsInt({ message: 'Ano de validade inválido.' })
  @Min(2024, { message: 'Ano de validade inválido.' })
  @Max(2100, { message: 'Ano de validade inválido.' })
  expYear!: number;

  @Transform(({ value }) => digitsOnly(value))
  @IsString({ message: 'Código de segurança inválido.' })
  @Matches(/^\d{3,4}$/, { message: 'Código de segurança inválido.' })
  cvv!: string;
}

export class CheckoutDto {
  @IsEnum(PAYMENT_METHODS, { message: 'Método de pagamento inválido.' })
  method!: PaymentMethod;

  @IsOptional()
  @ValidateNested()
  @Type(() => CardDto)
  card?: CardDto;

  @IsOptional()
  @IsString()
  @Length(3, 40, { message: 'Cupom inválido.' })
  @Matches(/^[A-Za-z0-9_-]+$/, { message: 'Cupom inválido.' })
  couponCode?: string;

  @IsOptional()
  @IsUUID('4', { message: 'Variação inválida.' })
  buyNowVariantId?: string;
}

export class CouponPreviewDto {
  @IsString({ message: 'Cupom inválido.' })
  @Length(3, 40, { message: 'Cupom inválido.' })
  @Matches(/^[A-Za-z0-9_-]+$/, { message: 'Cupom inválido.' })
  code!: string;

  @IsOptional()
  @IsUUID('4', { message: 'Variação inválida.' })
  buyNowVariantId?: string;
}

export class PayOrderDto {
  @IsOptional()
  @IsEnum(PAYMENT_METHODS, { message: 'Método de pagamento inválido.' })
  method?: PaymentMethod;

  @IsOptional()
  @ValidateNested()
  @Type(() => CardDto)
  card?: CardDto;
}

export class CreateOrderMessageDto {
  @IsString({ message: 'Mensagem inválida.' })
  @Length(1, 2000, {
    message: 'A mensagem deve ter entre 1 e 2000 caracteres.',
  })
  body!: string;
}

export class AdminListOrdersDto {
  @IsOptional()
  @IsString()
  @Length(1, 100, { message: 'Busca inválida.' })
  q?: string;

  @IsOptional()
  @IsEnum(ORDER_STATUSES, { message: 'Status inválido.' })
  status?: OrderStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Página inválida.' })
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Limite inválido.' })
  @Min(1)
  @Max(50)
  limit = 10;
}
