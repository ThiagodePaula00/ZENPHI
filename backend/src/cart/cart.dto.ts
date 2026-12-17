import { Type } from 'class-transformer';
import { IsInt, IsUUID, Max, Min } from 'class-validator';

export class AddCartItemDto {
  @IsUUID('4', { message: 'Variação inválida.' })
  variantId!: string;

  @Type(() => Number)
  @IsInt({ message: 'Quantidade inválida.' })
  @Min(1, { message: 'Quantidade mínima: 1.' })
  @Max(10, { message: 'Limite de 10 unidades por item.' })
  quantity = 1;
}

export class UpdateCartItemDto {
  @Type(() => Number)
  @IsInt({ message: 'Quantidade inválida.' })
  @Min(1, { message: 'Quantidade mínima: 1.' })
  @Max(10, { message: 'Limite de 10 unidades por item.' })
  quantity!: number;
}
