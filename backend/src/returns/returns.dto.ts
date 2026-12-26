import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';

import {
  DEFECT_REASON_CODES,
  RETURN_REJECTION_CODES,
  RETURN_STATUSES,
  RETURN_TRACKS,
  WITHDRAWAL_REASON_CODES,
  type ReturnStatus,
  type ReturnTrack,
} from '../database/enums.js';

export class CreateReturnDto {
  @IsIn(RETURN_TRACKS, { message: 'Trilha de devolução inválida.' })
  track!: ReturnTrack;

  @IsString({ message: 'Motivo inválido.' })
  @IsIn([...WITHDRAWAL_REASON_CODES, ...DEFECT_REASON_CODES], {
    message: 'Motivo inválido para esta trilha.',
  })
  reasonCode!: string;

  @IsOptional()
  @IsString({ message: 'Descrição inválida.' })
  @Length(0, 2000, { message: 'A descrição pode ter no máximo 2000 caracteres.' })
  description?: string;

  @IsString({ message: 'Selecione os itens da devolução.' })
  @Length(2, 4000, { message: 'Lista de itens inválida.' })
  items!: string;
}

export class RejectReturnDto {
  @IsString({ message: 'Informe o motivo da recusa.' })
  @Length(5, 1000, {
    message: 'O motivo da recusa deve ter entre 5 e 1000 caracteres.',
  })
  reason!: string;

  @IsOptional()
  @IsIn(['DEFECT_NOT_PROVEN', 'INSPECTION_FAILED', 'OTHER'], {
    message: 'Código de recusa inválido.',
  })
  code?: 'DEFECT_NOT_PROVEN' | 'INSPECTION_FAILED' | 'OTHER';
}

export class UpdateAdminSettingsDto {
  @IsOptional()
  @IsString({ message: 'WhatsApp inválido.' })
  @Length(0, 30, { message: 'WhatsApp inválido.' })
  whatsappPhone?: string | null;
}

export class AdminListReturnsDto {
  @IsOptional()
  @IsIn(RETURN_STATUSES, { message: 'Status inválido.' })
  status?: ReturnStatus;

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
  limit = 20;
}

export const ALLOWED_REJECTION_CODES = RETURN_REJECTION_CODES;
