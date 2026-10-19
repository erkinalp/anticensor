import { MigrationInterface, QueryRunner } from "typeorm";

export class NoBoundClient1792386780191 implements MigrationInterface {
    name = "NoBoundClient1792386780191";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE client_release`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        //don't do this
    }
}
