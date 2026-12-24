import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { validMercadoPagoSignature } from './mercadopago.gateway.js';

const secret = 'test-webhook-secret-with-32-bytes-minimum';
const dataId = '123456789';
const requestId = 'req-abc';
const ts = '1704908010';
const nowMs = Number(ts) * 1000;

function sign(manifest: string, key = secret): string {
  return createHmac('sha256', key).update(manifest).digest('hex');
}

describe('validMercadoPagoSignature', () => {
  it('accepts a fresh signature computed from the documented manifest', () => {
    const v1 = sign(`id:${dataId};request-id:${requestId};ts:${ts};`);

    expect(
      validMercadoPagoSignature({
        secret,
        signatureHeader: `ts=${ts},v1=${v1}`,
        requestId,
        dataId,
        nowMs,
      }),
    ).toBe(true);
  });

  it('rejects a wrong signature', () => {
    const v1 = sign('other-manifest');

    expect(
      validMercadoPagoSignature({
        secret,
        signatureHeader: `ts=${ts},v1=${v1}`,
        requestId,
        dataId,
        nowMs,
      }),
    ).toBe(false);
  });

  it('rejects a signature signed with another secret', () => {
    const v1 = sign(
      `id:${dataId};request-id:${requestId};ts:${ts};`,
      'another-secret-with-32-bytes-minimum!!',
    );

    expect(
      validMercadoPagoSignature({
        secret,
        signatureHeader: `ts=${ts},v1=${v1}`,
        requestId,
        dataId,
        nowMs,
      }),
    ).toBe(false);
  });

  it('rejects a stale timestamp', () => {
    const v1 = sign(`id:${dataId};request-id:${requestId};ts:${ts};`);

    expect(
      validMercadoPagoSignature({
        secret,
        signatureHeader: `ts=${ts},v1=${v1}`,
        requestId,
        dataId,
        nowMs: nowMs + 11 * 60 * 1000,
      }),
    ).toBe(false);
  });

  it('rejects missing or malformed headers', () => {
    expect(
      validMercadoPagoSignature({
        secret,
        signatureHeader: null,
        requestId,
        dataId,
        nowMs,
      }),
    ).toBe(false);
    expect(
      validMercadoPagoSignature({
        secret,
        signatureHeader: 'ts=abc,v1=xyz',
        requestId,
        dataId,
        nowMs,
      }),
    ).toBe(false);
  });

  it('lowercases alphanumeric data ids before building the manifest', () => {
    const v1 = sign(`id:abc123;request-id:${requestId};ts:${ts};`);

    expect(
      validMercadoPagoSignature({
        secret,
        signatureHeader: `ts=${ts},v1=${v1}`,
        requestId,
        dataId: 'ABC123',
        nowMs,
      }),
    ).toBe(true);
  });
});
