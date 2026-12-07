import { MigrationInterface, QueryRunner } from 'typeorm';

export class GenerateDb1796487210198 implements MigrationInterface {
  name = 'GenerateDb1796487210198';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tests" DROP CONSTRAINT "FK_a6ea3eda960a372cd7b3b18ca71"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tests" ALTER COLUMN "user_id" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "tests" ADD CONSTRAINT "FK_a6ea3eda960a372cd7b3b18ca71" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tests" DROP CONSTRAINT "FK_a6ea3eda960a372cd7b3b18ca71"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tests" ALTER COLUMN "user_id" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "tests" ADD CONSTRAINT "FK_a6ea3eda960a372cd7b3b18ca71" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }
}
