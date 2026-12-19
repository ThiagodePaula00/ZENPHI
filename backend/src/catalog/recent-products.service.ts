import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import type { Request } from 'express';
import { createHmac, randomBytes } from 'node:crypto';

import { RedisService } from '../redis/redis.module.js';
import type { ProductListItem } from './products.service.js';
import { ProductsService } from './products.service.js';

export const RECENTLY_VIEWED_KEY_PREFIX = 'zenphi:v1:recent';
export const RECENTLY_VIEWED_MAX_ITEMS = 20;
export const RECENTLY_VIEWED_TTL_SECONDS = 30 * 24 * 60 * 60;
export const RECENTLY_VIEWED_RATE_LIMIT = 120;
export const RECENTLY_VIEWED_RATE_WINDOW_SECONDS = 60;

export const VISITOR_COOKIE_PROD = '__Host-zen_visitor';
export const VISITOR_COOKIE_DEV = 'zen_visitor';
export const VISITOR_COOKIE_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;
export const VISITOR_ID_PATTERN = /^[A-Za-z0-9_-]{22,64}$/;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}

export function visitorCookieName(production = isProduction()): string {
  return production ? VISITOR_COOKIE_PROD : VISITOR_COOKIE_DEV;
}

export function visitorCookieOptions(production = isProduction()) {
  return {
    httpOnly: true,
    secure: production,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: VISITOR_COOKIE_MAX_AGE_MS,
  };
}

/** 128 random bits from the server, base64url. */
export function generateVisitorId(): string {
  return randomBytes(16).toString('base64url');
}

export function isValidVisitorId(value: unknown): value is string {
  return typeof value === 'string' && VISITOR_ID_PATTERN.test(value);
}

function parseCookies(header: string | undefined): Map<string, string> {
  const cookies = new Map<string, string>();

  if (!header) return cookies;

  for (const part of header.split(';')) {
    const index = part.indexOf('=');

    if (index <= 0) continue;

    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();

    if (name && value) cookies.set(name, value);
  }

  return cookies;
}

/** Returns the visitor id only when the cookie value matches the strict pattern. */
export function readVisitorId(
  request: Pick<Request, 'headers'>,
  production = isProduction(),
): string | null {
  const value = parseCookies(request.headers.cookie).get(
    visitorCookieName(production),
  );

  return isValidVisitorId(value) ? value : null;
}

function hmacIp(ip: string): string {
  return createHmac('sha256', process.env.JWT_ACCESS_SECRET ?? '')
    .update(ip)
    .digest('hex');
}

@Injectable()
export class RecentProductsService {
  private readonly logger = new Logger(RecentProductsService.name);
  private lastErrorLogAt = 0;

  constructor(
    private readonly redis: RedisService,
    private readonly products: ProductsService,
  ) {}

  /**
   * Records a product view. Only the server resolves the slug, the product id
   * and the timestamp. Returns false when nothing was recorded.
   */
  async trackView(input: {
    slug: string;
    userId: string | null;
    visitorId: string | null;
    ip: string;
  }): Promise<boolean> {
    await this.assertViewRateLimit(input.ip);

    if (!input.userId && !isValidVisitorId(input.visitorId)) return false;

    const productId = await this.products.findActiveId(input.slug);

    if (!productId) return false;

    const key = this.keyFor(input.userId, input.visitorId);

    if (!key) return false;

    try {
      await this.redis.client
        .multi()
        .zadd(key, Date.now(), productId)
        .zremrangebyrank(key, 0, -(RECENTLY_VIEWED_MAX_ITEMS + 1))
        .expire(key, RECENTLY_VIEWED_TTL_SECONDS)
        .exec();

      return true;
    } catch (error) {
      this.logErrorOnce(
        `Could not record recently viewed: ${error instanceof Error ? error.name : 'error'}`,
      );
      return true;
    }
  }

  /**
   * Reads product ids from Redis and hydrates them from Postgres. Only active
   * products are returned, in view order, without the current product.
   * A Redis failure returns an empty list.
   */
  async getRecentlyViewed(input: {
    userId: string | null;
    visitorId: string | null;
    exclude?: string;
    limit: number;
  }): Promise<ProductListItem[]> {
    if (!input.userId && !isValidVisitorId(input.visitorId)) return [];

    const key = this.keyFor(input.userId, input.visitorId);

    if (!key) return [];

    let rawIds: string[];

    try {
      rawIds = await this.redis.client.zrevrange(
        key,
        0,
        RECENTLY_VIEWED_MAX_ITEMS - 1,
      );
    } catch (error) {
      this.logErrorOnce(
        `Could not read recently viewed: ${error instanceof Error ? error.name : 'error'}`,
      );
      return [];
    }

    const ids = Array.from(new Set(rawIds.filter((id) => UUID_PATTERN.test(id))));

    if (ids.length === 0) return [];

    const items = await this.products.listPublicByIds(ids);
    const filtered = input.exclude
      ? items.filter((item) => item.slug !== input.exclude)
      : items;

    return filtered.slice(0, input.limit);
  }

  private keyFor(userId: string | null, visitorId: string | null): string | null {
    if (userId) return `${RECENTLY_VIEWED_KEY_PREFIX}:user:${userId}`;

    if (isValidVisitorId(visitorId)) {
      return `${RECENTLY_VIEWED_KEY_PREFIX}:visitor:${visitorId}`;
    }

    return null;
  }

  private async assertViewRateLimit(ip: string): Promise<void> {
    const key = `zenphi:v1:rl:recent-view-ip-min:${hmacIp(ip)}`;

    try {
      const current = await this.redis.client.incr(key);

      if (current === 1) {
        await this.redis.client.expire(
          key,
          RECENTLY_VIEWED_RATE_WINDOW_SECONDS,
        );
      }

      if (current > RECENTLY_VIEWED_RATE_LIMIT) {
        let ttl = await this.redis.client.ttl(key);

        if (!Number.isFinite(ttl) || ttl <= 0) {
          ttl = RECENTLY_VIEWED_RATE_WINDOW_SECONDS;
        }

        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            message: 'Muitas requisições. Tente novamente mais tarde.',
            error: 'Too Many Requests',
            retryAfter: ttl,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    } catch (error) {
      if (error instanceof HttpException) throw error;

      // Recently viewed is not critical: when Redis is down the write is skipped.
      this.logErrorOnce(
        `Recently viewed rate limit unavailable: ${
          error instanceof Error ? error.name : 'error'
        }`,
      );
    }
  }

  private logErrorOnce(message: string): void {
    const now = Date.now();

    if (now - this.lastErrorLogAt < 60_000) return;

    this.lastErrorLogAt = now;
    this.logger.warn(message);
  }
}

