import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  accountDeleteConfirmTemplate,
  accountDeletedTemplate,
  accountDeletionBlockedTemplate,
  accountDeletionCanceledTemplate,
  accountDeletionScheduledTemplate,
  emailChangeConfirmTemplate,
  emailChangedTemplate,
  emailChangeNotifyTemplate,
  passwordChangedTemplate,
  passwordResetTemplate,
  returnApprovedTemplate,
  returnRejectedTemplate,
  verifyEmailTemplate,
  welcomeTemplate,
} from './email.templates.js';

const LINK = 'http://localhost:3003/verificar-email#token=abc';
const previousFrontendUrl = process.env.FRONTEND_URL;

describe('email templates', () => {
  beforeAll(() => {
    process.env.FRONTEND_URL = 'http://localhost:3003';
  });

  afterAll(() => {
    if (previousFrontendUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = previousFrontendUrl;
  });
  it('escapa HTML de nome, e-mail e data dinâmicos', () => {
    const verify = verifyEmailTemplate('<script>alert(1)</script>', LINK);

    expect(verify.html).not.toContain('<script>');
    expect(verify.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(verify.subject).toBe('Confirme seu e-mail no ZENφ');

    const notify = emailChangeNotifyTemplate(
      'Ana',
      '<b>x</b>@example.com',
      'http://localhost:3003/conta',
    );

    expect(notify.html).not.toContain('<b>x</b>');
    expect(notify.html).toContain('&lt;b&gt;x&lt;/b&gt;@example.com');

    const scheduled = accountDeletionScheduledTemplate(
      'Ana',
      '<img src=x>',
      'http://localhost:3003/confirmar-exclusao#token=abc',
    );

    expect(scheduled.html).not.toContain('<img src=x>');
    expect(scheduled.html).toContain('&lt;img src=x&gt;');
  });

  it('inclui o link apenas uma vez como URL e versão em texto em todos os templates com link', () => {
    const templates = [
      verifyEmailTemplate('Ana', LINK),
      emailChangeConfirmTemplate('Ana', LINK),
      passwordResetTemplate('Ana', LINK),
      accountDeleteConfirmTemplate('Ana', LINK),
    ];

    for (const template of templates) {
      expect(template.html).toContain(LINK);
      expect(template.text).toContain(LINK);
      expect(template.subject.length).toBeGreaterThan(0);
    }
  });

  it('gera avisos de reembolso aprovado e recusado com motivo escapado', () => {
    const link = 'http://localhost:3003/pedidos/abc';
    const approved = returnApprovedTemplate('Ana', 'ZEN-1', 'R$ 10,00', link);

    expect(approved.subject).toContain('Reembolso aprovado');
    expect(approved.html).toContain('ZEN-1');
    expect(approved.html).toContain('R$ 10,00');
    expect(approved.text).toContain(link);

    const rejected = returnRejectedTemplate(
      'Ana',
      'ZEN-1',
      '<script>x</script> defeito não comprovado',
      link,
    );

    expect(rejected.subject).toContain('recusada');
    expect(rejected.html).not.toContain('<script>');
    expect(rejected.html).toContain('&lt;script&gt;x&lt;/script&gt;');
    expect(rejected.text).toContain(link);
  });

  it('gera HTML e texto em pt-BR para os avisos de segurança', () => {
    const templates = [
      welcomeTemplate('Ana'),
      emailChangedTemplate('Ana', 'novo@example.com'),
      passwordChangedTemplate('Ana'),
      accountDeletionCanceledTemplate('Ana'),
      accountDeletedTemplate('Ana'),
      accountDeletionBlockedTemplate('Ana'),
    ];

    for (const template of templates) {
      expect(template.html).toContain('ZENφ');
      expect(template.html).toContain('lang="pt-BR"');
      expect(template.text).toContain('ZENφ');
      expect(template.html.length).toBeGreaterThan(template.text.length);
    }
  });

  it('usa o logo público como imagem absoluta no cabeçalho', () => {
    const { html } = welcomeTemplate('Ana');

    expect(html).toContain(
      '<img src="http://localhost:3003/logo.png" alt="ZENφ"',
    );
  });
});
