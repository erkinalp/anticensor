/*
	Spacebar: A FOSS re-implementation and extension of the Discord.com backend.
	Copyright (C) 2023 Spacebar and Spacebar Contributors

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

import { Application, makeOAuthTokens, refreshTokens } from "#harmony/util";
import { route } from "#harmony/api";
import { HTTPError } from "#lambert-server";
import { Request, Response, Router } from "express";
import { codes } from "./authorize.js";

const router = Router({ mergeParams: true });

router.post(
    "/",
    route({
        permission: null,
        noAuth: true,
    }),
    async (req: Request, res: Response) => {
        const { client_id, client_secret, grant_type, code, redirect_uri, refresh_token } = req.query as Record<string, string>;
        if (!grant_type) throw new HTTPError("missing required params");

        if (grant_type === "authorization_code") {
            if (!code || !redirect_uri || !client_id || !client_secret) throw new HTTPError("missing required params");
            const grant = codes[code];
            const app = await Application.findOneOrFail({
                where: {
                    id: client_id,
                    secret: client_secret,
                },
                relations: { bot: true },
            });
            if (grant.app_id !== client_id || grant.redir_uri !== redirect_uri) throw new HTTPError("params are invalid");
            delete codes[code];
            res.json(await makeOAuthTokens(grant.user_id, app, grant.scopes));
        } else if (grant_type === "refresh_token") {
            if (!refresh_token) throw new HTTPError("missing required params");
            res.json(await refreshTokens(refresh_token));
        }
    },
);

export default router;
