import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AdminNotifications1768000000001 implements MigrationInterface {
  name = 'AdminNotifications1768000000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "admin_notifications" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "type" varchar(16) NOT NULL CHECK ("type" IN ('order', 'message')),
        "order_id" uuid NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
        "order_code" varchar(20) NOT NULL,
        "customer_name" varchar(120) NULL,
        "preview" varchar(2000) NULL,
        "count" integer NOT NULL DEFAULT 1 CHECK ("count" > 0),
        "total_cents" integer NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "admin_notifications_created_idx" ON "admin_notifications" ("created_at" DESC)`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "admin_notifications_message_order_key" ON "admin_notifications" ("order_id") WHERE "type" = 'message'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "admin_notifications"`);
  }
}
