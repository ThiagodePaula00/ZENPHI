import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { frontendUrl } from '../config/email.js';
import type { EmailJobName } from '../email/email.jobs.js';
import {
  accountDeleteConfirmTemplate,
  accountDeletedTemplate,
  accountDeletionBlockedTemplate,
  accountDeletionCanceledTemplate,
  accountDeletionScheduledTemplate,
  emailChangeConfirmTemplate,
  emailChangedTemplate,
  emailChangeNotifyTemplate,
  orderDeliveredTemplate,
  orderPaidTemplate,
  passwordChangedTemplate,
  passwordResetTemplate,
  verifyEmailTemplate,
  welcomeTemplate,
  type EmailTemplate,
} from '../email/email.templates.js';
import { EmailService } from '../email/email.service.js';
import type { AuthTokenType } from '../database/enums.js';
import { AuthEventsService } from './auth-events.service.js';
import {
  AuthTokenService,
  expiryFor,
} from './auth-token.service.js';

type UserForEmail = {
  id: string;
  name: string;
  email: string;
  emailVerifiedAt: Date | string | null;
  pendingEmail: string | null;
};

type OrderForEmail = {
  id: string;
  code: string;
  status: string;
  totalCents: number;
  userName: string;
  userEmail: string;
};

type DeletionForEmail = {
  id: string;
  userId: string;
  status: string;
  scheduledFor: Date | string | null;
};

const DATE_FORMAT = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

const MONEY_FORMAT = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

/**
 * Handles e-mail jobs in the worker. Every handler reloads the current state
 * from the database; tokens are generated here and only their hash is stored.
 */
@Injectable()
export class EmailJobsService {
  private readonly logger = new Logger(EmailJobsService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tokens: AuthTokenService,
    private readonly email: EmailService,
    private readonly events: AuthEventsService,
  ) {}

  async process(
    name: Exclude<EmailJobName, 'email-test'>,
    payload: Record<string, string>,
    jobId: string,
  ): Promise<void> {
    try {
      await this.dispatch(name, payload, jobId);
    } catch (error) {
      await this.events.record('job_failed', payload.userId ?? null);
      throw error;
    }
  }

  private async dispatch(
    name: Exclude<EmailJobName, 'email-test'>,
    payload: Record<string, string>,
    jobId: string,
  ): Promise<void> {
    switch (name) {
      case 'verify-email':
      case 'resend-verification': {
        const user = await this.findUser(payload.userId);
        if (!user || user.emailVerifiedAt) return;

        await this.deliverWithToken({
          tokenId: payload.authTokenId,
          userId: user.id,
          type: 'verify_email',
          targetEmail: user.email,
          expiresAt: expiryFor('verify_email'),
          jobId,
          event: name,
          build: (token) => ({
            to: user.email,
            template: verifyEmailTemplate(
              user.name,
              this.link('/verificar-email', token),
            ),
          }),
        });
        return;
      }

      case 'welcome': {
        const user = await this.findUser(payload.userId);
        if (!user) return;

        await this.deliverPlain(
          user.email,
          welcomeTemplate(user.name),
          jobId,
          name,
        );
        return;
      }

      case 'email-change-notify': {
        const user = await this.findUser(payload.userId);
        if (!user || !user.pendingEmail) return;

        await this.deliverPlain(
          user.email,
          emailChangeNotifyTemplate(
            user.name,
            user.pendingEmail,
            `${frontendUrl()}/conta`,
          ),
          jobId,
          name,
        );
        return;
      }

      case 'email-change-confirm': {
        const user = await this.findUser(payload.userId);
        if (!user || !user.pendingEmail) return;

        const pendingEmail = user.pendingEmail;

        await this.deliverWithToken({
          tokenId: payload.authTokenId,
          userId: user.id,
          type: 'email_change',
          targetEmail: pendingEmail,
          expiresAt: expiryFor('email_change'),
          jobId,
          event: name,
          build: (token) => ({
            to: pendingEmail,
            template: emailChangeConfirmTemplate(
              user.name,
              this.link('/confirmar-email', token),
            ),
          }),
        });
        return;
      }

      case 'email-changed': {
        const user = await this.findUser(payload.userId);
        if (!user) return;

        await this.deliverPlain(
          user.email,
          emailChangedTemplate(user.name, user.email),
          jobId,
          name,
        );
        return;
      }

      case 'password-reset': {
        const user = await this.findUser(payload.userId);
        if (!user) return;

        await this.deliverWithToken({
          tokenId: payload.authTokenId,
          userId: user.id,
          type: 'password_reset',
          targetEmail: user.email,
          expiresAt: expiryFor('password_reset'),
          jobId,
          event: name,
          build: (token) => ({
            to: user.email,
            template: passwordResetTemplate(
              user.name,
              this.link('/redefinir-senha', token),
            ),
          }),
        });
        return;
      }

      case 'password-changed': {
        const user = await this.findUser(payload.userId);
        if (!user) return;

        await this.deliverPlain(
          user.email,
          passwordChangedTemplate(user.name),
          jobId,
          name,
        );
        return;
      }

      case 'account-delete-confirm': {
        const user = await this.findUser(payload.userId);
        if (!user) return;

        const active = (await this.dataSource.query(
          `SELECT id FROM account_deletions
            WHERE user_id = $1 AND status = 'pending' LIMIT 1`,
          [user.id],
        )) as { id: string }[];

        if (!active[0]) return;

        await this.deliverWithToken({
          tokenId: payload.authTokenId,
          userId: user.id,
          type: 'account_delete_confirm',
          targetEmail: user.email,
          expiresAt: expiryFor('account_delete_confirm'),
          jobId,
          event: name,
          build: (token) => ({
            to: user.email,
            template: accountDeleteConfirmTemplate(
              user.name,
              `${frontendUrl()}/confirmar-exclusao#action=confirm&token=${token}`,
            ),
          }),
        });
        return;
      }

      case 'account-deletion-scheduled': {
        const deletion = await this.findDeletion(payload.deletionId);
        if (
          !deletion ||
          deletion.userId !== payload.userId ||
          deletion.status !== 'scheduled' ||
          !deletion.scheduledFor
        ) {
          return;
        }

        const user = await this.findUser(deletion.userId);
        if (!user) return;

        const scheduledFor = new Date(deletion.scheduledFor);

        await this.deliverWithToken({
          tokenId: payload.authTokenId,
          userId: user.id,
          type: 'account_delete_cancel',
          targetEmail: user.email,
          expiresAt: scheduledFor,
          jobId,
          event: name,
          build: (token) => ({
            to: user.email,
            template: accountDeletionScheduledTemplate(
              user.name,
              DATE_FORMAT.format(scheduledFor),
              `${frontendUrl()}/confirmar-exclusao#action=cancel&token=${token}`,
            ),
          }),
        });
        return;
      }

      case 'account-deletion-canceled': {
        const user = await this.findUser(payload.userId);
        if (!user) return;

        await this.deliverPlain(
          user.email,
          accountDeletionCanceledTemplate(user.name),
          jobId,
          name,
        );
        return;
      }

      case 'account-deleted': {
        const user = await this.findUser(payload.userId);
        if (!user) return;

        await this.deliverPlain(
          user.email,
          accountDeletedTemplate(user.name),
          jobId,
          name,
        );
        return;
      }

      case 'account-deletion-blocked': {
        const user = await this.findUser(payload.userId);
        if (!user) return;

        await this.deliverPlain(
          user.email,
          accountDeletionBlockedTemplate(user.name),
          jobId,
          name,
        );
        return;
      }

      case 'order-paid': {
        const order = await this.findOrder(payload.orderId);
        if (
          !order ||
          !['paid', 'processing', 'shipped', 'delivered'].includes(
            order.status,
          )
        ) {
          return;
        }

        await this.deliverPlain(
          order.userEmail,
          orderPaidTemplate(
            order.userName,
            order.code,
            MONEY_FORMAT.format(order.totalCents / 100),
            `${frontendUrl()}/pedidos/${order.id}`,
          ),
          jobId,
          name,
        );
        return;
      }

      case 'order-delivered': {
        const order = await this.findOrder(payload.orderId);
        if (!order || order.status !== 'delivered') return;

        await this.deliverPlain(
          order.userEmail,
          orderDeliveredTemplate(
            order.userName,
            order.code,
            `${frontendUrl()}/pedidos/${order.id}`,
          ),
          jobId,
          name,
        );
        return;
      }

      default: {
        throw new Error('Unsupported email job.');
      }
    }
  }

  private link(path: string, token: string): string {
    return `${frontendUrl()}${path}#token=${token}`;
  }

  private async deliverWithToken(input: {
    tokenId: string;
    userId: string;
    type: AuthTokenType;
    targetEmail: string | null;
    expiresAt: Date;
    jobId: string;
    event: string;
    build: (token: string) => { to: string; template: EmailTemplate };
  }): Promise<void> {
    const token = await this.tokens.prepareDelivery({
      id: input.tokenId,
      userId: input.userId,
      type: input.type,
      targetEmail: input.targetEmail,
      expiresAt: input.expiresAt,
    });

    if (!token) {
      this.logger.log(`Email job skipped (token already issued): ${input.event}`);
      return;
    }

    try {
      const { to, template } = input.build(token);

      await this.email.send({
        to,
        subject: template.subject,
        html: template.html,
        text: template.text,
        idempotencyKey: input.jobId,
        event: input.event,
      });
    } catch (error) {
      await this.tokens.discard(input.tokenId);
      throw error;
    }
  }

  private async deliverPlain(
    to: string,
    template: EmailTemplate,
    jobId: string,
    event: string,
  ): Promise<void> {
    await this.email.send({
      to,
      subject: template.subject,
      html: template.html,
      text: template.text,
      idempotencyKey: jobId,
      event,
    });
  }

  private async findUser(userId: string): Promise<UserForEmail | null> {
    const rows = (await this.dataSource.query(
      `SELECT id, name, email, email_verified_at AS "emailVerifiedAt",
              pending_email AS "pendingEmail"
         FROM users WHERE id = $1`,
      [userId],
    )) as UserForEmail[];

    return rows[0] ?? null;
  }

  private async findOrder(orderId: string): Promise<OrderForEmail | null> {
    const rows = (await this.dataSource.query(
      `SELECT o.id, o.code, o.status, o.total_cents AS "totalCents",
              u.name AS "userName", u.email AS "userEmail"
         FROM orders o
         JOIN users u ON u.id = o.user_id
        WHERE o.id = $1`,
      [orderId],
    )) as OrderForEmail[];

    return rows[0] ?? null;
  }

  private async findDeletion(
    deletionId: string,
  ): Promise<DeletionForEmail | null> {
    const rows = (await this.dataSource.query(
      `SELECT id, user_id AS "userId", status, scheduled_for AS "scheduledFor"
         FROM account_deletions WHERE id = $1`,
      [deletionId],
    )) as DeletionForEmail[];

    return rows[0] ?? null;
  }
}

