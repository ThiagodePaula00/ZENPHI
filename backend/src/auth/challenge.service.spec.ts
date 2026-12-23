import { BadRequestException, HttpException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RateLimitService } from '../common/rate-limit.service.js';
import {
  AuthChallengeService,
  challengeDigest,
  difficultyForFailures,
  hasLeadingZeroBits,
} from './challenge.service.js';

const previousSecret = process.env.JWT_ACCESS_SECRET;
const CHALLENGE_ID = 'abcdefghijklmnopqrstuv';
const IP = '203.0.113.9';

beforeEach(() => {
  process.env.JWT_ACCESS_SECRET = 'x'.repeat(48);
});

afterEach(() => {
  if (previousSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
  else process.env.JWT_ACCESS_SECRET = previousSecret;
});

function solveFor(challengeId: string, difficulty: number): string {
  let nonce = 0;

  while (
    !hasLeadingZeroBits(
      challengeDigest(challengeId, String(nonce)),
      difficulty,
    )
  ) {
    nonce += 1;
  }

  return String(nonce);
}

function makeService(options: {
  failures?: number;
  record?: Record<string, string>;
  hgetallError?: Error;
  consumeResult?: number;
} = {}) {
  const hset = vi.fn();
  const pexpire = vi.fn();
  const exec = vi.fn(async () => []);
  const redis = {
    client: {
      get: vi.fn(async () =>
        options.failures ? String(options.failures) : null,
      ),
      hgetall: vi.fn(async () => {
        if (options.hgetallError) throw options.hgetallError;

        return options.record ?? {};
      }),
      eval: vi.fn(async () => options.consumeResult ?? 1),
      multi: vi.fn(() => ({ hset, pexpire, exec })),
    },
  } as never;
  const rateLimit = new RateLimitService(redis);
  const service = new AuthChallengeService(rateLimit, redis);

  return { service, rateLimit, redis, hset, pexpire, exec };
}

describe('AuthChallengeService', () => {
  it('escala a dificuldade de 16 até 22 bits conforme as falhas', () => {
    expect(difficultyForFailures(0)).toBe(16);
    expect(difficultyForFailures(4)).toBe(16);
    expect(difficultyForFailures(5)).toBe(18);
    expect(difficultyForFailures(10)).toBe(20);
    expect(difficultyForFailures(15)).toBe(22);
    expect(difficultyForFailures(100)).toBe(22);
  });

  it('confere bits iniciais zero no digest', () => {
    expect(hasLeadingZeroBits(Buffer.from([0x00, 0x0f]), 12)).toBe(true);
    expect(hasLeadingZeroBits(Buffer.from([0x00, 0x0f]), 13)).toBe(false);
    expect(hasLeadingZeroBits(Buffer.from([0x40]), 1)).toBe(true);
    expect(hasLeadingZeroBits(Buffer.from([0x40]), 2)).toBe(false);
    expect(hasLeadingZeroBits(Buffer.from([0x80]), 1)).toBe(false);
    expect(hasLeadingZeroBits(Buffer.from([0xff]), 0)).toBe(true);
  });

  it('servidor gera challengeId aleatório de 16 bytes e define a dificuldade', async () => {
    const { service, hset, pexpire } = makeService({ failures: 5 });
    const challenge = await service.createChallenge('login', IP);

    expect(challenge.challengeId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(challenge.difficulty).toBe(18);
    expect(challenge.algorithm).toBe('sha256');
    expect(new Date(challenge.expiresAt).getTime()).toBeGreaterThan(
      Date.now() + 4 * 60 * 1000,
    );
    expect(hset).toHaveBeenCalledWith(
      expect.stringMatching(/^zenphi:v1:challenge:/),
      'action',
      'login',
      'ipBucketHash',
      expect.any(String),
      'difficulty',
      '18',
      'expiresAt',
      expect.any(String),
      'usedAt',
      '',
    );
    expect(pexpire).toHaveBeenCalledWith(expect.any(String), 5 * 60 * 1000);
  });

  it('não exige desafio antes de 5 falhas e não aceita prova parcial', async () => {
    const { service } = makeService();

    await expect(
      service.requireChallenge({
        action: 'login',
        ip: IP,
        failures: 4,
      }),
    ).resolves.toBeUndefined();

    await expect(
      service.requireChallenge({
        action: 'login',
        ip: IP,
        failures: 2,
        challengeId: CHALLENGE_ID,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('exige desafio a partir de 5 falhas com resposta 428', async () => {
    const { service } = makeService();

    await expect(
      service.requireChallenge({ action: 'login', ip: IP, failures: 5 }),
    ).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof HttpException &&
        error.getStatus() === 428 &&
        (error.getResponse() as { challengeRequired?: string })
          .challengeRequired === 'login',
    );
  });

  it('aceita nonce válido e rejeita ação/IP errados, expirado e reuso', async () => {
    const nonce = solveFor(CHALLENGE_ID, 16);
    const { rateLimit } = makeService();
    const ipHash = rateLimit.hash(IP);
    const baseRecord = {
      action: 'login',
      ipBucketHash: ipHash,
      difficulty: '16',
      expiresAt: String(Date.now() + 60_000),
      usedAt: '',
    };

    const valid = makeService({ record: baseRecord });

    await expect(
      valid.service.requireChallenge({
        action: 'login',
        challengeId: CHALLENGE_ID,
        nonce,
        ip: IP,
        failures: 5,
      }),
    ).resolves.toBeUndefined();

    const invalidCases: Record<string, string>[] = [
      { ...baseRecord, action: 'register' },
      {
        ...baseRecord,
        ipBucketHash: rateLimit.hash('198.51.100.1'),
      },
      { ...baseRecord, usedAt: '123' },
      { ...baseRecord, expiresAt: String(Date.now() - 1) },
    ];

    for (const record of invalidCases) {
      const { service: invalidService } = makeService({ record });

      await expect(
        invalidService.requireChallenge({
          action: 'login',
          challengeId: CHALLENGE_ID,
          nonce,
          ip: IP,
          failures: 5,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    }

    const wrongNonce = String(Number(nonce) + 1);

    if (
      !hasLeadingZeroBits(challengeDigest(CHALLENGE_ID, wrongNonce), 16)
    ) {
      await expect(
        valid.service.requireChallenge({
          action: 'login',
          challengeId: CHALLENGE_ID,
          nonce: wrongNonce,
          ip: IP,
          failures: 5,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    }

    const reused = makeService({
      record: baseRecord,
      consumeResult: 0,
    });

    await expect(
      reused.service.requireChallenge({
        action: 'login',
        challengeId: CHALLENGE_ID,
        nonce,
        ip: IP,
        failures: 5,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('não imprime challengeId nos logs de falha', async () => {
    const nonce = solveFor(CHALLENGE_ID, 16);
    const { service } = makeService({
      record: {
        action: 'login',
        ipBucketHash: new RateLimitService({} as never).hash(IP),
        difficulty: '16',
        expiresAt: String(Date.now() + 60_000),
        usedAt: '',
      },
      consumeResult: 0,
    });
    const writes: string[] = [];
    const spy = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation(((chunk: string | Uint8Array) => {
        writes.push(String(chunk));
        return true;
      }) as never);

    try {
      await expect(
        service.requireChallenge({
          action: 'login',
          challengeId: CHALLENGE_ID,
          nonce,
          ip: IP,
          failures: 5,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    } finally {
      spy.mockRestore();
    }

    expect(writes.join('')).not.toContain(CHALLENGE_ID);
    expect(writes.join('')).toContain('challenge_failed');
  });

  it('falha fechado com 503 quando o Redis está indisponível', async () => {
    const { service } = makeService({
      hgetallError: new Error('ECONNREFUSED'),
    });

    await expect(
      service.verifyChallenge({
        action: 'login',
        challengeId: CHALLENGE_ID,
        nonce: '1',
        ip: IP,
      }),
    ).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof HttpException && error.getStatus() === 503,
    );
  });
});
