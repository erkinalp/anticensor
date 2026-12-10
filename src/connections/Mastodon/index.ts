/*
    This file is part of Spacebar.

    Copyright (C) 2026 Spacebar and Spacebar Contributors

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU Affero General Public License as published
    by the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.
*/

import { Config, Connection } from "@spacebar/util";
import { ConnectedAccount } from "@spacebar/database";
import { ConnectionCallbackSchema } from "@spacebar/schemas";
import { HTTPError } from "lambert-server/HTTPError";
import { proxyFetch } from "../../util/util/proxyFetch";

export default class MastodonConnection extends Connection {
    public readonly id = "mastodon";
    public readonly friendlyName = "Mastodon";
    public readonly setupUrl = "";
    public readonly requiredScopes = ["read"];
    settings = { enabled: true };

    get clientName() {
        return Config.get().general.instanceName;
    }

    init(): void {
        this.settings = { enabled: true };
        this.icon_url = "https://cdn.simpleicons.org/mastodon";
    }

    public get isConfigured(): boolean {
        return true;
    }

    async getApi(user: string) {
        const parts = user.split("@");
        const domain = parts.pop();
        if (!domain) throw new HTTPError("Bad username", 400);
        const url = new URL("https://" + domain + "/.well-known/webfinger");

        url.searchParams.set("resource", "acct:" + user);
        const res = await proxyFetch(url);
        if (!res.ok) throw new HTTPError("Could not resolve Mastodon account", 400);
        const json = await res.json();
        if (!(json && json instanceof Object)) throw new HTTPError("Invalid webfinger response", 400);
        if (!("links" in json && json.links instanceof Array)) throw new HTTPError("Invalid webfinger response", 400);
        for (const link of json.links) {
            if (!(link && link instanceof Object)) continue;
            const item = link as Record<string, string | undefined>;
            if (item.rel == "self" && typeof item.type === "string" && (item.type.includes("activity+json") || item.type.includes("ld+json")) && typeof item.href === "string") {
                return new URL("/", item.href);
            }
        }
        throw new HTTPError("Could not resolve Mastodon instance", 400);
    }

    async getApp(instanceUrl: URL) {
        const url = new URL(instanceUrl);
        url.pathname = "/api/v1/apps";
        const body = JSON.stringify({
            client_name: this.clientName,
            redirect_uris: [this.getRedirectUri()],
            scopes: "read",
        });
        return (await (
            await proxyFetch(url, {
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

    async getAuthorizationUrl(userId: string, params?: Record<string, string>): Promise<string> {
        const handle = params?.handle;
        if (!handle) throw new HTTPError("handle is required", 400);
        const instanceUrl = await this.getApi(handle);
        const state = this.createState(userId);
        const app = await this.getApp(instanceUrl);
        this.stateToAPI.set(state, { url: instanceUrl, secret: app.client_secret, pub: app.client_id, handle });

        const url = new URL(instanceUrl);
        url.pathname = "/oauth/authorize";
        url.searchParams.append("response_type", "code");
        url.searchParams.append("redirect_uri", this.getRedirectUri());
        url.searchParams.append("client_id", app.client_id);
        url.searchParams.append("state", state);
        url.searchParams.append("scope", "read");

        return url.toString();
    }

    async canonize(account: string, url: URL) {
        const webfingerUrl = new URL(url);
        webfingerUrl.pathname = "/.well-known/webfinger";
        if (!account.includes("@")) account += `@${webfingerUrl.hostname}`;
        webfingerUrl.searchParams.set("resource", `acct:${account}`);
        const json = (await (await proxyFetch(webfingerUrl)).json()) as { subject?: unknown } | null;
        if (json instanceof Object && typeof json.subject === "string") return json.subject;
        throw new HTTPError("Invalid webfinger response", 400);
    }

    async handleCallback(_: ConnectionCallbackSchema): Promise<ConnectedAccount | null> {
        throw new Error(`This is not used by ${this.id}, you should never see this message`);
    }

    async handleCallbackGet(params: Record<string, string>): Promise<ConnectedAccount | null> {
        const { state, code } = params;
        const stateInfo = this.stateToAPI.get(state);
        if (!stateInfo) throw new HTTPError("Invalid OAuth state", 400);
        this.stateToAPI.delete(state);
        const { url, secret, pub, handle } = stateInfo;

        const body = {
            client_id: pub,
            client_secret: secret,
            code,
            grant_type: "authorization_code",
            redirect_uri: this.getRedirectUri(),
        };
        const tokenUrl = new URL(url);
        tokenUrl.pathname = "/oauth/token";
        const tokenResponse = (await (
            await proxyFetch(tokenUrl, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify(body),
            })
        ).json()) as { access_token: string };

        const userId = this.getUserId(state);
        const verifyUrl = new URL(url);
        verifyUrl.pathname = "/api/v1/accounts/verify_credentials";
        const res = await proxyFetch(verifyUrl, {
            headers: {
                Authorization: `Bearer ${tokenResponse.access_token}`,
            },
        });
        if (!res.ok) throw new HTTPError(await res.text(), 400);
        const user = (await res.json()) as {
            url: string;
            acct: string;
            followers_count: number;
            following_count: number;
            statuses_count: number;
            created_at: string;
        };
        const canonical = await this.canonize(user.acct, url);
        if (canonical !== `acct:${handle}`) throw new HTTPError("Connected account does not match requested handle", 400);

        return await this.createConnection({
            user_id: userId,
            external_id: user.url,
            friend_sync: false,
            metadata_: {
                followers_count: user.followers_count + "",
                statuses_count: user.statuses_count + "",
                created_at: user.created_at + "",
            },
            name: handle,
            type: this.id,
        });
    }
}
