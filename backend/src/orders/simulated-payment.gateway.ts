import { BadRequestException } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';

import type { CardInput, CreateChargeInput, CreateChargeResult } from './payment.gateway.js';
import type { PaymentGateway } from './payment.gateway.js';

/** Card that always fails in the simulated provider (same number Stripe uses). */
export const DECLINED_TEST_CARD = '4000000000000002';
/** Card that always succeeds in the simulated provider. */
export const APPROVED_TEST_CARD = '4242424242424242';

/** Luhn check used only to validate card input, never for security. */
export function luhnValid(digits: string): boolean {
  if (!/^\d{13,19}$/.test(digits)) return false;

  let sum = 0;
  let double = false;

  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let value = digits.charCodeAt(index) - 48;

    if (double) {
      value *= 2;
      if (value > 9) value -= 9;
    }

    sum += value;
    double = !double;
  }

  return sum % 10 === 0;
}

export function validateCardInput(card: CardInput, now = new Date()): void {
  if (!luhnValid(card.number)) {
    throw new BadRequestException('Número do cartão inválido.');
  }

  if (!Number.isInteger(card.expMonth) || card.expMonth < 1 || card.expMonth > 12) {
    throw new BadRequestException('Mês de validade inválido.');
  }

  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth() + 1;

  if (
    !Number.isInteger(card.expYear) ||
    card.expYear < currentYear ||
    (card.expYear === currentYear && card.expMonth < currentMonth)
  ) {
    throw new BadRequestException('Cartão vencido.');
  }

  if (!/^\d{3,4}$/.test(card.cvv)) {
    throw new BadRequestException('Código de segurança inválido.');
  }
}

/**
 * Local provider used outside production and in tests. It never contacts an
 * external service: it approves or declines a card, and returns a mock Pix or
 * boleto code that is confirmed by the authenticated "simulate" endpoint.
 */
export class SimulatedPaymentGateway implements PaymentGateway {
  readonly name = 'simulated' as const;

  async createCharge(input: CreateChargeInput): Promise<CreateChargeResult> {
    const providerPaymentId = `sim_${randomUUID()}`;

    if (input.method === 'card') {
      if (!input.card) {
        throw new BadRequestException('Dados do cartão obrigatórios.');
      }

      validateCardInput(input.card);

      const last4 = input.card.number.slice(-4);

      if (input.card.number === DECLINED_TEST_CARD) {
        return {
          providerPaymentId,
          status: 'failed',
          cardLast4: last4,
          failureCode: 'card_declined',
          failureMessage: 'Pagamento recusado pelo emissor.',
        };
      }

      return {
        providerPaymentId,
        status: 'succeeded',
        cardLast4: last4,
      };
    }

    const token = randomBytes(10).toString('hex');

    if (input.method === 'pix') {
      return {
        providerPaymentId,
        status: 'pending',
        actionType: 'pix_code',
        actionCode: `ZENPHI-SIM-PIX-${token}`,
      };
    }

    return {
      providerPaymentId,
      status: 'pending',
      actionType: 'boleto_code',
      actionCode: `ZENPHI-SIM-BOLETO-${token}`,
    };
  }

  async getPayment(_providerPaymentId: string): Promise<null> {
    return null;
  }

  async refund(_input: {
    providerPaymentId: string;
    amountCents: number;
    idempotencyKey: string;
  }): Promise<{ providerRefundId: string }> {
    return { providerRefundId: `sim_refund_${randomUUID()}` };
  }

  verifyWebhook(): boolean {
    return false;
  }
}
