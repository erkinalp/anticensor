import { MigrationInterface, QueryRunner } from "typeorm";

export class Oauth2grant1792606210361 implements MigrationInterface {
    name = "Oauth2grant1792606210361";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "oauthgrant" ("id" character varying NOT NULL, "app_id" character varying NOT NULL, "user_id" character varying NOT NULL, "scopes" text array NOT NULL, "expires" TIMESTAMP NOT NULL, "access_token" character varying NOT NULL, "refresh_token" character varying NOT NULL, CONSTRAINT "PK_9622c859921064e4074f7f475b5" PRIMARY KEY ("id"))`,
        );

        await queryRunner.query(
            `ALTER TABLE "oauthgrant" ADD CONSTRAINT "FK_1a7745d7f9998113360a796e912" FOREIGN KEY ("app_id") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
        );
        await queryRunner.query(
            `ALTER TABLE "oauthgrant" ADD CONSTRAINT "FK_a12141e0f573d84760a11eecbce" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "oauthgrant" DROP CONSTRAINT "FK_a12141e0f573d84760a11eecbce"`);
        await queryRunner.query(`ALTER TABLE "oauthgrant" DROP CONSTRAINT "FK_1a7745d7f9998113360a796e912"`);

        await queryRunner.query(`DROP TABLE "oauthgrant"`);
    }
}
