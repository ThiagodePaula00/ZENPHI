import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CouponsNewsletter1768000000004 implements MigrationInterface {
  name = 'CouponsNewsletter1768000000004';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "coupons" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "code" varchar(40) NOT NULL UNIQUE,
        "discount_type" varchar(10) NOT NULL CHECK ("discount_type" IN ('percent', 'fixed')),
        "discount_value" integer NOT NULL CHECK ("discount_value" > 0),
        "min_order_cents" integer NOT NULL DEFAULT 0 CHECK ("min_order_cents" >= 0),
        "max_uses" integer NULL CHECK ("max_uses" IS NULL OR "max_uses" > 0),
        "used_count" integer NOT NULL DEFAULT 0 CHECK ("used_count" >= 0),
        "expires_at" timestamptz NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "coupons_code_format_check" CHECK ("code" ~ '^[A-Z0-9_-]{3,40}$'),
        CONSTRAINT "coupons_percent_check" CHECK (
          "discount_type" <> 'percent' OR ("discount_value" BETWEEN 1 AND 100)
        )
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "coupons_is_active_idx" ON "coupons" ("is_active")`,
    );

    await queryRunner.query(`
      CREATE TABLE "newsletter_subscribers" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "email" varchar(254) NOT NULL UNIQUE,
        "user_id" uuid NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        "unsubscribe_token" uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "newsletter_subscribers_active_idx" ON "newsletter_subscribers" ("is_active")`,
    );

    await queryRunner.query(`
      CREATE TABLE "stock_alerts" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "product_id" uuid NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
        "email" varchar(254) NOT NULL,
        "notified_at" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "stock_alerts_product_email_key" UNIQUE ("product_id", "email")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "stock_alerts_product_pending_idx" ON "stock_alerts" ("product_id") WHERE "notified_at" IS NULL`,
    );

    await queryRunner.query(`
      ALTER TABLE "orders"
        ADD COLUMN "coupon_code" varchar(40) NULL,
        ADD COLUMN "discount_cents" integer NOT NULL DEFAULT 0,
        ADD CONSTRAINT "orders_discount_check" CHECK (
          "discount_cents" >= 0 AND "discount_cents" <= "subtotal_cents"
        )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "orders"
        DROP CONSTRAINT IF EXISTS "orders_discount_check",
        DROP COLUMN IF EXISTS "discount_cents",
        DROP COLUMN IF EXISTS "coupon_code"
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "stock_alerts"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "newsletter_subscribers"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "coupons"`);
  }
}
