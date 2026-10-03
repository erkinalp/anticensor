import { MigrationInterface, QueryRunner } from "typeorm";

export class AppSecret1791058392178 implements MigrationInterface {
    name = "AppSecret1791058392178";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "applications" ADD "secret" character varying`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "applications" DROP COLUMN "secret"`);
    }
}
