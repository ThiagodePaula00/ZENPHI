import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EmailJobsService } from './email-jobs.service.js';

const USER_ID = '8cb5572c-deb9-4e66-b596-ff705f5acc0b';
const TOKEN_ID = '1cb5572c-deb9-4e66-b596-ff705f5acc0c';
const DELETION_ID = '2cb5572c-deb9-4e66-b596-ff705f5acc0d';
const ALERT_ID = '3cb5572c-deb9-4e66-b596-ff705f5acc0e';
const PRODUCT_ID = '4cb5572c-deb9-4e66-b596-ff705f5acc0f';
const previousFrontendUrl = process.env.FRONTEND_URL;

beforeEach(() => {
  process.env.FRONTEND_URL = 'http://localhost:3003';
});

afterEach(() => {
  if (previousFrontendUrl === undefined) delete process.env.FRONTEND_URL;
  else process.env.FRONTEND_URL = previousFrontendUrl;
});

function makeService(options: {
  user?: Record<string, unknown> | null;
  deletion?: Record<string, unknown> | null;
  activeDeletion?: { id: string }[];
  token?: string | null;
}) {
  const dataSource = {
    query: vi.fn(async (sql: string) => {
      if (sql.includes('FROM users')) return options.user ? [options.user] : [];
      if (sql.includes("status = 'pending'"))
        return options.activeDeletion ?? [];
      if (sql.includes('FROM account_deletions'))
        return options.deletion ? [options.deletion] : [];
      return [];
    }),
  };
  const tokens = {
    prepareDelivery: vi
      .fn()
      .mockResolvedValue(options.token === undefined ? 'raw-token' : options.token),
    discard: vi.fn().mockResolvedValue(undefined),
    hashToken: vi.fn((value: string) => `hash-${value}`),
  };
  const email = { send: vi.fn().mockResolvedValue('sent') };
  const events = { record: vi.fn().mockResolvedValue(undefined) };

  return {
    service: new EmailJobsService(
      dataSource as never,
      tokens as never,
      email as never,
      events as never,
    ),
    tokens,
    email,
    events,
    dataSource,
  };
}

const USER = {
  id: USER_ID,
  name: 'Ana <script>',
  email: 'ana@example.com',
  emailVerifiedAt: null,
  pendingEmail: null,
};

describe('EmailJobsService', () => {
  it('verify-email monta o link com FRONTEND_URL e token no fragmento, nunca em query', async () => {
    process.env.FRONTEND_URL = 'http://localhost:3003/';
    const { service, tokens, email } = makeService({ user: USER });

    await service.process(
      'verify-email',
      { userId: USER_ID, authTokenId: TOKEN_ID },
      `email-verify-${TOKEN_ID}`,
    );

    expect(tokens.prepareDelivery).toHaveBeenCalledWith(
      expect.objectContaining({
        id: TOKEN_ID,
        userId: USER_ID,
        type: 'verify_email',
        targetEmail: 'ana@example.com',
      }),
    );
    const sent = email.send.mock.calls[0][0] as Record<string, string>;

    expect(sent.to).toBe('ana@example.com');
    expect(sent.idempotencyKey).toBe(`email-verify-${TOKEN_ID}`);
    expect(sent.html).toContain('http://localhost:3003/verificar-email#token=raw-token');
    expect(sent.text).toContain('#token=raw-token');
    expect(sent.html).not.toContain('http://localhost:3003/?');
    expect(sent.text).not.toContain('raw-token'.repeat(2));
    expect(sent.html).not.toContain('<script>');
  });

  it('não gera token nem envia para usuário já verificado', async () => {
    const { service, tokens, email } = makeService({
      user: { ...USER, emailVerifiedAt: new Date() },
    });

    await service.process(
      'resend-verification',
      { userId: USER_ID, authTokenId: TOKEN_ID },
      'email-verify-x',
    );

    expect(tokens.prepareDelivery).not.toHaveBeenCalled();
    expect(email.send).not.toHaveBeenCalled();
  });

  it('descarta o token e registra job_failed quando o envio falha', async () => {
    const { service, tokens, email, events } = makeService({ user: USER });
    email.send.mockRejectedValue(new Error('network'));

    await expect(
      service.process(
        'verify-email',
        { userId: USER_ID, authTokenId: TOKEN_ID },
        'email-verify-x',
      ),
    ).rejects.toThrow();

    expect(tokens.discard).toHaveBeenCalledWith(TOKEN_ID);
    expect(events.record).toHaveBeenCalledWith('job_failed', USER_ID);
  });

  it('conta como já emitido quando o id do token já existe', async () => {
    const { service, email } = makeService({ user: USER, token: null });

    await service.process(
      'verify-email',
      { userId: USER_ID, authTokenId: TOKEN_ID },
      'email-verify-x',
    );

    expect(email.send).not.toHaveBeenCalled();
  });

  it('email-change-confirm envia para o pending_email e vale 1 hora', async () => {
    const { service, tokens, email } = makeService({
      user: { ...USER, pendingEmail: 'novo@example.com' },
      token: 'change-token',
    });

    await service.process(
      'email-change-confirm',
      { userId: USER_ID, authTokenId: TOKEN_ID },
      'email-change-confirm-x',
    );

    const prepare = tokens.prepareDelivery.mock.calls[0][0] as {
      type: string;
      targetEmail: string;
      expiresAt: Date;
    };
    const sent = email.send.mock.calls[0][0] as Record<string, string>;

    expect(prepare.type).toBe('email_change');
    expect(prepare.targetEmail).toBe('novo@example.com');
    expect(prepare.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(sent.to).toBe('novo@example.com');
    expect(sent.html).toContain('/confirmar-email#token=change-token');
  });

  it('mantém o alerta marcado quando o envio de volta ao estoque falha de forma transitória', async () => {
    process.env.FRONTEND_URL = 'http://localhost:3003';
    const alert = {
      id: ALERT_ID,
      email: 'ana@example.com',
      productId: PRODUCT_ID,
      productName: 'Camiseta Teste',
      productSlug: 'camiseta-teste',
      priceCents: 1990,
      productActive: true,
    };
    const dataSource = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM stock_alerts a')) return [alert];
        if (sql.includes('FROM product_variants')) return [{ inStock: 1 }];
        return [];
      }),
    };
    const email = { send: vi.fn().mockRejectedValue(new Error('network')) };
    const events = { record: vi.fn().mockResolvedValue(undefined) };
    const service = new EmailJobsService(
      dataSource as never,
      { prepareDelivery: vi.fn(), discard: vi.fn() } as never,
      email as never,
      events as never,
    );

    await expect(
      service.process(
        'newsletter-back-in-stock',
        { alertId: ALERT_ID },
        `newsletter-back-in-stock-${ALERT_ID}-abc123def456`,
      ),
    ).rejects.toThrow('network');

    expect(
      dataSource.query.mock.calls.some(([sql]) =>
        String(sql).includes('SET notified_at = NULL'),
      ),
    ).toBe(false);
    expect(events.record).toHaveBeenCalledWith('job_failed', null);
  });

  it('releaseStockAlert libera o alerta apenas para falha definitiva', async () => {
    const { service, dataSource } = makeService({});

    await service.releaseStockAlert(ALERT_ID);

    expect(dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining('SET notified_at = NULL'),
      [ALERT_ID],
    );
  });

  it('exclusão agendada envia link de cancelamento válido até scheduled_for', async () => {
    const scheduledFor = new Date(Date.now() + 7 * 24 * 3600 * 1000);
    const { service, tokens, email } = makeService({
      user: USER,
      token: 'cancel-token',
      deletion: {
        id: DELETION_ID,
        userId: USER_ID,
        status: 'scheduled',
        scheduledFor,
      },
    });

    await service.process(
      'account-deletion-scheduled',
      { userId: USER_ID, authTokenId: TOKEN_ID, deletionId: DELETION_ID },
      'email-delete-scheduled-x',
    );

    const prepare = tokens.prepareDelivery.mock.calls[0][0] as {
      type: string;
      expiresAt: Date;
    };
    const sent = email.send.mock.calls[0][0] as Record<string, string>;

    expect(prepare.type).toBe('account_delete_cancel');
    expect(prepare.expiresAt.getTime()).toBe(scheduledFor.getTime());
    expect(sent.html).toContain(
      '/confirmar-exclusao#action=cancel&amp;token=cancel-token',
    );
    expect(sent.text).toContain(
      '/confirmar-exclusao#action=cancel&token=cancel-token',
    );
  });
});
