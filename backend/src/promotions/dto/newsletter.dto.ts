import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

function normalizeEmail({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim().toLowerCase() : value;
}

export class SubscribeNewsletterDto {
  @Transform(normalizeEmail)
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254, { message: 'E-mail muito longo.' })
  email!: string;
}

export class UnsubscribeNewsletterDto {
  @IsUUID('4', { message: 'Token de descadastro inválido.' })
  token!: string;
}

export class StockAlertDto {
  @IsUUID('4', { message: 'Produto inválido.' })
  productId!: string;

  @Transform(normalizeEmail)
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254, { message: 'E-mail muito longo.' })
  email!: string;
}

export class AdminListSubscribersDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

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
      ? Math.min(100, Math.max(1, Math.floor(parsed)))
      : 20;
  })
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}
