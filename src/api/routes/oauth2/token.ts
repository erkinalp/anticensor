/*
	Spacebar: A FOSS re-implementation and extension of the Discord.com backend.
	Copyright (C) 2026 Spacebar and Spacebar Contributors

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

import { Application, OAuth2Grant } from "@spacebar/database";
import { emitEvent, makeOAuthTokens, refreshTokens } from "@spacebar/util";
import { route } from "@spacebar/api/middlewares";
import { HTTPError } from "lambert-server/HTTPError";
import { Request, Response, Router } from "express";
import { codes } from "./authorize";
import { OAuthSchema } from "@spacebar/schemas";

const router = Router({ mergeParams: true });

router.post(
    "/",
    route({
        permission: null,
        authentication: "never",
    }),
    async (req: Request, res: Response) => {
        const params = { ...(req.body ?? {}), ...(req.query ?? {}) } as Record<string, string>;
        const { client_id, client_secret, grant_type, code, redirect_uri, refresh_token } = params;
        if (!grant_type) throw new HTTPError("missing required params", 400);

        if (grant_type === "authorization_code") {
            if (!code || !redirect_uri || !client_id || !client_secret) throw new HTTPError("missing required params", 400);
            const grant = codes[code];
            if (!grant || grant.expires_at <= Date.now()) {
                delete codes[code];
                throw new HTTPError("params are invalid", 400);
            }
            const app = await Application.findOneOrFail({
                where: {
                    id: client_id,
                    secret: client_secret,
                },
                relations: { bot: true },
            });
            if (grant.app_id !== client_id || grant.redir_uri !== redirect_uri) throw new HTTPError("params are invalid", 400);
            delete codes[code];
            res.json(await makeOAuthTokens(grant.user_id, app, grant.scopes));
        } else if (grant_type === "refresh_token") {
            if (!refresh_token) throw new HTTPError("missing required params", 400);
            res.json(await refreshTokens(refresh_token));
        } else {
            throw new HTTPError("unsupported grant_type", 400);
        }
    },
);

export async function deleteAllOAuth(user_id: string, app_id: string) {
    const grants = await OAuth2Grant.findBy({ app_id, user_id });
    await Promise.all([
        OAuth2Grant.delete({ app_id, user_id }),
        ...grants
            .map((grant) => [
                emitEvent({
                    event: "OAUTH2_TOKEN_REVOKE",
                    data: {
                        access_token: grant.access_token,
                        application_id: app_id,
                    },
                    user_id,
                }),
                emitEvent({
                    event: "OAUTH2_TOKEN_DELETE",
                    data: {
                        id: grant.id,
                        application_id: app_id,
                    },
                    user_id,
                }),
            ])
            .flat(),
    ]);
}

router.post(
    "/revoke",
    route({
        permission: null,
        authentication: "never",
        requestBody: "OAuthSchema",
    }),
    async (req: Request, res: Response) => {
        const body = req.body as OAuthSchema;
        const grant = await OAuth2Grant.findOneOrFail({ where: [{ access_token: body.token }, { refresh_token: body.token }] });
        await deleteAllOAuth(grant.user_id, grant.app_id);
        res.json({});
    },
);

export default router;
