import { Inject, Injectable, Logger } from '@nestjs/common';
import { isEmail } from 'class-validator';
import type { CreateEmailOptions, Resend } from 'resend';

import { EMAIL_LOGO_BASE64, EMAIL_LOGO_CID } from './email-logo.js';

export const EMAIL_CONFIG = Symbol('EMAIL_CONFIG');
export const RESEND_CLIENT = Symbol('RESEND_CLIENT');

export type EmailConfigValue = {
  production: boolean;
  apiKey: string | null;
  from: string;
  replyTo: string | null;
  testRecipient: string | null;
};

export type ResendLike = Pick<Resend, 'emails'>;

/** A 4xx answer from Resend that will not succeed on retry. */
export class EmailPermanentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmailPermanentError';
  }
}

export type SendEmailInput = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Derived from the BullMQ job id, so a retried job never sends twice. */
  idempotencyKey: string;
  /** Server-side event name used in logs (never the recipient or subject). */
  event?: string;
};

export function normalizeRecipient(value: string): string {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';

  if (email.length > 254 || /[\r\n]/.test(email) || !isEmail(email)) {
    throw new EmailPermanentError('Invalid e-mail recipient.');
  }

  return email;
}

export function normalizeSubject(value: string): string {
  const subject = typeof value === 'string' ? value.trim() : '';

  if (!subject || subject.length > 200 || /[\r\n]/.test(subject)) {
    throw new EmailPermanentError('Invalid e-mail subject.');
  }

  return subject;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  constructor(
    @Inject(EMAIL_CONFIG) private readonly config: EmailConfigValue,
    @Inject(RESEND_CLIENT) private readonly client: ResendLike | null,
  ) {}

  /**
   * Sends one e-mail through Resend.
   * Outside production every message goes to EMAIL_TEST_RECIPIENT with the
   * prefix `[para: <original>]` in the subject. Without a test recipient in
   * development the message is only logged.
   */
  async send(input: SendEmailInput): Promise<'sent' | 'logged'> {
    const recipient = normalizeRecipient(input.to);
    const subject = normalizeSubject(input.subject);
    const event = input.event ?? 'email';

    if (!this.config.production && !this.config.testRecipient) {
      this.logger.log(
        `Email logged only (no EMAIL_TEST_RECIPIENT): event=${event} id=${input.idempotencyKey}`,
      );
      return 'logged';
    }

    if (!this.client || !this.config.apiKey) {
      throw new Error('Resend client is not configured.');
    }

    const to =
      !this.config.production && this.config.testRecipient
        ? this.config.testRecipient
        : recipient;
    const finalSubject =
      !this.config.production && this.config.testRecipient
        ? `[para: ${recipient}] ${subject}`
        : subject;

    const payload: CreateEmailOptions = {
      from: this.config.from,
      to,
      subject: finalSubject,
      html: input.html,
      text: input.text,
      ...(this.config.replyTo ? { replyTo: this.config.replyTo } : {}),
      ...(input.html.includes(`cid:${EMAIL_LOGO_CID}`)
        ? {
            attachments: [
              {
                filename: 'logo.png',
                content: EMAIL_LOGO_BASE64,
                contentType: 'image/png',
                contentId: EMAIL_LOGO_CID,
              },
            ],
          }
        : {}),
    };

    let response: Awaited<ReturnType<ResendLike['emails']['send']>>;

    try {
      response = await this.client.emails.send(payload, {
        idempotencyKey: input.idempotencyKey,
      });
    } catch {
      throw new Error(`Resend request failed: event=${event}`);
    }

    if (response.error) {
      const status = response.error.statusCode ?? 0;
      const name = response.error.name;

      if (status >= 400 && status < 500 && status !== 429) {
        throw new EmailPermanentError(
          `Resend rejected the e-mail: event=${event} status=${status} code=${name}`,
        );
      }

      throw new Error(
        `Resend delivery failed: event=${event} status=${status} code=${name}`,
      );
    }

    this.logger.log(
      `Email sent: event=${event} id=${input.idempotencyKey} providerId=${response.data?.id ?? 'unknown'}`,
    );

    return 'sent';
  }
}
