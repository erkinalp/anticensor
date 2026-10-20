/*
    This file is part of Harmony.

    Copyright (C) 2026 Harmony and Harmony Contributors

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

import { ConnectedAccount, Connection, ConnectionLoader } from "#harmony/util";
import { ItchIOSettings } from "./ItchIOSettings.js";
import { ConnectionCallbackSchema } from "#harmony/schemas";

export default class ItchIOConnection extends Connection {
    public readonly id = "itchio";
    public readonly authorizeUrl = "https://itch.io/user/oauth";
    settings: ItchIOSettings = new ItchIOSettings();
    init(): void {
        this.icon_url = "https://simpleicons.org/icons/itchdotio.svg";
        this.settings = ConnectionLoader.getConnectionConfig<ItchIOSettings>(this.id, this.settings);

        if (this.settings.enabled && !this.settings.clientID) throw new Error(`Invalid settings for connection ${this.id}`);
    }
    challengeMap = new Map<string, string>();

    async getAuthorizationUrl(userId: string) {
        const state = this.createState(userId);
        const buf = Buffer.alloc(64);
        crypto.getRandomValues(buf);
        const challenge = buf.toString("hex");
        this.challengeMap.set(state, challenge);

        const url = new URL(this.authorizeUrl);

        url.searchParams.append("response_type", "code");
        url.searchParams.append("redirect_uri", this.getRedirectUri());
        url.searchParams.append("client_id", this.settings.clientID ?? "");
        url.searchParams.append("state", state);
        url.searchParams.append("scope", "profile:me");
        const buf2 = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(challenge));
        url.searchParams.append("code_challenge_method", "S256");
        url.searchParams.append("code_challenge", Buffer.from(buf2).toString("base64url"));

        return url.toString();
    }

    getTokenUrl(): string {
        return ""; //this.tokenUrl;
    }

    async handleCallbackGet(params: Record<string, string>): Promise<ConnectedAccount | null> {
        const { state, code } = params;
        const code_verifier = this.challengeMap.get(state);

        const body = {
            grant_type: "authorization_code",
            code,
            code_verifier,
            redirect_uri: this.getRedirectUri(),
            client_id: this.settings.clientID,
        } as const;

        const q = new URLSearchParams(Object.entries(body) as [string, string][]);

        const txt = await (
            await fetch("https://api.itch.io/oauth/token?" + q, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
            })
        ).text();

        const j = JSON.parse(txt) as { access_token: string };

        const userId = this.getUserId(state);

        const { user } = (await (
            await fetch(`https://api.itch.io/profile`, {
                headers: {
                    Authorization: `Bearer ${j.access_token}`,
                },
            })
        ).json()) as {
            user: {
                username: string;
                id: number;
            };
        };

        return await this.createConnection({
            user_id: userId,
            external_id: user.id + "",
            metadata_: {},
            friend_sync: false,
            name: user.username,
            type: this.id,
        });
    }

    async handleCallback(_: ConnectionCallbackSchema): Promise<ConnectedAccount | null> {
        throw new Error("This is not used by codeberg, you should never see this message");
    }
}
