import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ProductCatalog1765500000000 implements MigrationInterface {
  // Keeps the name already stored in "migrations" and used by the seed.
  name = 'Catalogo0011765500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "product_category" AS ENUM ('camisetas', 'calcas', 'casacos', 'shorts', 'acessorios')`,
    );
    await queryRunner.query(
      `CREATE TYPE "product_size" AS ENUM ('pp', 'p', 'm', 'g', 'gg', 'u')`,
    );

    await queryRunner.query(`
      CREATE TABLE "products" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "slug" varchar(140) NOT NULL UNIQUE,
        "name" varchar(140) NOT NULL,
        "description" text NOT NULL DEFAULT '',
        "category" "product_category" NOT NULL,
        "price_cents" integer NOT NULL,
        "compare_at_price_cents" integer NULL,
        "is_featured" boolean NOT NULL DEFAULT false,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "products_slug_format_check" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
        CONSTRAINT "products_price_cents_check" CHECK ("price_cents" > 0),
        CONSTRAINT "products_compare_at_price_cents_check" CHECK ("compare_at_price_cents" > "price_cents")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "products_category_is_active_idx" ON "products" ("category", "is_active")`,
    );
    await queryRunner.query(
      `CREATE INDEX "products_is_featured_idx" ON "products" ("is_featured")`,
    );

    await queryRunner.query(`
      CREATE TABLE "product_variants" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "product_id" uuid NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
        "size" "product_size" NOT NULL,
        "color_name" varchar(40) NOT NULL,
        "color_hex" char(7) NULL,
        "sku" varchar(64) NOT NULL UNIQUE,
        "stock_quantity" integer NOT NULL DEFAULT 0,
        CONSTRAINT "product_variants_stock_quantity_check" CHECK ("stock_quantity" >= 0),
        CONSTRAINT "product_variants_product_id_size_color_name_key" UNIQUE ("product_id", "size", "color_name")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "product_variants_product_id_idx" ON "product_variants" ("product_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "product_images" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "product_id" uuid NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
        "variant_id" uuid NULL REFERENCES "product_variants"("id") ON DELETE CASCADE,
        "url" varchar(255) NOT NULL,
        "alt" varchar(160) NOT NULL DEFAULT '',
        "position" integer NOT NULL DEFAULT 0,
        CONSTRAINT "product_images_url_check" CHECK ("url" LIKE '/%'),
        CONSTRAINT "product_images_product_id_url_key" UNIQUE ("product_id", "url")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "product_images_product_id_position_idx" ON "product_images" ("product_id", "position")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "product_images"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "product_variants"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "products"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "product_size"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "product_category"`);
  }
}
