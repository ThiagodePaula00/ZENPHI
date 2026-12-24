import { Transform } from 'class-transformer';
import { IsIn, IsNumber, IsString, IsUUID, Length, Max, MaxLength, Min } from 'class-validator';

class ReviewContentDto {
  @Transform(({ value }) => typeof value === 'string' ? Number(value) : value)
  @IsNumber({ maxDecimalPlaces: 1 })
  @IsIn([1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5])
  @Min(1)
  @Max(5)
  rating!: number;

  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @Length(1, 2000)
  comment!: string;
}

export class CreateReviewDto extends ReviewContentDto {
  @IsUUID()
  orderItemId!: string;
}

export class UpdateReviewDto extends ReviewContentDto {
  @IsString()
  @MaxLength(4096)
  retainedImages!: string;
}
