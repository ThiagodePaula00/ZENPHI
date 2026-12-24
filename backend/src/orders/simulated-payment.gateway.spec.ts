import { describe, expect, it } from 'vitest';

import {
  APPROVED_TEST_CARD,
  DECLINED_TEST_CARD,
  luhnValid,
  SimulatedPaymentGateway,
} from './simulated-payment.gateway.js';

const card = {
  number: APPROVED_TEST_CARD,
  holderName: 'Ana Souza',
  expMonth: 12,
  expYear: 2099,
  cvv: '123',
};

function charge(overrides: Partial<Parameters<SimulatedPaymentGateway['createCharge']>[0]> = {}) {
  return new SimulatedPaymentGateway().createCharge({
    orderId: '8cb5572c-deb9-4e66-b596-ff705f5acc0b',
    orderCode: 'ZEN-ABC123',
    amountCents: 12990,
    method: 'card',
    idempotencyKey: '5b1f5a3e-0f8e-4e1a-9a55-0a6a3f6b8d1c',
    payerEmail: 'ana@example.com',
    payerName: 'Ana Souza',
    card,
    ...overrides,
  });
}

describe('luhnValid', () => {
  it('accepts known valid test numbers and rejects typos', () => {
    expect(luhnValid(APPROVED_TEST_CARD)).toBe(true);
    expect(luhnValid('5555555555554444')).toBe(true);
    expect(luhnValid(DECLINED_TEST_CARD)).toBe(true);
    expect(luhnValid('4242424242424241')).toBe(false);
    expect(luhnValid('1234')).toBe(false);
  });
});

describe('SimulatedPaymentGateway', () => {
  it('approves the test card and keeps only the last four digits', async () => {
    const result = await charge();

    expect(result.status).toBe('succeeded');
    expect(result.cardLast4).toBe('4242');
    expect(result.providerPaymentId).toMatch(/^sim_/);
  });

  it('declines the decline test card with a generic failure', async () => {
    const result = await charge({ card: { ...card, number: DECLINED_TEST_CARD } });

    expect(result.status).toBe('failed');
    expect(result.failureCode).toBe('card_declined');
    expect(result.cardLast4).toBe('0002');
  });

  it('rejects an expired card before creating a payment', async () => {
    await expect(charge({ card: { ...card, expYear: 2020 } })).rejects.toThrow(
      'Cartão vencido.',
    );
  });

  it('rejects a card without a valid number', async () => {
    await expect(charge({ card: { ...card, number: '4242424242424241' } })).rejects.toThrow(
      'Número do cartão inválido.',
    );
  });

  it('creates a pending Pix code', async () => {
    const result = await charge({ method: 'pix', card: undefined });

    expect(result.status).toBe('pending');
    expect(result.actionType).toBe('pix_code');
    expect(result.actionCode).toMatch(/^ZENPHI-SIM-PIX-/);
  });

  it('creates a pending boleto code', async () => {
    const result = await charge({ method: 'boleto', card: undefined });

    expect(result.status).toBe('pending');
    expect(result.actionType).toBe('boleto_code');
    expect(result.actionCode).toMatch(/^ZENPHI-SIM-BOLETO-/);
  });

  it('requires card data when the method is card', async () => {
    await expect(charge({ card: undefined })).rejects.toThrow(
      'Dados do cartão obrigatórios.',
    );
  });
});
