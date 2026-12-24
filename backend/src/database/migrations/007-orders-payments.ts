import type { MigrationInterface, QueryRunner } from 'typeorm';

export class OrdersPayments1768000000000 implements MigrationInterface {
  name = 'OrdersPayments1768000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "order_status" AS ENUM ('pending_payment', 'payment_failed', 'paid', 'processing', 'shipped', 'delivered', 'canceled', 'expired')`,
    );
    await queryRunner.query(
      `CREATE TYPE "payment_method" AS ENUM ('card', 'pix', 'boleto')`,
    );
    await queryRunner.query(
      `CREATE TYPE "payment_status" AS ENUM ('pending', 'succeeded', 'failed', 'canceled', 'refunded')`,
    );
    await queryRunner.query(
      `CREATE TYPE "order_message_sender" AS ENUM ('user', 'admin')`,
    );

    await queryRunner.query(`
      CREATE TABLE "orders" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "code" varchar(20) NOT NULL UNIQUE,
        "user_id" uuid NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "status" "order_status" NOT NULL DEFAULT 'pending_payment',
        "payment_method" "payment_method" NOT NULL,
        "payment_provider" varchar(20) NOT NULL,
        "subtotal_cents" integer NOT NULL,
        "total_cents" integer NOT NULL,
        "currency" char(3) NOT NULL DEFAULT 'BRL',
        "idempotency_key" varchar(80) NOT NULL,
        "paid_at" timestamptz NULL,
        "canceled_at" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "orders_amounts_check" CHECK ("subtotal_cents" >= 0 AND "total_cents" >= 0),
        CONSTRAINT "orders_currency_check" CHECK ("currency" = 'BRL')
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "orders_user_idempotency_key" ON "orders" ("user_id", "idempotency_key") WHERE "user_id" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "orders_user_created_idx" ON "orders" ("user_id", "created_at" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "orders_status_created_idx" ON "orders" ("status", "created_at")`,
    );

    await queryRunner.query(`
      CREATE TABLE "order_items" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "order_id" uuid NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
        "product_id" uuid NULL REFERENCES "products"("id") ON DELETE SET NULL,
        "variant_id" uuid NULL REFERENCES "product_variants"("id") ON DELETE SET NULL,
        "product_name" varchar(140) NOT NULL,
        "product_slug" varchar(140) NOT NULL,
        "size" varchar(4) NOT NULL,
        "color_name" varchar(40) NOT NULL,
        "image_url" varchar(255) NULL,
        "unit_price_cents" integer NOT NULL CHECK ("unit_price_cents" >= 0),
        "quantity" integer NOT NULL CHECK ("quantity" BETWEEN 1 AND 10),
        "line_total_cents" integer NOT NULL CHECK ("line_total_cents" >= 0),
        "created_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "order_items_order_id_idx" ON "order_items" ("order_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "order_status_events" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "order_id" uuid NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
        "status" "order_status" NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "order_status_events_order_id_idx" ON "order_status_events" ("order_id", "created_at")`,
    );

    await queryRunner.query(`
      CREATE TABLE "stock_reservations" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "order_id" uuid NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
        "variant_id" uuid NOT NULL REFERENCES "product_variants"("id") ON DELETE CASCADE,
        "quantity" integer NOT NULL CHECK ("quantity" > 0),
        "expires_at" timestamptz NOT NULL,
        "consumed_at" timestamptz NULL,
        "released_at" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "stock_reservations_order_variant_key" UNIQUE ("order_id", "variant_id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "stock_reservations_active_idx" ON "stock_reservations" ("expires_at") WHERE "released_at" IS NULL AND "consumed_at" IS NULL`,
    );

    await queryRunner.query(`
      CREATE TABLE "payments" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "order_id" uuid NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
        "provider" varchar(20) NOT NULL,
        "method" "payment_method" NOT NULL,
        "status" "payment_status" NOT NULL DEFAULT 'pending',
        "amount_cents" integer NOT NULL CHECK ("amount_cents" >= 0),
        "provider_payment_id" varchar(120) NULL,
        "action_type" varchar(20) NULL,
        "action_code" varchar(1000) NULL,
        "card_last4" char(4) NULL,
        "failure_code" varchar(64) NULL,
        "failure_message" varchar(200) NULL,
        "idempotency_key" varchar(80) NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "payments_order_idempotency_key" UNIQUE ("order_id", "idempotency_key")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "payments_provider_payment_id_key" ON "payments" ("provider", "provider_payment_id") WHERE "provider_payment_id" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "payments_order_id_idx" ON "payments" ("order_id", "created_at" DESC)`,
    );

    await queryRunner.query(`
      CREATE TABLE "payment_events" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "provider" varchar(20) NOT NULL,
        "event_id" varchar(160) NOT NULL,
        "type" varchar(64) NOT NULL,
        "payload" jsonb NOT NULL DEFAULT '{}',
        "processed_at" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "payment_events_provider_event_key" UNIQUE ("provider", "event_id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "order_messages" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "order_id" uuid NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
        "sender" "order_message_sender" NOT NULL,
        "author_user_id" uuid NULL REFERENCES "users"("id") ON DELETE SET NULL,
        "body" varchar(2000) NOT NULL,
        "read_at" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "order_messages_body_check" CHECK (length(btrim("body")) > 0)
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "order_messages_order_id_idx" ON "order_messages" ("order_id", "created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "order_messages"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "payment_events"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "payments"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "stock_reservations"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "order_status_events"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "order_items"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "orders"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "order_message_sender"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "payment_status"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "payment_method"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "order_status"`);
  }
}
