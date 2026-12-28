import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomBytes, randomUUID } from 'node:crypto';
import { DataSource, type EntityManager } from 'typeorm';

import { logEvent } from '../common/logging.js';
import { returningRows } from '../common/query.js';
import { EmailQueue } from '../email/email.queue.js';
import { envInt } from '../common/rate-limit.service.js';
import { CouponsService, type CouponPreview } from '../promotions/coupons.service.js';
import { NewsletterService } from '../promotions/newsletter.service.js';
import type {
  OrderMessageSender,
  OrderStatus,
  PaymentMethod,
} from '../database/enums.js';
import { OrderLockService } from './order-lock.service.js';
import { OrdersGateway } from './orders.gateway.js';
import {
  canRetryPayment,
  canUserCancel,
  isPaidStatus,
  nextFulfillmentStatus,
} from './order-status.js';
import type {
  AdminListOrdersDto,
  CheckoutDto,
  PayOrderDto,
} from './orders.dto.js';
import type {
  AdminNotifications,
  AdminNotificationItem,
  AdminOrderSummary,
  CheckoutResult,
  CustomerView,
  OrderEventView,
  OrderItemView,
  OrderMessageView,
  OrderSummary,
  OrderView,
  PaymentView,
} from './orders.types.js';
import { enqueueOrderEmail } from './order-email.js';
import { PaymentsService } from './payments.service.js';
import { loadOrderReturns } from '../returns/return-queries.js';
import {
  isOrderFullyRefunded,
  returnEligibility,
} from '../returns/return-rules.js';

type OrderOwner = { id: string; email: string; name: string };

type OrderBaseRow = {
  id: string;
  code: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentProvider: string;
  subtotalCents: number;
  totalCents: number;
  couponCode: string | null;
  discountCents: number;
  currency: string;
  paidAt: Date | string | null;
  canceledAt: Date | string | null;
  deliveredAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
};

type CartRow = {
  variantId: string;
  productId: string;
  productName: string;
  productSlug: string;
  size: string;
  colorName: string;
  imageUrl: string | null;
  priceCents: number;
  quantity: number;
  productStatus: string;
  isActive: boolean;
};

type CreatedOrder = {
  orderId: string;
  code: string;
  totalCents: number;
  paymentId: string;
};

export type AgentCheckoutResult = {
  preferenceId: string;
  initPoint: string;
  orderId: string;
  total: number;
  code: string;
  provider: string;
};

export type AgentOrderStatusRow = {
  id: string;
  code: string;
  status: OrderStatus;
  totalCents: number;
  currency: string;
  itemCount: number;
  createdAt: Date | string;
};

export function safeMercadoPagoInitPoint(value: string | undefined): string | null {
  if (!value) return null;

  try {
    const url = new URL(value);
    const production = process.env.NODE_ENV === 'production';
    const protocolOk = url.protocol === 'https:' || (!production && url.protocol === 'http:');
    const hostOk = /(?:^|\.)mercadopago\.com(?:\.br)?$/i.test(url.hostname);

    return protocolOk && hostOk ? url.toString() : null;
  } catch {
    return null;
  }
}

const IDEMPOTENCY_KEY =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requireIdempotencyKey(raw: string | undefined): string {
  const value = (raw ?? '').trim();

  if (!IDEMPOTENCY_KEY.test(value)) {
    throw new BadRequestException(
      'Cabeçalho Idempotency-Key ausente ou inválido.',
    );
  }

  return value.toLowerCase();
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

@Injectable()
export class OrdersService implements OnModuleInit, OnModuleDestroy {
  private expireTimer: NodeJS.Timeout | null = null;
  private expiring = false;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly payments: PaymentsService,
    private readonly locks: OrderLockService,
    private readonly gateway: OrdersGateway,
    private readonly emailQueue: EmailQueue,
    private readonly coupons: CouponsService,
    private readonly newsletter: NewsletterService,
  ) {}

  onModuleInit(): void {
    this.expireTimer = setInterval(() => {
      void this.expirePendingOrders();
    }, 30_000);
    this.expireTimer.unref();
  }

  onModuleDestroy(): void {
    if (this.expireTimer) clearInterval(this.expireTimer);
  }

  /**
   * Turns the cart into an order. Prices come from the database, stock is
   * decremented with a conditional UPDATE and reserved for a short window.
   * The same Idempotency-Key returns the same order instead of charging twice.
   */
  async checkout(
    owner: OrderOwner,
    dto: CheckoutDto,
    rawKey: string | undefined,
  ): Promise<CheckoutResult> {
    const idempotencyKey = requireIdempotencyKey(rawKey);

    if (dto.method === 'card' && !dto.card) {
      throw new BadRequestException('Informe os dados do cartão.');
    }

    if (dto.method !== 'card' && dto.card) {
      throw new BadRequestException(
        'Os dados do cartão não são usados neste método de pagamento.',
      );
    }

    const release = await this.locks.acquire('checkout', owner.id);

    if (!release) {
      throw new ConflictException(
        'Já existe um checkout em andamento. Aguarde e tente novamente.',
      );
    }

    try {
      const existing = (await this.dataSource.query(
        `SELECT id FROM orders WHERE user_id = $1 AND idempotency_key = $2`,
        [owner.id, idempotencyKey],
      )) as { id: string }[];

      if (existing[0]) return this.resultFor(owner.id, existing[0].id);

      const created = await this.dataSource.transaction((manager) =>
        this.createOrder(
          manager,
          owner.id,
          dto.method,
          idempotencyKey,
          dto.couponCode ?? null,
        ),
      );

      await this.payments.dispatch(
        { id: created.orderId, code: created.code },
        { id: created.paymentId, amountCents: created.totalCents },
        {
          method: dto.method,
          card: dto.card,
          payerEmail: owner.email,
          payerName: owner.name,
        },
      );
      await this.saveAdminNotification({
        type: 'order',
        orderId: created.orderId,
        code: created.code,
        customerName: owner.name,
        preview: null,
        totalCents: created.totalCents,
      });
      this.gateway.emitOrderNew(created.orderId, owner.id);

      return this.resultFor(owner.id, created.orderId);
    } finally {
      await release();
    }
  }

  /**
   * Agentic Commerce checkout. Reads the cart, prices and stock only from the
   * database, creates a pending order and returns the Mercado Pago Preference
   * init point. No price, item or total comes from the model. Outside the
   * Mercado Pago provider (local development) the order uses the simulated
   * Pix flow and the init point is the local order payment page.
   */
  async createAgentCheckout(owner: OrderOwner): Promise<AgentCheckoutResult> {
    const release = await this.locks.acquire('checkout', owner.id);

    if (!release) {
      throw new ConflictException(
        'Já existe um checkout em andamento. Aguarde e tente novamente.',
      );
    }

    try {
      const provider = this.payments.providerName;
      const method: PaymentMethod = provider === 'mercadopago' ? 'card' : 'pix';
      const idempotencyKey = randomUUID();
      const created = await this.dataSource.transaction((manager) =>
        this.createOrder(manager, owner.id, method, idempotencyKey, null),
      );
      const charge = await this.payments.dispatch(
        { id: created.orderId, code: created.code },
        { id: created.paymentId, amountCents: created.totalCents },
        {
          method,
          payerEmail: owner.email,
          payerName: owner.name,
        },
      );

      if (charge.status !== 'pending') {
        throw new HttpException(
          'Não foi possível gerar o pagamento agora. Tente novamente.',
          HttpStatus.BAD_GATEWAY,
        );
      }

      let initPoint: string;

      if (provider === 'mercadopago') {
        const safeUrl =
          charge.actionType === 'checkout_url'
            ? safeMercadoPagoInitPoint(charge.actionCode)
            : null;

        if (!safeUrl) {
          throw new HttpException(
            'Não foi possível gerar o pagamento agora. Tente novamente.',
            HttpStatus.BAD_GATEWAY,
          );
        }

        initPoint = safeUrl;
      } else {
        initPoint = `/pedidos/${created.orderId}`;
      }

      await this.saveAdminNotification({
        type: 'order',
        orderId: created.orderId,
        code: created.code,
        customerName: owner.name,
        preview: null,
        totalCents: created.totalCents,
      });
      this.gateway.emitOrderNew(created.orderId, owner.id);

      return {
        preferenceId: charge.providerPaymentId,
        initPoint,
        orderId: created.orderId,
        total: created.totalCents,
        code: created.code,
        provider,
      };
    } finally {
      await release();
    }
  }

  /** Order status for the shopping assistant, always scoped to the owner. */
  async listAgentOrderStatus(
    userId: string,
    orderCode: string | null,
  ): Promise<AgentOrderStatusRow[]> {
    const normalizedCode = orderCode?.trim().toUpperCase() || null;
    const params: unknown[] = [userId];
    let codeFilter = '';

    if (normalizedCode) {
      params.push(normalizedCode);
      codeFilter = ' AND o.code = $2';
    }

    return (await this.dataSource.query(
      `SELECT o.id, o.code, o.status, o.total_cents AS "totalCents",
              o.currency, o.created_at AS "createdAt",
              COALESCE(SUM(oi.quantity), 0)::int AS "itemCount"
         FROM orders o
         LEFT JOIN order_items oi ON oi.order_id = o.id
        WHERE o.user_id = $1${codeFilter}
        GROUP BY o.id
        ORDER BY o.created_at DESC
        LIMIT 5`,
      params,
    )) as AgentOrderStatusRow[];
  }

  /** Retries the payment of a failed order with a new payment row. */
  async payOrder(
    owner: OrderOwner,
    orderId: string,
    dto: PayOrderDto,
    rawKey: string | undefined,
  ): Promise<CheckoutResult> {
    const idempotencyKey = requireIdempotencyKey(rawKey);
    const requestedMethod = dto.method ?? null;

    if (requestedMethod === 'card' && !dto.card) {
      throw new BadRequestException('Informe os dados do cartão.');
    }

    if (requestedMethod !== null && requestedMethod !== 'card' && dto.card) {
      throw new BadRequestException(
        'Os dados do cartão não são usados neste método de pagamento.',
      );
    }

    const release = await this.locks.acquire(
      'order-pay',
      `${owner.id}:${orderId}`,
    );

    if (!release) {
      throw new ConflictException(
        'Já existe um pagamento em andamento para este pedido. Aguarde.',
      );
    }

    try {
      const existing = (await this.dataSource.query(
        `SELECT p.id
           FROM payments p
           JOIN orders o ON o.id = p.order_id
          WHERE p.order_id = $1 AND p.idempotency_key = $2 AND o.user_id = $3`,
        [orderId, idempotencyKey, owner.id],
      )) as { id: string }[];

      if (existing[0]) return this.resultFor(owner.id, orderId);

      const rows = (await this.dataSource.query(
        `SELECT id, code, status, payment_method AS "paymentMethod",
                payment_provider AS "paymentProvider", total_cents AS "totalCents"
           FROM orders WHERE id = $1 AND user_id = $2`,
        [orderId, owner.id],
      )) as {
        id: string;
        code: string;
        status: OrderStatus;
        paymentMethod: PaymentMethod;
        paymentProvider: string;
        totalCents: number;
      }[];
      const order = rows[0];

      if (!order) throw new NotFoundException('Pedido não encontrado.');

      if (order.status === 'pending_payment') {
        throw new ConflictException(
          'Já existe um pagamento pendente para este pedido. Conclua o pagamento na página do pedido.',
        );
      }

      if (order.status !== 'payment_failed') {
        throw new ConflictException('Este pedido não aceita novo pagamento.');
      }

      if (order.paymentProvider !== this.payments.providerName) {
        throw new ConflictException(
          'Este pedido foi criado com outro meio de pagamento e não pode ser pago novamente.',
        );
      }

      const method = requestedMethod ?? order.paymentMethod;

      if (method === 'card' && !dto.card) {
        throw new BadRequestException('Informe os dados do cartão.');
      }

      const reservationMinutes = envInt(
        process.env,
        'ORDER_RESERVATION_MINUTES',
        15,
      );
      const paymentId = await this.dataSource.transaction(async (manager) => {
        const locked = (await manager.query(
          `SELECT status FROM orders WHERE id = $1 AND user_id = $2 FOR UPDATE`,
          [orderId, owner.id],
        )) as { status: OrderStatus }[];

        if (locked[0]?.status !== 'payment_failed') {
          throw new ConflictException('Este pedido não aceita novo pagamento.');
        }

        const items = (await manager.query(
          `SELECT variant_id AS "variantId", product_name AS "productName",
                  color_name AS "colorName", size, quantity
             FROM order_items
            WHERE order_id = $1 AND variant_id IS NOT NULL
            ORDER BY created_at, id`,
          [orderId],
        )) as {
          variantId: string;
          productName: string;
          colorName: string;
          size: string;
          quantity: number;
        }[];

        for (const item of items) {
          const reserved = returningRows(
            await manager.query(
              `UPDATE product_variants SET stock_quantity = stock_quantity - $2
                WHERE id = $1 AND stock_quantity >= $2 RETURNING id`,
              [item.variantId, item.quantity],
            ),
          ) as unknown[];

          if (reserved.length === 0) {
            throw new ConflictException(
              `Estoque insuficiente para ${item.productName} (${item.colorName} · ${item.size.toUpperCase()}).`,
            );
          }

          await manager.query(
            `INSERT INTO stock_reservations (order_id, variant_id, quantity, expires_at)
             VALUES ($1, $2, $3, now() + make_interval(mins => $4::int))
             ON CONFLICT (order_id, variant_id) DO UPDATE
               SET quantity = EXCLUDED.quantity,
                   expires_at = EXCLUDED.expires_at,
                   released_at = NULL,
                   consumed_at = NULL,
                   created_at = now()`,
            [orderId, item.variantId, item.quantity, reservationMinutes],
          );
        }

        await manager.query(
          `UPDATE orders SET status = 'pending_payment', payment_method = $2, updated_at = now() WHERE id = $1`,
          [orderId, method],
        );
        await manager.query(
          `INSERT INTO order_status_events (order_id, status) VALUES ($1, 'pending_payment')`,
          [orderId],
        );

        const inserted = (await manager.query(
          `INSERT INTO payments (order_id, provider, method, amount_cents, idempotency_key)
           VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [
            orderId,
            this.payments.providerName,
            method,
            order.totalCents,
            idempotencyKey,
          ],
        )) as { id: string }[];

        return inserted[0].id;
      });

      await this.payments.dispatch(
        { id: orderId, code: order.code },
        { id: paymentId, amountCents: order.totalCents },
        {
          method,
          card: dto.card,
          payerEmail: owner.email,
          payerName: owner.name,
        },
      );

      return this.resultFor(owner.id, orderId);
    } finally {
      await release();
    }
  }

  async previewCoupon(
    userId: string,
    rawCode: string,
  ): Promise<CouponPreview> {
    const rows = (await this.dataSource.query(
      `SELECT COALESCE(SUM(p.price_cents * ci.quantity), 0)::int AS "subtotalCents"
         FROM cart_items ci
         JOIN carts c ON c.id = ci.cart_id
         JOIN product_variants v ON v.id = ci.variant_id
         JOIN products p ON p.id = v.product_id
        WHERE c.user_id = $1 AND p.status = 'active' AND p.is_active = true`,
      [userId],
    )) as { subtotalCents: number }[];
    const subtotalCents = rows[0]?.subtotalCents ?? 0;

    if (subtotalCents <= 0) {
      throw new BadRequestException('Seu carrinho está vazio.');
    }

    return this.coupons.preview(rawCode, subtotalCents);
  }

  async listOrders(userId: string): Promise<OrderSummary[]> {
    const rows = (await this.dataSource.query(
      `SELECT o.id, o.code, o.status, o.payment_method AS "paymentMethod",
              o.total_cents AS "totalCents", o.created_at AS "createdAt",
              COALESCE((SELECT SUM(oi.quantity) FROM order_items oi WHERE oi.order_id = o.id), 0)::int AS "itemCount",
              (SELECT oi.image_url FROM order_items oi WHERE oi.order_id = o.id ORDER BY oi.created_at, oi.id LIMIT 1) AS "imageUrl",
              (SELECT json_build_object('id', oi.id, 'productSlug', p.slug)
                 FROM order_items oi JOIN products p ON p.id = oi.product_id
                 LEFT JOIN product_reviews r ON r.order_item_id = oi.id
                WHERE oi.order_id = o.id AND o.status = 'delivered' AND r.id IS NULL
                  AND p.status = 'active' AND p.is_active = true
                ORDER BY oi.created_at, oi.id LIMIT 1) AS "reviewTarget"
         FROM orders o
        WHERE o.user_id = $1
        ORDER BY o.created_at DESC
        LIMIT 50`,
      [userId],
    )) as Omit<OrderSummary, 'canCancel' | 'canRetryPayment'>[];

    return rows.map((row) => ({
      ...row,
      canCancel: canUserCancel(row.status),
      canRetryPayment: canRetryPayment(row.status),
    }));
  }

  async getOrderDetail(userId: string, orderId: string): Promise<OrderView> {
    const rows = (await this.dataSource.query(
      `SELECT id, status FROM orders WHERE id = $1 AND user_id = $2`,
      [orderId, userId],
    )) as { id: string; status: OrderStatus }[];

    if (!rows[0]) throw new NotFoundException('Pedido não encontrado.');

    if (rows[0].status === 'pending_payment') await this.expireOrder(orderId);

    if (isPaidStatus(rows[0].status)) {
      await this.dataSource.query(
        `UPDATE order_messages SET read_at = now()
          WHERE order_id = $1 AND sender = 'admin' AND read_at IS NULL`,
        [orderId],
      );
    }

    return this.loadOrderView(this.dataSource.manager, orderId);
  }

  async getAdminOrder(orderId: string): Promise<OrderView> {
    const rows = (await this.dataSource.query(
      `SELECT id, status FROM orders WHERE id = $1`,
      [orderId],
    )) as { id: string; status: OrderStatus }[];

    if (!rows[0]) throw new NotFoundException('Pedido não encontrado.');

    if (isPaidStatus(rows[0].status)) {
      await this.dataSource.query(
        `UPDATE order_messages SET read_at = now()
          WHERE order_id = $1 AND sender = 'user' AND read_at IS NULL`,
        [orderId],
      );
    }

    const base = await this.loadOrderView(this.dataSource.manager, orderId);
    const customers = (await this.dataSource.query(
      `SELECT u.id, u.name, u.email
         FROM orders o
         JOIN users u ON u.id = o.user_id
        WHERE o.id = $1`,
      [orderId],
    )) as CustomerView[];

    return { ...base, customer: customers[0] ?? null };
  }

  async listAdminOrders(query: AdminListOrdersDto): Promise<{
    items: AdminOrderSummary[];
    total: number;
    page: number;
    limit: number;
  }> {
    const conditions: string[] = [];
    const params: unknown[] = [];
    const search = query.q?.trim();

    if (query.status) {
      params.push(query.status);
      conditions.push(`o.status = $${params.length}::order_status`);
    }

    if (search) {
      params.push(`%${escapeLike(search)}%`);
      conditions.push(
        `(o.code ILIKE $${params.length} ESCAPE '\\' OR u.email ILIKE $${params.length} ESCAPE '\\' OR u.name ILIKE $${params.length} ESCAPE '\\')`,
      );
    }

    const where =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const totalRows = (await this.dataSource.query(
      `SELECT count(*)::int AS total
         FROM orders o
         LEFT JOIN users u ON u.id = o.user_id
         ${where}`,
      params,
    )) as { total: number }[];
    const total = totalRows[0]?.total ?? 0;
    const { page, limit } = query;
    const offset = (page - 1) * limit;
    const rows = (await this.dataSource.query(
      `SELECT o.id, o.code, o.status, o.payment_method AS "paymentMethod",
              o.total_cents AS "totalCents", o.created_at AS "createdAt",
              u.id AS "customerId", u.name AS "customerName", u.email AS "customerEmail",
              COALESCE((SELECT SUM(oi.quantity) FROM order_items oi WHERE oi.order_id = o.id), 0)::int AS "itemCount",
              (SELECT oi.image_url FROM order_items oi WHERE oi.order_id = o.id ORDER BY oi.created_at, oi.id LIMIT 1) AS "imageUrl",
              (SELECT count(*) FROM order_messages m WHERE m.order_id = o.id AND m.sender = 'user' AND m.read_at IS NULL)::int AS "unreadMessages"
         FROM orders o
         LEFT JOIN users u ON u.id = o.user_id
         ${where}
        ORDER BY o.created_at DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    )) as AdminOrderSummary[];

    return {
      items: rows.map((row) => ({
        ...row,
        canCancel: canUserCancel(row.status),
        canRetryPayment: canRetryPayment(row.status),
      })),
      total,
      page,
      limit,
    };
  }

  async getAdminNotifications(): Promise<AdminNotifications> {
    const rows = (await this.dataSource.query(
      `SELECT id, type, order_id AS "orderId", order_code AS code,
              customer_name AS "customerName", preview, count,
              total_cents AS "totalCents", created_at AS "createdAt"
         FROM admin_notifications
        ORDER BY created_at DESC, id DESC
        LIMIT 50`,
    )) as AdminNotificationItem[];

    return { total: rows.length, items: rows };
  }

  async clearAdminNotifications(): Promise<{ cleared: true }> {
    await this.dataSource.query(`DELETE FROM admin_notifications`);
    this.gateway.emitAdminNotifications();

    return { cleared: true };
  }

  private async saveAdminNotification(input: {
    type: 'order' | 'message';
    orderId: string;
    code: string;
    customerName: string | null;
    preview: string | null;
    totalCents: number | null;
  }): Promise<void> {
    if (input.type === 'order') {
      await this.dataSource.query(
        `INSERT INTO admin_notifications
           (type, order_id, order_code, customer_name, total_cents)
         VALUES ('order', $1, $2, $3, $4)`,
        [input.orderId, input.code, input.customerName, input.totalCents],
      );

      return;
    }

    await this.dataSource.query(
      `INSERT INTO admin_notifications
         (type, order_id, order_code, customer_name, preview, count)
       VALUES ('message', $1, $2, $3, $4, 1)
       ON CONFLICT (order_id) WHERE type = 'message'
       DO UPDATE SET count = admin_notifications.count + 1,
                     preview = EXCLUDED.preview,
                     customer_name = EXCLUDED.customer_name,
                     created_at = now()`,
      [input.orderId, input.code, input.customerName, input.preview],
    );
  }

  async cancelOwnOrder(userId: string, orderId: string): Promise<void> {
    await this.cancelOrder(orderId, userId);
  }

  async cancelAnyOrder(orderId: string): Promise<void> {
    await this.cancelOrder(orderId, null);
  }

  async confirmDelivery(userId: string, orderId: string): Promise<void> {
    const changed = await this.dataSource.transaction(async (manager) => {
      const [order] = (await manager.query(
        `SELECT status FROM orders WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [orderId, userId],
      )) as { status: OrderStatus }[];
      if (!order) throw new NotFoundException('Pedido não encontrado.');
      if (order.status === 'delivered') return false;
      if (order.status !== 'shipped') {
        throw new ConflictException('A entrega só pode ser confirmada após o envio.');
      }
      await manager.query(
        `UPDATE orders
            SET status = 'delivered',
                delivered_at = COALESCE(delivered_at, now()),
                updated_at = now()
          WHERE id = $1`,
        [orderId],
      );
      await manager.query(
        `INSERT INTO order_status_events (order_id, status) VALUES ($1, 'delivered')`,
        [orderId],
      );

      return true;
    });
    const reviewTarget = await this.reviewTargetForOrder(orderId);
    this.gateway.emitOrderUpdated(orderId, userId, 'delivered', reviewTarget);

    if (changed) {
      await enqueueOrderEmail(this.emailQueue, 'order-delivered', orderId);
    }
  }

  async advanceOrder(orderId: string, adminId: string): Promise<void> {
    // Same lock as cancelOrder: a paid order must not advance to shipped
    // while a cancel is in progress and about to refund it.
    const release = await this.locks.acquire('order-cancel', orderId);

    if (!release) {
      throw new ConflictException(
        'Já existe uma operação em andamento para este pedido. Aguarde.',
      );
    }

    try {
      const userId = await this.dataSource.transaction((manager) =>
        this.advanceInTransaction(manager, orderId),
      );

      if (!userId) {
        throw new ConflictException('Este pedido não pode avançar de etapa.');
      }

      const [updated] = (await this.dataSource.query('SELECT status FROM orders WHERE id = $1', [orderId])) as { status: OrderStatus }[];
      const reviewTarget = updated?.status === 'delivered'
        ? await this.reviewTargetForOrder(orderId)
        : null;
      this.gateway.emitOrderUpdated(orderId, userId, updated?.status, reviewTarget);

      if (updated?.status === 'delivered') {
        await enqueueOrderEmail(this.emailQueue, 'order-delivered', orderId);
      }

      logEvent('info', 'admin_action', {
        action: 'order.advance',
        userId: adminId,
        orderId,
      });
    } finally {
      await release();
    }
  }

  async addMessage(input: {
    orderId: string;
    sender: OrderMessageSender;
    authorUserId: string | null;
    userId: string | null;
    body: string;
    attachments?: string[];
    whatsappUrl?: string | null;
  }): Promise<OrderMessageView> {
    const body = input.body.trim();

    if (body.length === 0) {
      throw new BadRequestException('Escreva uma mensagem.');
    }

    if (body.length > 2000) {
      throw new BadRequestException(
        'A mensagem pode ter no máximo 2000 caracteres.',
      );
    }

    const owned = (await this.dataSource.query(
      `SELECT o.id, o.user_id AS "userId", o.code, o.status,
              u.name AS "customerName"
         FROM orders o
         LEFT JOIN users u ON u.id = o.user_id
        WHERE o.id = $1 AND ($2::uuid IS NULL OR o.user_id = $2)`,
      [input.orderId, input.userId],
    )) as {
      id: string;
      userId: string;
      code: string;
      status: OrderStatus;
      customerName: string | null;
    }[];

    if (!owned[0]) throw new NotFoundException('Pedido não encontrado.');
    if (!isPaidStatus(owned[0].status)) {
      throw new ConflictException(
        'O chat estará disponível após a confirmação do pagamento.',
      );
    }

    const attachments = (input.attachments ?? []).slice(0, 4);
    const whatsappUrl = input.whatsappUrl ?? null;
    const inserted = (await this.dataSource.query(
      `INSERT INTO order_messages
         (order_id, sender, author_user_id, body, attachments, whatsapp_url)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6)
       RETURNING id, sender, body, attachments, whatsapp_url AS "whatsappUrl",
                 created_at AS "createdAt", read_at AS "readAt"`,
      [
        input.orderId,
        input.sender,
        input.authorUserId,
        body,
        JSON.stringify(attachments),
        whatsappUrl,
      ],
    )) as OrderMessageView[];
    const message = inserted[0];

    if (input.sender === 'user') {
      await this.saveAdminNotification({
        type: 'message',
        orderId: input.orderId,
        code: owned[0].code,
        customerName: owned[0].customerName,
        preview: body.slice(0, 2000),
        totalCents: null,
      });
    }
    this.gateway.emitOrderMessage(input.orderId, owned[0].userId, message);

    return message;
  }

  private async resultFor(
    userId: string,
    orderId: string,
  ): Promise<CheckoutResult> {
    const order = await this.getOrderDetail(userId, orderId);
    const latest = order.payments[0];
    const checkoutUrl =
      latest &&
      latest.status === 'pending' &&
      latest.actionType === 'checkout_url'
        ? latest.actionCode
        : null;

    return { order, checkoutUrl };
  }

  private async createOrder(
    manager: EntityManager,
    userId: string,
    method: PaymentMethod,
    idempotencyKey: string,
    couponCode: string | null,
  ): Promise<CreatedOrder> {
    const rows = (await manager.query(
      `SELECT ci.variant_id AS "variantId", p.id AS "productId",
              p.name AS "productName", p.slug AS "productSlug",
              v.size, v.color_name AS "colorName",
              p.price_cents AS "priceCents", ci.quantity,
              p.status AS "productStatus", p.is_active AS "isActive",
              (SELECT pi.url FROM product_images pi
                LEFT JOIN product_variants pv ON pv.id = pi.variant_id
                WHERE pi.product_id = p.id
                ORDER BY (pi.variant_id = ci.variant_id) DESC,
                         (pv.color_name = v.color_name) DESC,
                         pi.position ASC
                LIMIT 1) AS "imageUrl"
         FROM cart_items ci
         JOIN carts c ON c.id = ci.cart_id
         JOIN product_variants v ON v.id = ci.variant_id
         JOIN products p ON p.id = v.product_id
        WHERE c.user_id = $1
        ORDER BY ci.created_at ASC, ci.id ASC`,
      [userId],
    )) as CartRow[];

    if (rows.length === 0) {
      throw new BadRequestException('Seu carrinho está vazio.');
    }

    let subtotalCents = 0;

    for (const row of rows) {
      if (row.productStatus !== 'active' || row.isActive !== true) {
        throw new ConflictException(
          'Um item do carrinho não está mais disponível.',
        );
      }

      if (!Number.isInteger(row.priceCents) || row.priceCents <= 0) {
        throw new ConflictException(
          'O preço de um item do carrinho é inválido.',
        );
      }

      if (
        !Number.isInteger(row.quantity) ||
        row.quantity < 1 ||
        row.quantity > 10
      ) {
        throw new ConflictException(
          'A quantidade de um item do carrinho é inválida.',
        );
      }

      subtotalCents += row.priceCents * row.quantity;
    }

    if (!Number.isSafeInteger(subtotalCents) || subtotalCents <= 0) {
      throw new BadRequestException(
        'Não foi possível calcular o total do pedido.',
      );
    }

    let discountCents = 0;
    let appliedCouponCode: string | null = null;
    let totalCents = subtotalCents;

    if (couponCode) {
      const applied = await this.coupons.applyToOrder(
        manager,
        couponCode,
        subtotalCents,
      );
      discountCents = applied.discountCents;
      totalCents = applied.totalCents;
      appliedCouponCode = applied.couponCode;
    }

    const code = `ZEN-${randomBytes(5).toString('hex').toUpperCase()}`;
    const insertedOrders = (await manager.query(
      `INSERT INTO orders
         (code, user_id, status, payment_method, payment_provider,
          subtotal_cents, total_cents, coupon_code, discount_cents,
          idempotency_key)
       VALUES ($1, $2, 'pending_payment', $3, $4, $5, $6, $7, $8, $9)
       RETURNING id`,
      [
        code,
        userId,
        method,
        this.payments.providerName,
        subtotalCents,
        totalCents,
        appliedCouponCode,
        discountCents,
        idempotencyKey,
      ],
    )) as { id: string }[];
    const orderId = insertedOrders[0].id;
    const reservationMinutes = envInt(
      process.env,
      'ORDER_RESERVATION_MINUTES',
      15,
    );

    for (const row of rows) {
      const reserved = returningRows(
        await manager.query(
          `UPDATE product_variants SET stock_quantity = stock_quantity - $2
            WHERE id = $1 AND stock_quantity >= $2 RETURNING id`,
          [row.variantId, row.quantity],
        ),
      ) as unknown[];

      if (reserved.length === 0) {
        throw new ConflictException(
          `Estoque insuficiente para ${row.productName} (${row.colorName} · ${row.size.toUpperCase()}).`,
        );
      }

      const lineTotal = row.priceCents * row.quantity;

      await manager.query(
        `INSERT INTO order_items
           (order_id, product_id, variant_id, product_name, product_slug,
            size, color_name, image_url, unit_price_cents, quantity, line_total_cents)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          orderId,
          row.productId,
          row.variantId,
          row.productName,
          row.productSlug,
          row.size,
          row.colorName,
          row.imageUrl,
          row.priceCents,
          row.quantity,
          lineTotal,
        ],
      );
      await manager.query(
        `INSERT INTO stock_reservations (order_id, variant_id, quantity, expires_at)
         VALUES ($1, $2, $3, now() + make_interval(mins => $4::int))`,
        [orderId, row.variantId, row.quantity, reservationMinutes],
      );
    }

    await manager.query(
      `INSERT INTO order_status_events (order_id, status) VALUES ($1, 'pending_payment')`,
      [orderId],
    );
    await manager.query(
      `DELETE FROM cart_items WHERE cart_id = (SELECT id FROM carts WHERE user_id = $1)`,
      [userId],
    );

    const insertedPayments = (await manager.query(
      `INSERT INTO payments (order_id, provider, method, amount_cents, idempotency_key)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [orderId, this.payments.providerName, method, totalCents, idempotencyKey],
    )) as { id: string }[];

    return {
      orderId,
      code,
      totalCents,
      paymentId: insertedPayments[0].id,
    };
  }

  private async loadOrderView(
    manager: EntityManager,
    orderId: string,
  ): Promise<OrderView> {
    const orders = (await manager.query(
      `SELECT id, code, status, payment_method AS "paymentMethod",
              payment_provider AS "paymentProvider",
              subtotal_cents AS "subtotalCents", total_cents AS "totalCents",
              coupon_code AS "couponCode", discount_cents AS "discountCents",
              currency, paid_at AS "paidAt", canceled_at AS "canceledAt",
              delivered_at AS "deliveredAt",
              created_at AS "createdAt", updated_at AS "updatedAt"
         FROM orders WHERE id = $1`,
      [orderId],
    )) as OrderBaseRow[];
    const order = orders[0];

    if (!order) throw new NotFoundException('Pedido não encontrado.');

    const items = (await manager.query(
      `SELECT i.id, i.product_slug AS "productSlug", i.product_name AS "productName",
              i.size, i.color_name AS "colorName", i.image_url AS "imageUrl",
              i.unit_price_cents AS "unitPriceCents", i.quantity,
              i.line_total_cents AS "lineTotalCents",
              EXISTS(SELECT 1 FROM product_reviews r
                      WHERE r.order_item_id = i.id) AS reviewed
         FROM order_items i WHERE i.order_id = $1 ORDER BY i.created_at, i.id`,
      [orderId],
    )) as OrderItemView[];
    const events = (await manager.query(
      `SELECT status, created_at AS "createdAt"
         FROM order_status_events WHERE order_id = $1 ORDER BY created_at, id`,
      [orderId],
    )) as OrderEventView[];
    const payments = (await manager.query(
      `SELECT id, method, status, amount_cents AS "amountCents", provider,
              action_type AS "actionType", action_code AS "actionCode",
              card_last4 AS "cardLast4", failure_code AS "failureCode",
              failure_message AS "failureMessage", created_at AS "createdAt"
         FROM payments WHERE order_id = $1
        ORDER BY created_at DESC, id DESC LIMIT 5`,
      [orderId],
    )) as PaymentView[];
    const messages = isPaidStatus(order.status)
      ? ((await manager.query(
          `SELECT id, sender, body, attachments,
                  whatsapp_url AS "whatsappUrl",
                  created_at AS "createdAt", read_at AS "readAt"
             FROM order_messages WHERE order_id = $1 ORDER BY created_at, id`,
          [orderId],
        )) as OrderMessageView[])
      : [];
    const returns = await loadOrderReturns(manager, orderId);
    const eligibility = returnEligibility({
      status: order.status,
      deliveredAt: order.deliveredAt,
      windowDays: envInt(process.env, 'RETURN_WINDOW_DAYS', 30),
    });
    const returnCompleted = isOrderFullyRefunded({
      items,
      returns,
      totalCents: order.totalCents,
    });

    return {
      ...order,
      items,
      events,
      payments,
      messages,
      returns,
      canCancel: canUserCancel(order.status),
      canRetryPayment: canRetryPayment(order.status),
      canRequestReturn: eligibility.eligible && !returnCompleted,
      returnDeadlineAt: eligibility.deadlineAt,
      returnCompleted,
    };
  }

  private async reviewTargetForOrder(orderId: string): Promise<{ id: string; productSlug: string } | null> {
    const [row] = (await this.dataSource.query(
      `SELECT oi.id, p.slug AS "productSlug"
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         JOIN products p ON p.id = oi.product_id
         LEFT JOIN product_reviews r ON r.order_item_id = oi.id
        WHERE oi.order_id = $1 AND o.status = 'delivered' AND r.id IS NULL
          AND p.status = 'active' AND p.is_active = true
        ORDER BY oi.created_at, oi.id LIMIT 1`,
      [orderId],
    )) as { id: string; productSlug: string }[];

    return row ?? null;
  }

  private async cancelOrder(
    orderId: string,
    userId: string | null,
  ): Promise<void> {
    const release = await this.locks.acquire('order-cancel', orderId);

    if (!release) {
      throw new ConflictException(
        'Já existe uma operação em andamento para este pedido. Aguarde.',
      );
    }

    try {
      const rows = (await this.dataSource.query(
        `SELECT o.id, o.status, o.user_id AS "userId",
                COALESCE(p.provider, o.payment_provider) AS "paymentProvider",
                p.provider_payment_id AS "providerPaymentId",
                COALESCE(p.amount_cents, o.total_cents) AS "paymentAmountCents"
           FROM orders o
           LEFT JOIN LATERAL (
             SELECT provider, provider_payment_id, amount_cents
               FROM payments
              WHERE order_id = o.id AND status = 'succeeded'
              ORDER BY created_at DESC
              LIMIT 1
           ) p ON true
          WHERE o.id = $1 AND ($2::uuid IS NULL OR o.user_id = $2)`,
        [orderId, userId],
      )) as {
        id: string;
        status: OrderStatus;
        userId: string;
        paymentProvider: string;
        providerPaymentId: string | null;
        paymentAmountCents: number;
      }[];
      const order = rows[0];

      if (!order) throw new NotFoundException('Pedido não encontrado.');

      if (!canUserCancel(order.status)) {
        throw new ConflictException('Este pedido não pode mais ser cancelado.');
      }

      const wasPaid = order.status === 'paid' || order.status === 'processing';
      let refunded = false;

      if (wasPaid) {
        if (!order.providerPaymentId) {
          throw new ConflictException(
            'Pagamento aprovado não encontrado para estorno.',
          );
        }

        await this.payments.refundOrderPayment(
          orderId,
          order.paymentProvider,
          order.providerPaymentId,
          order.paymentAmountCents,
        );
        refunded = true;
      }

      const restockedProductIds = await this.dataSource.transaction(
        async (manager) => {
        const locked = (await manager.query(
          `SELECT status FROM orders
            WHERE id = $1 AND ($2::uuid IS NULL OR user_id = $2) FOR UPDATE`,
          [orderId, userId],
        )) as { status: OrderStatus }[];
        const status = locked[0]?.status;

        if (!status) throw new NotFoundException('Pedido não encontrado.');

        if (!canUserCancel(status)) {
          throw new ConflictException(
            'Este pedido não pode mais ser cancelado.',
          );
        }

        const nowPaid = status === 'paid' || status === 'processing';

        if (nowPaid && !refunded) {
          throw new ConflictException(
            'O pagamento deste pedido foi aprovado agora. Tente cancelar novamente.',
          );
        }

        const affectedRows = (await manager.query(
          `SELECT DISTINCT v.product_id AS "productId"
             FROM stock_reservations r
             JOIN product_variants v ON v.id = r.variant_id
            WHERE r.order_id = $1 AND r.released_at IS NULL`,
          [orderId],
        )) as { productId: string }[];

        if (nowPaid) {
          await this.restoreConsumedStock(manager, orderId);
          await manager.query(
            `UPDATE payments SET status = 'refunded', updated_at = now()
              WHERE order_id = $1 AND status = 'succeeded'`,
            [orderId],
          );
        } else {
          await this.payments.releaseReservations(manager, orderId);
          await manager.query(
            `UPDATE payments SET status = 'canceled', updated_at = now()
              WHERE order_id = $1 AND status = 'pending'`,
            [orderId],
          );
        }

        await manager.query(
          `UPDATE orders
              SET status = 'canceled', canceled_at = now(), updated_at = now()
            WHERE id = $1`,
          [orderId],
        );
        await manager.query(
          `INSERT INTO order_status_events (order_id, status) VALUES ($1, 'canceled')`,
          [orderId],
        );
        await this.coupons.releaseForOrder(manager, orderId);

        return affectedRows.map((row) => row.productId);
      },
      );

      this.gateway.emitOrderUpdated(orderId, order.userId);
      await this.notifyRestockedProducts(restockedProductIds);
      logEvent('info', 'order_canceled', {
        orderId,
        by: userId ? 'user' : 'admin',
        refunded,
      });
    } finally {
      await release();
    }
  }

  /** Returns stock consumed by a paid order that is being canceled. */
  private async restoreConsumedStock(
    manager: EntityManager,
    orderId: string,
  ): Promise<void> {
    await manager.query(
      `UPDATE product_variants v
          SET stock_quantity = v.stock_quantity + r.quantity
         FROM stock_reservations r
        WHERE r.order_id = $1 AND r.variant_id = v.id
          AND r.consumed_at IS NOT NULL AND r.released_at IS NULL`,
      [orderId],
    );
    await manager.query(
      `UPDATE stock_reservations
          SET released_at = now()
        WHERE order_id = $1 AND consumed_at IS NOT NULL AND released_at IS NULL`,
      [orderId],
    );
  }

  private async advanceInTransaction(
    manager: EntityManager,
    orderId: string,
  ): Promise<string | null> {
    const rows = (await manager.query(
      `SELECT status, user_id AS "userId" FROM orders WHERE id = $1 FOR UPDATE`,
      [orderId],
    )) as { status: OrderStatus; userId: string }[];
    const order = rows[0];

    if (!order) return null;

    const next = nextFulfillmentStatus(order.status);

    if (!next) return null;

    await manager.query(
      `UPDATE orders
          SET status = $2::order_status,
              delivered_at = CASE WHEN $2::order_status = 'delivered' THEN COALESCE(delivered_at, now()) ELSE delivered_at END,
              updated_at = now()
        WHERE id = $1`,
      [orderId, next],
    );
    await manager.query(
      `INSERT INTO order_status_events (order_id, status) VALUES ($1, $2)`,
      [orderId, next],
    );

    return order.userId;
  }

  /**
   * Expires a pending order when all its stock reservations are past due.
   * Idempotent: called by the sweep and before showing the order.
   */
  private async expireOrder(orderId: string): Promise<void> {
    const expired = await this.dataSource.transaction(async (manager) => {
      const rows = (await manager.query(
        `SELECT status, user_id AS "userId" FROM orders WHERE id = $1 FOR UPDATE`,
        [orderId],
      )) as { status: OrderStatus; userId: string }[];

      if (rows[0]?.status !== 'pending_payment') return null;

      const active = (await manager.query(
        `SELECT 1 FROM stock_reservations
            WHERE order_id = $1 AND released_at IS NULL AND consumed_at IS NULL
              AND expires_at > now()
            LIMIT 1`,
        [orderId],
      )) as unknown[];

      if (active.length > 0) return null;

      const any = (await manager.query(
        `SELECT 1 FROM stock_reservations WHERE order_id = $1 LIMIT 1`,
        [orderId],
      )) as unknown[];

      if (any.length === 0) return null;

      const affectedRows = (await manager.query(
        `SELECT DISTINCT v.product_id AS "productId"
           FROM stock_reservations r
           JOIN product_variants v ON v.id = r.variant_id
          WHERE r.order_id = $1 AND r.released_at IS NULL`,
        [orderId],
      )) as { productId: string }[];

      await manager.query(
        `UPDATE orders SET status = 'expired', updated_at = now() WHERE id = $1`,
        [orderId],
      );
      await this.payments.releaseReservations(manager, orderId);
      await manager.query(
        `UPDATE payments SET status = 'canceled', updated_at = now()
            WHERE order_id = $1 AND status = 'pending'`,
        [orderId],
      );
      await manager.query(
        `INSERT INTO order_status_events (order_id, status) VALUES ($1, 'expired')`,
        [orderId],
      );
      await this.coupons.releaseForOrder(manager, orderId);

      return {
        userId: rows[0].userId,
        productIds: affectedRows.map((row) => row.productId),
      };
    });

    if (expired) {
      this.gateway.emitOrderUpdated(orderId, expired.userId);
      await this.notifyRestockedProducts(expired.productIds);
    }
  }

  /** Back-in-stock alerts are best effort and never fail the order change. */
  private async notifyRestockedProducts(productIds: string[]): Promise<void> {
    for (const productId of new Set(productIds)) {
      try {
        await this.newsletter.notifyBackInStock(productId);
      } catch (error) {
        logEvent('warn', 'back_in_stock_notify_failed', {
          productId,
          error: error instanceof Error ? error.name : 'error',
        });
      }
    }
  }

  private async expirePendingOrders(): Promise<void> {
    if (this.expiring) return;

    this.expiring = true;

    try {
      const rows = (await this.dataSource.query(
        `SELECT o.id
           FROM orders o
          WHERE o.status = 'pending_payment'
            AND EXISTS (
              SELECT 1 FROM stock_reservations r
               WHERE r.order_id = o.id AND r.released_at IS NULL AND r.consumed_at IS NULL
            )
            AND NOT EXISTS (
              SELECT 1 FROM stock_reservations r
               WHERE r.order_id = o.id AND r.released_at IS NULL AND r.consumed_at IS NULL
                 AND r.expires_at > now()
            )
          LIMIT 50`,
      )) as { id: string }[];

      for (const row of rows) await this.expireOrder(row.id);
    } catch (error) {
      logEvent('error', 'order_expire_sweep_failed', {
        error: error instanceof Error ? error.name : 'error',
      });
    } finally {
      this.expiring = false;
    }
  }
}
