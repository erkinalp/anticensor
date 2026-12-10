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

import { Request, Response, Router } from "express";
import crypto from "node:crypto";
import { route } from "@spacebar/api/middlewares";
import { Application, Member, Role, User } from "@spacebar/database";
import { ApiError, Config, DiscordApiErrors, FieldErrors, Permissions, getPermission, makeOAuthTokens } from "@spacebar/util";
import { ApplicationAuthorizeSchema, oauthScopes } from "@spacebar/schemas";
import { HTTPError } from "lambert-server/HTTPError";

const router = Router({ mergeParams: true });

export const codes = {} as Record<string, { app_id: string; user_id: string; scopes: oauthScopes[]; redir_uri: string; expires_at: number }>;

function queryValue(value: unknown): string | undefined {
    return typeof value === "string" && value.length > 0 ? value : undefined;
}

function requiredField(req: Request, field: string) {
    throw FieldErrors({
        [field]: {
            code: "BASE_TYPE_REQUIRED",
            message: req.t("common:field.BASE_TYPE_REQUIRED"),
        },
    });
}

function validateRedirectUri(req: Request, redirectUri: string) {
    const url = new URL(redirectUri);
    const isLoopback = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
    if (url.protocol !== "https:" && !isLoopback) requiredField(req, "redirect_uri");
}

router.get(
    "/",
    route({
        query: {
            client_id: {
                type: "string",
            },
        },
        responses: {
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
        const client_id = queryValue(req.query.client_id);
        if (!client_id) requiredField(req, "client_id");

        const app = await Application.findOne({
            where: {
                id: client_id!,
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
            select: { id: true, username: true, avatar: true, discriminator: true, public_flags: true, avatar_decoration_data: true },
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

        const guildsWithPermissions = guilds.map((member) => {
            const perms = Permissions.finalPermission({
                user: {
                    id: user.id,
                    roles: member.roles?.map((role) => role.id) || [],
                    communication_disabled_until: member.communication_disabled_until,
                    flags: member.user.flags,
                },
                guild: {
                    roles: member?.roles || [],
                    id: member.guild.id,
                    owner_id: member.guild.owner_id!,
                },
            });

            return {
                id: member.guild.id,
                name: member.guild.name,
                icon: member.guild.icon,
                mfa_level: member.guild.mfa_level,
                permissions: perms.bitfield.toString(),
            };
        });

        return res.json({
            guilds: guildsWithPermissions,
            user: {
                id: user.id,
                username: user.username,
                avatar: user.avatar,
                avatar_decoration: user.avatar_decoration_data ?? null,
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
                guild_id: null,
                bot_public: app.bot_public,
                bot_require_code_grant: app.bot_require_code_grant,
                verify_key: app.verify_key,
                flags: app.flags,
            },
            bot: {
                id: bot.id,
                username: bot.username,
                avatar: bot.avatar,
                avatar_decoration: bot.avatar_decoration_data ?? null,
                discriminator: bot.discriminator,
                public_flags: bot.public_flags,
                bot: true,
                approximated_guild_count: 0,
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
        mfa: {
            enabled: true,
        },
    }),
    async (req: Request, res: Response) => {
        const body = req.body as ApplicationAuthorizeSchema;
        const client_id = queryValue(req.query.client_id);
        const scope = queryValue(req.query.scope);
        const response_type = queryValue(req.query.response_type);
        const state = queryValue(req.query.state);
        let redirect_uri = queryValue(req.query.redirect_uri);

        if (!client_id) requiredField(req, "client_id");
        if (!scope) requiredField(req, "scope");
        if (response_type && !["bot", "code", "token"].includes(response_type)) requiredField(req, "response_type");

        const scopes = scope!.split(/[\s,]+/).filter(Boolean) as oauthScopes[];
        if (!scopes.length || scopes.some((scope) => !oauthScopes.includes(scope))) throw new HTTPError("unknown scopes", 400);

        const usesOAuthRedirect = response_type === "code" || response_type === "token";
        if (usesOAuthRedirect && !redirect_uri && !response_type) requiredField(req, "redirect_uri");

        const app = await Application.findOne({
            where: {
                id: client_id!,
            },
            relations: { bot: true },
        });

        if (!app) throw new ApiError("Unknown Application", 10002, 404);
        if (!app.bot) throw new ApiError("OAuth2 application does not have a bot", 50010, 400);

        if (redirect_uri && !app.redirect_uris.includes(redirect_uri)) requiredField(req, "redirect_uri");
        if (usesOAuthRedirect && !redirect_uri) redirect_uri = app.redirect_uris[0];
        if (usesOAuthRedirect && !redirect_uri) requiredField(req, "redirect_uri");
        if (redirect_uri) validateRedirectUri(req, redirect_uri);

        if (scopes.includes("bot")) {
            if (!body.guild_id) throw new HTTPError("guild_id must be specified for bot invites", 400);

            const perms = await getPermission(req.user_id, body.guild_id, undefined, { member_relations: ["user"] });
            if (Object.keys(perms.cache || {}).length > 0 && perms.cache.member?.user.bot) throw DiscordApiErrors.UNAUTHORIZED;
            perms.hasThrow("MANAGE_GUILD");

            await Member.addToGuild(app.bot.id, body.guild_id);
            if (body.permissions) {
                const role = Role.create({
                    managed: true,
                    name: app.name,
                    permissions: (BigInt(body.permissions) & perms.bitfield).toString(),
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
                await Member.addRole(app.bot.id, body.guild_id, role.id, true);
            }
        }

        if (!usesOAuthRedirect) {
            return res.json({
                location: redirect_uri ?? "",
            });
        }

        if (response_type === "code") {
            const url = new URL(redirect_uri!);
            if (state) url.searchParams.set("state", state);
            const code = crypto.randomBytes(20).toString("hex");
            codes[code] = {
                app_id: app.id,
                user_id: req.user_id,
                scopes,
                redir_uri: redirect_uri!,
                expires_at: Date.now() + 60_000,
            };
            url.searchParams.set("code", code);
            return res.json({
                location: url.toString(),
            });
        }

        const grant = await makeOAuthTokens(req.user_id, app, scopes);
        const url = new URL(redirect_uri!);
        const params = new URLSearchParams();
        params.set("access_token", grant.access_token);
        params.set("token_type", grant.token_type);
        if (grant.expires_in) params.set("expires_in", grant.expires_in.toString());
        params.set("scope", grant.scope);
        if (state) params.set("state", state);
        const endpoint = Config.get().api.endpointPublic;
        if (endpoint) params.set("iss", endpoint);
        url.hash = params.toString();
        return res.json({
            location: url.toString(),
        });
    },
);

export default router;
