import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ReturnsRma1768000000005 implements MigrationInterface {
  name = 'ReturnsRma1768000000005';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "orders" ADD COLUMN "delivered_at" timestamptz NULL`,
    );
    await queryRunner.query(`
      UPDATE "orders" o
         SET "delivered_at" = (
           SELECT max(e.created_at)
             FROM "order_status_events" e
            WHERE e.order_id = o.id AND e.status = 'delivered'
         )
       WHERE o.status = 'delivered' AND o.delivered_at IS NULL
    `);

    await queryRunner.query(
      `ALTER TABLE "users" ADD COLUMN "whatsapp_phone" varchar(20) NULL`,
    );
    await queryRunner.query(`
      ALTER TABLE "users"
        ADD CONSTRAINT "users_whatsapp_phone_check" CHECK (
          "whatsapp_phone" IS NULL OR "whatsapp_phone" ~ '^[1-9][0-9]{9,14}$'
        )
    `);

    await queryRunner.query(`
      ALTER TABLE "order_messages"
        ADD COLUMN "attachments" jsonb NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN "whatsapp_url" varchar(300) NULL
    `);

    await queryRunner.query(`
      CREATE TABLE "order_returns" (
        "id" uuid PRIMARY KEY,
        "order_id" uuid NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
        "user_id" uuid NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "track" varchar(16) NOT NULL CHECK ("track" IN ('WITHDRAWAL', 'DEFECT')),
        "reason_code" varchar(40) NOT NULL,
        "description" varchar(2000) NULL,
        "photos" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "status" varchar(24) NOT NULL DEFAULT 'pending_receipt' CHECK (
          "status" IN (
            'pending_receipt', 'refund_processing', 'refunded',
            'refund_failed', 'rejected', 'expired'
          )
        ),
        "refund_amount_cents" integer NOT NULL CHECK ("refund_amount_cents" > 0),
        "postage_deadline_at" timestamptz NULL,
        "approved_at" timestamptz NULL,
        "approved_by" uuid NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "rejected_at" timestamptz NULL,
        "rejected_by" uuid NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "rejection_code" varchar(40) NULL,
        "rejection_reason" varchar(1000) NULL,
        "expired_at" timestamptz NULL,
        "refunded_at" timestamptz NULL,
        "refund_idempotency_key" varchar(80) NOT NULL UNIQUE,
        "refund_error" varchar(200) NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "order_returns_reason_check" CHECK (
          ("track" = 'WITHDRAWAL' AND "reason_code" IN (
            'SIZE_TOO_SMALL_OR_LARGE', 'WRONG_VARIANT_PICKED', 'CHANGED_MIND',
            'NOT_AS_EXPECTED_STYLE', 'OTHER_WITHDRAWAL'
          ))
          OR ("track" = 'DEFECT' AND "reason_code" IN (
            'DAMAGED_ITEM', 'WRONG_ITEM_SENT', 'MISSING_PARTS', 'OTHER_DEFECT'
          ))
        ),
        CONSTRAINT "order_returns_defect_description_check" CHECK (
          "track" <> 'DEFECT' OR (
            "description" IS NOT NULL AND length(btrim("description")) >= 10
          )
        ),
        CONSTRAINT "order_returns_withdrawal_deadline_check" CHECK (
          "track" <> 'WITHDRAWAL' OR "postage_deadline_at" IS NOT NULL
        ),
        CONSTRAINT "order_returns_rejected_check" CHECK (
          "status" <> 'rejected' OR (
            "rejection_code" IS NOT NULL AND "rejection_reason" IS NOT NULL
          )
        )
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "order_returns_order_id_idx" ON "order_returns" ("order_id", "created_at" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "order_returns_status_idx" ON "order_returns" ("status", "created_at" DESC)`,
    );

    await queryRunner.query(`
      CREATE TABLE "order_return_items" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "return_id" uuid NOT NULL REFERENCES "order_returns"("id") ON DELETE CASCADE,
        "order_item_id" uuid NOT NULL REFERENCES "order_items"("id") ON DELETE CASCADE,
        "quantity" integer NOT NULL CHECK ("quantity" BETWEEN 1 AND 10),
        "unit_refund_cents" integer NOT NULL CHECK ("unit_refund_cents" >= 0),
        "line_refund_cents" integer NOT NULL CHECK ("line_refund_cents" >= 0),
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "order_return_items_return_item_key" UNIQUE ("return_id", "order_item_id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "order_return_items_active_item_key" ON "order_return_items" ("order_item_id") WHERE "is_active"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "order_return_items"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "order_returns"`);
    await queryRunner.query(`
      ALTER TABLE "order_messages"
        DROP COLUMN IF EXISTS "whatsapp_url",
        DROP COLUMN IF EXISTS "attachments"
    `);
    await queryRunner.query(`
      ALTER TABLE "users"
        DROP CONSTRAINT IF EXISTS "users_whatsapp_phone_check",
        DROP COLUMN IF EXISTS "whatsapp_phone"
    `);
    await queryRunner.query(
      `ALTER TABLE "orders" DROP COLUMN IF EXISTS "delivered_at"`,
    );
  }
}
