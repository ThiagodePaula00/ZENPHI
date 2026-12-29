import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';

import {
  ChallengeDto,
  ChangeEmailDto,
  ChangePasswordDto,
  DeleteAccountDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
} from './auth.dto.js';

async function errorsFor<T extends object>(
  type: new () => T,
  plain: Record<string, unknown>,
): Promise<string[]> {
  const errors = await validate(plainToInstance(type, plain));

  return errors.flatMap((error) => Object.values(error.constraints ?? {}));
}

describe('auth DTOs', () => {
  it('rejeita senha acima de 128 sem truncar', async () => {
    const tooLong = `Aa1!${'x'.repeat(125)}`; // 129 chars

    for (const [type, plain] of [
      [LoginDto, { email: 'a@b.com', password: tooLong }],
      [RegisterDto, { name: 'Ana', email: 'a@b.com', password: tooLong }],
      [
        ChangePasswordDto,
        { currentPassword: tooLong, newPassword: tooLong },
      ],
      [ChangeEmailDto, { email: 'a@b.com', password: tooLong }],
      [DeleteAccountDto, { password: tooLong }],
      [ResetPasswordDto, { token: 't'.repeat(43), newPassword: tooLong }],
    ] as const) {
      const messages = await errorsFor(type as new () => object, plain);

      expect(
        messages.some((message) => message.includes('128')),
        `${type.name} should reject 129 characters`,
      ).toBe(true);
    }
  });

  it('aceita senha com exatamente 128 caracteres', async () => {
    const max = `Aa1!${'x'.repeat(124)}`;

    expect(
      await errorsFor(LoginDto, { email: 'a@b.com', password: max }),
    ).toEqual([]);
  });

  it('aceita challengeId e nonce opcionais com limite de tamanho', async () => {
    expect(
      await errorsFor(LoginDto, {
        email: 'a@b.com',
        password: 'SenhaForte1!',
        challengeId: 'a'.repeat(22),
        nonce: '12345',
      }),
    ).toEqual([]);

    const messages = await errorsFor(LoginDto, {
      email: 'a@b.com',
      password: 'SenhaForte1!',
      challengeId: 'a'.repeat(65),
      nonce: '1'.repeat(33),
    });

    expect(messages.length).toBeGreaterThanOrEqual(1);
  });

  it('só emite desafio para ações da allowlist', async () => {
    expect(await errorsFor(ChallengeDto, { action: 'login' })).toEqual([]);
    expect(
      await errorsFor(ChallengeDto, { action: 'forgot_password' }),
    ).toEqual([]);

    const messages = await errorsFor(ChallengeDto, { action: 'admin' });

    expect(messages.length).toBe(1);
    expect(messages[0]).toContain('inválida');
  });
});
