import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ProductReviews1768000000002 implements MigrationInterface {
  name = 'ProductReviews1768000000002';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE users ADD COLUMN avatar_url varchar(512) NULL`);
    await runner.query(`
      CREATE TABLE product_reviews (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        order_item_id uuid NOT NULL UNIQUE REFERENCES order_items(id) ON DELETE CASCADE,
        rating numeric(2,1) NOT NULL CHECK (rating BETWEEN 1 AND 5 AND mod(rating * 2, 1) = 0),
        comment varchar(2000) NOT NULL,
        images jsonb NOT NULL DEFAULT '[]'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await runner.query(`CREATE INDEX product_reviews_product_created_idx ON product_reviews (product_id, created_at DESC, id DESC)`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP TABLE product_reviews`);
    await runner.query(`ALTER TABLE users DROP COLUMN avatar_url`);
  }
}
