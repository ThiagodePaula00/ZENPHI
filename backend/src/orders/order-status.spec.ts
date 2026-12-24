import { describe, expect, it } from 'vitest';

import {
  canRetryPayment,
  canUserCancel,
  isOpenStatus,
  isPaidStatus,
  nextFulfillmentStatus,
} from './order-status.js';

describe('order status rules', () => {
  it('advances the fulfillment flow in order and stops at delivered', () => {
    expect(nextFulfillmentStatus('paid')).toBe('processing');
    expect(nextFulfillmentStatus('processing')).toBe('shipped');
    expect(nextFulfillmentStatus('shipped')).toBe('delivered');
    expect(nextFulfillmentStatus('delivered')).toBeNull();
    expect(nextFulfillmentStatus('pending_payment')).toBeNull();
    expect(nextFulfillmentStatus('canceled')).toBeNull();
  });

  it('allows canceling until the order is shipped', () => {
    expect(canUserCancel('pending_payment')).toBe(true);
    expect(canUserCancel('payment_failed')).toBe(true);
    expect(canUserCancel('paid')).toBe(true);
    expect(canUserCancel('processing')).toBe(true);
    expect(canUserCancel('shipped')).toBe(false);
    expect(canUserCancel('delivered')).toBe(false);
    expect(canUserCancel('canceled')).toBe(false);
    expect(canUserCancel('expired')).toBe(false);
  });

  it('only retries payment after a failed attempt', () => {
    expect(canRetryPayment('payment_failed')).toBe(true);
    expect(canRetryPayment('pending_payment')).toBe(false);
    expect(canRetryPayment('paid')).toBe(false);
    expect(canRetryPayment('canceled')).toBe(false);
  });

  it('treats paid stages as paid and pending/paid/processing/shipped as open', () => {
    expect(isPaidStatus('paid')).toBe(true);
    expect(isPaidStatus('delivered')).toBe(true);
    expect(isPaidStatus('payment_failed')).toBe(false);
    expect(isOpenStatus('pending_payment')).toBe(true);
    expect(isOpenStatus('shipped')).toBe(true);
    expect(isOpenStatus('delivered')).toBe(false);
    expect(isOpenStatus('payment_failed')).toBe(false);
  });
});
