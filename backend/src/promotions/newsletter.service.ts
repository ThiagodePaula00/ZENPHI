import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomBytes } from 'node:crypto';
import { DataSource } from 'typeorm';

import { returningRows } from '../common/query.js';
import { buildJobId } from '../email/email.jobs.js';
import { EmailQueue } from '../email/email.queue.js';
import { CouponsService } from './coupons.service.js';
import type { AdminListSubscribersDto } from './dto/newsletter.dto.js';

export type SubscriberView = {
  id: string;
  email: string;
  userId: string | null;
  isActive: boolean;
  createdAt: Date | string;
};

@Injectable()
export class NewsletterService {
  private readonly logger = new Logger(NewsletterService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly emailQueue: EmailQueue,
    private readonly coupons: CouponsService,
  ) {}

  async subscribe(
    email: string,
    userId: string | null,
  ): Promise<{ message: string }> {
    await this.dataSource.query(
      `INSERT INTO newsletter_subscribers (email, user_id)
       VALUES ($1, $2)
       ON CONFLICT (email) DO UPDATE SET
         is_active = true,
         user_id = COALESCE($2, newsletter_subscribers.user_id),
         updated_at = now()`,
      [email, userId],
    );

    return { message: 'Inscrição confirmada. Obrigado!' };
  }

  async unsubscribeByToken(token: string): Promise<{ message: string }> {
    await this.dataSource.query(
      `UPDATE newsletter_subscribers
          SET is_active = false, updated_at = now()
        WHERE unsubscribe_token = $1`,
      [token],
    );

    return { message: 'Inscrição removida da newsletter.' };
  }

  async requestStockAlert(
    productId: string,
    email: string,
  ): Promise<{ message: string }> {
    const products = (await this.dataSource.query(
      `SELECT id FROM products
        WHERE id = $1 AND status = 'active' AND is_active = true`,
      [productId],
    )) as { id: string }[];

    if (products.length === 0) {
      throw new NotFoundException('Produto não encontrado.');
    }

    const stock = (await this.dataSource.query(
      `SELECT EXISTS(
         SELECT 1 FROM product_variants
          WHERE product_id = $1 AND stock_quantity > 0
       ) AS "hasStock"`,
      [productId],
    )) as { hasStock: boolean }[];

    if (stock[0]?.hasStock) {
      return { message: 'Este produto já está disponível na loja.' };
    }

    await this.dataSource.query(
      `INSERT INTO stock_alerts (product_id, email)
       VALUES ($1, $2)
       ON CONFLICT (product_id, email) DO UPDATE SET
         notified_at = NULL,
         created_at = now()`,
      [productId, email],
    );

    return {
      message: 'Anotado. Avisaremos se ele retornar.',
    };
  }

  async listSubscribers(dto: AdminListSubscribersDto): Promise<{
    items: SubscriberView[];
    total: number;
    activeTotal: number;
    page: number;
    limit: number;
  }> {
    const params: unknown[] = [];
    let where = '';

    if (dto.q?.trim()) {
      params.push(`%${dto.q.trim().replace(/[%_]/g, '\\$&')}%`);
      where = `WHERE email ILIKE $${params.length} ESCAPE '\\'`;
    }

    const totals = (await this.dataSource.query(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE is_active = true)::int AS "activeTotal"
         FROM newsletter_subscribers
         ${where}`,
      params,
    )) as { total: number; activeTotal: number }[];
    const total = totals[0]?.total ?? 0;
    const activeTotal = totals[0]?.activeTotal ?? 0;
    const offset = (dto.page - 1) * dto.limit;

    const rows = (await this.dataSource.query(
      `SELECT id, email, user_id AS "userId", is_active AS "isActive",
              created_at AS "createdAt"
         FROM newsletter_subscribers
         ${where}
        ORDER BY created_at DESC, id DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, dto.limit, offset],
    )) as SubscriberView[];

    return {
      items: rows,
      total,
      activeTotal,
      page: dto.page,
      limit: dto.limit,
    };
  }

  async queueProductAnnouncement(productId: string): Promise<number> {
    const subscribers = await this.activeSubscriberIds();
    let queued = 0;

    for (const subscriber of subscribers) {
      try {
        await this.emailQueue.enqueue({
          name: 'newsletter-product',
          data: { productId, subscriberId: subscriber.id },
          jobId: buildJobId('newsletter-product', productId, subscriber.id),
        });
        queued += 1;
      } catch (error) {
        this.logger.warn(
          `Could not queue newsletter-product: ${error instanceof Error ? error.name : 'error'}`,
        );
      }
    }

    return queued;
  }

  async sendCoupon(couponId: string): Promise<{ recipients: number }> {
    const coupon = await this.coupons.findForSend(couponId);
    const subscribers = await this.activeSubscriberIds();
    const batch = String(Date.now());
    let queued = 0;

    for (const subscriber of subscribers) {
      try {
        await this.emailQueue.enqueue({
          name: 'newsletter-coupon',
          data: { couponId: coupon.id, subscriberId: subscriber.id },
          jobId: buildJobId(
            'newsletter-coupon',
            coupon.id,
            subscriber.id,
            batch,
          ),
        });
        queued += 1;
      } catch (error) {
        this.logger.warn(
          `Could not queue newsletter-coupon: ${error instanceof Error ? error.name : 'error'}`,
        );
      }
    }

    return { recipients: queued };
  }

  async notifyBackInStock(productId: string): Promise<number> {
    const products = (await this.dataSource.query(
      `SELECT id FROM products
        WHERE id = $1 AND status = 'active' AND is_active = true`,
      [productId],
    )) as { id: string }[];

    if (products.length === 0) return 0;

    // Atomically claim pending alerts so two concurrent restocks never send
    // the same e-mail twice. The worker releases the claim if delivery fails.
    const alerts = returningRows(
      await this.dataSource.query(
        `UPDATE stock_alerts
            SET notified_at = now()
          WHERE product_id = $1 AND notified_at IS NULL
            AND EXISTS (
              SELECT 1 FROM product_variants v
               WHERE v.product_id = $1 AND v.stock_quantity > 0
            )
          RETURNING id`,
        [productId],
      ),
    ) as { id: string }[];

    if (alerts.length === 0) return 0;

    const batch = randomBytes(6).toString('hex');
    let queued = 0;

    for (const alert of alerts) {
      try {
        await this.emailQueue.enqueue({
          name: 'newsletter-back-in-stock',
          data: { alertId: alert.id },
          jobId: buildJobId('newsletter-back-in-stock', alert.id, batch),
        });
        queued += 1;
      } catch (error) {
        this.logger.warn(
          `Could not queue newsletter-back-in-stock: ${error instanceof Error ? error.name : 'error'}`,
        );
        await this.dataSource
          .query(
            `UPDATE stock_alerts SET notified_at = NULL WHERE id = $1`,
            [alert.id],
          )
          .catch(() => undefined);
      }
    }

    return queued;
  }

  private async activeSubscriberIds(): Promise<{ id: string }[]> {
    return (await this.dataSource.query(
      `SELECT id FROM newsletter_subscribers
        WHERE is_active = true
        ORDER BY created_at ASC`,
    )) as { id: string }[];
  }
}
