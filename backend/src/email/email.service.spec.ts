import { describe, expect, it, vi } from 'vitest';

import {
  EmailPermanentError,
  EmailService,
  type EmailConfigValue,
  type ResendLike,
} from './email.service.js';

const BASE_INPUT = {
  to: 'User@Example.com',
  subject: 'Assunto',
  html: '<p>Oi</p>',
  text: 'Oi',
  idempotencyKey: 'email-verify-1234',
  event: 'verify-email',
};

function makeClient(response: unknown) {
  const send = vi.fn().mockResolvedValue(response);

  return {
    send,
    client: { emails: { send } } as unknown as ResendLike,
  };
}

const devConfig: EmailConfigValue = {
  production: false,
  apiKey: 're_test',
  from: 'ZENφ <onboarding@resend.dev>',
  replyTo: null,
  testRecipient: 'owner@example.com',
};

const prodConfig: EmailConfigValue = {
  production: true,
  apiKey: 're_test',
  from: 'ZENφ <contato@example.com>',
  replyTo: 'suporte@example.com',
  testRecipient: null,
};

describe('EmailService', () => {
  it('fora de produção redireciona para EMAIL_TEST_RECIPIENT e prefixa o assunto', async () => {
    const { send, client } = makeClient({ data: { id: 'email_1' }, error: null });
    const service = new EmailService(devConfig, client);

    await expect(service.send(BASE_INPUT)).resolves.toBe('sent');

    expect(send).toHaveBeenCalledWith(
      {
        from: devConfig.from,
        to: 'owner@example.com',
        subject: '[para: user@example.com] Assunto',
        html: BASE_INPUT.html,
        text: BASE_INPUT.text,
      },
      { idempotencyKey: 'email-verify-1234' },
    );
  });

  it('em produção envia ao destinatário real e ignora o redirect', async () => {
    const { send, client } = makeClient({ data: { id: 'email_2' }, error: null });
    const service = new EmailService(
      { ...prodConfig, testRecipient: 'owner@example.com' },
      client,
    );

    await service.send(BASE_INPUT);

    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'user@example.com',
        subject: 'Assunto',
        replyTo: 'suporte@example.com',
      }),
      { idempotencyKey: 'email-verify-1234' },
    );
  });

  it('anexa o logo inline via CID quando o HTML referencia cid:zenphi-logo', async () => {
    const { send, client } = makeClient({ data: { id: 'email_3' }, error: null });
    const service = new EmailService(devConfig, client);

    await service.send({
      ...BASE_INPUT,
      html: '<p><img src="cid:zenphi-logo" alt="ZENφ" /></p>',
    });

    const payload = send.mock.calls[0][0];
    expect(payload.attachments).toEqual([
      {
        filename: 'logo.png',
        content: expect.any(String),
        contentType: 'image/png',
        contentId: 'zenphi-logo',
      },
    ]);
  });

  it('sem EMAIL_TEST_RECIPIENT em desenvolvimento apenas registra e não chama o Resend', async () => {
    const { send, client } = makeClient({ data: { id: 'email_1' }, error: null });
    const service = new EmailService({ ...devConfig, testRecipient: null }, client);

    await expect(service.send(BASE_INPUT)).resolves.toBe('logged');
    expect(send).not.toHaveBeenCalled();
  });

  it('rejeita destinatário ou assunto inválidos sem chamar o Resend', async () => {
    const { send, client } = makeClient({ data: { id: 'email_1' }, error: null });
    const service = new EmailService(devConfig, client);

    for (const to of ['', 'sem-arroba', 'a@b.com\r\nBcc: x@y.com', `${'a'.repeat(250)}@b.com`]) {
      await expect(service.send({ ...BASE_INPUT, to })).rejects.toBeInstanceOf(
        EmailPermanentError,
      );
    }

    await expect(
      service.send({ ...BASE_INPUT, subject: 'Oi\r\nBcc: x@y.com' }),
    ).rejects.toBeInstanceOf(EmailPermanentError);

    expect(send).not.toHaveBeenCalled();
  });

  it('trata 4xx permanente como erro sem retry e 429/5xx como retry', async () => {
    const permanent = makeClient({
      data: null,
      error: { name: 'invalid_parameter', statusCode: 422, message: 'bad' },
    });

    await expect(
      new EmailService(prodConfig, permanent.client).send(BASE_INPUT),
    ).rejects.toBeInstanceOf(EmailPermanentError);

    for (const statusCode of [429, 500]) {
      const retryable = makeClient({
        data: null,
        error: { name: 'internal_server_error', statusCode, message: 'fail' },
      });

      await expect(
        new EmailService(prodConfig, retryable.client).send(BASE_INPUT),
      ).rejects.toSatisfy(
        (error: unknown) =>
          error instanceof Error && !(error instanceof EmailPermanentError),
      );
    }

    const network = {
      emails: { send: vi.fn().mockRejectedValue(new Error('ECONNRESET')) },
    } as unknown as ResendLike;

    await expect(
      new EmailService(prodConfig, network).send(BASE_INPUT),
    ).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof Error && !(error instanceof EmailPermanentError),
    );
  });

  it('falha se o cliente não está configurado em produção', async () => {
    await expect(
      new EmailService({ ...prodConfig, apiKey: null }, null).send(BASE_INPUT),
    ).rejects.toThrow(/not configured/);
  });
});
