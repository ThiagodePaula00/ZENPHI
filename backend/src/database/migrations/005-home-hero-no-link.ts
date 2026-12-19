import type { MigrationInterface, QueryRunner } from 'typeorm';

export class HomeHeroNoLink1767000001000 implements MigrationInterface {
  name = 'HomeHeroNoLink1767000001000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "home_hero_slides" DROP COLUMN "link_url"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "home_hero_slides" ADD "link_url" varchar(500) NULL`,
    );
  }
}
