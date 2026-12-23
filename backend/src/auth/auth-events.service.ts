import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { createHmac } from 'node:crypto';
import { DataSource } from 'typeorm';

import { logEvent } from '../common/logging.js';

/**
 * Writes audit events without personal data (user id, event type, hashed IP)
 * and mirrors them to the structured log. Never throws: an audit failure must
 * not break the user flow.
 */
@Injectable()
export class AuthEventsService {
  private readonly logger = new Logger(AuthEventsService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async record(
    type: string,
    userId: string | null,
    ip?: string | null,
  ): Promise<void> {
    logEvent('info', 'audit_event', { type, userId: userId ?? null });

    try {
      const secret = process.env.JWT_ACCESS_SECRET ?? '';
      const ipHash = ip
        ? createHmac('sha256', secret).update(ip).digest('hex')
        : null;

      await this.dataSource.query(
        `INSERT INTO auth_events (user_id, type, ip_hash) VALUES ($1, $2, $3)`,
        [userId, type, ipHash],
      );
    } catch {
      this.logger.error(`Could not record auth event: ${type}`);
    }
  }
}
