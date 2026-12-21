import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { DataSource } from 'typeorm';

import type { AuthTokenType } from '../database/enums.js';
import { AuthEventsService } from './auth-events.service.js';

/** Validity of each e-mail token, in seconds. */
export const AUTH_TOKEN_TTL_SECONDS: Record<AuthTokenType, number> = {
  verify_email: 24 * 60 * 60,
  email_change: 60 * 60,
  password_reset: 60 * 60,
  account_delete_confirm: 60 * 60,
  account_delete_cancel: 7 * 24 * 60 * 60,
};

export type ConsumedAuthToken = {
  id: string;
  userId: string;
  targetEmail: string | null;
};

export function expiryFor(type: AuthTokenType, from = new Date()): Date {
  return new Date(from.getTime() + AUTH_TOKEN_TTL_SECONDS[type] * 1000);
}

class TokenAlreadyIssued extends Error {}

@Injectable()
export class AuthTokenService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly events: AuthEventsService,
  ) {}

  /** CSPRNG token: 32 random bytes in base64url. */
  generateToken(): string {
    return randomBytes(32).toString('base64url');
  }

  hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  newTokenId(): string {
    return randomUUID();
  }

  /**
   * Called by the e-mail worker: generates the raw token, stores only its
   * SHA-256 hash and returns the raw token for the e-mail body.
   * Returns null when the token id was already issued (idempotent delivery).
   */
  async prepareDelivery(input: {
    id: string;
    userId: string;
    type: AuthTokenType;
    expiresAt: Date;
    targetEmail?: string | null;
  }): Promise<string | null> {
    const existing = (await this.dataSource.query(
      `SELECT id FROM auth_tokens WHERE id = $1`,
      [input.id],
    )) as { id: string }[];

    if (existing.length > 0) return null;

    const token = this.generateToken();
    const tokenHash = this.hashToken(token);

    try {
      await this.dataSource.transaction(async (manager) => {
        await manager.query(
          `UPDATE auth_tokens SET used_at = now()
            WHERE user_id = $1 AND type = $2 AND used_at IS NULL`,
          [input.userId, input.type],
        );

        const rows = (await manager.query(
          `INSERT INTO auth_tokens (id, user_id, type, token_hash, target_email, expires_at)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (id) DO NOTHING
           RETURNING id`,
          [
            input.id,
            input.userId,
            input.type,
            tokenHash,
            input.targetEmail ?? null,
            input.expiresAt,
          ],
        )) as { id: string }[];

        if (rows.length === 0) throw new TokenAlreadyIssued();
      });
    } catch (error) {
      if (error instanceof TokenAlreadyIssued) return null;

      throw error;
    }

    await this.events.record('token_issued', input.userId);

    return token;
  }

  /** Removes an unused token when the e-mail could not be sent, so a retry can issue a new one. */
  async discard(id: string): Promise<void> {
    try {
      await this.dataSource.query(
        `DELETE FROM auth_tokens WHERE id = $1 AND used_at IS NULL`,
        [id],
      );
    } catch {
      // The retry still treats an existing token id as already delivered.
    }
  }

  /**
   * Atomic single-use consumption inside a transaction. Two simultaneous
   * requests with the same token: exactly one gets a row back.
   */
  async consumeWithManager(
    manager: EntityManager,
    token: string,
    type: AuthTokenType,
  ): Promise<ConsumedAuthToken | null> {
    // TypeORM returns [rows, affected] for UPDATE ... RETURNING on Postgres.
    const result = (await manager.query(
      `UPDATE auth_tokens SET used_at = now()
        WHERE token_hash = $1 AND type = $2 AND used_at IS NULL AND expires_at > now()
        RETURNING id, user_id AS "userId", target_email AS "targetEmail"`,
      [this.hashToken(token), type],
    )) as ConsumedAuthToken[] | [ConsumedAuthToken[], number];
    const rows = Array.isArray(result[0]) ? result[0] : result;

    return (rows[0] as ConsumedAuthToken | undefined) ?? null;
  }

  async invalidateForUser(
    manager: EntityManager,
    userId: string,
    type: AuthTokenType,
  ): Promise<void> {
    await manager.query(
      `UPDATE auth_tokens SET used_at = now()
        WHERE user_id = $1 AND type = $2 AND used_at IS NULL`,
      [userId, type],
    );
  }

  /** Records an audit event when a token cannot be consumed (no token in the log). */
  async recordRejected(
    token: string,
    type: AuthTokenType,
    ip?: string | null,
  ): Promise<void> {
    try {
      const rows = (await this.dataSource.query(
        `SELECT user_id AS "userId", used_at AS "usedAt", expires_at AS "expiresAt"
           FROM auth_tokens WHERE token_hash = $1 AND type = $2`,
        [this.hashToken(token), type],
      )) as { userId: string; usedAt: Date | null; expiresAt: Date }[];
      const row = rows[0];

      if (!row) {
        await this.events.record('token_invalid', null, ip);
        return;
      }

      if (!row.usedAt && new Date(row.expiresAt).getTime() <= Date.now()) {
        await this.events.record('token_expired', row.userId, ip);
        return;
      }

      await this.events.record('token_invalid', row.userId, ip);
    } catch {
      // Audit failure never changes the generic token error.
    }
  }
}
