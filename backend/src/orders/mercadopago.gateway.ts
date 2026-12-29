import { HttpException, HttpStatus, Logger } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';

import {
  PaymentGatewayError,
  type CreateChargeInput,
  type CreateChargeResult,
  type PaymentGateway,
  type ProviderPayment,
  type ProviderPaymentStatus,
  type RefundInput,
  type RefundResult,
  type VerifyWebhookInput,
} from './payment.gateway.js';

const MP_API = 'https://api.mercadopago.com';
const REQUEST_TIMEOUT_MS = 15_000;
const WEBHOOK_TOLERANCE_MS = 10 * 60 * 1000;

export type MercadoPagoConfig = {
  accessToken: string;
  webhookSecret: string;
  webhookUrl: string | null;
  frontendUrl: string;
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

function asNumber(value: unknown): number | null {
  const number = typeof value === 'number' ? value : Number(value);

  return Number.isFinite(number) ? number : null;
}

/** Short error code for logs; never the raw provider response. */
function errorCode(data: Record<string, unknown>): string {
  const value = data.error;

  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);

  return 'unknown';
}

function headerValue(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string | null {
  const value = headers[name.toLowerCase()] ?? headers[name];

  if (Array.isArray(value)) return value[0] ?? null;

  return typeof value === 'string' ? value : null;
}

/** Reads the Mercado Pago settings. Missing values fail the boot at runtime-config. */
export function readMercadoPagoConfig(
  env: NodeJS.ProcessEnv = process.env,
): MercadoPagoConfig {
  const accessToken = env.MP_ACCESS_TOKEN?.trim() ?? '';
  const webhookSecret = env.MP_WEBHOOK_SECRET?.trim() ?? '';
  const webhookUrl = env.MP_WEBHOOK_URL?.trim() || null;
  const frontendUrl = (env.FRONTEND_URL ?? '').trim().replace(/\/+$/, '');

  if (!accessToken || !webhookSecret || !frontendUrl) {
    throw new Error(
      'Mercado Pago exige MP_ACCESS_TOKEN, MP_WEBHOOK_SECRET e FRONTEND_URL.',
    );
  }

  return { accessToken, webhookSecret, webhookUrl, frontendUrl };
}

/**
 * Validates the `x-signature` header sent by Mercado Pago.
 * Manifest: `id:<data.id>;request-id:<x-request-id>;ts:<ts>;` (missing parts
 * are omitted), HMAC-SHA256 with the webhook secret, compared in constant time.
 */
export function validMercadoPagoSignature(input: {
  secret: string;
  signatureHeader: string | null;
  requestId: string | null;
  dataId: string | null;
  nowMs?: number;
}): boolean {
  if (
    !input.secret ||
    !input.signatureHeader ||
    !input.requestId ||
    !input.dataId
  ) {
    return false;
  }

  const parts = new Map<string, string>();

  for (const piece of input.signatureHeader.split(',')) {
    const separator = piece.indexOf('=');

    if (separator <= 0) continue;

    parts.set(
      piece.slice(0, separator).trim(),
      piece.slice(separator + 1).trim(),
    );
  }

  const ts = parts.get('ts') ?? '';
  const v1 = (parts.get('v1') ?? '').toLowerCase();

  if (!/^\d{10,13}$/.test(ts) || !/^[0-9a-f]{64}$/.test(v1)) return false;

  const tsMs = ts.length >= 13 ? Number(ts) : Number(ts) * 1000;
  const nowMs = input.nowMs ?? Date.now();

  if (!Number.isFinite(tsMs) || Math.abs(nowMs - tsMs) > WEBHOOK_TOLERANCE_MS) {
    return false;
  }

  // Alphanumeric data ids are compared in lower case, as Mercado Pago does.
  const dataId = /[a-z]/i.test(input.dataId)
    ? input.dataId.toLowerCase()
    : input.dataId;
  const manifest = `id:${dataId};request-id:${input.requestId};ts:${ts};`;
  const expected = createHmac('sha256', input.secret)
    .update(manifest)
    .digest();
  const received = Buffer.from(v1, 'hex');

  return received.length === expected.length && timingSafeEqual(received, expected);
}

function mapStatus(status: unknown): ProviderPaymentStatus {
  switch (status) {
    case 'approved':
      return 'succeeded';
    case 'rejected':
      return 'failed';
    case 'cancelled':
      return 'canceled';
    case 'refunded':
    case 'charged_back':
      return 'refunded';
    default:
      return 'pending';
  }
}

function splitName(name: string): { first: string; last: string } {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0] ?? 'Cliente';
  const last = parts.slice(1).join(' ') || first;

  return { first, last };
}

/**
 * Mercado Pago gateway.
 * - Card and boleto: Checkout Pro preference (payment form hosted by Mercado
 *   Pago). Card data never reaches this server.
 * - Pix: transparent payment so the QR code and copy-and-paste code are shown
 *   on the store order page.
 * The webhook only signals a payment id; the real status is always fetched
 * from the Mercado Pago API.
 */
export class MercadoPagoGateway implements PaymentGateway {
  readonly name = 'mercadopago' as const;
  private readonly logger = new Logger(MercadoPagoGateway.name);
  private readonly config: MercadoPagoConfig;

  constructor(config: MercadoPagoConfig = readMercadoPagoConfig()) {
    this.config = config;
  }

  private async request(
    path: string,
    init: { method: string; body?: unknown; idempotencyKey?: string },
  ): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
    const headers: Record<string, string> = {
      accept: 'application/json',
      authorization: `Bearer ${this.config.accessToken}`,
    };

    if (init.body !== undefined) headers['content-type'] = 'application/json';
    if (init.idempotencyKey) headers['x-idempotency-key'] = init.idempotencyKey;

    let response: Response;

    try {
      response = await fetch(`${MP_API}${path}`, {
        method: init.method,
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.error(
        `Mercado Pago request failed: ${error instanceof Error ? error.name : 'error'}`,
      );
      throw this.gatewayError();
    }

    const data = asRecord(await response.json().catch(() => ({})));

    return { ok: response.ok, status: response.status, data };
  }

  private gatewayError(): HttpException {
    return new HttpException(
      'Não foi possível iniciar o pagamento agora. Tente novamente.',
      HttpStatus.BAD_GATEWAY,
    );
  }

  private async createPreference(
    input: CreateChargeInput,
  ): Promise<CreateChargeResult> {
    const backUrl = `${this.config.frontendUrl}/pedidos/${input.orderId}`;
    const excluded =
      input.method === 'boleto'
        ? [{ id: 'credit_card' }, { id: 'debit_card' }, { id: 'bank_transfer' }, { id: 'atm' }]
        : [{ id: 'ticket' }, { id: 'bank_transfer' }, { id: 'atm' }];
    const body: Record<string, unknown> = {
      items: [
        {
          id: input.orderCode,
          title: `Pedido ZENφ ${input.orderCode}`,
          quantity: 1,
          currency_id: 'BRL',
          unit_price: Number((input.amountCents / 100).toFixed(2)),
        },
      ],
      payer: { email: input.payerEmail },
      external_reference: input.orderId,
      back_urls: { success: backUrl, pending: backUrl, failure: backUrl },
      auto_return: 'approved',
      payment_methods: { excluded_payment_types: excluded, installments: 12 },
      statement_descriptor: 'ZENPHI',
      metadata: { order_id: input.orderId },
    };

    if (this.config.webhookUrl) body.notification_url = this.config.webhookUrl;

    const result = await this.request('/checkout/preferences', {
      method: 'POST',
      body,
      idempotencyKey: input.idempotencyKey,
    });

    if (!result.ok) {
      this.logger.warn(
        `Mercado Pago preference error: status=${result.status} code=${errorCode(result.data)}`,
      );
      throw this.gatewayError();
    }

    const id = asString(result.data.id);
    const isTest = this.config.accessToken.startsWith('TEST-');
    const url = isTest
      ? (asString(result.data.sandbox_init_point) ?? asString(result.data.init_point))
      : (asString(result.data.init_point) ?? asString(result.data.sandbox_init_point));

    if (!id || !url) throw this.gatewayError();

    return {
      providerPaymentId: id,
      status: 'pending',
      actionType: 'checkout_url',
      actionCode: url,
    };
  }

  private async createPix(
    input: CreateChargeInput,
  ): Promise<CreateChargeResult> {
    const { first, last } = splitName(input.payerName);
    const body: Record<string, unknown> = {
      transaction_amount: Number((input.amountCents / 100).toFixed(2)),
      description: `Pedido ZENφ ${input.orderCode}`,
      payment_method_id: 'pix',
      external_reference: input.orderId,
      payer: { email: input.payerEmail, first_name: first, last_name: last },
    };

    if (this.config.webhookUrl) body.notification_url = this.config.webhookUrl;

    const result = await this.request('/v1/payments', {
      method: 'POST',
      body,
      idempotencyKey: input.idempotencyKey,
    });

    if (!result.ok) {
      this.logger.warn(
        `Mercado Pago pix error: status=${result.status} code=${errorCode(result.data)}`,
      );
      throw this.gatewayError();
    }

    const id = asString(result.data.id);

    if (!id) throw this.gatewayError();

    const status = mapStatus(result.data.status);

    if (status === 'succeeded') {
      return { providerPaymentId: id, status: 'succeeded' };
    }

    if (status !== 'pending') {
      return {
        providerPaymentId: id,
        status: 'failed',
        failureCode: asString(result.data.status_detail) ?? 'pix_rejected',
        failureMessage: 'Não foi possível gerar o Pix. Tente novamente.',
      };
    }

    const transaction = asRecord(
      asRecord(result.data.point_of_interaction).transaction_data,
    );
    const qrCode = asString(transaction.qr_code);

    if (!qrCode) throw this.gatewayError();

    return {
      providerPaymentId: id,
      status: 'pending',
      actionType: 'pix_code',
      actionCode: qrCode.slice(0, 1000),
    };
  }

  async createCharge(input: CreateChargeInput): Promise<CreateChargeResult> {
    if (input.method === 'pix') return this.createPix(input);

    return this.createPreference(input);
  }

  async getPayment(providerPaymentId: string): Promise<ProviderPayment | null> {
    const result = await this.request(
      `/v1/payments/${encodeURIComponent(providerPaymentId)}`,
      { method: 'GET' },
    );

    if (result.status === 404) return null;

    if (!result.ok) throw this.gatewayError();

    const id = asString(result.data.id);
    const amount = asNumber(result.data.transaction_amount);

    if (!id || amount === null) return null;

    const status = mapStatus(result.data.status);
    const detail = asString(result.data.status_detail);

    return {
      providerPaymentId: id,
      status,
      amountCents: Math.round(amount * 100),
      externalReference: asString(result.data.external_reference),
      failureCode: status === 'failed' ? (detail ?? 'rejected') : null,
      failureMessage:
        status === 'failed' ? 'Pagamento recusado pelo Mercado Pago.' : null,
    };
  }

  async refund(input: RefundInput): Promise<RefundResult> {
    let response: Response;

    try {
      response = await fetch(
        `${MP_API}/v1/payments/${encodeURIComponent(input.providerPaymentId)}/refunds`,
        {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            authorization: `Bearer ${this.config.accessToken}`,
            'x-idempotency-key': input.idempotencyKey,
          },
          body: JSON.stringify({
            amount: Number((input.amountCents / 100).toFixed(2)),
          }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        },
      );
    } catch (error) {
      const name = error instanceof Error ? error.name : 'error';
      this.logger.error(`Mercado Pago refund request error: ${name}`);
      throw new PaymentGatewayError(
        'ambiguous',
        name === 'TimeoutError' || name === 'AbortError'
          ? 'gateway_timeout'
          : 'gateway_network_error',
        'Não foi possível confirmar o estorno com o provedor.',
        HttpStatus.BAD_GATEWAY,
      );
    }

    const data = asRecord(await response.json().catch(() => ({})));

    if (!response.ok) {
      const code = errorCode(data).slice(0, 64);
      this.logger.warn(
        `Mercado Pago refund error: status=${response.status} code=${code}`,
      );

      if (response.status === 429 || response.status >= 500) {
        throw new PaymentGatewayError(
          'transient',
          response.status === 429 ? 'rate_limited' : `http_${response.status}`,
          'Provedor temporariamente indisponível para estorno.',
          HttpStatus.BAD_GATEWAY,
        );
      }

      throw new PaymentGatewayError(
        'permanent',
        code !== 'unknown' ? code : `http_${response.status}`,
        'Estorno rejeitado pelo provedor.',
        response.status,
      );
    }

    return { providerRefundId: asString(data.id) };
  }

  verifyWebhook(input: VerifyWebhookInput): boolean {
    let dataId = asString(input.query['data.id']);

    if (!dataId) {
      try {
        const body = asRecord(JSON.parse(input.rawBody.toString('utf8')));
        dataId = asString(asRecord(body.data).id);
      } catch {
        dataId = null;
      }
    }

    return validMercadoPagoSignature({
      secret: this.config.webhookSecret,
      signatureHeader: headerValue(input.headers, 'x-signature'),
      requestId: headerValue(input.headers, 'x-request-id'),
      dataId,
    });
  }
}
