import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';

import { logEvent } from '../common/logging.js';
import {
  CHALLENGE_THRESHOLD,
  RateLimitService,
  serviceUnavailable,
} from '../common/rate-limit.service.js';
import { RedisService } from '../redis/redis.module.js';

export const CHALLENGE_ACTIONS = [
  'login',
  'register',
  'forgot_password',
] as const;

export type ChallengeAction = (typeof CHALLENGE_ACTIONS)[number];

export const CHALLENGE_TTL_MS = 5 * 60 * 1000;
export const CHALLENGE_BASE_DIFFICULTY = 16;
export const CHALLENGE_MAX_DIFFICULTY = 22;

const CHALLENGE_ID_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;
const NONCE_PATTERN = /^[A-Za-z0-9]{1,32}$/;
const CHALLENGE_ERROR = 'Verificação inválida.';

const CONSUME_SCRIPT = `
local key = KEYS[1]
if redis.call('EXISTS', key) == 0 then return 0 end
if redis.call('HGET', key, 'usedAt') ~= '' then return 0 end
if redis.call('HGET', key, 'action') ~= ARGV[1] then return 0 end
if redis.call('HGET', key, 'ipBucketHash') ~= ARGV[2] then return 0 end
if tonumber(redis.call('HGET', key, 'expiresAt')) < tonumber(ARGV[3]) then return 0 end
redis.call('HSET', key, 'usedAt', ARGV[3])
return 1
`;

export function difficultyForFailures(failures: number): number {
  const blocks = Math.floor(Math.max(0, failures) / CHALLENGE_THRESHOLD);

  return Math.min(
    CHALLENGE_MAX_DIFFICULTY,
    CHALLENGE_BASE_DIFFICULTY + blocks * 2,
  );
}

/** True when the first `bits` bits of the digest are zero. */
export function hasLeadingZeroBits(digest: Buffer, bits: number): boolean {
  if (bits <= 0) return true;

  let remaining = bits;

  for (const byte of digest) {
    if (remaining <= 0) return true;

    if (byte === 0) {
      remaining -= 8;
      continue;
    }

    const leading = Math.clz32(byte) - 24;

    return leading >= remaining;
  }

  return remaining <= 0;
}

export function challengeDigest(challengeId: string, nonce: string): Buffer {
  return createHash('sha256').update(`${challengeId}:${nonce}`).digest();
}

type VerifyInput = {
  action: ChallengeAction;
  challengeId: string;
  nonce: string;
  ip: string;
};

type FailureIdentifiers = {
  email?: string | null;
  ip: string;
};

/**
 * Proof-of-work challenge and per-account failure counters.
 * Difficulty and storage live on the server; the client only finds a nonce.
 */
@Injectable()
export class AuthChallengeService {
  constructor(
    private readonly rateLimit: RateLimitService,
    private readonly redis: RedisService,
  ) {}

  async failures(
    action: ChallengeAction,
    identifiers: FailureIdentifiers,
  ): Promise<{ account: number; ip: number }> {
    const ip = await this.rateLimit.failureCount(
      `${action}-fail-ip`,
      identifiers.ip,
    );
    const email = identifiers.email?.trim().toLowerCase() ?? '';
    const account = email
      ? await this.rateLimit.failureCount(
          `${action}-fail-account`,
          email,
        )
      : 0;

    return { account, ip };
  }

  async recordFailure(
    action: ChallengeAction,
    identifiers: FailureIdentifiers,
  ): Promise<void> {
    await this.rateLimit.recordFailure(
      `${action}-fail-ip`,
      identifiers.ip,
    );

    const email = identifiers.email?.trim().toLowerCase() ?? '';

    if (email) {
      await this.rateLimit.recordFailure(
        `${action}-fail-account`,
        email,
      );
    }
  }

  async clearAccountFailures(
    action: ChallengeAction,
    email: string,
  ): Promise<void> {
    await this.rateLimit.clearFailures(
      `${action}-fail-account`,
      email.trim().toLowerCase(),
    );
  }

  /** Creates a challenge with a fixed 5 minute TTL. */
  async createChallenge(
    action: ChallengeAction,
    ip: string,
  ): Promise<{
    challengeId: string;
    difficulty: number;
    expiresAt: string;
    algorithm: 'sha256';
  }> {
    const failures = await this.rateLimit.failureCount(
      `${action}-fail-ip`,
      ip,
    );
    const difficulty = difficultyForFailures(failures);
    const challengeId = randomBytes(16).toString('base64url');
    const expiresAt = Date.now() + CHALLENGE_TTL_MS;
    const key = `zenphi:v1:challenge:${challengeId}`;

    try {
      const tx = this.redis.client.multi();

      tx.hset(
        key,
        'action',
        action,
        'ipBucketHash',
        this.rateLimit.hash(ip),
        'difficulty',
        String(difficulty),
        'expiresAt',
        String(expiresAt),
        'usedAt',
        '',
      );
      tx.pexpire(key, CHALLENGE_TTL_MS);
      await tx.exec();
    } catch (error) {
      logEvent('error', 'challenge_store_unavailable', {
        error: error instanceof Error ? error.name : 'error',
      });
      throw serviceUnavailable();
    }

    return {
      challengeId,
      difficulty,
      expiresAt: new Date(expiresAt).toISOString(),
      algorithm: 'sha256',
    };
  }

  /**
   * Requires a valid challenge only after enough failures (or whenever a
   * proof is sent). Missing proof when required returns 428 so the client can
   * request and solve one; an invalid proof returns a generic 400.
   */
  async requireChallenge(input: {
    action: ChallengeAction;
    challengeId?: string | null;
    nonce?: string | null;
    ip: string;
    failures: number;
  }): Promise<void> {
    const provided = Boolean(input.challengeId || input.nonce);
    const required = input.failures >= CHALLENGE_THRESHOLD;

    if (!required && !provided) return;

    if (!input.challengeId || !input.nonce) {
      if (required) {
        throw new HttpException(
          {
            statusCode: 428,
            message: 'Verificação adicional necessária.',
            error: 'Precondition Required',
            challengeRequired: input.action,
          },
          HttpStatus.PRECONDITION_REQUIRED,
        );
      }

      throw new BadRequestException(CHALLENGE_ERROR);
    }

    const valid = await this.verifyChallenge({
      action: input.action,
      challengeId: input.challengeId,
      nonce: input.nonce,
      ip: input.ip,
    });

    if (!valid) {
      logEvent('warn', 'challenge_failed', { action: input.action });
      throw new BadRequestException(CHALLENGE_ERROR);
    }
  }

  async verifyChallenge(input: VerifyInput): Promise<boolean> {
    if (
      !CHALLENGE_ID_PATTERN.test(input.challengeId) ||
      !NONCE_PATTERN.test(input.nonce)
    ) {
      return false;
    }

    const key = `zenphi:v1:challenge:${input.challengeId}`;
    let record: Record<string, string>;

    try {
      record = await this.redis.client.hgetall(key);
    } catch (error) {
      logEvent('error', 'challenge_store_unavailable', {
        error: error instanceof Error ? error.name : 'error',
      });
      throw serviceUnavailable();
    }

    if (!record || !record.action) return false;

    const difficulty = Number(record.difficulty);
    const expiresAt = Number(record.expiresAt);
    const ipBucketHash = this.rateLimit.hash(input.ip);

    if (
      record.action !== input.action ||
      record.ipBucketHash !== ipBucketHash ||
      record.usedAt !== '' ||
      !Number.isFinite(expiresAt) ||
      expiresAt <= Date.now() ||
      !Number.isInteger(difficulty) ||
      difficulty < 1 ||
      difficulty > 32
    ) {
      return false;
    }

    if (
      !hasLeadingZeroBits(
        challengeDigest(input.challengeId, input.nonce),
        difficulty,
      )
    ) {
      return false;
    }

    let consumed: unknown;

    try {
      consumed = await this.redis.client.eval(
        CONSUME_SCRIPT,
        1,
        key,
        input.action,
        ipBucketHash,
        String(Date.now()),
      );
    } catch (error) {
      logEvent('error', 'challenge_store_unavailable', {
        error: error instanceof Error ? error.name : 'error',
      });
      throw serviceUnavailable();
    }

    return Number(consumed) === 1;
  }
}
