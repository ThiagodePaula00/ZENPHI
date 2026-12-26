import { describe, expect, it } from 'vitest';

import {
  ADMIN_REJECTION_CODES,
  TEST_RETURN_ADDRESS,
  buildRejectionMessage,
  canTransitionReturn,
  expireDelayMs,
  expireJobId,
  isActiveReturnStatus,
  isOrderFullyRefunded,
  isValidAdminRejectionCode,
  isValidReturnReason,
  parseReturnItems,
  parseWhatsappPhone,
  postageDeadline,
  refundIdempotencyKey,
  refundJobId,
  refundLineCents,
  returnEligibility,
  shouldProcessRefund,
  whatsappLink,
} from './return-rules.js';

const ORDER_ITEM_ID = '8cb5572c-deb9-4e66-b596-ff705f5acc0b';

describe('RMA return rules', () => {
  it('aceita devolução só para pedido entregue dentro de 30 dias', () => {
    const deliveredAt = new Date('2026-12-01T12:00:00.000Z');

    expect(
      returnEligibility({
        status: 'delivered',
        deliveredAt,
        now: new Date('2026-12-31T12:00:00.000Z'),
      }).eligible,
    ).toBe(true);

    const expired = returnEligibility({
      status: 'delivered',
      deliveredAt,
      now: new Date('2026-12-31T12:00:00.001Z'),
    });

    expect(expired).toMatchObject({
      eligible: false,
      reason: 'window_expired',
      deadlineAt: '2026-12-31T12:00:00.000Z',
    });

    expect(
      returnEligibility({
        status: 'shipped',
        deliveredAt,
        now: deliveredAt,
      }).eligible,
    ).toBe(false);

    expect(
      returnEligibility({
        status: 'delivered',
        deliveredAt: null,
        now: deliveredAt,
      }).eligible,
    ).toBe(false);
  });

  it('respeita janela configurável e limite inclusivo', () => {
    const deliveredAt = new Date('2026-01-01T00:00:00.000Z');

    expect(
      returnEligibility({
        status: 'delivered',
        deliveredAt,
        now: new Date('2026-01-11T00:00:00.000Z'),
        windowDays: 10,
      }).eligible,
    ).toBe(true);
    expect(
      returnEligibility({
        status: 'delivered',
        deliveredAt,
        now: new Date('2026-01-11T00:00:01.000Z'),
        windowDays: 10,
      }).eligible,
    ).toBe(false);
  });

  it('bloqueia nova devolução quando o reembolso já foi finalizado', () => {
    const items = [
      { id: 'item-1', quantity: 1 },
      { id: 'item-2', quantity: 1 },
    ];
    const refunded = (orderItemId: string, quantity = 1) => ({
      status: 'refunded' as const,
      refundAmountCents: 1000 * quantity,
      items: [{ orderItemId, quantity }],
    });

    expect(
      isOrderFullyRefunded({
        items: [items[0]!],
        returns: [refunded('item-1')],
        totalCents: 1000,
      }),
    ).toBe(true);

    expect(
      isOrderFullyRefunded({
        items,
        returns: [refunded('item-1')],
        totalCents: 2000,
      }),
    ).toBe(false);

    expect(
      isOrderFullyRefunded({
        items: [items[0]!],
        returns: [
          {
            status: 'pending_receipt',
            refundAmountCents: 1000,
            items: [{ orderItemId: 'item-1', quantity: 1 }],
          },
        ],
        totalCents: 1000,
      }),
    ).toBe(false);
  });

  it('agenda prazo de postagem de 7 dias corridos e expiração', () => {
    const now = new Date('2026-12-26T10:00:00.000Z');
    const deadline = postageDeadline(now);

    expect(deadline.toISOString()).toBe('2027-01-02T10:00:00.000Z');
    expect(expireDelayMs(deadline, now.getTime())).toBe(7 * 24 * 60 * 60 * 1000);
    expect(expireDelayMs(new Date(now.getTime() - 1000), now.getTime())).toBe(0);
  });

  it('valida motivos por trilha', () => {
    expect(isValidReturnReason('WITHDRAWAL', 'CHANGED_MIND')).toBe(true);
    expect(isValidReturnReason('WITHDRAWAL', 'DAMAGED_ITEM')).toBe(false);
    expect(isValidReturnReason('DEFECT', 'DAMAGED_ITEM')).toBe(true);
    expect(isValidReturnReason('DEFECT', 'CHANGED_MIND')).toBe(false);
    expect(isValidReturnReason('DEFECT', 'anything')).toBe(false);
  });

  it('calcula reembolso proporcional respeitando cupom/desconto', () => {
    // Order 20000 subtotal, 2000 discount (10%). Line of 2 x 5000 = 10000.
    // Net line = 9000; one returned unit = 4500.
    expect(
      refundLineCents({
        lineTotalCents: 10000,
        quantity: 2,
        selectedQuantity: 1,
        subtotalCents: 20000,
        discountCents: 2000,
      }),
    ).toBe(4500);

    expect(
      refundLineCents({
        lineTotalCents: 10000,
        quantity: 2,
        selectedQuantity: 2,
        subtotalCents: 20000,
        discountCents: 2000,
      }),
    ).toBe(9000);

    expect(
      refundLineCents({
        lineTotalCents: 5000,
        quantity: 1,
        selectedQuantity: 1,
        subtotalCents: 0,
        discountCents: 0,
      }),
    ).toBe(0);
  });

  it('valida itens do pedido no payload estrito', () => {
    const ok = parseReturnItems(
      JSON.stringify([{ orderItemId: ORDER_ITEM_ID, quantity: 2 }]),
    );

    expect(ok).toEqual({
      ok: true,
      items: [{ orderItemId: ORDER_ITEM_ID, quantity: 2 }],
    });

    expect(parseReturnItems('not-json').ok).toBe(false);
    expect(parseReturnItems('[]').ok).toBe(false);
    expect(
      parseReturnItems(
        JSON.stringify([
          { orderItemId: ORDER_ITEM_ID, quantity: 1 },
          { orderItemId: ORDER_ITEM_ID, quantity: 1 },
        ]),
      ).ok,
    ).toBe(false);
    expect(
      parseReturnItems(
        JSON.stringify([{ orderItemId: ORDER_ITEM_ID, quantity: 11 }]),
      ).ok,
    ).toBe(false);
    expect(
      parseReturnItems(
        JSON.stringify([
          { orderItemId: ORDER_ITEM_ID, quantity: 1, extra: true },
        ]),
      ).ok,
    ).toBe(false);
    expect(
      parseReturnItems(JSON.stringify([{ orderItemId: 'x', quantity: 1 }])).ok,
    ).toBe(false);
  });

  it('valida WhatsApp: vazio/nulo aceito, formato seguro obrigatório', () => {
    expect(parseWhatsappPhone(null)).toEqual({ ok: true, phone: null });
    expect(parseWhatsappPhone('')).toEqual({ ok: true, phone: null });
    expect(parseWhatsappPhone('   ')).toEqual({ ok: true, phone: null });
    expect(parseWhatsappPhone('+55 (11) 91234-5678')).toEqual({
      ok: true,
      phone: '5511912345678',
    });
    expect(parseWhatsappPhone('javascript:alert(1)').ok).toBe(false);
    expect(parseWhatsappPhone('https://wa.me/5511912345678').ok).toBe(false);
    expect(parseWhatsappPhone('123').ok).toBe(false);
    expect(parseWhatsappPhone('0000000000').ok).toBe(false);
    expect(parseWhatsappPhone(123).ok).toBe(false);
    expect(whatsappLink('5511912345678')).toBe(
      'https://api.whatsapp.com/send?phone=5511912345678',
    );
    expect(whatsappLink(null)).toBeNull();
    expect(whatsappLink('bad')).toBeNull();
  });

  it('aplica máquina de estados e idempotência de reembolso', () => {
    expect(canTransitionReturn('pending_receipt', 'refund_processing')).toBe(true);
    expect(canTransitionReturn('pending_receipt', 'rejected')).toBe(true);
    expect(canTransitionReturn('pending_receipt', 'expired')).toBe(true);
    expect(canTransitionReturn('pending_receipt', 'refunded')).toBe(false);
    expect(canTransitionReturn('refund_processing', 'refunded')).toBe(true);
    expect(canTransitionReturn('refund_processing', 'refund_failed')).toBe(true);
    expect(canTransitionReturn('refunded', 'refund_processing')).toBe(false);
    expect(canTransitionReturn('rejected', 'refund_processing')).toBe(false);
    expect(canTransitionReturn('expired', 'refunded')).toBe(false);

    expect(isActiveReturnStatus('pending_receipt')).toBe(true);
    expect(isActiveReturnStatus('refund_failed')).toBe(true);
    expect(isActiveReturnStatus('refunded')).toBe(false);
    expect(shouldProcessRefund('refund_processing')).toBe(true);
    expect(shouldProcessRefund('refund_failed')).toBe(true);
    expect(shouldProcessRefund('pending_receipt')).toBe(false);
    expect(shouldProcessRefund('refunded')).toBe(false);

    expect(refundIdempotencyKey('abc')).toBe('rma-refund-abc');
    expect(refundJobId('abc')).toBe('return-refund-abc');
    expect(expireJobId('abc')).toBe('return-expire-abc');
  });

  it('monta mensagem de recusa com aviso de defeito não comprovado e WhatsApp opcional', () => {
    const withoutWhats = buildRejectionMessage({
      orderCode: 'ZEN-ABC',
      track: 'DEFECT',
      code: 'DEFECT_NOT_PROVEN',
      reason: 'As fotos não mostram o defeito.',
      hasWhatsapp: false,
    });

    expect(withoutWhats).toContain('não foi aceito porque o defeito não ficou comprovado');
    expect(withoutWhats).toContain('As fotos não mostram o defeito.');
    expect(withoutWhats).not.toContain('WhatsApp');

    const withWhats = buildRejectionMessage({
      orderCode: 'ZEN-ABC',
      track: 'DEFECT',
      code: 'DEFECT_NOT_PROVEN',
      reason: 'As fotos não mostram o defeito.',
      hasWhatsapp: true,
    });

    expect(withWhats).toContain('fale com a loja pelo WhatsApp');
    expect(TEST_RETURN_ADDRESS).toContain('endereço de teste');
    expect(ADMIN_REJECTION_CODES).toEqual([
      'DEFECT_NOT_PROVEN',
      'INSPECTION_FAILED',
      'OTHER',
    ]);
    expect(isValidAdminRejectionCode('DEFECT_NOT_PROVEN')).toBe(true);
    expect(isValidAdminRejectionCode('DEADLINE_EXPIRED')).toBe(false);
  });
});
