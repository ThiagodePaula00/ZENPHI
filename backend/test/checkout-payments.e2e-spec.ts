import { createHmac, randomUUID } from 'node:crypto';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { entities } from '../src/config/typeorm-options.js';
import type { EmailQueue } from '../src/email/email.queue.js';
import { RateLimitService } from '../src/common/rate-limit.service.js';
import { OrderLockService } from '../src/orders/order-lock.service.js';
import type { OrdersGateway } from '../src/orders/orders.gateway.js';
import { OrdersService } from '../src/orders/orders.service.js';
import {
  PaymentGatewayError,
  type CreateChargeInput,
  type CreateChargeResult,
  type PaymentGateway,
  type ProviderPayment,
  type RefundInput,
  type RefundResult,
  type VerifyWebhookInput,
} from '../src/orders/payment.gateway.js';
import { PaymentRefundsQueue } from '../src/orders/payment-refunds.queue.js';
import { PaymentRefundsService } from '../src/orders/payment-refunds.service.js';
import { PaymentsService } from '../src/orders/payments.service.js';
import { CouponsService } from '../src/promotions/coupons.service.js';
import type { NewsletterService } from '../src/promotions/newsletter.service.js';
import {
  PAYMENT_REFUND_JOB,
  QUEUE_PREFIX,
  RETURNS_QUEUE,
} from '../src/queue/queue.constants.js';
import type { RedisService } from '../src/redis/redis.module.js';

const WEBHOOK_SECRET = 'integration-test-webhook-secret-32chars!';
const PG_HOST = process.env.TEST_POSTGRES_HOST ?? '127.0.0.1';
const PG_PORT = Number(process.env.TEST_POSTGRES_PORT ?? 55432);
const PG_USER = process.env.TEST_POSTGRES_USER ?? 'zenphi_test';
const PG_PASSWORD = process.env.TEST_POSTGRES_PASSWORD ?? 'zenphi_test';
const PG_DB = process.env.TEST_POSTGRES_DB ?? 'zenphi_test';
const REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://127.0.0.1:56379';

function signWebhook(dataId: string, requestId: string, tsSeconds: number): string {
  const manifest = `id:${dataId};request-id:${requestId};ts:${tsSeconds};`;
  const v1 = createHmac('sha256', WEBHOOK_SECRET).update(manifest).digest('hex');
  return `ts=${tsSeconds},v1=${v1}`;
}

class ControlledPaymentGateway implements PaymentGateway {
  readonly name = 'mercadopago' as const;

  createChargeImpl: (input: CreateChargeInput) => Promise<CreateChargeResult> =
    async (input) => ({
      providerPaymentId: `mp_${randomUUID().slice(0, 12)}`,
      status: 'pending',
      actionType: 'pix_code',
      actionCode: `PIX-${input.orderCode}`,
    });

  getPaymentImpl: (id: string) => Promise<ProviderPayment | null> = async () => null;

  refundImpl: (input: RefundInput) => Promise<RefundResult> = async () => ({
    providerRefundId: `mp_ref_${randomUUID().slice(0, 12)}`,
  });

  readonly refundCalls: RefundInput[] = [];
  readonly chargeCalls: CreateChargeInput[] = [];

  reset(): void {
    this.refundCalls.length = 0;
    this.chargeCalls.length = 0;
    this.createChargeImpl = async (input) => ({
      providerPaymentId: `mp_${randomUUID().slice(0, 12)}`,
      status: 'pending',
      actionType: 'pix_code',
      actionCode: `PIX-${input.orderCode}`,
    });
    this.getPaymentImpl = async () => null;
    this.refundImpl = async () => ({
      providerRefundId: `mp_ref_${randomUUID().slice(0, 12)}`,
    });
  }

  async createCharge(input: CreateChargeInput): Promise<CreateChargeResult> {
    this.chargeCalls.push(input);
    return this.createChargeImpl(input);
  }

  async getPayment(providerPaymentId: string): Promise<ProviderPayment | null> {
    return this.getPaymentImpl(providerPaymentId);
  }

  async refund(input: RefundInput): Promise<RefundResult> {
    this.refundCalls.push(input);
    return this.refundImpl(input);
  }

  verifyWebhook(input: VerifyWebhookInput): boolean {
    const header = input.headers['x-signature'];
    const reqId = input.headers['x-request-id'];
    const dataId = input.query['data.id'];
    if (
      typeof header !== 'string' ||
      typeof reqId !== 'string' ||
      typeof dataId !== 'string'
    ) {
      return false;
    }
    const tsPart = header.split(',').find((p) => p.startsWith('ts='));
    if (!tsPart) return false;
    const ts = Number(tsPart.slice(3));
    return header === signWebhook(dataId, reqId, ts);
  }
}

async function waitFor(
  predicate: () => Promise<boolean>,
  timeoutMs = 8_000,
  stepMs = 100,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, stepMs));
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for condition`);
}

describe('Checkout & Payments Integration (real PostgreSQL + Redis + BullMQ)', () => {
  let dataSource: DataSource;
  let redis: Redis;
  let bullQueue: Queue;
  let refundsQueue: PaymentRefundsQueue;
  let refundsService: PaymentRefundsService;
  let paymentsService: PaymentsService;
  let ordersService: OrdersService;
  let gateway: ControlledPaymentGateway;

  let userA: { id: string; email: string; name: string };
  let userB: { id: string; email: string; name: string };
  let productId: string;
  let variantId: string;

  const emailQueueStub = {
    enqueueOrder: vi.fn(async () => undefined),
    enqueueOrderEmail: vi.fn(async () => undefined),
    enqueueBackInStock: vi.fn(async () => undefined),
    enqueueNewsletter: vi.fn(async () => undefined),
    enqueueCoupon: vi.fn(async () => undefined),
    enqueueVerifyEmail: vi.fn(async () => undefined),
    enqueuePasswordReset: vi.fn(async () => undefined),
    enqueueEmailChange: vi.fn(async () => undefined),
    enqueueAccountDeleteConfirm: vi.fn(async () => undefined),
  } as unknown as EmailQueue;

  const eventsStub = {
    emitOrderNew: vi.fn(),
    emitOrderUpdated: vi.fn(),
    emitOrderMessage: vi.fn(),
    emitAdminNotification: vi.fn(),
  } as unknown as OrdersGateway;

  const newsletterStub = {
    notifyBackInStock: vi.fn(async () => undefined),
  } as unknown as NewsletterService;

  beforeAll(async () => {
    const { readdirSync } = await import('node:fs');
    const path = await import('node:path');
    const { pathToFileURL } = await import('node:url');

    const migrationsDir =
      process.env.TEST_MIGRATIONS_DIR ??
      path.join(process.cwd(), 'dist', 'database', 'migrations');
    const migrationFiles = readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.js'))
      .sort();
    const migrationClasses: (new () => unknown)[] = [];
    for (const file of migrationFiles) {
      const mod = (await import(pathToFileURL(path.join(migrationsDir, file)).href)) as Record<
        string,
        new () => unknown
      >;
      for (const value of Object.values(mod)) {
        if (typeof value === 'function') migrationClasses.push(value);
      }
    }

    dataSource = new DataSource({
      type: 'postgres',
      host: PG_HOST,
      port: PG_PORT,
      username: PG_USER,
      password: PG_PASSWORD,
      database: PG_DB,
      entities,
      migrations: migrationClasses as never[],
      synchronize: false,
    });
    await dataSource.initialize();
    await dataSource.runMigrations();

    redis = new Redis(REDIS_URL, { maxRetriesPerRequest: null });
    const redisService = { client: redis } as unknown as RedisService;
    const rateLimit = {
      hash: (value: string) =>
        createHmac('sha256', 'test-rate-limit-secret').update(value).digest('hex'),
    } as unknown as RateLimitService;

    bullQueue = new Queue(RETURNS_QUEUE, {
      connection: { url: REDIS_URL, maxRetriesPerRequest: null },
      prefix: QUEUE_PREFIX,
    });
    refundsQueue = new PaymentRefundsQueue(bullQueue);
    gateway = new ControlledPaymentGateway();

    refundsService = new PaymentRefundsService(dataSource, gateway, refundsQueue);
    paymentsService = new PaymentsService(
      dataSource,
      gateway,
      eventsStub,
      emailQueueStub,
      newsletterStub,
      refundsService,
    );
    const locks = new OrderLockService(redisService, rateLimit);
    const coupons = new CouponsService(dataSource);
    ordersService = new OrdersService(
      dataSource,
      paymentsService,
      locks,
      eventsStub,
      emailQueueStub,
      coupons,
      newsletterStub,
    );
  });

  afterAll(async () => {
    await bullQueue?.close();
    await redis?.quit();
    await dataSource?.destroy();
  });

  beforeEach(async () => {
    gateway.reset();
    vi.clearAllMocks();
    await redis.flushdb();
    await dataSource.query(`
      TRUNCATE TABLE
        payment_refunds,
        payment_events,
        payments,
        stock_reservations,
        order_status_events,
        order_messages,
        order_items,
        order_return_items,
        order_returns,
        orders,
        cart_items,
        carts,
        coupons,
        product_images,
        product_variants,
        products,
        users
      RESTART IDENTITY CASCADE
    `);

    const [a] = (await dataSource.query(
      `INSERT INTO users (name, email, password_hash, role, email_verified_at)
       VALUES ('Alice Teste', 'alice@example.com', 'hash-a', 'user', now())
       RETURNING id, email, name`,
    )) as { id: string; email: string; name: string }[];
    const [b] = (await dataSource.query(
      `INSERT INTO users (name, email, password_hash, role, email_verified_at)
       VALUES ('Bruno Teste', 'bruno@example.com', 'hash-b', 'user', now())
       RETURNING id, email, name`,
    )) as { id: string; email: string; name: string }[];
    userA = a;
    userB = b;

    const [prod] = (await dataSource.query(
      `INSERT INTO products (name, slug, description, category, price_cents, status, is_active)
       VALUES ('Camiseta Teste', 'camiseta-teste', 'Desc', 'camisetas', 10000, 'active', true)
       RETURNING id`,
    )) as { id: string }[];
    productId = prod.id;

    const [variant] = (await dataSource.query(
      `INSERT INTO product_variants (product_id, sku, size, color_name, color_hex, stock_quantity)
       VALUES ($1, 'SKU-TEST-M-BLK', 'm', 'Preto', '#000000', 1)
       RETURNING id`,
      [productId],
    )) as { id: string }[];
    variantId = variant.id;
  });

  async function addToCart(userId: string, quantity = 1): Promise<void> {
    const [cart] = (await dataSource.query(
      `INSERT INTO carts (user_id) VALUES ($1) RETURNING id`,
      [userId],
    )) as { id: string }[];
    await dataSource.query(
      `INSERT INTO cart_items (cart_id, variant_id, quantity) VALUES ($1, $2, $3)`,
      [cart.id, variantId, quantity],
    );
  }

  async function stockOf(id = variantId): Promise<number> {
    const [row] = (await dataSource.query(
      `SELECT stock_quantity AS "qty" FROM product_variants WHERE id = $1`,
      [id],
    )) as { qty: number }[];
    return row.qty;
  }

  async function latestPaymentOf(orderId: string): Promise<{
    id: string;
    providerPaymentId: string;
  }> {
    const [row] = (await dataSource.query(
      `SELECT id, provider_payment_id AS "providerPaymentId"
         FROM payments
        WHERE order_id = $1
        ORDER BY created_at DESC
        LIMIT 1`,
      [orderId],
    )) as { id: string; providerPaymentId: string }[];
    return row;
  }

  // A. Stock concurrency
  it('A: only one of two simultaneous checkouts reserves the last unit (stock never negative)', async () => {
    await addToCart(userA.id, 1);
    await addToCart(userB.id, 1);

    const results = await Promise.allSettled([
      ordersService.checkout(userA, { method: 'pix' }, randomUUID()),
      ordersService.checkout(userB, { method: 'pix' }, randomUUID()),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(await stockOf()).toBe(0);

    const [{ count }] = (await dataSource.query(
      `SELECT COUNT(*)::int AS count FROM orders`,
    )) as { count: number }[];
    expect(count).toBe(1);

    const [{ activeReservations }] = (await dataSource.query(
      `SELECT COUNT(*)::int AS "activeReservations"
         FROM stock_reservations
        WHERE released_at IS NULL AND consumed_at IS NULL`,
    )) as { activeReservations: number }[];
    expect(activeReservations).toBe(1);
  });

  // B. Checkout idempotency
  it('B: same idempotency key returns a single order with no duplicate reservation', async () => {
    await dataSource.query(
      `UPDATE product_variants SET stock_quantity = 5 WHERE id = $1`,
      [variantId],
    );
    await addToCart(userA.id, 1);
    const key = randomUUID();

    const first = await ordersService.checkout(userA, { method: 'pix' }, key);
    const second = await ordersService.checkout(userA, { method: 'pix' }, key);

    expect(second.order.id).toBe(first.order.id);
    expect(await stockOf()).toBe(4);

    // Repeating the same key with a different method follows current contract:
    // returns the existing order without creating a second charge or reservation.
    const third = await ordersService.checkout(userA, { method: 'boleto' }, key);
    expect(third.order.id).toBe(first.order.id);
    expect(gateway.chargeCalls).toHaveLength(1);

    const [{ ordersCount }] = (await dataSource.query(
      `SELECT COUNT(*)::int AS "ordersCount" FROM orders`,
    )) as { ordersCount: number }[];
    expect(ordersCount).toBe(1);
  });

  // C. Concurrent payment approval and cancellation
  it('C: concurrent payment approval and cancellation yield consistent final states', async () => {
    await addToCart(userA.id, 1);
    const created = await ordersService.checkout(
      userA,
      { method: 'pix' },
      randomUUID(),
    );
    const { providerPaymentId } = await latestPaymentOf(created.order.id);

    gateway.getPaymentImpl = async () => ({
      providerPaymentId,
      status: 'succeeded',
      amountCents: 10000,
      externalReference: created.order.id,
      failureCode: null,
      failureMessage: null,
    });

    const ts = Math.floor(Date.now() / 1000);
    const reqId = randomUUID();
    const webhookInput: VerifyWebhookInput = {
      headers: {
        'x-signature': signWebhook(providerPaymentId, reqId, ts),
        'x-request-id': reqId,
      },
      query: { 'data.id': providerPaymentId },
      rawBody: Buffer.from(
        JSON.stringify({ type: 'payment', data: { id: providerPaymentId } }),
      ),
    };

    const [webhookResult, cancelResult] = await Promise.allSettled([
      paymentsService.handleMercadoPagoWebhook(webhookInput),
      ordersService.cancelOwnOrder(userA.id, created.order.id),
    ]);

    expect(webhookResult.status).toBe('fulfilled');

    const [orderRow] = (await dataSource.query(
      `SELECT status FROM orders WHERE id = $1`,
      [created.order.id],
    )) as { status: string }[];
    const [paymentRow] = (await dataSource.query(
      `SELECT status FROM payments WHERE order_id = $1`,
      [created.order.id],
    )) as { status: string }[];
    const refunds = (await dataSource.query(
      `SELECT status FROM payment_refunds WHERE order_id = $1`,
      [created.order.id],
    )) as { status: string }[];

    if (orderRow.status === 'paid') {
      expect(cancelResult.status).toBe('rejected');
      expect(paymentRow.status).toBe('succeeded');
      expect(await stockOf()).toBe(0);
    } else {
      expect(orderRow.status).toBe('canceled');
      expect(await stockOf()).toBe(1);
      // Either cancel refunded inline, or late approval persisted a refund outbox row.
      expect(
        paymentRow.status === 'refunded' ||
          (paymentRow.status === 'succeeded' && refunds.length === 1),
      ).toBe(true);
    }
  });

  // D. Duplicate webhooks
  it('D: repeated identical webhooks are ignored and side effects run only once', async () => {
    await addToCart(userA.id, 1);
    const created = await ordersService.checkout(
      userA,
      { method: 'pix' },
      randomUUID(),
    );
    const { providerPaymentId } = await latestPaymentOf(created.order.id);

    gateway.getPaymentImpl = async () => ({
      providerPaymentId,
      status: 'succeeded',
      amountCents: 10000,
      externalReference: created.order.id,
      failureCode: null,
      failureMessage: null,
    });

    const ts = Math.floor(Date.now() / 1000);
    const reqId = randomUUID();
    const webhookInput: VerifyWebhookInput = {
      headers: {
        'x-signature': signWebhook(providerPaymentId, reqId, ts),
        'x-request-id': reqId,
      },
      query: { 'data.id': providerPaymentId },
      rawBody: Buffer.from(
        JSON.stringify({ type: 'payment', data: { id: providerPaymentId } }),
      ),
    };

    await Promise.all([
      paymentsService.handleMercadoPagoWebhook(webhookInput),
      paymentsService.handleMercadoPagoWebhook(webhookInput),
      paymentsService.handleMercadoPagoWebhook(webhookInput),
    ]);

    const [{ eventsCount }] = (await dataSource.query(
      `SELECT COUNT(*)::int AS "eventsCount" FROM payment_events`,
    )) as { eventsCount: number }[];
    expect(eventsCount).toBe(1);

    const [{ paidEvents }] = (await dataSource.query(
      `SELECT COUNT(*)::int AS "paidEvents"
         FROM order_status_events
        WHERE order_id = $1 AND status = 'paid'`,
      [created.order.id],
    )) as { paidEvents: number }[];
    expect(paidEvents).toBe(1);

    const [orderRow] = (await dataSource.query(
      `SELECT status FROM orders WHERE id = $1`,
      [created.order.id],
    )) as { status: string }[];
    expect(orderRow.status).toBe('paid');
  });

  // E. Late payment approved after expiration
  it('E: late payment on expired order persists refund outbox row and worker completes refund', async () => {
    await addToCart(userA.id, 1);
    const created = await ordersService.checkout(
      userA,
      { method: 'pix' },
      randomUUID(),
    );
    const { providerPaymentId } = await latestPaymentOf(created.order.id);

    // Force reservation expiration and expire the order through real DB state.
    await dataSource.query(
      `UPDATE stock_reservations SET expires_at = now() - interval '1 minute' WHERE order_id = $1`,
      [created.order.id],
    );
    await ordersService.getOrderDetail(userA.id, created.order.id);

    const [expiredOrder] = (await dataSource.query(
      `SELECT status FROM orders WHERE id = $1`,
      [created.order.id],
    )) as { status: string }[];
    expect(expiredOrder.status).toBe('expired');
    expect(await stockOf()).toBe(1);

    gateway.getPaymentImpl = async () => ({
      providerPaymentId,
      status: 'succeeded',
      amountCents: 10000,
      externalReference: created.order.id,
      failureCode: null,
      failureMessage: null,
    });

    const ts = Math.floor(Date.now() / 1000);
    const reqId = randomUUID();
    await paymentsService.handleMercadoPagoWebhook({
      headers: {
        'x-signature': signWebhook(providerPaymentId, reqId, ts),
        'x-request-id': reqId,
      },
      query: { 'data.id': providerPaymentId },
      rawBody: Buffer.from(
        JSON.stringify({ type: 'payment', data: { id: providerPaymentId } }),
      ),
    });

    const [pendingRefund] = (await dataSource.query(
      `SELECT id, status, idempotency_key AS "idempotencyKey", job_enqueued_at AS "jobEnqueuedAt"
         FROM payment_refunds
        WHERE order_id = $1`,
      [created.order.id],
    )) as { id: string; status: string; idempotencyKey: string; jobEnqueuedAt: Date | null }[];
    expect(pendingRefund).toBeDefined();
    expect(pendingRefund.status).toBe('pending');
    expect(pendingRefund.jobEnqueuedAt).not.toBeNull();

    const worker = new Worker(
      RETURNS_QUEUE,
      async (job) => {
        if (job.name === PAYMENT_REFUND_JOB) {
          await refundsService.processRefund(String(job.data.refundId));
        }
      },
      {
        connection: { url: REDIS_URL, maxRetriesPerRequest: null },
        prefix: QUEUE_PREFIX,
      },
    );

    try {
      await waitFor(async () => {
        const [r] = (await dataSource.query(
          `SELECT status FROM payment_refunds WHERE id = $1`,
          [pendingRefund.id],
        )) as { status: string }[];
        return r?.status === 'succeeded';
      });
    } finally {
      await worker.close();
    }

    const [finalPayment] = (await dataSource.query(
      `SELECT status FROM payments WHERE order_id = $1`,
      [created.order.id],
    )) as { status: string }[];
    expect(finalPayment.status).toBe('refunded');
    expect(gateway.refundCalls).toHaveLength(1);
    expect(gateway.refundCalls[0].idempotencyKey).toBe(
      pendingRefund.idempotencyKey,
    );
  });

  // F. Gateway failure during checkout
  it('F: temporary gateway failure releases reservation and allows safe retry', async () => {
    await addToCart(userA.id, 1);
    gateway.createChargeImpl = async () => {
      throw new Error('upstream timeout');
    };

    await expect(
      ordersService.checkout(userA, { method: 'pix' }, randomUUID()),
    ).rejects.toThrow();

    expect(await stockOf()).toBe(1);
    const [failedOrder] = (await dataSource.query(
      `SELECT id, status FROM orders WHERE user_id = $1`,
      [userA.id],
    )) as { id: string; status: string }[];
    expect(failedOrder.status).toBe('payment_failed');

    // Now the gateway recovers and user retries payment on the same order.
    gateway.reset();
    const retried = await ordersService.payOrder(
      userA,
      failedOrder.id,
      { method: 'pix' },
      randomUUID(),
    );
    expect(retried.order.id).toBe(failedOrder.id);
    expect(retried.order.status).toBe('pending_payment');
    expect(await stockOf()).toBe(0);

    const [{ ordersCount }] = (await dataSource.query(
      `SELECT COUNT(*)::int AS "ordersCount" FROM orders`,
    )) as { ordersCount: number }[];
    expect(ordersCount).toBe(1);
  });

  // G. Temporary & permanent failure during refund
  it('G: transient refund failure stays recoverable and succeeds on retry with same idempotency key; permanent failure stops retrying', async () => {
    await addToCart(userA.id, 1);
    const created = await ordersService.checkout(
      userA,
      { method: 'pix' },
      randomUUID(),
    );
    const { id: paymentId, providerPaymentId } = await latestPaymentOf(created.order.id);

    await dataSource.query(
      `UPDATE orders SET status = 'canceled' WHERE id = $1`,
      [created.order.id],
    );
    await dataSource.query(
      `UPDATE payments SET status = 'succeeded' WHERE id = $1`,
      [paymentId],
    );

    const refundId = await dataSource.transaction((manager) =>
      refundsService.recordLatePaymentRefund(manager, {
        orderId: created.order.id,
        paymentId,
        provider: 'mercadopago',
        providerPaymentId,
        amountCents: 10000,
      }),
    );
    expect(refundId).not.toBeNull();

    // First attempt: transient 503 failure.
    gateway.refundImpl = async () => {
      throw new PaymentGatewayError(
        'transient',
        'http_503',
        'Provedor temporariamente indisponível para estorno.',
        502,
      );
    };

    await expect(refundsService.processRefund(refundId!)).rejects.toThrow();

    const [afterFailure] = (await dataSource.query(
      `SELECT status, attempts, last_error_code AS "lastErrorCode", idempotency_key AS "idempotencyKey"
         FROM payment_refunds WHERE id = $1`,
      [refundId],
    )) as {
      status: string;
      attempts: number;
      lastErrorCode: string;
      idempotencyKey: string;
    }[];
    expect(afterFailure.status).toBe('pending');
    expect(afterFailure.attempts).toBe(1);
    expect(afterFailure.lastErrorCode).toBe('http_503');

    const [paymentStillSucceeded] = (await dataSource.query(
      `SELECT status FROM payments WHERE id = $1`,
      [paymentId],
    )) as { status: string }[];
    expect(paymentStillSucceeded.status).toBe('succeeded');

    // Second attempt: gateway succeeds using the EXACT same idempotency key.
    gateway.refundImpl = async () => ({ providerRefundId: 'mp_ref_ok_1' });
    const outcome = await refundsService.processRefund(refundId!);
    expect(outcome).toBe('succeeded');

    expect(gateway.refundCalls).toHaveLength(2);
    expect(gateway.refundCalls[0].idempotencyKey).toBe(
      gateway.refundCalls[1].idempotencyKey,
    );

    const [finalRefund] = (await dataSource.query(
      `SELECT status, provider_refund_id AS "providerRefundId"
         FROM payment_refunds WHERE id = $1`,
      [refundId],
    )) as { status: string; providerRefundId: string }[];
    expect(finalRefund.status).toBe('succeeded');
    expect(finalRefund.providerRefundId).toBe('mp_ref_ok_1');

    // Calling processRefund again is a no-op (never refunds twice).
    expect(await refundsService.processRefund(refundId!)).toBe('skipped');
    expect(gateway.refundCalls).toHaveLength(2);
  });

  // H. Recovery after crash before publishing BullMQ job
  it('H: outbox recovery republishes pending refund left unpublished after a crash and worker processes it', async () => {
    await addToCart(userA.id, 1);
    const created = await ordersService.checkout(
      userA,
      { method: 'pix' },
      randomUUID(),
    );
    const { id: paymentId, providerPaymentId } = await latestPaymentOf(created.order.id);

    await dataSource.query(
      `UPDATE orders SET status = 'expired' WHERE id = $1`,
      [created.order.id],
    );
    await dataSource.query(
      `UPDATE payments SET status = 'succeeded' WHERE id = $1`,
      [paymentId],
    );

    // Persist refund in PostgreSQL WITHOUT enqueueing in Redis (simulates crash before enqueue).
    const refundId = await dataSource.transaction((manager) =>
      refundsService.recordLatePaymentRefund(manager, {
        orderId: created.order.id,
        paymentId,
        provider: 'mercadopago',
        providerPaymentId,
        amountCents: 10000,
      }),
    );

    const [beforeSweep] = (await dataSource.query(
      `SELECT status, job_enqueued_at AS "jobEnqueuedAt"
         FROM payment_refunds WHERE id = $1`,
      [refundId],
    )) as { status: string; jobEnqueuedAt: Date | null }[];
    expect(beforeSweep.status).toBe('pending');
    expect(beforeSweep.jobEnqueuedAt).toBeNull();

    // Also simulate a stale processing lock on another row? Keep focused: sweep recovers & enqueues.
    const sweep = await refundsService.recoverAndDispatchPending();
    expect(sweep.enqueued).toBe(1);

    const worker = new Worker(
      RETURNS_QUEUE,
      async (job) => {
        if (job.name === PAYMENT_REFUND_JOB) {
          await refundsService.processRefund(String(job.data.refundId));
        }
      },
      {
        connection: { url: REDIS_URL, maxRetriesPerRequest: null },
        prefix: QUEUE_PREFIX,
      },
    );

    try {
      await waitFor(async () => {
        const [r] = (await dataSource.query(
          `SELECT status FROM payment_refunds WHERE id = $1`,
          [refundId],
        )) as { status: string }[];
        return r?.status === 'succeeded';
      });
    } finally {
      await worker.close();
    }

    const [finalPayment] = (await dataSource.query(
      `SELECT status FROM payments WHERE id = $1`,
      [paymentId],
    )) as { status: string }[];
    expect(finalPayment.status).toBe('refunded');
    expect(gateway.refundCalls).toHaveLength(1);
  });

  // I. Permanent failure stops retrying immediately (no infinite retries)
  it('G2: permanent gateway rejection marks refund as failed without infinite retries', async () => {
    await addToCart(userA.id, 1);
    const created = await ordersService.checkout(
      userA,
      { method: 'pix' },
      randomUUID(),
    );
    const { id: paymentId, providerPaymentId } = await latestPaymentOf(created.order.id);

    await dataSource.query(
      `UPDATE orders SET status = 'canceled' WHERE id = $1`,
      [created.order.id],
    );
    await dataSource.query(
      `UPDATE payments SET status = 'succeeded' WHERE id = $1`,
      [paymentId],
    );

    const refundId = await dataSource.transaction((manager) =>
      refundsService.recordLatePaymentRefund(manager, {
        orderId: created.order.id,
        paymentId,
        provider: 'mercadopago',
        providerPaymentId,
        amountCents: 10000,
      }),
    );

    gateway.refundImpl = async () => {
      throw new PaymentGatewayError(
        'permanent',
        'payment_not_refundable',
        'Estorno rejeitado pelo provedor.',
        422,
      );
    };

    await expect(refundsService.processRefund(refundId!)).rejects.toThrow(
      'Payment refund failed permanently: payment_not_refundable',
    );

    const [row] = (await dataSource.query(
      `SELECT status, attempts, last_error_code AS "lastErrorCode", failed_at AS "failedAt"
         FROM payment_refunds WHERE id = $1`,
      [refundId],
    )) as { status: string; attempts: number; lastErrorCode: string; failedAt: Date | null }[];
    expect(row.status).toBe('failed');
    expect(row.attempts).toBe(1);
    expect(row.lastErrorCode).toBe('payment_not_refundable');
    expect(row.failedAt).not.toBeNull();

    // Sweeper must NOT re-enqueue a permanently failed refund.
    const sweep = await refundsService.recoverAndDispatchPending();
    expect(sweep.enqueued).toBe(0);
  });

  // J. Stale processing lock recovery after worker crash mid-flight
  it('H2: stale processing lock from a crashed worker is recovered and completed', async () => {
    await addToCart(userA.id, 1);
    const created = await ordersService.checkout(
      userA,
      { method: 'pix' },
      randomUUID(),
    );
    const { id: paymentId, providerPaymentId } = await latestPaymentOf(created.order.id);

    await dataSource.query(
      `UPDATE orders SET status = 'expired' WHERE id = $1`,
      [created.order.id],
    );
    await dataSource.query(
      `UPDATE payments SET status = 'succeeded' WHERE id = $1`,
      [paymentId],
    );

    const refundId = await dataSource.transaction((manager) =>
      refundsService.recordLatePaymentRefund(manager, {
        orderId: created.order.id,
        paymentId,
        provider: 'mercadopago',
        providerPaymentId,
        amountCents: 10000,
      }),
    );

    // Simulate a worker that claimed the row and crashed 5 minutes ago.
    await dataSource.query(
      `UPDATE payment_refunds
          SET status = 'processing',
              locked_at = now() - interval '5 minutes',
              locked_by = 'crashed-worker:999',
              attempts = 1
        WHERE id = $1`,
      [refundId],
    );

    const sweep = await refundsService.recoverAndDispatchPending();
    expect(sweep.recoveredLocks).toBe(1);
    expect(sweep.enqueued).toBe(1);

    const outcome = await refundsService.processRefund(refundId!);
    expect(outcome).toBe('succeeded');

    const [payment] = (await dataSource.query(
      `SELECT status FROM payments WHERE id = $1`,
      [paymentId],
    )) as { status: string }[];
    expect(payment.status).toBe('refunded');
  });
});
