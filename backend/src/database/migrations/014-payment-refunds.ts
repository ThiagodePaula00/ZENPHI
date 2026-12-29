import type { MigrationInterface, QueryRunner } from 'typeorm';

export class PaymentRefunds1774000000000 implements MigrationInterface {
  name = 'PaymentRefunds1774000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "payment_refund_status" AS ENUM ('pending', 'processing', 'succeeded', 'failed')`,
    );

    await queryRunner.query(`
      CREATE TABLE "payment_refunds" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "order_id" uuid NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
        "payment_id" uuid NOT NULL REFERENCES "payments"("id") ON DELETE CASCADE,
        "provider" varchar(20) NOT NULL,
        "provider_payment_id" varchar(120) NOT NULL,
        "provider_refund_id" varchar(120) NULL,
        "amount_cents" integer NOT NULL CHECK ("amount_cents" > 0),
        "reason" varchar(40) NOT NULL,
        "idempotency_key" varchar(100) NOT NULL,
        "status" "payment_refund_status" NOT NULL DEFAULT 'pending',
        "attempts" integer NOT NULL DEFAULT 0 CHECK ("attempts" >= 0),
        "max_attempts" integer NOT NULL DEFAULT 8 CHECK ("max_attempts" > 0),
        "next_attempt_at" timestamptz NOT NULL DEFAULT now(),
        "locked_at" timestamptz NULL,
        "locked_by" varchar(120) NULL,
        "job_enqueued_at" timestamptz NULL,
        "last_error_code" varchar(64) NULL,
        "last_error_message" varchar(240) NULL,
        "succeeded_at" timestamptz NULL,
        "failed_at" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "payment_refunds_idempotency_key" UNIQUE ("idempotency_key"),
        CONSTRAINT "payment_refunds_payment_reason_key" UNIQUE ("payment_id", "reason")
      )
    `);

    await queryRunner.query(
      `CREATE INDEX "payment_refunds_pending_idx" ON "payment_refunds" ("next_attempt_at") WHERE "status" = 'pending'`,
    );
    await queryRunner.query(
      `CREATE INDEX "payment_refunds_processing_lock_idx" ON "payment_refunds" ("locked_at") WHERE "status" = 'processing'`,
    );
    await queryRunner.query(
      `CREATE INDEX "payment_refunds_order_id_idx" ON "payment_refunds" ("order_id", "created_at" DESC)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "payment_refunds"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "payment_refund_status"`);
  }
}
