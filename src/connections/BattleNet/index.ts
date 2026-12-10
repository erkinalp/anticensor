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

import { ConnectedAccount } from "@spacebar/database";
import { Connection, ConnectionLoader, DiscordApiErrors } from "@spacebar/util";

import { GenericOAuthSettings as BattleNetSettings } from "../GenericOAuthSettings";
import { ConnectedAccountCommonOAuthTokenResponse, ConnectionCallbackSchema } from "@spacebar/schemas";

interface BattleNetConnectionUser {
    sub: string;
    id: number;
    battletag: string;
}

// interface BattleNetErrorResponse {
// 	error: string;
// 	error_description: string;
// }

export default class BattleNetConnection extends Connection {
    public readonly id = "battlenet";
    public readonly friendlyName = "Battle.net";
    public readonly setupUrl = "(missing - contributions welcome)";
    public readonly requiredScopes = [];

    public readonly authorizeUrl = "https://oauth.battle.net/authorize";
    public readonly tokenUrl = "https://oauth.battle.net/token";
    public readonly userInfoUrl = "https://us.battle.net/oauth/userinfo";
    public readonly scopes = [];
    settings: BattleNetSettings = new BattleNetSettings();

    init(): void {
        this.icon_url = "https://cdn.simpleicons.org/battledotnet";
        this.settings = ConnectionLoader.getConnectionConfig<BattleNetSettings>(this.id, this.settings);

        if (this.settings.enabled && (!this.settings.clientId || !this.settings.clientSecret)) throw new Error(`Invalid settings for connection ${this.id}`);
    }

    public get isConfigured(): boolean {
        return !!this.settings.clientId && !!this.settings.clientSecret;
    }

    getAuthorizationUrl(userId: string): string {
        const state = this.createState(userId);
        const url = new URL(this.authorizeUrl);

        url.searchParams.append("client_id", this.settings.clientId as string);
        url.searchParams.append("redirect_uri", this.getRedirectUri());
        url.searchParams.append("scope", this.scopes.join(" "));
        url.searchParams.append("state", state);
        url.searchParams.append("response_type", "code");
        return url.toString();
    }

    getTokenUrl(): string {
        return this.tokenUrl;
    }

    async exchangeCode(state: string, code: string): Promise<ConnectedAccountCommonOAuthTokenResponse> {
        this.validateState(state);

        const url = new URL(this.getTokenUrl());
        url.searchParams.set("grant_type", "authorization_code");
        url.searchParams.set("code", code);
        url.searchParams.set("client_id", this.settings.clientId as string);
        url.searchParams.set("client_secret", this.settings.clientSecret as string);
        url.searchParams.set("redirect_uri", this.getRedirectUri());

        const response = await fetch(url, {
            method: "POST",
            headers: {
                Accept: "application/json",
            },
        }).catch((e) => {
            console.error(e);
            throw DiscordApiErrors.GENERAL_ERROR;
        });
        return (await response.json()) as ConnectedAccountCommonOAuthTokenResponse;
    }

    async getUser(token: string): Promise<BattleNetConnectionUser> {
        const response = await fetch(this.userInfoUrl, {
            headers: {
                Authorization: `Bearer ${token}`,
            },
        }).catch((e) => {
            console.error(e);
            throw DiscordApiErrors.GENERAL_ERROR;
        });
        return (await response.json()) as BattleNetConnectionUser;
    }

    async handleCallback(params: ConnectionCallbackSchema): Promise<ConnectedAccount | null> {
        return this.handleCallbackGet(params as unknown as Record<string, string>);
    }

    async handleCallbackGet(params: Record<string, string>): Promise<ConnectedAccount | null> {
        const { state, code } = params;
        if (!code) throw new Error("No code provided");

        const userId = this.getUserId(state);
        const tokenData = await this.exchangeCode(state, code);
        const userInfo = await this.getUser(tokenData.access_token);

        const exists = await this.hasConnection(userId, userInfo.id.toString());

        if (exists) return null;

        return await this.createConnection({
            user_id: userId,
            external_id: userInfo.id.toString(),
            friend_sync: params.friend_sync === "true",
            name: userInfo.battletag,
            type: this.id,
        });
    }
}
