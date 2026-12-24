import type { MigrationInterface, QueryRunner } from 'typeorm';

export class OneReviewPerProduct1768000000003 implements MigrationInterface {
  name = 'OneReviewPerProduct1768000000003';

  async up(runner: QueryRunner): Promise<void> {
    const duplicates = await runner.query(`
      SELECT user_id, product_id
      FROM product_reviews
      GROUP BY user_id, product_id
      HAVING count(*) > 1
      LIMIT 1
    `) as { user_id: string; product_id: string }[];

    if (duplicates.length > 0) {
      throw new Error(
        'Não é possível limitar avaliações por produto: existem usuários com avaliações duplicadas. Resolva os registros antes de executar esta migração.',
      );
    }

    await runner.query(`
      ALTER TABLE product_reviews
      ADD CONSTRAINT product_reviews_user_product_unique UNIQUE (user_id, product_id)
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE product_reviews
      DROP CONSTRAINT product_reviews_user_product_unique
    `);
  }
}
