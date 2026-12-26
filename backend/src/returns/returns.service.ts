import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, type EntityManager } from 'typeorm';

import { logEvent } from '../common/logging.js';
import { envInt } from '../common/rate-limit.service.js';
import { EmailQueue } from '../email/email.queue.js';
import type {
  OrderStatus,
  ReturnRejectionCode,
  ReturnStatus,
  ReturnTrack,
} from '../database/enums.js';
import { OrdersService } from '../orders/orders.service.js';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from '../orders/payment.gateway.js';
import { ParseImagePipe } from '../uploads/image-validation.pipe.js';
import { StorageService } from '../uploads/storage.service.js';
import { UploadsService } from '../uploads/uploads.service.js';
import type { UploadedFile } from '../uploads/uploads.config.js';
import type { AdminListReturnsDto, RejectReturnDto } from './returns.dto.js';
import {
  formatReturnMoney,
  openingDefectMessage,
  openingWithdrawalMessage,
} from './return-messages.js';
import { loadOrderReturns } from './return-queries.js';
import {
  ADMIN_REJECTION_CODES,
  buildRejectionMessage,
  DEFAULT_RETURN_POSTAGE_DAYS,
  DEFAULT_RETURN_WINDOW_DAYS,
  MAX_RETURN_PHOTOS,
  canTransitionReturn,
  isValidAdminRejectionCode,
  isValidReturnReason,
  isValidReturnTrack,
  parseReturnItems,
  parseWhatsappPhone,
  postageDeadline,
  refundIdempotencyKey,
  refundLineCents,
  returnEligibility,
  shouldProcessRefund,
  whatsappLink,
} from './return-rules.js';
import { enqueueReturnEmail } from './return-email.js';
import { ReturnsQueue } from './returns.queue.js';
import type {
  AdminReturnList,
  AdminReturnView,
  AdminSettingsView,
  ReturnView,
} from './returns.types.js';

type OrderForReturn = {
  id: string;
  code: string;
  status: OrderStatus;
  userId: string | null;
  deliveredAt: Date | string | null;
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
};

type OrderItemRow = {
  id: string;
  productName: string;
  size: string;
  colorName: string;
  quantity: number;
  lineTotalCents: number;
};

type StoredPhoto = { url: string; filename: string };

function pgErrorCode(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;
  const direct = (error as { code?: unknown }).code;
  if (typeof direct === 'string') return direct;
  const driver = (error as { driverError?: { code?: unknown } }).driverError;
  return typeof driver?.code === 'string' ? driver.code : null;
}

function returnWindowDays(): number {
  return envInt(process.env, 'RETURN_WINDOW_DAYS', DEFAULT_RETURN_WINDOW_DAYS);
}

function returnPostageDays(): number {
  return envInt(process.env, 'RETURN_POSTAGE_DAYS', DEFAULT_RETURN_POSTAGE_DAYS);
}

@Injectable()
export class ReturnsService {
  private readonly logger = new Logger(ReturnsService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    private readonly orders: OrdersService,
    private readonly uploads: UploadsService,
    private readonly imagePipe: ParseImagePipe,
    private readonly storage: StorageService,
    private readonly queue: ReturnsQueue,
    private readonly emailQueue: EmailQueue,
  ) {}

  async create(
    userId: string,
    orderId: string,
    dto: {
      track: ReturnTrack;
      reasonCode: string;
      description?: string;
      items: string;
    },
    files: UploadedFile[] = [],
  ): Promise<ReturnView> {
    if (!isValidReturnTrack(dto.track)) {
      throw new BadRequestException('Trilha de devolução inválida.');
    }

    if (!isValidReturnReason(dto.track, dto.reasonCode)) {
      throw new BadRequestException('Motivo inválido para esta trilha.');
    }

    const description = (dto.description ?? '').trim();

    if (description.length > 2000) {
      throw new BadRequestException(
        'A descrição pode ter no máximo 2000 caracteres.',
      );
    }

    if (dto.track === 'DEFECT') {
      if (description.length < 10) {
        throw new BadRequestException(
          'Descreva o defeito com pelo menos 10 caracteres.',
        );
      }

      if (files.length === 0) {
        throw new BadRequestException('Envie ao menos uma foto do defeito.');
      }

      if (files.length > MAX_RETURN_PHOTOS) {
        throw new BadRequestException(
          `Envie no máximo ${MAX_RETURN_PHOTOS} fotos.`,
        );
      }
    } else if (files.length > 0) {
      throw new BadRequestException(
        'Fotos são aceitas apenas na trilha de defeito.',
      );
    }

    const parsedItems = parseReturnItems(dto.items);

    if (!parsedItems.ok) {
      throw new BadRequestException(parsedItems.error);
    }

    const now = new Date();
    const windowDays = returnWindowDays();
    const postageDays = returnPostageDays();
    const order = await this.findOwnedOrder(userId, orderId);

    this.assertEligible(order, now, windowDays);

    // Validate the selected items before doing expensive image work.
    await this.validateItems(
      this.dataSource.manager,
      orderId,
      parsedItems.items,
      order,
    );

    const storedPhotos: StoredPhoto[] = [];
    const returnId = randomUUID();
    let inserted = false;

    try {
      if (dto.track === 'DEFECT') {
        for (const file of files) {
          const detected = await this.imagePipe.transform(file);
          const stored = await this.uploads.processAndStore(
            userId,
            detected,
            'default',
          );
          storedPhotos.push({ url: stored.url, filename: stored.filename });
        }
      }

      const photoUrls = storedPhotos.map((photo) => photo.url);
      const deadline =
        dto.track === 'WITHDRAWAL' ? postageDeadline(now, postageDays) : null;

      const created = await this.dataSource.transaction(async (manager) => {
        const locked = (await manager.query(
          `SELECT id, code, status, user_id AS "userId",
                  delivered_at AS "deliveredAt", subtotal_cents AS "subtotalCents",
                  discount_cents AS "discountCents", total_cents AS "totalCents"
             FROM orders WHERE id = $1 AND user_id = $2 FOR UPDATE`,
          [orderId, userId],
        )) as OrderForReturn[];
        const current = locked[0];

        if (!current) throw new NotFoundException('Pedido não encontrado.');

        this.assertEligible(current, new Date(), windowDays);

        const validated = await this.validateItems(
          manager,
          orderId,
          parsedItems.items,
          current,
        );

        let lines = validated.lines;
        let totalRefund = lines.reduce(
          (sum, line) => sum + line.lineRefundCents,
          0,
        );
        const remaining = current.totalCents - validated.usedRefundCents;

        if (remaining <= 0) {
          throw new ConflictException(
            'O valor total deste pedido já foi reembolsado.',
          );
        }

        if (totalRefund <= 0) {
          throw new ConflictException(
            'Não foi possível calcular o valor do reembolso.',
          );
        }

        // Rounding can add at most a few cents; keep the order cap across
        // every line, never only the first one.
        if (totalRefund > remaining) {
          let excess = totalRefund - remaining;

          lines = lines
            .map((line) => {
              if (excess <= 0) return line;
              const cut = Math.min(excess, line.lineRefundCents);
              excess -= cut;
              return { ...line, lineRefundCents: line.lineRefundCents - cut };
            })
            .filter((line) => line.lineRefundCents > 0);
          totalRefund = lines.reduce(
            (sum, line) => sum + line.lineRefundCents,
            0,
          );
        }

        if (totalRefund <= 0) {
          throw new ConflictException(
            'Não foi possível calcular o valor do reembolso.',
          );
        }

        await manager.query(
          `INSERT INTO order_returns
             (id, order_id, user_id, track, reason_code, description, photos,
              status, refund_amount_cents, postage_deadline_at,
              refund_idempotency_key)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, 'pending_receipt', $8, $9, $10)`,
          [
            returnId,
            orderId,
            userId,
            dto.track,
            dto.reasonCode,
            dto.track === 'DEFECT' ? description : description || null,
            JSON.stringify(photoUrls),
            totalRefund,
            deadline,
            refundIdempotencyKey(returnId),
          ],
        );

        for (const line of lines) {
          await manager.query(
            `INSERT INTO order_return_items
               (return_id, order_item_id, quantity, unit_refund_cents,
                line_refund_cents, is_active)
             VALUES ($1, $2, $3, $4, $5, true)`,
            [
              returnId,
              line.orderItemId,
              line.quantity,
              Math.round(line.lineRefundCents / line.quantity),
              line.lineRefundCents,
            ],
          );
        }

        return { totalRefund, deadline };
      });

      inserted = true;

      if (dto.track === 'WITHDRAWAL' && created.deadline) {
        try {
          await this.queue.scheduleExpiry(returnId, created.deadline);
        } catch (error) {
          this.logger.error(
            `Could not schedule return expiry: returnId=${returnId} error=${error instanceof Error ? error.name : 'error'}`,
          );
          throw new ServiceUnavailableException(
            'Não foi possível agendar a devolução agora. Tente novamente.',
          );
        }
      }

      const messageBody =
        dto.track === 'WITHDRAWAL' && created.deadline
          ? openingWithdrawalMessage(created.deadline, postageDays)
          : openingDefectMessage({
              track: dto.track,
              reasonCode: dto.reasonCode,
              description,
              photoCount: photoUrls.length,
            });

      try {
        await this.orders.addMessage({
          orderId,
          sender: 'user',
          authorUserId: userId,
          userId,
          body: messageBody,
          attachments: photoUrls,
        });
      } catch (error) {
        this.logger.warn(
          `Could not post return chat message: returnId=${returnId} error=${error instanceof Error ? error.name : 'error'}`,
        );
      }

      logEvent('info', 'return_created', {
        orderId,
        returnId,
        track: dto.track,
      });

      return await this.getReturnView(orderId, returnId);
    } catch (error) {
      if (inserted) {
        await this.dataSource
          .query('DELETE FROM order_returns WHERE id = $1', [returnId])
          .catch(() => undefined);
      }

      await Promise.allSettled(
        storedPhotos.map((photo) => this.storage.delete(photo.filename)),
      );

      if (pgErrorCode(error) === '23505') {
        throw new ConflictException(
          'Já existe uma solicitação ativa para um dos itens.',
        );
      }

      throw error;
    }
  }

  async listAdmin(query: AdminListReturnsDto): Promise<AdminReturnList> {
    const params: unknown[] = [];
    const where = query.status
      ? (() => {
          params.push(query.status);
          return `WHERE r.status = $${params.length}`;
        })()
      : '';
    const totalRows = (await this.dataSource.query(
      `SELECT count(*)::int AS total FROM order_returns r ${where}`,
      params,
    )) as { total: number }[];
    const total = totalRows[0]?.total ?? 0;
    const { page, limit } = query;
    const offset = (page - 1) * limit;
    const rows = (await this.dataSource.query(
      `SELECT r.id, r.order_id AS "orderId", r.track,
              r.reason_code AS "reasonCode", r.description, r.photos, r.status,
              r.refund_amount_cents AS "refundAmountCents",
              r.postage_deadline_at AS "postageDeadlineAt",
              r.rejection_code AS "rejectionCode",
              r.rejection_reason AS "rejectionReason",
              r.expired_at AS "expiredAt", r.refunded_at AS "refundedAt",
              r.approved_at AS "approvedAt", r.rejected_at AS "rejectedAt",
              r.refund_error AS "refundError", r.created_at AS "createdAt",
              o.code AS "orderCode",
              u.name AS "customerName", u.email AS "customerEmail"
         FROM order_returns r
         JOIN orders o ON o.id = r.order_id
         LEFT JOIN users u ON u.id = r.user_id
         ${where}
        ORDER BY r.created_at DESC, r.id DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    )) as (Omit<AdminReturnView, 'items'>)[];

    const itemsByReturn = await this.loadItemsForReturns(
      rows.map((row) => row.id),
    );

    return {
      items: rows.map((row) => ({
        ...row,
        photos: Array.isArray(row.photos) ? row.photos : [],
        items: itemsByReturn.get(row.id) ?? [],
      })),
      total,
      page,
      limit,
    };
  }

  async approve(returnId: string, adminId: string): Promise<ReturnView> {
    const info = await this.dataSource.transaction(async (manager) => {
      const rows = (await manager.query(
        `SELECT r.id, r.order_id AS "orderId", r.status
           FROM order_returns r WHERE r.id = $1 FOR UPDATE`,
        [returnId],
      )) as { id: string; orderId: string; status: ReturnStatus }[];
      const current = rows[0];

      if (!current) {
        throw new NotFoundException('Solicitação de devolução não encontrada.');
      }

      if (current.status !== 'pending_receipt') {
        throw new ConflictException(
          'Esta solicitação não está pendente de conferência.',
        );
      }

      if (!canTransitionReturn(current.status, 'refund_processing')) {
        throw new ConflictException(
          'Esta solicitação não pode ser aprovada neste estado.',
        );
      }

      await manager.query(
        `UPDATE order_returns
            SET status = 'refund_processing', approved_at = now(),
                approved_by = $2, updated_at = now()
          WHERE id = $1`,
        [returnId, adminId],
      );

      return current;
    });

    try {
      await this.queue.enqueueRefund(returnId);
    } catch (error) {
      await this.dataSource
        .query(
          `UPDATE order_returns
              SET status = 'pending_receipt', approved_at = NULL,
                  approved_by = NULL, updated_at = now()
            WHERE id = $1 AND status = 'refund_processing'`,
          [returnId],
        )
        .catch(() => undefined);
      this.logger.error(
        `Could not enqueue refund: returnId=${returnId} error=${error instanceof Error ? error.name : 'error'}`,
      );
      throw new ServiceUnavailableException(
        'Não foi possível enfileirar o reembolso agora. Tente novamente.',
      );
    }

    try {
      await this.orders.addMessage({
        orderId: info.orderId,
        sender: 'admin',
        authorUserId: adminId,
        userId: null,
        body: 'Devolução aprovada na conferência. O reembolso foi enfileirado e será processado em breve.',
      });
    } catch (error) {
      this.logger.warn(
        `Could not post return approval message: returnId=${returnId} error=${error instanceof Error ? error.name : 'error'}`,
      );
    }

    await enqueueReturnEmail(this.emailQueue, 'return-approved', returnId);

    logEvent('info', 'admin_action', {
      action: 'return.approve',
      userId: adminId,
      returnId,
      orderId: info.orderId,
    });

    return this.getReturnView(info.orderId, returnId);
  }

  /** Admin: requeues a refund whose automatic attempts were exhausted. */
  async retryRefund(returnId: string, adminId: string): Promise<ReturnView> {
    const info = await this.dataSource.transaction(async (manager) => {
      const rows = (await manager.query(
        `SELECT r.id, r.order_id AS "orderId", r.status
           FROM order_returns r WHERE r.id = $1 FOR UPDATE`,
        [returnId],
      )) as { id: string; orderId: string; status: ReturnStatus }[];
      const current = rows[0];

      if (!current) {
        throw new NotFoundException('Solicitação de devolução não encontrada.');
      }

      if (
        current.status !== 'refund_failed' ||
        !canTransitionReturn(current.status, 'refund_processing')
      ) {
        throw new ConflictException(
          'Esta solicitação não está com falha no reembolso.',
        );
      }

      await manager.query(
        `UPDATE order_returns
            SET status = 'refund_processing', refund_error = NULL,
                updated_at = now()
          WHERE id = $1`,
        [returnId],
      );

      return current;
    });

    try {
      await this.queue.enqueueRefund(returnId);
    } catch (error) {
      await this.dataSource
        .query(
          `UPDATE order_returns
              SET status = 'refund_failed',
                  refund_error = 'Não foi possível reenfileirar o reembolso.',
                  updated_at = now()
            WHERE id = $1 AND status = 'refund_processing'`,
          [returnId],
        )
        .catch(() => undefined);
      this.logger.error(
        `Could not requeue refund: returnId=${returnId} error=${error instanceof Error ? error.name : 'error'}`,
      );
      throw new ServiceUnavailableException(
        'Não foi possível reenfileirar o reembolso agora. Tente novamente.',
      );
    }

    logEvent('info', 'admin_action', {
      action: 'return.retry_refund',
      userId: adminId,
      returnId,
      orderId: info.orderId,
    });

    return this.getReturnView(info.orderId, returnId);
  }

  async reject(
    returnId: string,
    adminId: string,
    dto: RejectReturnDto,
  ): Promise<ReturnView> {
    const reason = dto.reason.trim();

    if (reason.length < 5 || reason.length > 1000) {
      throw new BadRequestException(
        'O motivo da recusa deve ter entre 5 e 1000 caracteres.',
      );
    }

    if (dto.code !== undefined && !isValidAdminRejectionCode(dto.code)) {
      throw new BadRequestException('Código de recusa inválido.');
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const rows = (await manager.query(
        `SELECT r.id, r.order_id AS "orderId", r.track, r.status,
                o.code AS "orderCode"
           FROM order_returns r
           JOIN orders o ON o.id = r.order_id
          WHERE r.id = $1 FOR UPDATE OF r`,
        [returnId],
      )) as {
        id: string;
        orderId: string;
        track: ReturnTrack;
        status: ReturnStatus;
        orderCode: string;
      }[];
      const current = rows[0];

      if (!current) {
        throw new NotFoundException('Solicitação de devolução não encontrada.');
      }

      if (current.status !== 'pending_receipt') {
        throw new ConflictException(
          'Esta solicitação não está pendente de conferência.',
        );
      }

      const code: ReturnRejectionCode =
        dto.code ??
        (current.track === 'DEFECT' ? 'DEFECT_NOT_PROVEN' : 'OTHER');

      if (!(ADMIN_REJECTION_CODES as readonly string[]).includes(code)) {
        throw new BadRequestException('Código de recusa inválido.');
      }

      const link = await this.resolveAdminWhatsapp(manager, adminId);

      await manager.query(
        `UPDATE order_returns
            SET status = 'rejected', rejected_at = now(), rejected_by = $2,
                rejection_code = $3, rejection_reason = $4, updated_at = now()
          WHERE id = $1`,
        [returnId, adminId, code, reason],
      );
      await manager.query(
        `UPDATE order_return_items SET is_active = false WHERE return_id = $1`,
        [returnId],
      );

      return { ...current, code, link };
    });

    try {
      await this.orders.addMessage({
        orderId: result.orderId,
        sender: 'admin',
        authorUserId: adminId,
        userId: null,
        body: buildRejectionMessage({
          orderCode: result.orderCode,
          track: result.track,
          code: result.code,
          reason,
          hasWhatsapp: Boolean(result.link),
        }),
        whatsappUrl: result.link,
      });
    } catch (error) {
      this.logger.warn(
        `Could not post return rejection message: returnId=${returnId} error=${error instanceof Error ? error.name : 'error'}`,
      );
    }

    await enqueueReturnEmail(this.emailQueue, 'return-rejected', returnId);

    logEvent('info', 'admin_action', {
      action: 'return.reject',
      userId: adminId,
      returnId,
      orderId: result.orderId,
      code: result.code,
    });

    return this.getReturnView(result.orderId, returnId);
  }

  /** Worker: expires a withdrawal whose 7-day postage deadline has passed. */
  async expire(returnId: string): Promise<void> {
    const info = await this.dataSource.transaction(async (manager) => {
      const rows = (await manager.query(
        `SELECT r.id, r.order_id AS "orderId", r.track, r.status,
                r.postage_deadline_at AS "postageDeadlineAt",
                o.code AS "orderCode"
           FROM order_returns r
           JOIN orders o ON o.id = r.order_id
          WHERE r.id = $1 FOR UPDATE OF r`,
        [returnId],
      )) as {
        id: string;
        orderId: string;
        track: ReturnTrack;
        status: ReturnStatus;
        postageDeadlineAt: Date | string | null;
        orderCode: string;
      }[];
      const current = rows[0];

      if (!current) return null;
      if (current.status !== 'pending_receipt') return null;
      if (current.track !== 'WITHDRAWAL') return null;

      if (
        current.postageDeadlineAt &&
        new Date(current.postageDeadlineAt).getTime() > Date.now()
      ) {
        return null;
      }

      const link = await this.resolveAdminWhatsapp(manager, null);
      const reason = 'Prazo de postagem de 7 dias corridos expirado.';

      await manager.query(
        `UPDATE order_returns
            SET status = 'expired', expired_at = now(),
                rejection_code = 'DEADLINE_EXPIRED', rejection_reason = $2,
                updated_at = now()
          WHERE id = $1`,
        [returnId, reason],
      );
      await manager.query(
        `UPDATE order_return_items SET is_active = false WHERE return_id = $1`,
        [returnId],
      );

      return { ...current, link, reason };
    });

    if (!info) return;

    try {
      await this.orders.addMessage({
        orderId: info.orderId,
        sender: 'admin',
        authorUserId: null,
        userId: null,
        body: buildRejectionMessage({
          orderCode: info.orderCode,
          track: info.track,
          code: 'DEADLINE_EXPIRED',
          reason: '',
          hasWhatsapp: Boolean(info.link),
        }),
        whatsappUrl: info.link,
      });
    } catch (error) {
      this.logger.warn(
        `Could not post return expiry message: returnId=${returnId} error=${error instanceof Error ? error.name : 'error'}`,
      );
    }

    logEvent('info', 'return_expired', {
      returnId,
      orderId: info.orderId,
    });
  }

  /**
   * Worker: refunds an approved return through the payment gateway. The
   * stable idempotency key and the status check make replays harmless.
   */
  async processRefund(returnId: string): Promise<void> {
    const rows = (await this.dataSource.query(
      `SELECT r.id, r.order_id AS "orderId", r.status,
              r.refund_amount_cents AS "refundAmountCents",
              r.refund_idempotency_key AS "refundIdempotencyKey",
              o.code AS "orderCode"
         FROM order_returns r
         JOIN orders o ON o.id = r.order_id
        WHERE r.id = $1`,
      [returnId],
    )) as {
      id: string;
      orderId: string;
      status: ReturnStatus;
      refundAmountCents: number;
      refundIdempotencyKey: string;
      orderCode: string;
    }[];
    const current = rows[0];

    if (!current) return;
    if (current.status === 'refunded') return;
    if (!shouldProcessRefund(current.status)) return;

    const payments = (await this.dataSource.query(
      `SELECT id, provider, provider_payment_id AS "providerPaymentId",
              amount_cents AS "amountCents"
         FROM payments
        WHERE order_id = $1 AND status = 'succeeded'
        ORDER BY created_at DESC
        LIMIT 1`,
      [current.orderId],
    )) as {
      id: string;
      provider: string;
      providerPaymentId: string | null;
      amountCents: number;
    }[];
    const payment = payments[0];

    if (!payment) {
      await this.dataSource
        .query(
          `UPDATE order_returns
              SET status = 'refund_failed',
                  refund_error = 'Pagamento aprovado não encontrado.',
                  updated_at = now()
            WHERE id = $1 AND status IN ('refund_processing', 'refund_failed')`,
          [returnId],
        )
        .catch(() => undefined);
      throw new Error('Approved payment not found for return.');
    }

    try {
      if (payment.provider !== 'simulated') {
        if (!payment.providerPaymentId) {
          throw new Error('Missing provider payment id for refund.');
        }

        await this.gateway.refund({
          providerPaymentId: payment.providerPaymentId,
          amountCents: current.refundAmountCents,
          idempotencyKey: current.refundIdempotencyKey,
        });
      }

      await this.dataSource.transaction(async (manager) => {
        const locked = (await manager.query(
          `SELECT status FROM order_returns WHERE id = $1 FOR UPDATE`,
          [returnId],
        )) as { status: ReturnStatus }[];

        if (!locked[0] || locked[0].status === 'refunded') return;

        await manager.query(
          `UPDATE order_returns
              SET status = 'refunded', refunded_at = now(),
                  refund_error = NULL, updated_at = now()
            WHERE id = $1`,
          [returnId],
        );

        const sums = (await manager.query(
          `SELECT COALESCE(SUM(refund_amount_cents), 0)::int AS total
             FROM order_returns
            WHERE order_id = $1 AND status = 'refunded'`,
          [current.orderId],
        )) as { total: number }[];

        if ((sums[0]?.total ?? 0) >= payment.amountCents) {
          await manager.query(
            `UPDATE payments
                SET status = 'refunded', updated_at = now()
              WHERE order_id = $1 AND status = 'succeeded'`,
            [current.orderId],
          );
        }
      });

      logEvent('info', 'return_refunded', {
        returnId,
        orderId: current.orderId,
      });

      try {
        await this.orders.addMessage({
          orderId: current.orderId,
          sender: 'admin',
          authorUserId: null,
          userId: null,
          body: `Reembolso de ${formatReturnMoney(current.refundAmountCents)} referente à devolução do pedido ${current.orderCode} foi concluído.`,
        });
      } catch (error) {
        this.logger.warn(
          `Could not post refund message: returnId=${returnId} error=${error instanceof Error ? error.name : 'error'}`,
        );
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.name : 'refund_processing_failed';
      await this.dataSource
        .query(
          `UPDATE order_returns
              SET status = 'refund_failed', refund_error = $2, updated_at = now()
            WHERE id = $1 AND status IN ('refund_processing', 'refund_failed')`,
          [returnId, message.slice(0, 200)],
        )
        .catch(() => undefined);
      throw error;
    }
  }

  async getAdminSettings(adminId: string): Promise<AdminSettingsView> {
    const rows = (await this.dataSource.query(
      `SELECT whatsapp_phone AS "whatsappPhone" FROM users WHERE id = $1`,
      [adminId],
    )) as { whatsappPhone: string | null }[];
    const phone = rows[0]?.whatsappPhone ?? null;

    return { whatsappPhone: phone, whatsappUrl: whatsappLink(phone) };
  }

  async updateAdminSettings(
    adminId: string,
    whatsappPhone: string | null | undefined,
  ): Promise<AdminSettingsView> {
    const parsed = parseWhatsappPhone(whatsappPhone ?? null);

    if (!parsed.ok) {
      throw new BadRequestException(
        'WhatsApp inválido. Use DDI + DDD + número, por exemplo +55 11 91234-5678.',
      );
    }

    await this.dataSource.query(
      `UPDATE users SET whatsapp_phone = $2, updated_at = now() WHERE id = $1`,
      [adminId, parsed.phone],
    );

    logEvent('info', 'admin_action', {
      action: 'admin.settings.whatsapp',
      userId: adminId,
      configured: Boolean(parsed.phone),
    });

    return {
      whatsappPhone: parsed.phone,
      whatsappUrl: whatsappLink(parsed.phone),
    };
  }

  private async findOwnedOrder(
    userId: string,
    orderId: string,
  ): Promise<OrderForReturn> {
    const rows = (await this.dataSource.query(
      `SELECT id, code, status, user_id AS "userId",
              delivered_at AS "deliveredAt", subtotal_cents AS "subtotalCents",
              discount_cents AS "discountCents", total_cents AS "totalCents"
         FROM orders WHERE id = $1 AND user_id = $2`,
      [orderId, userId],
    )) as OrderForReturn[];
    const order = rows[0];

    if (!order) throw new NotFoundException('Pedido não encontrado.');

    return order;
  }

  private assertEligible(
    order: OrderForReturn,
    now: Date,
    windowDays: number,
  ): void {
    const eligibility = returnEligibility({
      status: order.status,
      deliveredAt: order.deliveredAt,
      now,
      windowDays,
    });

    if (eligibility.eligible) return;

    if (eligibility.reason === 'window_expired') {
      throw new ConflictException(
        `O prazo de ${windowDays} dias para solicitar devolução expirou.`,
      );
    }

    throw new ConflictException(
      'Só é possível solicitar devolução/reembolso de pedidos entregues.',
    );
  }

  private async validateItems(
    manager: EntityManager,
    orderId: string,
    requested: { orderItemId: string; quantity: number }[],
    order: OrderForReturn,
  ): Promise<{
    lines: {
      orderItemId: string;
      quantity: number;
      lineRefundCents: number;
    }[];
    usedRefundCents: number;
  }> {
    const orderItems = (await manager.query(
      `SELECT id, product_name AS "productName", size,
              color_name AS "colorName", quantity,
              line_total_cents AS "lineTotalCents"
         FROM order_items WHERE order_id = $1`,
      [orderId],
    )) as OrderItemRow[];
    const byId = new Map(orderItems.map((item) => [item.id, item]));
    const ids = requested.map((item) => item.orderItemId);
    const existing = (await manager.query(
      `SELECT ri.order_item_id AS "orderItemId", ri.quantity, r.status
         FROM order_return_items ri
         JOIN order_returns r ON r.id = ri.return_id
        WHERE ri.order_item_id = ANY($1::uuid[])
          AND r.status IN (
            'pending_receipt', 'refund_processing', 'refund_failed', 'refunded'
          )`,
      [ids],
    )) as { orderItemId: string; quantity: number; status: ReturnStatus }[];

    const activeByItem = new Set<string>();
    const usedQty = new Map<string, number>();

    for (const row of existing) {
      usedQty.set(
        row.orderItemId,
        (usedQty.get(row.orderItemId) ?? 0) + row.quantity,
      );

      if (
        row.status === 'pending_receipt' ||
        row.status === 'refund_processing' ||
        row.status === 'refund_failed'
      ) {
        activeByItem.add(row.orderItemId);
      }
    }

    const lines: {
      orderItemId: string;
      quantity: number;
      lineRefundCents: number;
    }[] = [];

    for (const entry of requested) {
      const item = byId.get(entry.orderItemId);

      if (!item) {
        throw new BadRequestException('Item do pedido inválido.');
      }

      if (activeByItem.has(entry.orderItemId)) {
        throw new ConflictException(
          'Já existe uma solicitação ativa para este item do pedido.',
        );
      }

      const remaining = item.quantity - (usedQty.get(entry.orderItemId) ?? 0);

      if (entry.quantity > remaining) {
        throw new ConflictException(
          `A quantidade disponível para devolução de ${item.productName} é ${Math.max(0, remaining)}.`,
        );
      }

      const lineRefundCents = refundLineCents({
        lineTotalCents: item.lineTotalCents,
        quantity: item.quantity,
        selectedQuantity: entry.quantity,
        subtotalCents: order.subtotalCents,
        discountCents: order.discountCents,
      });

      lines.push({
        orderItemId: entry.orderItemId,
        quantity: entry.quantity,
        lineRefundCents,
      });
    }

    const refundRows = (await manager.query(
      `SELECT COALESCE(SUM(refund_amount_cents), 0)::int AS total
         FROM order_returns
        WHERE order_id = $1 AND status NOT IN ('rejected', 'expired')`,
      [orderId],
    )) as { total: number }[];

    return {
      lines,
      usedRefundCents: refundRows[0]?.total ?? 0,
    };
  }

  private async resolveAdminWhatsapp(
    manager: EntityManager,
    adminId: string | null,
  ): Promise<string | null> {
    if (adminId) {
      const own = (await manager.query(
        `SELECT whatsapp_phone AS "whatsappPhone" FROM users WHERE id = $1`,
        [adminId],
      )) as { whatsappPhone: string | null }[];
      const link = whatsappLink(own[0]?.whatsappPhone ?? null);

      if (link) return link;
    }

    const fallback = (await manager.query(
      `SELECT whatsapp_phone AS "whatsappPhone"
         FROM users
        WHERE role = 'admin' AND whatsapp_phone IS NOT NULL
        ORDER BY updated_at DESC
        LIMIT 1`,
    )) as { whatsappPhone: string | null }[];

    return whatsappLink(fallback[0]?.whatsappPhone ?? null);
  }

  private async getReturnView(
    orderId: string,
    returnId: string,
  ): Promise<ReturnView> {
    const returns = await loadOrderReturns(this.dataSource, orderId);
    const found = returns.find((item) => item.id === returnId);

    if (!found) {
      throw new NotFoundException('Solicitação de devolução não encontrada.');
    }

    return found;
  }

  private async loadItemsForReturns(
    returnIds: string[],
  ): Promise<Map<string, ReturnView['items']>> {
    const map = new Map<string, ReturnView['items']>();

    if (returnIds.length === 0) return map;

    const rows = (await this.dataSource.query(
      `SELECT ri.return_id AS "returnId", ri.order_item_id AS "orderItemId",
              ri.quantity, ri.unit_refund_cents AS "unitRefundCents",
              ri.line_refund_cents AS "lineRefundCents",
              oi.product_name AS "productName", oi.size,
              oi.color_name AS "colorName"
         FROM order_return_items ri
         JOIN order_items oi ON oi.id = ri.order_item_id
        WHERE ri.return_id = ANY($1::uuid[])
        ORDER BY ri.created_at, ri.id`,
      [returnIds],
    )) as (ReturnView['items'][number] & { returnId: string })[];

    for (const row of rows) {
      const { returnId, ...item } = row;
      const list = map.get(returnId) ?? [];
      list.push(item);
      map.set(returnId, list);
    }

    return map;
  }
}
