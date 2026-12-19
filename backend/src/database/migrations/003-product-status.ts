import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ProductStatus1766500000000 implements MigrationInterface {
  name = 'ProductStatus1766500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "product_status" AS ENUM ('draft', 'active', 'archived')`,
    );
    await queryRunner.query(
      `ALTER TABLE "products" ADD COLUMN "status" "product_status" NOT NULL DEFAULT 'active'`,
    );
    // Keep legacy rows consistent with the new status column.
    await queryRunner.query(
      `UPDATE "products" SET "status" = CASE WHEN "is_active" THEN 'active'::"product_status" ELSE 'draft'::"product_status" END`,
    );
    await queryRunner.query(
      `CREATE INDEX "products_status_idx" ON "products" ("status")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "products_status_idx"`);
    await queryRunner.query(`ALTER TABLE "products" DROP COLUMN "status"`);
    await queryRunner.query(`DROP TYPE "product_status"`);
  }
}
