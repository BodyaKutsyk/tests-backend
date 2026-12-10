import { MigrationInterface, QueryRunner } from 'typeorm';

export class GenerateDb1796853435651 implements MigrationInterface {
  name = 'GenerateDb1796853435651';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "evaluation_jobs" ADD "retry_count" integer NOT NULL DEFAULT '0'`,
    );
    await queryRunner.query(
      `ALTER TABLE "evaluation_jobs" ADD "lease_token" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "evaluation_jobs" ADD "lease_until" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "evaluations" ADD "score" smallint NOT NULL DEFAULT '0'`,
    );
    await queryRunner.query(
      `ALTER TABLE "evaluations" ADD CONSTRAINT "CHK_evaluations_score" CHECK ("score" BETWEEN 0 AND 100)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "evaluations" DROP CONSTRAINT "CHK_evaluations_score"`,
    );
    await queryRunner.query(`ALTER TABLE "evaluations" DROP COLUMN "score"`);
    await queryRunner.query(
      `ALTER TABLE "evaluation_jobs" DROP COLUMN "lease_until"`,
    );
    await queryRunner.query(
      `ALTER TABLE "evaluation_jobs" DROP COLUMN "lease_token"`,
    );
    await queryRunner.query(
      `ALTER TABLE "evaluation_jobs" DROP COLUMN "retry_count"`,
    );
  }
}
