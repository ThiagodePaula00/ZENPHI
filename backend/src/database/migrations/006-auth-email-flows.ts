import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AuthEmailFlows1767000002000 implements MigrationInterface {
  name = 'AuthEmailFlows1767000002000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD "email_verified_at" timestamptz NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "pending_email" varchar(254) NULL`,
    );

    await queryRunner.query(
      `CREATE TYPE "auth_token_type" AS ENUM ('verify_email', 'email_change', 'password_reset', 'account_delete_confirm', 'account_delete_cancel')`,
    );
    await queryRunner.query(`
      CREATE TABLE "auth_tokens" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "type" "auth_token_type" NOT NULL,
        "token_hash" char(64) NOT NULL UNIQUE,
        "target_email" varchar(254) NULL,
        "expires_at" timestamptz NOT NULL,
        "used_at" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "auth_tokens_user_type_idx" ON "auth_tokens" ("user_id", "type")`,
    );

    await queryRunner.query(
      `CREATE TYPE "account_deletion_status" AS ENUM ('pending', 'scheduled', 'canceled', 'executed', 'blocked')`,
    );
    await queryRunner.query(`
      CREATE TABLE "account_deletions" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "status" "account_deletion_status" NOT NULL DEFAULT 'pending',
        "requested_at" timestamptz NOT NULL DEFAULT now(),
        "confirmed_at" timestamptz NULL,
        "scheduled_for" timestamptz NULL,
        "canceled_at" timestamptz NULL,
        "executed_at" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "account_deletions_active_user_idx" ON "account_deletions" ("user_id") WHERE "status" IN ('pending', 'scheduled')`,
    );
    await queryRunner.query(
      `CREATE INDEX "account_deletions_user_id_idx" ON "account_deletions" ("user_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "auth_events" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "user_id" uuid NULL,
        "type" varchar(64) NOT NULL,
        "ip_hash" char(64) NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "auth_events_user_created_idx" ON "auth_events" ("user_id", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "auth_events_type_created_idx" ON "auth_events" ("type", "created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "auth_events_type_created_idx"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "auth_events_user_created_idx"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "auth_events"`);

    await queryRunner.query(
      `DROP INDEX IF EXISTS "account_deletions_user_id_idx"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "account_deletions_active_user_idx"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "account_deletions"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "account_deletion_status"`);

    await queryRunner.query(`DROP INDEX IF EXISTS "auth_tokens_user_type_idx"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "auth_tokens"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "auth_token_type"`);

    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "pending_email"`);
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN "email_verified_at"`,
    );
  }
}
