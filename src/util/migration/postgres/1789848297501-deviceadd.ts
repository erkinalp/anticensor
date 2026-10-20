import { MigrationInterface, QueryRunner } from "typeorm";

export class Deviceadd1789848297501 implements MigrationInterface {
    name = "Deviceadd1789848297501";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "device" ("id" character varying NOT NULL, "user_id" character varying NOT NULL, "providor" character varying, "voip_provider" character varying, "voip_token" character varying, "bypass_server_throttling_supported" boolean, "bundle_id" character varying, "extra" jsonb NOT NULL, CONSTRAINT "PK_2dc10972aa4e27c01378dad2c72" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `ALTER TABLE "device" ADD CONSTRAINT "FK_ae7154510495c7ddda951b07a07" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "device" DROP CONSTRAINT "FK_ae7154510495c7ddda951b07a07"`);
        await queryRunner.query(`DROP TABLE "device"`);
    }
}
