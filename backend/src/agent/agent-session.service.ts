import { Injectable } from '@nestjs/common';

import { logEvent } from '../common/logging.js';
import { envInt, RateLimitService, serviceUnavailable } from '../common/rate-limit.service.js';
import { RedisService } from '../redis/redis.module.js';
import {
  AGENT_HISTORY_LIMIT,
  AGENT_MAX_MESSAGES_PER_SESSION,
} from './agent.constants.js';

const SESSION_TTL_SECONDS = 24 * 60 * 60;

export type AgentHistoryMessage = {
  role: 'user' | 'model';
  text: string;
};

type TurnResult = {
  allowed: boolean;
  remainingTurns: number;
};

function isHistoryMessage(value: unknown): value is AgentHistoryMessage {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;

  const entry = value as Record<string, unknown>;

  return (
    (entry.role === 'user' || entry.role === 'model') &&
    typeof entry.text === 'string' &&
    entry.text.length > 0 &&
    entry.text.length <= 4000
  );
}

/**
 * Per-session state in Redis. Keys are HMAC hashed with the user id and the
 * UI session id, so one user never reads or consumes another user's session.
 */
@Injectable()
export class AgentSessionService {
  constructor(
    private readonly redis: RedisService,
    private readonly rateLimit: RateLimitService,
  ) {}

  async enforceLimits(userId: string, sessionId: string): Promise<void> {
    await this.rateLimit.enforce([
      {
        scope: 'agent-session-min',
        identifier: `${userId}:${sessionId}`,
        limit: envInt(process.env, 'RL_AGENT_SESSION_LIMIT', 8),
        windowSeconds: envInt(
          process.env,
          'RL_AGENT_SESSION_WINDOW_SECONDS',
          60,
        ),
      },
      {
        scope: 'agent-user-day',
        identifier: userId,
        limit: envInt(process.env, 'RL_AGENT_DAILY_LIMIT', 120),
        windowSeconds: 24 * 60 * 60,
      },
    ]);
  }

  /** Atomically counts one message for the hard 15-message session ceiling. */
  async consumeTurn(userId: string, sessionId: string): Promise<TurnResult> {
    const key = this.key(userId, sessionId, 'turns');

    try {
      const current = Number(await this.redis.client.incr(key));

      if (current === 1 || current > AGENT_MAX_MESSAGES_PER_SESSION) {
        await this.redis.client.expire(key, SESSION_TTL_SECONDS);
      }

      if (current > AGENT_MAX_MESSAGES_PER_SESSION) {
        return { allowed: false, remainingTurns: 0 };
      }

      return {
        allowed: true,
        remainingTurns: Math.max(
          0,
          AGENT_MAX_MESSAGES_PER_SESSION - current,
        ),
      };
    } catch (error) {
      logEvent('error', 'agent_session_store_unavailable', {
        error: error instanceof Error ? error.name : 'error',
      });
      throw serviceUnavailable();
    }
  }

  async getHistory(
    userId: string,
    sessionId: string,
  ): Promise<AgentHistoryMessage[]> {
    const key = this.key(userId, sessionId, 'history');

    try {
      const raw = await this.redis.client.get(key);

      if (!raw) return [];

      const parsed: unknown = JSON.parse(raw);

      if (!Array.isArray(parsed)) return [];

      return parsed
        .filter(isHistoryMessage)
        .slice(-AGENT_HISTORY_LIMIT);
    } catch (error) {
      logEvent('error', 'agent_session_store_unavailable', {
        error: error instanceof Error ? error.name : 'error',
      });
      throw serviceUnavailable();
    }
  }

  async appendHistory(
    userId: string,
    sessionId: string,
    userMessage: string,
    modelReply: string,
  ): Promise<void> {
    const key = this.key(userId, sessionId, 'history');

    try {
      const current = await this.getHistory(userId, sessionId);
      const next = [
        ...current,
        { role: 'user' as const, text: userMessage.slice(0, 2000) },
        { role: 'model' as const, text: modelReply.slice(0, 2000) },
      ].slice(-AGENT_HISTORY_LIMIT);

      await this.redis.client.set(
        key,
        JSON.stringify(next),
        'EX',
        SESSION_TTL_SECONDS,
      );
    } catch (error) {
      logEvent('error', 'agent_session_store_unavailable', {
        error: error instanceof Error ? error.name : 'error',
      });
      throw serviceUnavailable();
    }
  }

  /**
   * Removes the conversation history only. The turns counter stays until its
   * TTL, so deleting a session cannot reset the 15-message cap.
   */
  async deleteSession(userId: string, sessionId: string): Promise<void> {
    try {
      await this.redis.client.del(this.key(userId, sessionId, 'history'));
    } catch (error) {
      logEvent('error', 'agent_session_store_unavailable', {
        error: error instanceof Error ? error.name : 'error',
      });
      throw serviceUnavailable();
    }
  }

  private key(userId: string, sessionId: string, suffix: string): string {
    const hash = this.rateLimit.hash(`${userId}:${sessionId}`);

    return `zenphi:v1:agent:${hash}:${suffix}`;
  }
}
