import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

// @node-rs/argon2 uses Argon2id by default. Costs follow the OWASP recommendation.
const ARGON_OPTIONS = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

const COMMON_PASSWORDS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  'senha123',
  'senha1234',
  'senha@123',
  'password',
  'password1',
  'password123',
  'qwerty123',
  'abc12345',
  'iloveyou',
  'admin123',
  'zenphi123',
  'trocar123',
  'mudar123',
]);

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR');
}

function hasSequentialRun(value: string): boolean {
  if (value.length < 4) return false;

  let ascending = 1;
  let descending = 1;

  for (let index = 1; index < value.length; index += 1) {
    const previous = value.charCodeAt(index - 1);
    const current = value.charCodeAt(index);

    ascending = current - previous === 1 ? ascending + 1 : 1;
    descending = previous - current === 1 ? descending + 1 : 1;

    if (ascending >= 4 || descending >= 4) return true;
  }

  return false;
}

export function validatePassword(
  password: string,
  context: { email?: string; name?: string } = {},
): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `A senha precisa ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`;
  }

  if (password.length > PASSWORD_MAX_LENGTH) {
    return `A senha pode ter no máximo ${PASSWORD_MAX_LENGTH} caracteres.`;
  }

  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password)) {
    return 'A senha precisa ter letras minúsculas e maiúsculas.';
  }

  if (!/[0-9]/.test(password)) {
    return 'A senha precisa ter pelo menos um número.';
  }

  if (!/[^A-Za-z0-9]/.test(password)) {
    return 'A senha precisa ter pelo menos um caractere especial.';
  }

  const normalized = normalize(password);

  if (COMMON_PASSWORDS.has(normalized)) {
    return 'Essa senha é muito comum. Escolha outra.';
  }

  if (/(.)\1{5,}/.test(password)) {
    return 'A senha não pode ter caracteres repetidos em sequência.';
  }

  if (hasSequentialRun(normalized)) {
    return 'A senha não pode ter sequências como 1234 ou abcd.';
  }

  const email = context.email ? normalize(context.email).trim() : '';
  const name = context.name ? normalize(context.name).trim() : '';

  if (email && (normalized === email || normalized === email.split('@')[0])) {
    return 'A senha não pode ser igual ao e-mail.';
  }

  if (name && normalized === name) {
    return 'A senha não pode ser igual ao seu nome.';
  }

  return null;
}

@Injectable()
export class Argon2Service {
  private active = 0;
  private readonly queue: (() => void)[] = [];
  private readonly maxConcurrent = 4;

  hashPassword(password: string): Promise<string> {
    return this.withSlot(() => hash(password, ARGON_OPTIONS));
  }

  verifyPassword(encoded: string, password: string): Promise<boolean> {
    return this.withSlot(async () => {
      try {
        return await verify(encoded, password);
      } catch {
        return false;
      }
    });
  }

  private async withSlot<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxConcurrent) {
      await new Promise<void>((resolve) => this.queue.push(resolve));
    }

    this.active += 1;

    try {
      return await task();
    } finally {
      this.active -= 1;

      const next = this.queue.shift();

      if (next) next();
    }
  }
}
