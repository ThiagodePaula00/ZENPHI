import type {
  PaymentMethod,
  PaymentProvider,
} from '../database/enums.js';

export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

export type CardInput = {
  /** Digits only, 13–19 characters. Never logged or stored. */
  number: string;
  holderName: string;
  expMonth: number;
  expYear: number;
  cvv: string;
};

export type CreateChargeInput = {
  orderId: string;
  orderCode: string;
  amountCents: number;
  method: PaymentMethod;
  idempotencyKey: string;
  payerEmail: string;
  payerName: string;
  card?: CardInput;
};

export type ChargeStatus = 'pending' | 'succeeded' | 'failed';

export type CreateChargeResult = {
  providerPaymentId: string;
  status: ChargeStatus;
  actionType?: 'pix_code' | 'boleto_code' | 'checkout_url';
  actionCode?: string;
  cardLast4?: string;
  failureCode?: string;
  failureMessage?: string;
};

export type ProviderPaymentStatus =
  | 'pending'
  | 'succeeded'
  | 'failed'
  | 'canceled'
  | 'refunded';

export type ProviderPayment = {
  providerPaymentId: string;
  status: ProviderPaymentStatus;
  amountCents: number;
  externalReference: string | null;
  failureCode: string | null;
  failureMessage: string | null;
};

export type RefundInput = {
  providerPaymentId: string;
  amountCents: number;
  idempotencyKey: string;
};

export type VerifyWebhookInput = {
  headers: Record<string, string | string[] | undefined>;
  rawBody: Buffer;
  query: Record<string, unknown>;
};

export interface PaymentGateway {
  readonly name: PaymentProvider;
  createCharge(input: CreateChargeInput): Promise<CreateChargeResult>;
  getPayment(providerPaymentId: string): Promise<ProviderPayment | null>;
  refund(input: RefundInput): Promise<void>;
  verifyWebhook(input: VerifyWebhookInput): boolean;
}
