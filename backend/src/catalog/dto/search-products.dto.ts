import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';

export const SEARCH_MAX_LIMIT = 24;

export class SearchProductsDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 80)
  q!: string;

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
