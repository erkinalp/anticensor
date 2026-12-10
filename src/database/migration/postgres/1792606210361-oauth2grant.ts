import { MigrationInterface, QueryRunner } from "typeorm";

export class Oauth2grant1792606210361 implements MigrationInterface {
    name = "Oauth2grant1792606210361";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "applications" ADD COLUMN IF NOT EXISTS "secret" character varying`);
        await queryRunner.query(
            `CREATE TABLE IF NOT EXISTS "oauthgrant" ("id" bigint NOT NULL, "app_id" bigint NOT NULL, "user_id" bigint NOT NULL, "scopes" text array NOT NULL, "expires" TIMESTAMP NOT NULL, "access_token" character varying NOT NULL, "refresh_token" character varying NOT NULL, CONSTRAINT "PK_9622c859921064e4074f7f475b5" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `ALTER TABLE "oauthgrant" ADD CONSTRAINT "FK_oauthgrant_application_id" FOREIGN KEY ("app_id") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
        );
        await queryRunner.query(
            `ALTER TABLE "oauthgrant" ADD CONSTRAINT "FK_oauthgrant_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
        );
        await queryRunner.query(`ALTER TABLE "backup_codes" ALTER COLUMN "user_id" SET NOT NULL`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "oauthgrant" DROP CONSTRAINT "FK_oauthgrant_user_id"`);
        await queryRunner.query(`ALTER TABLE "oauthgrant" DROP CONSTRAINT "FK_oauthgrant_application_id"`);
        await queryRunner.query(`DROP TABLE "oauthgrant"`);
        await queryRunner.query(`ALTER TABLE "backup_codes" ALTER COLUMN "user_id" DROP NOT NULL`);
        await queryRunner.query(`ALTER TABLE "applications" DROP COLUMN IF EXISTS "secret"`);
    }
}
