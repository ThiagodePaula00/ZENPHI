import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  MinLength,
} from 'class-validator';

import {
  CHALLENGE_ACTIONS,
  type ChallengeAction,
} from '../challenge.service.js';

const PASSWORD_MAX = 128;
const CHALLENGE_ID_MAX = 64;
const NONCE_MAX = 32;

export class RegisterDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 120, { message: 'Informe seu nome.' })
  name!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254, { message: 'E-mail muito longo.' })
  email!: string;

  @IsString()
  @MinLength(1, { message: 'Informe uma senha.' })
  @MaxLength(PASSWORD_MAX, {
    message: `A senha pode ter no máximo ${PASSWORD_MAX} caracteres.`,
  })
  password!: string;

  @IsOptional()
  @IsString()
  @MaxLength(CHALLENGE_ID_MAX, { message: 'Verificação inválida.' })
  challengeId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(NONCE_MAX, { message: 'Verificação inválida.' })
  nonce?: string;
}

export class LoginDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254, { message: 'E-mail muito longo.' })
  email!: string;

  @IsString()
  @MinLength(1, { message: 'Informe a senha.' })
  @MaxLength(PASSWORD_MAX, {
    message: `A senha pode ter no máximo ${PASSWORD_MAX} caracteres.`,
  })
  password!: string;

  @IsOptional()
  @IsString()
  @MaxLength(CHALLENGE_ID_MAX, { message: 'Verificação inválida.' })
  challengeId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(NONCE_MAX, { message: 'Verificação inválida.' })
  nonce?: string;
}

export class RefreshTokenDto {
  @IsString()
  @Length(20, 200, { message: 'Token inválido.' })
  refreshToken!: string;
}

export class ChangePasswordDto {
  @IsString()
  @MinLength(1, { message: 'Informe a senha atual.' })
  @MaxLength(PASSWORD_MAX, {
    message: `A senha pode ter no máximo ${PASSWORD_MAX} caracteres.`,
  })
  currentPassword!: string;

  @IsString()
  @MinLength(1, { message: 'Informe a nova senha.' })
  @MaxLength(PASSWORD_MAX, {
    message: `A senha pode ter no máximo ${PASSWORD_MAX} caracteres.`,
  })
  newPassword!: string;
}

export class ChangeEmailDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254, { message: 'E-mail muito longo.' })
  email!: string;

  @IsString()
  @MinLength(1, { message: 'Informe sua senha.' })
  @MaxLength(PASSWORD_MAX, {
    message: `A senha pode ter no máximo ${PASSWORD_MAX} caracteres.`,
  })
  password!: string;
}

export class DeleteAccountDto {
  @IsString()
  @MinLength(1, { message: 'Informe sua senha.' })
  @MaxLength(PASSWORD_MAX, {
    message: `A senha pode ter no máximo ${PASSWORD_MAX} caracteres.`,
  })
  password!: string;
}

export class TokenDto {
  @IsString()
  @Length(20, 200, { message: 'Link inválido ou expirado.' })
  token!: string;
}

export class ForgotPasswordDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254, { message: 'E-mail muito longo.' })
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(CHALLENGE_ID_MAX, { message: 'Verificação inválida.' })
  challengeId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(NONCE_MAX, { message: 'Verificação inválida.' })
  nonce?: string;
}

export class ResetPasswordDto {
  @IsString()
  @Length(20, 200, { message: 'Link inválido ou expirado.' })
  token!: string;

  @IsString()
  @MinLength(1, { message: 'Informe a nova senha.' })
  @MaxLength(PASSWORD_MAX, {
    message: `A senha pode ter no máximo ${PASSWORD_MAX} caracteres.`,
  })
  newPassword!: string;
}

export class CancelDeletionDto {
  @IsOptional()
  @IsString()
  @Length(20, 200, { message: 'Link inválido ou expirado.' })
  token?: string;
}

export class ChallengeDto {
  @IsIn(CHALLENGE_ACTIONS, { message: 'Ação de verificação inválida.' })
  action!: ChallengeAction;
}
