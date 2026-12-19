import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';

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
  @Length(1, 200, { message: 'Informe uma senha.' })
  password!: string;
}

export class LoginDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254, { message: 'E-mail muito longo.' })
  email!: string;

  @IsString()
  @Length(1, 200, { message: 'Informe a senha.' })
  password!: string;
}

export class RefreshTokenDto {
  @IsString()
  @Length(20, 200, { message: 'Token inválido.' })
  refreshToken!: string;
}

export class ChangePasswordDto {
  @IsString()
  @Length(1, 200, { message: 'Informe a senha atual.' })
  currentPassword!: string;

  @IsString()
  @Length(1, 200, { message: 'Informe a nova senha.' })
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
  @Length(1, 200, { message: 'Informe sua senha.' })
  password!: string;
}

export class DeleteAccountDto {
  @IsString()
  @Length(1, 200, { message: 'Informe sua senha.' })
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
}

export class ResetPasswordDto {
  @IsString()
  @Length(20, 200, { message: 'Link inválido ou expirado.' })
  token!: string;

  @IsString()
  @Length(1, 200, { message: 'Informe a nova senha.' })
  newPassword!: string;
}

export class CancelDeletionDto {
  @IsOptional()
  @IsString()
  @Length(20, 200, { message: 'Link inválido ou expirado.' })
  token?: string;
}
