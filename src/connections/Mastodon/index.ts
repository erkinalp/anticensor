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

import { Config, ConnectedAccount, Connection } from "#harmony/util";
import { ConnectionCallbackSchema } from "#harmony/schemas";
import { HTTPError } from "#lambert-server";
import { proxyFetch } from "../../util/util/porxyFetch.js";

export default class MastodonConnection extends Connection {
    public readonly id = "mastodon";
    get clientName() {
        return Config.get().general.instanceName;
    }
    init(): void {
        this.settings = { enabled: true };
        this.icon_url = "https://simpleicons.org/icons/mastodon.svg";
    }
    async getApi(user: string) {
        const spl = user.split("@");
        const dom1 = spl.pop();
        if (!dom1) throw new HTTPError("Bad username");
        const url = new URL("https://" + dom1 + "/.well-known/webfinger");

        url.searchParams.set("resource", "acct:" + user);
        const res = await proxyFetch(url);
        if (!res.ok) throw new HTTPError("bad fetch 1");
        const json = await res.json();
        if (!(json && json instanceof Object)) throw new HTTPError("bad fetch 2");
        if (!("links" in json && json.links instanceof Array)) throw new HTTPError("bad fetch 3");
        for (const thing of json.links) {
            if (!(thing && thing instanceof Object)) throw new HTTPError("bad fetch 4");
            const t = thing as Record<string, string | undefined>;
            if (t.rel == "self" && typeof t.type === "string" && (t.type.includes("activity+json") || t.type.includes("ld+json")) && typeof t.href === "string") {
                return new URL("/", t.href as string);
            }
        }
        throw new HTTPError("bad fetch 5");
    }
    async getApp(authorizeUrl: URL) {
        const u = new URL(authorizeUrl);
        u.pathname = "/api/v1/apps";
        const body = JSON.stringify({
            client_name: this.clientName,
            redirect_uris: [this.getRedirectUri()],
            scopes: "read profile",
        });
        return (await (
            await proxyFetch(u, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body,
            })
        ).json()) as {
            client_id: string;
            client_secret: string;
        };
    }
    stateToAPI = new Map<string, { url: URL; secret: string; pub: string; handle: string }>();

    async getAuthorizationUrl(userId: string, params: { handle?: string }): Promise<string> {
        const { handle } = params;
        if (!handle) throw new HTTPError("handle is required");
        const authorizeUrl = await this.getApi(handle);
        const state = this.createState(userId);
        const app = await this.getApp(authorizeUrl);
        this.stateToAPI.set(state, { url: authorizeUrl, secret: app.client_secret, pub: app.client_id, handle });

        const url = new URL(authorizeUrl);
        url.pathname = "/authorize-app";

        url.searchParams.append("response_type", "code");
        url.searchParams.append("redirect_uri", this.getRedirectUri());
        url.searchParams.append("client_id", app.client_id);
        url.searchParams.append("state", state);
        url.searchParams.append("scope", "read,profile");

        return url.toString();
    }

    getTokenUrl(): string {
        return ""; //this.tokenUrl;
    }
    async cannonize(acc: string, url: URL) {
        url.pathname = "/.well-known/webfinger";
        if (!acc.includes("@")) acc += `@${url.hostname}`;
        url.searchParams.set("resource", `acct:${acc}`);
        const json = (await (await proxyFetch(url)).json()) as { subject: unknown } | null;
        if (json instanceof Object && typeof json.subject === "string") {
            return json.subject;
        } else throw new HTTPError("bad reply");
    }

    async handleCallbackGet(params: Record<string, string>): Promise<ConnectedAccount | null> {
        const { state, code } = params;
        const o = this.stateToAPI.get(state);
        if (!o) throw new HTTPError("please no");
        const { url, secret, pub, handle } = o;

        const body = {
            client_id: pub,
            client_secret: secret,
            code,
            grant_type: "authorization_code",
            redirect_uri: this.getRedirectUri(),
        };
        url.pathname = "/oauth/token";
        const j = (await (
            await proxyFetch(url, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify(body),
            })
        ).json()) as { access_token: string };

        const userId = this.getUserId(state);
        url.pathname = "/api/v1/accounts/verify_credentials";
        const res = await proxyFetch(url, {
            headers: {
                Authorization: `Bearer ${j.access_token}`,
            },
        });
        if (!res.ok) throw new HTTPError(await res.text());
        const user = (await res.json()) as {
            url: string;
            acct: string;
            followers_count: number;
            following_count: number;
            created_at: string;
        };
        const cannon = await this.cannonize(user.acct, url);
        if (cannon !== `acct:${handle}`) throw new HTTPError("bad user");

        return await this.createConnection({
            user_id: userId,
            external_id: user.url,
            friend_sync: false,
            metadata_: {
                followers_count: user.followers_count + "",
                statuses_count: user.following_count + "",
                created_at: user.created_at + "",
            },
            name: handle,
            type: this.id,
        });
    }

    async handleCallback(_: ConnectionCallbackSchema): Promise<ConnectedAccount | null> {
        throw new Error("This is not used by mastodon, you should never see this message");
    }
}
