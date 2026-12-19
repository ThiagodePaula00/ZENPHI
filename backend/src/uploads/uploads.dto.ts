import { IsIn, IsOptional } from 'class-validator';

export class UploadImageDto {
  @IsOptional()
  @IsIn(['default', 'cutout'], { message: 'Modo de imagem inválido.' })
  mode?: 'default' | 'cutout';
}
