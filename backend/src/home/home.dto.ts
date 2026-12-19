import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import { UPLOAD_URL_PATTERN } from '../catalog/dto/admin-products.dto.js';

// Accepts an internal path or an absolute https URL; blocks javascript:, data:,
// protocol-relative URLs and backslashes.
export const LINK_URL_PATTERN =
  /^(\/(?!\/)[^\s\\]*|https:\/\/[^\s]+)$/;

export class HomeHeroSlideDto {
  @IsString()
  @Matches(UPLOAD_URL_PATTERN, { message: 'Endereço de imagem inválido.' })
  imageUrl!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  alt?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class HomeBannerDto {
  @IsString()
  @Matches(UPLOAD_URL_PATTERN, { message: 'Endereço de imagem inválido.' })
  desktopUrl!: string;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null && value !== '')
  @IsString()
  @Matches(UPLOAD_URL_PATTERN, { message: 'Endereço de imagem inválido.' })
  mobileUrl?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  alt?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class HomeShowcaseItemDto {
  @IsUUID('4', { message: 'Produto inválido.' })
  productId!: string;

  @IsString()
  @Matches(UPLOAD_URL_PATTERN, { message: 'Endereço da imagem cutout inválido.' })
  imageUrl!: string;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null && value !== '')
  @IsString()
  @MaxLength(500)
  @Matches(LINK_URL_PATTERN, { message: 'Link do lançamento inválido.' })
  linkUrl?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class HomeFavoriteProductDto {
  @IsUUID('4', { message: 'Produto inválido.' })
  productId!: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class SaveHomeDto {
  @IsArray()
  @ArrayMaxSize(5, { message: 'O hero aceita até 5 slides.' })
  @ValidateNested({ each: true })
  @Type(() => HomeHeroSlideDto)
  hero!: HomeHeroSlideDto[];

  @IsArray()
  @ArrayMaxSize(5, { message: 'A home aceita até 5 banners.' })
  @ValidateNested({ each: true })
  @Type(() => HomeBannerDto)
  banners!: HomeBannerDto[];

  @IsArray()
  @ArrayMaxSize(5, { message: 'Lançamentos aceitam até 5 itens.' })
  @ValidateNested({ each: true })
  @Type(() => HomeShowcaseItemDto)
  showcase!: HomeShowcaseItemDto[];

  @IsArray()
  @ArrayMaxSize(3, { message: 'Queridinhos aceitam até 3 itens.' })
  @ValidateNested({ each: true })
  @Type(() => HomeFavoriteProductDto)
  favorites!: HomeFavoriteProductDto[];
}
