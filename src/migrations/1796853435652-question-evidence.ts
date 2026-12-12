import { MigrationInterface, QueryRunner } from 'typeorm';

export class QuestionEvidence1796853435652 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "questions" ADD "expected_answer" text',
    );
    await queryRunner.query(
      'ALTER TABLE "questions" ADD "source_excerpt" text',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "questions" DROP COLUMN "source_excerpt"',
    );
    await queryRunner.query(
      'ALTER TABLE "questions" DROP COLUMN "expected_answer"',
    );
  }
}
