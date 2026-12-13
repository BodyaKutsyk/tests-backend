import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMaterialOptions1797100000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "generation_jobs" ADD "material_options" jsonb',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "generation_jobs" DROP COLUMN "material_options"',
    );
  }
}
