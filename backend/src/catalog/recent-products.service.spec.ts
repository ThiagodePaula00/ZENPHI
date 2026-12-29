import { HttpException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it, vi } from 'vitest';

import { RecentlyViewedQueryDto } from './dto/recently-viewed.dto.js';
import type { ProductListItem } from './products.service.js';
import {
  RECENTLY_VIEWED_MAX_ITEMS,
  RECENTLY_VIEWED_TTL_SECONDS,
  RecentProductsService,
  generateVisitorId,
  isValidVisitorId,
  readVisitorId,
  visitorCookieName,
  visitorCookieOptions,
} from './recent-products.service.js';

const USER_ID = '8cb5572c-deb9-4e66-b596-ff705f5acc0b';
const VISITOR_ID = 'abcdefghijklmnopqrstuv'; // 22 base64url chars
const PRODUCT_A = '1cb5572c-deb9-4e66-b596-ff705f5acc0c';
const PRODUCT_B = '2cb5572c-deb9-4e66-b596-ff705f5acc0d';

function makeService(options: {
  activeId?: string | null;
  zrevrange?: string[];
  failPipeline?: boolean;
  failRead?: boolean;
  incrValue?: number;
  products?: ProductListItem[];
} = {}) {
  const pipeline = {
    zadd: vi.fn(),
    zremrangebyrank: vi.fn(),
    expire: vi.fn(),
    exec: vi.fn(),
  };
  pipeline.zadd.mockReturnValue(pipeline);
  pipeline.zremrangebyrank.mockReturnValue(pipeline);
  pipeline.expire.mockReturnValue(pipeline);
  pipeline.exec.mockImplementation(async () => {
    if (options.failPipeline) throw new Error('Redis down');

    return [[null, 1]];
  });

  const client = {
    multi: vi.fn(() => pipeline),
    zrevrange: vi.fn(async () => {
      if (options.failRead) throw new Error('Redis down');

      return options.zrevrange ?? [];
    }),
    incr: vi.fn<(key: string) => Promise<number>>(async () => options.incrValue ?? 1),
    expire: vi.fn(async () => 1),
    ttl: vi.fn(async () => 25),
  };
  const products = {
    findActiveId: vi
      .fn()
      .mockResolvedValue(
        options.activeId === undefined ? PRODUCT_A : options.activeId,
      ),
    listPublicByIds: vi.fn(async (ids: string[]) => {
      const all = options.products ?? [];
      return ids
        .map((id) => all.find((item) => item.id === id))
        .filter((item): item is ProductListItem => Boolean(item));
    }),
  };

  return {
    service: new RecentProductsService(
      { client } as never,
      products as never,
    ),
    pipeline,
    client,
    products,
  };
}

function card(id: string, slug: string): ProductListItem {
  return { id, slug, name: slug } as ProductListItem;
}

describe('RecentlyViewed cookie helpers', () => {
  it('usa __Host-zen_visitor em produção com Secure e zen_visitor em dev', () => {
    expect(visitorCookieName(true)).toBe('__Host-zen_visitor');
    expect(visitorCookieName(false)).toBe('zen_visitor');
    expect(visitorCookieOptions(true)).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    });
    expect(visitorCookieOptions(false).secure).toBe(false);
  });

  it('gera id de 128 bits em base64url e valida o padrão estrito', () => {
    const id = generateVisitorId();

    expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(isValidVisitorId(id)).toBe(true);
    expect(isValidVisitorId(`${VISITOR_ID}/../x`)).toBe(false);
    expect(isValidVisitorId('curto')).toBe(false);
    expect(isValidVisitorId(123)).toBe(false);
  });

  it('lê o cookie apenas quando o valor é válido; cookie forjado é tratado como ausente', () => {
    expect(
      readVisitorId(
        { headers: { cookie: `zen_visitor=${VISITOR_ID}` } } as never,
        false,
      ),
    ).toBe(VISITOR_ID);
    expect(
      readVisitorId(
        { headers: { cookie: 'zen_visitor=../../etc/passwd' } } as never,
        false,
      ),
    ).toBeNull();
    expect(
      readVisitorId(
        { headers: { cookie: `zen_visitor=${VISITOR_ID}` } } as never,
        true,
      ),
    ).toBeNull();
  });
});

describe('RecentProductsService', () => {
  it('grava visita de usuário na chave do JWT com id real, tempo do servidor, máximo 20 e TTL de 30 dias', async () => {
    const { service, pipeline, products } = makeService();
    const before = Date.now();

    await expect(
      service.trackView({
        slug: 'camiseta-preta',
        userId: USER_ID,
        visitorId: VISITOR_ID,
        ip: '127.0.0.1',
      }),
    ).resolves.toBe(true);

    expect(products.findActiveId).toHaveBeenCalledWith('camiseta-preta');
    const [key, score, member] = pipeline.zadd.mock.calls[0] as [
      string,
      number,
      string,
    ];
    const after = Date.now();

    expect(key).toBe(`zenphi:v1:recent:user:${USER_ID}`);
    expect(member).toBe(PRODUCT_A);
    expect(score).toBeGreaterThanOrEqual(before);
    expect(score).toBeLessThanOrEqual(after);
    expect(pipeline.zremrangebyrank).toHaveBeenCalledWith(
      key,
      0,
      -(RECENTLY_VIEWED_MAX_ITEMS + 1),
    );
    expect(pipeline.expire).toHaveBeenCalledWith(
      key,
      RECENTLY_VIEWED_TTL_SECONDS,
    );
  });

  it('usa a chave de visitante somente com id válido e ignora id forjado', async () => {
    const { service, pipeline } = makeService();

    await service.trackView({
      slug: 'camiseta-preta',
      userId: null,
      visitorId: VISITOR_ID,
      ip: '127.0.0.1',
    });

    expect(pipeline.zadd.mock.calls[0][0]).toBe(
      `zenphi:v1:recent:visitor:${VISITOR_ID}`,
    );

    const forged = makeService();

    await expect(
      forged.service.trackView({
        slug: 'camiseta-preta',
        userId: null,
        visitorId: 'forjado/:id',
        ip: '127.0.0.1',
      }),
    ).resolves.toBe(false);
    expect(forged.pipeline.zadd).not.toHaveBeenCalled();
  });

  it('não grava slug inexistente ou inativo', async () => {
    const { service, pipeline } = makeService({ activeId: null });

    await expect(
      service.trackView({
        slug: 'nao-existe',
        userId: USER_ID,
        visitorId: null,
        ip: '127.0.0.1',
      }),
    ).resolves.toBe(false);
    expect(pipeline.zadd).not.toHaveBeenCalled();
  });

  it('limita escritas por IP com 429 e chave sem IP em texto puro', async () => {
    const { service, client } = makeService({ incrValue: 121 });

    await expect(
      service.trackView({
        slug: 'camiseta-preta',
        userId: USER_ID,
        visitorId: null,
        ip: '200.1.2.3',
      }),
    ).rejects.toSatisfy((error: unknown) => {
      if (!(error instanceof HttpException)) return false;

      const body = error.getResponse() as { retryAfter?: number };

      return error.getStatus() === 429 && body.retryAfter === 25;
    });

    const key = client.incr.mock.calls[0][0] as string;

    expect(key).toMatch(/^zenphi:v1:rl:recent-view-ip-min:[a-f0-9]{64}$/);
    expect(key).not.toContain('200.1.2.3');
  });

  it('leitura preserva ordem, descarta ids inválidos, filtra exclude e devolve só DTO público', async () => {
    const { service, client, products } = makeService({
      zrevrange: [
        'nao-e-uuid',
        PRODUCT_B,
        PRODUCT_A,
        PRODUCT_B,
        `<script>${PRODUCT_A}`,
      ],
      products: [card(PRODUCT_A, 'atual'), card(PRODUCT_B, 'outro')],
    });

    const result = await service.getRecentlyViewed({
      userId: USER_ID,
      visitorId: null,
      exclude: 'atual',
      limit: 8,
    });

    expect(client.zrevrange).toHaveBeenCalledWith(
      `zenphi:v1:recent:user:${USER_ID}`,
      0,
      RECENTLY_VIEWED_MAX_ITEMS - 1,
    );
    expect(products.listPublicByIds).toHaveBeenCalledWith([
      PRODUCT_B,
      PRODUCT_A,
    ]);
    expect(result).toEqual([card(PRODUCT_B, 'outro')]);
  });

  it('aplica o limite na leitura e devolve lista vazia sem cookie/usuário', async () => {
    const { service, client } = makeService({
      zrevrange: [PRODUCT_A, PRODUCT_B],
      products: [card(PRODUCT_A, 'a'), card(PRODUCT_B, 'b')],
    });

    const limited = await service.getRecentlyViewed({
      userId: USER_ID,
      visitorId: null,
      limit: 1,
    });

    expect(limited).toEqual([card(PRODUCT_A, 'a')]);

    await expect(
      service.getRecentlyViewed({ userId: null, visitorId: null, limit: 8 }),
    ).resolves.toEqual([]);
    expect(client.zrevrange).toHaveBeenCalledTimes(1);
  });

  it('Redis fora do ar: gravação não falha e leitura devolve lista vazia', async () => {
    const writeDown = makeService({ failPipeline: true });

    await expect(
      writeDown.service.trackView({
        slug: 'camiseta-preta',
        userId: USER_ID,
        visitorId: null,
        ip: '127.0.0.1',
      }),
    ).resolves.toBe(true);

    const readDown = makeService({ failRead: true });

    await expect(
      readDown.service.getRecentlyViewed({
        userId: USER_ID,
        visitorId: null,
        limit: 8,
      }),
    ).resolves.toEqual([]);
  });
});

describe('RecentlyViewedQueryDto', () => {
  async function errorsFor(value: Record<string, unknown>) {
    return validate(plainToInstance(RecentlyViewedQueryDto, value));
  }

  it('limita limit a 8 e usa 8 como padrão', async () => {
    expect(await errorsFor({})).toHaveLength(0);
    expect(plainToInstance(RecentlyViewedQueryDto, {}).limit).toBe(8);
    expect(plainToInstance(RecentlyViewedQueryDto, { limit: '3' }).limit).toBe(3);
    expect((await errorsFor({ limit: 9 })).length).toBeGreaterThan(0);
    expect((await errorsFor({ limit: 0 })).length).toBeGreaterThan(0);
    expect((await errorsFor({ limit: 'abc' })).length).toBeGreaterThan(0);
  });

  it('rejeita exclude muito longo', async () => {
    expect((await errorsFor({ exclude: 'a'.repeat(141) })).length).toBeGreaterThan(0);
    expect(await errorsFor({ exclude: 'camiseta-preta' })).toHaveLength(0);
  });
});
