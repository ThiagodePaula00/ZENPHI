import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Reviews belong to a purchased order item, not to the product forever.
 * Buying the same product again in a new order opens a new review slot.
 */
export class ReviewPerOrder1768000000006 implements MigrationInterface {
  name = 'ReviewPerOrder1768000000006';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE product_reviews
      DROP CONSTRAINT IF EXISTS product_reviews_user_product_unique
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE product_reviews
      ADD CONSTRAINT product_reviews_user_product_unique UNIQUE (user_id, product_id)
    `);
  }
}
