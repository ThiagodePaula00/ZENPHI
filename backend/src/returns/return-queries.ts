import type { ReturnView, ReturnItemView } from './returns.types.js';

type QueryRunner = {
  query: (sql: string, params?: unknown[]) => Promise<unknown>;
};

type ReturnRow = Omit<ReturnView, 'items'>;

/**
 * Loads the returns of an order with their items. Shared by the customer and
 * admin order detail views.
 */
export async function loadOrderReturns(
  runner: QueryRunner,
  orderId: string,
): Promise<ReturnView[]> {
  const returns = (await runner.query(
    `SELECT r.id, r.order_id AS "orderId", r.track,
            r.reason_code AS "reasonCode", r.description, r.photos, r.status,
            r.refund_amount_cents AS "refundAmountCents",
            r.postage_deadline_at AS "postageDeadlineAt",
            r.rejection_code AS "rejectionCode",
            r.rejection_reason AS "rejectionReason",
            r.expired_at AS "expiredAt", r.refunded_at AS "refundedAt",
            r.approved_at AS "approvedAt", r.rejected_at AS "rejectedAt",
            r.refund_error AS "refundError",
            r.created_at AS "createdAt"
       FROM order_returns r
      WHERE r.order_id = $1
      ORDER BY r.created_at DESC, r.id DESC`,
    [orderId],
  )) as ReturnRow[];

  if (returns.length === 0) return [];

  const ids = returns.map((item) => item.id);
  const itemRows = (await runner.query(
    `SELECT ri.return_id AS "returnId", ri.order_item_id AS "orderItemId",
            ri.quantity, ri.unit_refund_cents AS "unitRefundCents",
            ri.line_refund_cents AS "lineRefundCents",
            oi.product_name AS "productName", oi.size,
            oi.color_name AS "colorName"
       FROM order_return_items ri
       JOIN order_items oi ON oi.id = ri.order_item_id
      WHERE ri.return_id = ANY($1::uuid[])
      ORDER BY ri.created_at, ri.id`,
    [ids],
  )) as (ReturnItemView & { returnId: string })[];

  const byReturn = new Map<string, ReturnItemView[]>();

  for (const row of itemRows) {
    const { returnId, ...item } = row;
    const list = byReturn.get(returnId) ?? [];
    list.push(item);
    byReturn.set(returnId, list);
  }

  return returns.map((row) => ({
    ...row,
    photos: Array.isArray(row.photos) ? row.photos : [],
    items: byReturn.get(row.id) ?? [],
  }));
}
