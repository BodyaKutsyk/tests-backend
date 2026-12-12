import { MigrationInterface, QueryRunner } from 'typeorm';

export class DocumentParsingTask1796853435653 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "documents" ADD "parsing_task_id" text',
    );
    await queryRunner.query(
      'ALTER TABLE "documents" ADD "parsing_ocr" boolean NOT NULL DEFAULT false',
    );
    await queryRunner.query('ALTER TABLE "documents" ADD "parsing_error" text');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "documents" DROP COLUMN "parsing_error"',
    );
    await queryRunner.query(
      'ALTER TABLE "documents" DROP COLUMN "parsing_ocr"',
    );
    await queryRunner.query(
      'ALTER TABLE "documents" DROP COLUMN "parsing_task_id"',
    );
  }
}
