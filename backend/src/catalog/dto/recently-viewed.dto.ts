import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export const RECENTLY_VIEWED_MAX_LIMIT = 8;

export class RecentlyViewedQueryDto {
  /** Slug used only to filter the final result, never as a Redis key. */
  @IsOptional()
  @IsString()
  @MaxLength(140)
  exclude?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === undefined || value === '' ? RECENTLY_VIEWED_MAX_LIMIT : Number(value),
  )
  @IsInt()
  @Min(1)
  @Max(RECENTLY_VIEWED_MAX_LIMIT)
  limit: number = RECENTLY_VIEWED_MAX_LIMIT;
}
