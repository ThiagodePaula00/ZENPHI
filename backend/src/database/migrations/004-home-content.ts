import type { MigrationInterface, QueryRunner } from 'typeorm';

export class HomeContent1767000000000 implements MigrationInterface {
  name = 'HomeContent1767000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "home_hero_slides" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "image_url" varchar(255) NOT NULL,
        "title" varchar(160) NOT NULL DEFAULT '',
        "alt" varchar(160) NOT NULL DEFAULT '',
        "link_url" varchar(500) NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        "position" integer NOT NULL DEFAULT 0,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "home_hero_slides_position_idx" ON "home_hero_slides" ("position")`,
    );

    await queryRunner.query(`
      CREATE TABLE "home_banners" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "desktop_url" varchar(255) NOT NULL,
        "mobile_url" varchar(255) NULL,
        "alt" varchar(160) NOT NULL DEFAULT '',
        "is_active" boolean NOT NULL DEFAULT true,
        "position" integer NOT NULL DEFAULT 0,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "home_banners_position_idx" ON "home_banners" ("position")`,
    );

    await queryRunner.query(`
      CREATE TABLE "home_showcase_items" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "product_id" uuid NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
        "image_url" varchar(255) NOT NULL,
        "link_url" varchar(500) NOT NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        "position" integer NOT NULL DEFAULT 0,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "home_showcase_items_position_idx" ON "home_showcase_items" ("position")`,
    );
    await queryRunner.query(
      `CREATE INDEX "home_showcase_items_product_id_idx" ON "home_showcase_items" ("product_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "home_favorite_products" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "product_id" uuid NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
        "is_active" boolean NOT NULL DEFAULT true,
        "position" integer NOT NULL DEFAULT 0,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "home_favorite_products_position_idx" ON "home_favorite_products" ("position")`,
    );
    await queryRunner.query(
      `CREATE INDEX "home_favorite_products_product_id_idx" ON "home_favorite_products" ("product_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "home_favorite_products"`);
    await queryRunner.query(`DROP TABLE "home_showcase_items"`);
    await queryRunner.query(`DROP TABLE "home_banners"`);
    await queryRunner.query(`DROP TABLE "home_hero_slides"`);
  }
}
