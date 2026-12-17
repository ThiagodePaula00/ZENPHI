import { describe, expect, it } from 'vitest';

import { validatePassword } from './password.js';

describe('validatePassword', () => {
  it('aceita uma senha forte', () => {
    expect(validatePassword('Zenphi#2026')).toBeNull();
  });

  it('rejeita senha curta', () => {
    expect(validatePassword('Aa1#abc')).toMatch(/pelo menos 8/);
  });

  it('rejeita senha sem minúscula ou maiúscula', () => {
    expect(validatePassword('zenphi#2026')).toMatch(/minúsculas e maiúsculas/);
    expect(validatePassword('ZENPHI#2026')).toMatch(/minúsculas e maiúsculas/);
  });

  it('rejeita senha sem número ou especial', () => {
    expect(validatePassword('Zenphi#abc')).toMatch(/número/);
    expect(validatePassword('Zenphi2026')).toMatch(/especial/);
  });

  it('rejeita senhas comuns, repetidas e sequenciais', () => {
    expect(validatePassword('Senha@123')).toMatch(/comum/);
    expect(validatePassword('Aaaaaaaa#1')).toMatch(/repetidos/);
    expect(validatePassword('Abcd#1234')).toMatch(/sequências/);
  });

  it('rejeita senha igual ao e-mail ou ao nome', () => {
    expect(
      validatePassword('Admin1@zenphi.test', { email: 'Admin1@zenphi.test' }),
    ).toMatch(/e-mail/);
    expect(
      validatePassword('Maria#2026', { name: 'Maria#2026' }),
    ).toMatch(/nome/);
  });

  it('rejeita senha acima de 128 caracteres', () => {
    expect(validatePassword(`Aa1#${'x'.repeat(130)}`)).toMatch(/128/);
  });
});
