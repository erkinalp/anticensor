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

import { route } from "#harmony/api";
import { ApiError, Application, DiscordApiErrors, FieldErrors, Member, Permissions, User, getPermission, Role, makeOAuthTokens, Config } from "#harmony/util";
import { Request, Response, Router } from "express";
import { ApplicationAuthorizeSchema } from "#harmony/schemas";
import crypto from "crypto";
import { HTTPError } from "#lambert-server";

const router = Router({ mergeParams: true });

export const codes = {} as Record<string, { app_id: string; user_id: string; scopes: string[]; redir_uri: string }>;

router.get(
    "/",
    route({
        query: {
            client_id: {
                type: "string",
            },
        },
        responses: {
            // TODO: I really didn't feel like typing all of it out
            200: {},
            400: {
                body: "APIErrorResponse",
            },
            404: {
                body: "APIErrorResponse",
            },
        },
        permission: null,
    }),
    async (req: Request, res: Response) => {
        // const { client_id, scope, response_type, redirect_url } = req.query;
        const { client_id, scope, response_type, redirect_uri, state } = req.query;
        if (!(typeof client_id === "string")) {
            throw FieldErrors({
                client_id: {
                    code: "BASE_TYPE_REQUIRED",
                    message: req.i18n.field.BASE_TYPE_REQUIRED(),
                },
            });
        }

        const app = await Application.findOne({
            where: {
                id: client_id,
            },
            relations: { bot: true },
        });

        if (!app) throw DiscordApiErrors.UNKNOWN_APPLICATION;
        if (!app.bot) throw DiscordApiErrors.OAUTH2_APPLICATION_BOT_ABSENT;

        const bot = app.bot;
        delete app.bot;

        const user = await User.findOneOrFail({
            where: {
                id: req.user_id,
                bot: false,
            },
            select: { id: true, username: true, avatar: true, discriminator: true, public_flags: true },
        });

        const guilds = await Member.find({
            where: {
                id: req.user_id,
            },
            relations: { guild: true, roles: true, user: true },
            select: {
                guild: { id: true, name: true, icon: true, mfa_level: true, owner_id: true },
                roles: { id: true },
                user: { flags: true },
            },
        });

        const guildsWithPermissions = guilds.map((x) => {
            const perms = Permissions.finalPermission({
                user: {
                    id: user.id,
                    roles: x.roles?.map((x) => x.id) || [],
                    communication_disabled_until: x.communication_disabled_until,
                    flags: x.user.flags,
                },
                guild: {
                    roles: x?.roles || [],
                    id: x.guild.id,
                    owner_id: x.guild.owner_id!, // ownerless guilds...?
                },
            });

            return {
                id: x.guild.id,
                name: x.guild.name,
                icon: x.guild.icon,
                mfa_level: x.guild.mfa_level,
                permissions: perms.bitfield.toString(),
            };
        });

        return res.json({
            guilds: guildsWithPermissions,
            user: {
                id: user.id,
                username: user.username,
                avatar: user.avatar,
                avatar_decoration: user.avatar_decoration_data,
                discriminator: user.discriminator,
                public_flags: user.public_flags,
            },
            application: {
                id: app.id,
                name: app.name,
                icon: app.icon,
                description: app.description,
                summary: app.summary,
                type: app.type,
                hook: app.hook,
                guild_id: null, // TODO support guilds
                bot_public: app.bot_public,
                bot_require_code_grant: app.bot_require_code_grant,
                verify_key: app.verify_key,
                flags: app.flags,
            },
            bot: {
                id: bot.id,
                username: bot.username,
                avatar: bot.avatar,
                avatar_decoration: bot.avatar_decoration_data,
                discriminator: bot.discriminator,
                public_flags: bot.public_flags,
                bot: true,
                approximated_guild_count: 0, // TODO
            },
            authorized: false,
        });
    },
);

router.post(
    "/",
    route({
        requestBody: "ApplicationAuthorizeSchema",
        query: {
            client_id: {
                type: "string",
            },
        },
        responses: {
            200: {
                body: "OAuthAuthorizeResponse",
            },
            400: {
                body: "APIErrorResponse",
            },
            403: {
                body: "APIErrorResponse",
            },
            404: {
                body: "APIErrorResponse",
            },
        },
        permission: null,
    }),
    async (req: Request, res: Response) => {
        const body = req.body as ApplicationAuthorizeSchema;
        // const { client_id, scope, response_type, redirect_url } = req.query;
        const { client_id, scope, response_type, state } = req.query;
        let { redirect_uri } = req.query;
        if (scope !== "bot" && scope !== "code" && scope !== "token") {
            throw FieldErrors({
                client_id: {
                    code: "BASE_TYPE_REQUIRED",
                    message: req.i18n.field.BASE_TYPE_REQUIRED(),
                },
            });
        }
        if (scope !== "bot" && (!response_type || !redirect_uri)) {
            throw FieldErrors({
                client_id: {
                    code: "BASE_TYPE_REQUIRED",
                    message: req.i18n.field.BASE_TYPE_REQUIRED(),
                },
            });
        }

        if (!(typeof client_id === "string") || !(typeof scope === "string")) {
            throw FieldErrors({
                client_id: {
                    code: "BASE_TYPE_REQUIRED",
                    message: req.i18n.field.BASE_TYPE_REQUIRED(),
                },
            });
        }
        const scopes = scope.split(",");

        if (response_type instanceof Object || (typeof response_type === "string" && !(response_type === "code" || response_type === "token"))) {
            throw FieldErrors({
                client_id: {
                    code: "BASE_TYPE_REQUIRED",
                    message: req.i18n.field.BASE_TYPE_REQUIRED(),
                },
            });
        }
        if (redirect_uri instanceof Object) {
            throw FieldErrors({
                client_id: {
                    code: "BASE_TYPE_REQUIRED",
                    message: req.i18n.field.BASE_TYPE_REQUIRED(),
                },
            });
        }

        // TODO: ensure guild_id is not an empty string
        // TODO: captcha verification
        // TODO: MFA verification

        const perms = await getPermission(req.user_id, body.guild_id, undefined, { member_relations: ["user"] });
        // getPermission cache won't exist if we're owner
        if (Object.keys(perms.cache || {}).length > 0 && perms.cache.member?.user.bot) throw DiscordApiErrors.UNAUTHORIZED;
        perms.hasThrow("MANAGE_GUILD");

        const app = await Application.findOne({
            where: {
                id: client_id as string,
            },
            relations: { bot: true },
        });

        // TODO: use DiscordApiErrors
        // findOneOrFail throws code 404
        if (!app) throw new ApiError("Unknown Application", 10002, 404);
        if (!app.bot) throw new ApiError("OAuth2 application does not have a bot", 50010, 400);

        if (redirect_uri && !app.redirect_uris.includes(redirect_uri)) {
            throw FieldErrors({
                client_id: {
                    code: "BASE_TYPE_REQUIRED",
                    message: req.i18n.field.BASE_TYPE_REQUIRED(),
                },
            });
        }
        if (response_type) redirect_uri = app.redirect_uris[0];
        if (redirect_uri) {
            const url = new URL(redirect_uri);
            if (url.protocol !== "https:")
                throw FieldErrors({
                    client_id: {
                        code: "BASE_TYPE_REQUIRED",
                        message: req.i18n.field.BASE_TYPE_REQUIRED(),
                    },
                });
        }

        if (scopes.includes("bot")) {
            await Member.addToGuild(app.id, body.guild_id);
            if (body.permissions) {
                const mask = ~perms.bitfield;
                const role = Role.create({
                    managed: true,
                    name: app.name,
                    permissions: (BigInt(body.permissions) & mask).toString(),
                    guild_id: body.guild_id,
                    tags: {
                        bot_id: app.bot.id,
                    },
                    color: 0,
                    colors: { primary_color: 0 },
                    hoist: false,
                    mentionable: false,
                    position: 1,
                });
                await role.save();
                await Member.addRole(body.guild_id, req.user_id, role.id);
            }
        }

        if (scope === "bot" || !response_type) {
            res.json({
                location: redirect_uri ?? "", // redirect URL
            });
        } else if (response_type === "code") {
            const url = new URL(redirect_uri!);
            if (typeof state === "string") url.searchParams.set("state", state);
            const code = crypto.randomBytes(20).toString("hex");
            codes[code] = {
                app_id: app.id,
                user_id: req.user_id,
                scopes,
                redir_uri: redirect_uri!,
            };
            res.json({
                location: url.toString(),
            });
        } else {
            const obj = await makeOAuthTokens(req.user_id, app, scopes);
            const url = new URL(redirect_uri!);
            const params = new URLSearchParams();
            params.set("access_token", obj.access_token);
            params.set("token_type", obj.token_type);
            if (obj.expires_in) params.set("expires_in", obj.expires_in + "");
            params.set("scope", obj.scope);
            if (typeof state === "string") params.set("state", state);
            params.set("iss", Config.get().api.endpointPublic!);
            url.hash = params.toString();
            res.json({
                location: url.toString(),
            });
        }
    },
);

export default router;
