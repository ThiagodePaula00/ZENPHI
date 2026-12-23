import { describe, expect, it } from 'vitest';

import { parseBodyLimit } from './body-limit.js';

describe('parseBodyLimit', () => {
  it('interpreta bytes, kb e mb', () => {
    expect(parseBodyLimit(undefined)).toEqual({
      label: '100kb',
      bytes: 102_400,
    });
    expect(parseBodyLimit('256kb').bytes).toBe(262_144);
    expect(parseBodyLimit('1mb').bytes).toBe(1_048_576);
    expect(parseBodyLimit('500b').bytes).toBe(500);
  });

  it('falha fechado com valor inválido', () => {
    for (const raw of ['0', '-1', 'abc', '10gb', '1.5mb']) {
      expect(() => parseBodyLimit(raw)).toThrow(/REQUEST_BODY_LIMIT/);
    }
  });
});
