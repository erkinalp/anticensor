/*
	Harmony: A FOSS re-implementation and extension of the Discord.com backend.
	Copyright (C) 2023 Harmony and Harmony Contributors

	This program is free software: you can redistribute it and/or modify
	it under the terms of the GNU Affero General Public License as published
	by the Free Software Foundation, either version 3 of the License, or
	(at your option) any later version.

	This program is distributed in the hope that it will be useful,
	but WITHOUT ANY WARRANTY; without even the implied warranty of
	MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
	GNU Affero General Public License for more details.

	You should have received a copy of the GNU Affero General Public License
	along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import { Column, Entity, JoinColumn, ManyToOne, Relation, RelationId } from "typeorm";
import { BaseClass } from "./BaseClass.js";
import { Application } from "./Application.js";
import { User } from "./User.js";
import { oauthScopes } from "#schemas/uncategorised";

@Entity({
    name: "oauthgrant",
})
export class OAuth2Grant extends BaseClass {
    @Column({ type: String, nullable: false })
    @RelationId((app: OAuth2Grant) => app.application)
    app_id: string;

    @JoinColumn({ name: "app_id" })
    @ManyToOne(() => Application, {
        onDelete: "CASCADE",
    })
    application?: Relation<Application>;

    @Column({ type: String, nullable: false })
    @RelationId((app: OAuth2Grant) => app.user)
    user_id: string;

    @JoinColumn({ name: "user_id" })
    @ManyToOne(() => User, {
        onDelete: "CASCADE",
    })
    user?: Relation<User>;

    @Column("text", { array: true, nullable: false })
    scopes: oauthScopes[] = [];

    @Column({ nullable: false })
    expires: Date;

    @Column({ nullable: false })
    access_token: string;

    @Column({ nullable: false })
    refresh_token: string;

    toPublic() {
        return {
            id: this.id,
            scopes: this.scopes,
            application: this.application!.toJSON(),
        };
    }
    get expireTime() {
        //TODO would making this dynamic based on the permissions be ideal? We could make it so that certain perms have long lived tokens and some have short lived tokens depending on the use cases and danger levels
        return 60 * 60 * 12; // 12 hours
    }
    toGrant() {
        return {
            access_token: this.access_token,
            token_type: "Bearer",
            expires_in: this.expireTime,
            refresh_token: this.refresh_token,
            scope: this.scopes.join(","),
        };
    }
    refreshTokens() {
        const buf = Buffer.alloc(64);
        crypto.getRandomValues(buf);
        this.access_token = buf.toString("base64");
        crypto.getRandomValues(buf);
        this.refresh_token = buf.toString("base64");
        this.expires = new Date(Date.now() + this.expireTime * 1000);
    }
    isValid() {
        return +this.expires > Date.now();
    }
    hasGrants(scopes: oauthScopes[]) {
        return !scopes.some((_) => !this.scopes.includes(_));
    }
}
