import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it, vi } from 'vitest';

import { CreateReviewDto } from './reviews.dto.js';
import { ReviewsService } from './reviews.service.js';
import { ReviewPerOrder1768000000006 } from '../database/migrations/013-review-per-order.js';

describe('avaliações de produtos', () => {
  const orderItemId = '00000000-0000-4000-8000-000000000001';

  it('aceita notas inteiras e meias entre 1 e 5', async () => {
    for (const rating of ['1', '1.5', '4.5', '5']) {
      const dto = plainToInstance(CreateReviewDto, { orderItemId, rating, comment: ' Ótimo ' });
      expect(await validate(dto)).toHaveLength(0);
      expect(dto.comment).toBe('Ótimo');
    }
  });

  it('rejeita notas fora dos intervalos de meia estrela', async () => {
    for (const rating of ['0', '0.5', '4.2', '5.5', 'abc']) {
      const dto = plainToInstance(CreateReviewDto, { orderItemId, rating, comment: 'Ótimo' });
      expect((await validate(dto)).length).toBeGreaterThan(0);
    }
  });

  it('não publica quando a compra não está entregue ou não pertence ao usuário', async () => {
    const query = vi.fn().mockResolvedValue([]);
    const upload = vi.fn();
    const service = new ReviewsService(
      { query } as never,
      { processAndStore: upload } as never,
      {} as never,
      {} as never,
    );
    await expect(service.create('user', 'produto', { orderItemId, rating: 4.5, comment: 'Bom' }, [])).rejects.toThrow();
    expect(upload).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledOnce();
  });

  it('impede que o usuário avalie o mesmo item do pedido mais de uma vez', async () => {
    const query = vi.fn().mockResolvedValue([{ productId: 'product', reviewId: 'review' }]);
    const service = new ReviewsService({ query } as never, {} as never, {} as never, {} as never);
    await expect(service.create('user', 'produto', { orderItemId, rating: 5, comment: 'Bom' }, [])).rejects.toThrow('Você já avaliou este item deste pedido.');
    expect(query).toHaveBeenCalledOnce();
    expect(query.mock.calls[0]?.[0]).toContain('r.order_item_id = i.id');
  });

  it('remove a restrição única por produto para permitir avaliar outra compra', async () => {
    const query = vi.fn().mockResolvedValue(undefined);
    const migration = new ReviewPerOrder1768000000006();

    await migration.up({ query } as never);
    expect(query.mock.calls[0]?.[0]).toContain(
      'DROP CONSTRAINT IF EXISTS product_reviews_user_product_unique',
    );

    await migration.down({ query } as never);
    expect(query.mock.calls[1]?.[0]).toContain('UNIQUE (user_id, product_id)');
  });

  it('só disponibiliza compras entregues cujo item do pedido ainda não foi avaliado', async () => {
    const query = vi.fn().mockResolvedValue([]);
    const service = new ReviewsService({ query } as never, {} as never, {} as never, {} as never);
    await expect(service.eligible('user', 'produto')).resolves.toEqual([]);
    expect(query.mock.calls[0]?.[0]).toContain('r.order_item_id = i.id');
  });

  it('publica a nota com meia estrela e as fotos armazenadas', async () => {
    const query = vi.fn()
      .mockResolvedValueOnce([{ productId: 'product', reviewId: null }])
      .mockResolvedValueOnce([{ id: 'review' }]);
    const uploads = { processAndStore: vi.fn().mockResolvedValue({ filename: 'foto.webp', url: '/uploads/foto.webp' }) };
    const pipe = { transform: vi.fn().mockResolvedValue({ buffer: Buffer.from('foto') }) };
    const service = new ReviewsService({ query } as never, uploads as never, {} as never, pipe as never);
    await expect(service.create('user', 'produto', { orderItemId, rating: 4.5, comment: 'Bom' }, [{ buffer: Buffer.from('foto') }]))
      .resolves.toEqual({ id: 'review' });
    expect(query.mock.calls[1]?.[1]).toEqual([
      orderItemId, 'user', 'produto', 4.5, 'Bom', JSON.stringify(['/uploads/foto.webp']),
    ]);
  });

  it('permite que o usuário remova somente a própria avaliação', async () => {
    const query = vi.fn()
      .mockResolvedValueOnce([{
      id: 'review',
      rating: '4.5',
      images: ['/uploads/foto.webp'],
      }])
      .mockResolvedValueOnce(undefined);
    const db = {
      transaction: (callback: (manager: { query: typeof query }) => Promise<unknown>) =>
        callback({ query }),
    };
    const storage = { delete: vi.fn().mockResolvedValue(undefined) };
    const service = new ReviewsService(db as never, {} as never, storage as never, {} as never);

    await expect(service.removeOwn('user', 'produto', 'review')).resolves.toEqual({ id: 'review', rating: 4.5 });
    expect(query.mock.calls[0]?.[0]).toContain('r.user_id = $2');
    expect(query.mock.calls[1]?.[0]).toBe('DELETE FROM product_reviews WHERE id = $1');
    expect(storage.delete).toHaveBeenCalledWith('foto.webp');
  });

  it('permite que o admin remova qualquer avaliação', async () => {
    const query = vi.fn()
      .mockResolvedValueOnce([{
      id: 'review',
      rating: '5',
      images: [],
      }])
      .mockResolvedValueOnce(undefined);
    const db = {
      transaction: (callback: (manager: { query: typeof query }) => Promise<unknown>) =>
        callback({ query }),
    };
    const service = new ReviewsService(db as never, {} as never, {} as never, {} as never);

    await expect(service.removeAsAdmin('review')).resolves.toEqual({ id: 'review', rating: 5 });
    expect(query.mock.calls[0]?.[0]).toContain('SELECT id, rating, images FROM product_reviews');
    expect(query.mock.calls[1]?.[0]).toBe('DELETE FROM product_reviews WHERE id = $1');
  });

  it('não falha ao apagar avaliações sem imagens', async () => {
    const query = vi.fn()
      .mockResolvedValueOnce([{ id: 'review', rating: '5', images: [] }])
      .mockResolvedValueOnce(undefined);
    const db = {
      transaction: (callback: (manager: { query: typeof query }) => Promise<unknown>) =>
        callback({ query }),
    };
    const service = new ReviewsService(db as never, {} as never, {} as never, {} as never);

    await expect(service.removeAsAdmin('review')).resolves.toEqual({ id: 'review', rating: 5 });
  });

  it('remove fotos armazenadas quando a publicação falha', async () => {
    const query = vi.fn()
      .mockResolvedValueOnce([{ productId: 'product', reviewId: null }])
      .mockResolvedValueOnce([]);
    const storage = { delete: vi.fn().mockResolvedValue(undefined) };
    const uploads = { processAndStore: vi.fn().mockResolvedValue({ filename: 'foto.webp', url: '/uploads/foto.webp' }) };
    const pipe = { transform: vi.fn().mockResolvedValue({ buffer: Buffer.from('foto') }) };
    const service = new ReviewsService({ query } as never, uploads as never, storage as never, pipe as never);
    await expect(service.create('user', 'produto', { orderItemId, rating: 5, comment: 'Bom' }, [{ buffer: Buffer.from('foto') }])).rejects.toThrow();
    expect(storage.delete).toHaveBeenCalledWith('foto.webp');
  });
});
