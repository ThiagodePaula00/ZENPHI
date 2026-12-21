import { describe, expect, it, vi } from 'vitest';

import {
  colorsMatch,
  levenshtein,
  normalizeText,
  parseSearchQuery,
  scoreProductName,
} from './product-search.js';
import { SearchService } from './search.service.js';

describe('normalizeText', () => {
  it('remove acentos, caixa e pontuação', () => {
    expect(normalizeText('  Camiseta Básica  Preta! ')).toBe(
      'camiseta basica preta',
    );
    expect(normalizeText('Off-White')).toBe('off white');
  });
});

describe('levenshtein', () => {
  it('mede a distância de edição', () => {
    expect(levenshtein('camisa', 'camisa')).toBe(0);
    expect(levenshtein('camists', 'camiseta')).toBe(2);
    expect(levenshtein('calca', 'calcas')).toBe(1);
  });
});

describe('parseSearchQuery', () => {
  const knownColors = ['Preto', 'Branco', 'Azul', 'Azul claro', 'Off White'];

  it('separa o termo de nome e a cor', () => {
    expect(parseSearchQuery('camis', knownColors)).toEqual({
      terms: ['camis'],
      color: null,
    });
    expect(parseSearchQuery('moletom preto', knownColors)).toEqual({
      terms: ['moletom'],
      color: 'Preto',
    });
    expect(parseSearchQuery('camiseta básica preta', knownColors)).toEqual({
      terms: ['camiseta', 'basica'],
      color: 'Preto',
    });
  });

  it('reconhece cores compostas e sinônimos', () => {
    expect(parseSearchQuery('camiseta off white', knownColors)).toEqual({
      terms: ['camiseta'],
      color: 'Off White',
    });
    expect(parseSearchQuery('camiseta azul claro', knownColors)).toEqual({
      terms: ['camiseta'],
      color: 'Azul claro',
    });
    expect(parseSearchQuery('calca navy', knownColors)).toEqual({
      terms: ['calca'],
      color: 'Marinho',
    });
  });

  it('aceita busca só pela cor', () => {
    expect(parseSearchQuery('preto', knownColors)).toEqual({
      terms: [],
      color: 'Preto',
    });
  });
});

describe('scoreProductName', () => {
  it('casa por prefixo e exato', () => {
    expect(scoreProductName('Camiseta Básica Preta', ['camis'])).not.toBeNull();
    expect(
      scoreProductName('Camiseta Básica Preta', ['camiseta', 'basica']),
    ).toBe(0);
    expect(scoreProductName('Moletom Navy', ['camis'])).toBeNull();
  });

  it('tolera pequenos erros de digitação', () => {
    expect(scoreProductName('Camiseta Básica Preta', ['camists'])).not.toBeNull();
    expect(scoreProductName('Moletom Navy', ['moletn'])).not.toBeNull();
    expect(scoreProductName('Moletom Navy', ['xyzabc'])).toBeNull();
  });

  it('compara cores sem caixa e acento', () => {
    expect(colorsMatch('Preto', 'preto')).toBe(true);
    expect(colorsMatch('Azul claro', 'azul')).toBe(true);
    expect(colorsMatch('Azul', 'azul claro')).toBe(false);
  });
});

describe('SearchService', () => {
  function makeService() {
    const rows = [
      {
        id: 'p1',
        name: 'Camiseta Básica Preta',
        isFeatured: true,
        createdAt: new Date('2026-01-01'),
      },
      {
        id: 'p2',
        name: 'Camiseta Manto Branca',
        isFeatured: false,
        createdAt: new Date('2026-02-01'),
      },
      {
        id: 'p3',
        name: 'Moletom Navy',
        isFeatured: false,
        createdAt: new Date('2026-03-01'),
      },
    ];
    const variants = [
      { productId: 'p1', colorName: 'Preto' },
      { productId: 'p2', colorName: 'Branco' },
      { productId: 'p3', colorName: 'Marinho' },
    ];
    const products = {
      find: vi.fn(async () => rows),
      listPublicByIds: vi.fn(async (ids: string[]) =>
        ids.map((id) => ({ id, slug: id, name: id }) as never),
      ),
    };
    const variantsRepo = { find: vi.fn(async () => variants) };
    const catalog = {
      listPublicByIds: products.listPublicByIds,
    };

    return {
      service: new SearchService(
        products as never,
        variantsRepo as never,
        catalog as never,
      ),
    };
  }

  it('sugere camisetas para "camis"', async () => {
    const { service } = makeService();
    const result = await service.search({ q: 'camis', page: 1, limit: 6 });

    expect(result.items.map((item) => item.id).sort()).toEqual(['p1', 'p2']);
    expect(result.color).toBeNull();
  });

  it('filtra apenas produtos com a cor pedida', async () => {
    const { service } = makeService();
    const result = await service.search({
      q: 'camiseta preta',
      page: 1,
      limit: 6,
    });

    expect(result.color).toBe('Preto');
    expect(result.items.map((item) => item.id)).toEqual(['p1']);
  });

  it('devolve resultado vazio quando apenas um termo não casa', async () => {
    const { service } = makeService();
    const result = await service.search({
      q: 'moletom preto',
      page: 1,
      limit: 6,
    });

    expect(result.color).toBe('Preto');
    expect(result.total).toBe(0);
    expect(result.items).toEqual([]);
  });
});
