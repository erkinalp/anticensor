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

import { randomString } from "#harmony/api";
import { checkTokenInt, OAuth2Grant, Rights, Session, tokenIntents, User, UserTokenData } from "#harmony/util";
import { NextFunction, Request, Response } from "express";
import { HTTPError } from "#lambert-server";

export const API_PREFIX = /^\/api(\/v\d+)?/;
export const API_PREFIX_TRAILING_SLASH = /^\/api(\/v\d+)?\//;

declare global {
    // eslint-disable-next-line @typescript-eslint/no-namespace
    namespace Express {
        interface Request {
            user_id: string;
            user_bot: boolean;
            tokenData: UserTokenData;
            token: { id: string; iat: number; ver?: number; did?: string };
            authorized: boolean;
            user: User;
            session?: Session;
            rights: Rights;
            fingerprint?: string;
            internal?: boolean;
            oauth?: OAuth2Grant;
        }
    }
}

export async function Authentication(req: Request, res: Response, next: NextFunction) {
    if (req.method === "OPTIONS") return res.sendStatus(204);
    const url = req.url.replace(API_PREFIX, "");

    if (req.headers.cookie?.split("; ").find((x) => x.startsWith("__sb_sessid=")))
        req.fingerprint = req.headers.cookie
            .split("; ")
            .find((x) => x.startsWith("__sb_sessid="))!
            .split("=")[1];
    // for some reason we need to require here, else the openapi generator fails with "route is not a function"
    else res.setHeader("Set-Cookie", `__sb_sessid=${(req.fingerprint = randomString(32))}; Secure; HttpOnly; SameSite=None; Path=/`);

    if (!req.headers.authorization) {
        req.authorized = false;
        return next();
    }

    try {
        if (req.headers.authorization.startsWith("Bearer ")) {
            const access_token = req.headers.authorization.replace("Bearer ", "");
            const o = await OAuth2Grant.findOneOrFail({
                where: { access_token },
                relations: {
                    application: true,
                    user: true,
                },
            });
            if (!o.isValid()) throw new HTTPError("Expired token", 401);
            const user = o.user!;
            req.user_bot = user.bot;
            req.user = user;
            req.rights = new Rights(Number(user.rights));
            req.oauth = o;
            return next();
        }
        const { decoded, user, session, internal } = (req.tokenData = await checkTokenInt(req.headers.authorization, {
            ipAddress: req.ip,
            fingerprint: req.fingerprint,
        }));
        if (decoded.intents && decoded.intents & tokenIntents.forgot) {
            throw new HTTPError("Can't use forgot token for regular API");
        }
        req.token = decoded;
        req.user_id = decoded.id;
        req.internal = internal;
        req.authorized = true;
        if (url.startsWith("/internal")) {
            if (!user && internal) {
                return next();
            } else {
                throw new Error("Internal API only");
            }
        } else if (!user) {
            throw new Error("Internal token only");
        }
        req.user_bot = user.bot;
        req.user = user;
        req.session = session;
        req.rights = new Rights(Number(user.rights));
        return next();
    } catch (error) {
        if (error instanceof HTTPError) {
            return next(error);
        }
        return next(new HTTPError(error!.toString(), 400));
    }
}
