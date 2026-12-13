import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMaterialIndex1797200000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "document_contents" ADD "material_index" jsonb',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "document_contents" DROP COLUMN "material_index"',
    );
  }
}
