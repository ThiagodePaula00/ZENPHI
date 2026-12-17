import { Injectable } from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';

import { USER_ROLES, type UserRole } from '../database/enums.js';

const ISSUER = 'zenphi-api';
const AUDIENCE = 'zenphi-web';
const ACCESS_TOKEN_TTL = '15m';
const DEFAULT_REFRESH_TOKEN_TTL_DAYS = 7;

function refreshTtlDays(): number {
  const parsed = Number(
    process.env.REFRESH_TOKEN_TTL_DAYS ?? DEFAULT_REFRESH_TOKEN_TTL_DAYS,
  );

  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 30) {
    return DEFAULT_REFRESH_TOKEN_TTL_DAYS;
  }

  return parsed;
}

export type AccessPayload = {
  sub: string;
  role: UserRole;
  ver: number;
};

function secretKey(): Uint8Array {
  const secret = process.env.JWT_ACCESS_SECRET;

  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error(
      'JWT_ACCESS_SECRET ausente ou fraca. Defina pelo menos 32 bytes aleatórios em backend/.env.',
    );
  }

  return new TextEncoder().encode(secret);
}

@Injectable()
export class TokenService {
  private readonly key: Uint8Array;

  constructor() {
    this.key = secretKey();
  }

  async signAccessToken(user: {
    id: string;
    role: UserRole;
    tokenVersion: number;
  }): Promise<string> {
    return new SignJWT({ role: user.role, ver: user.tokenVersion })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(user.id)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setJti(randomUUID())
      .setExpirationTime(ACCESS_TOKEN_TTL)
      .sign(this.key);
  }

  async verifyAccessToken(token: string): Promise<AccessPayload | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        algorithms: ['HS256'],
        issuer: ISSUER,
        audience: AUDIENCE,
        clockTolerance: 5,
      });

      if (
        typeof payload.sub !== 'string' ||
        typeof payload.ver !== 'number' ||
        !USER_ROLES.includes(payload.role as UserRole)
      ) {
        return null;
      }

      return {
        sub: payload.sub,
        role: payload.role as UserRole,
        ver: payload.ver,
      };
    } catch {
      return null;
    }
  }

  generateRefreshToken(): string {
    return randomBytes(32).toString('base64url');
  }

  hashRefreshToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  refreshExpiry(from = new Date()): Date {
    return new Date(
      from.getTime() + refreshTtlDays() * 24 * 60 * 60 * 1000,
    );
  }
}
