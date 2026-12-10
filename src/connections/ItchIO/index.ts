/*
    This file is part of Spacebar.

    Copyright (C) 2026 Spacebar and Spacebar Contributors

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU Affero General Public License as published
    by the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.
*/

import crypto from "node:crypto";
import { Connection, ConnectionLoader } from "@spacebar/util";
import { ConnectedAccount } from "@spacebar/database";
import { ConnectionCallbackSchema } from "@spacebar/schemas";
import { ItchIOSettings } from "./ItchIOSettings";

export default class ItchIOConnection extends Connection {
    public readonly id = "itchio";
    public readonly friendlyName = "itch.io";
    public readonly setupUrl = "https://itch.io/user/settings/applications";
    public readonly requiredScopes = ["profile:me"];
    public readonly authorizeUrl = "https://itch.io/user/oauth";
    settings: ItchIOSettings = new ItchIOSettings();

    init(): void {
        this.icon_url = "https://cdn.simpleicons.org/itchdotio";
        this.settings = ConnectionLoader.getConnectionConfig<ItchIOSettings>(this.id, this.settings);

        if (this.settings.enabled && !this.settings.clientID) throw new Error(`Invalid settings for connection ${this.id}`);
    }

    public get isConfigured(): boolean {
        return !!this.settings.clientID;
    }

    challengeMap = new Map<string, string>();

    async getAuthorizationUrl(userId: string) {
        const state = this.createState(userId);
        const challenge = crypto.randomBytes(64).toString("hex");
        this.challengeMap.set(state, challenge);

        const url = new URL(this.authorizeUrl);
        url.searchParams.append("response_type", "code");
        url.searchParams.append("redirect_uri", this.getRedirectUri());
        url.searchParams.append("client_id", this.settings.clientID ?? "");
        url.searchParams.append("state", state);
        url.searchParams.append("scope", "profile:me");
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(challenge));
        url.searchParams.append("code_challenge_method", "S256");
        url.searchParams.append("code_challenge", Buffer.from(digest).toString("base64url"));

        return url.toString();
    }

    async handleCallback(_: ConnectionCallbackSchema): Promise<ConnectedAccount | null> {
        throw new Error(`This is not used by ${this.id}, you should never see this message`);
    }

    async handleCallbackGet(params: Record<string, string>): Promise<ConnectedAccount | null> {
        const { state, code } = params;
        const code_verifier = this.challengeMap.get(state);
        if (!code_verifier) throw new Error("Invalid OAuth state");
        this.challengeMap.delete(state);

        const body = {
            grant_type: "authorization_code",
            code,
            code_verifier,
            redirect_uri: this.getRedirectUri(),
            client_id: this.settings.clientID,
        } as const;

        const query = new URLSearchParams(Object.entries(body).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
        const response = await fetch("https://api.itch.io/oauth/token?" + query, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
        });
        if (!response.ok) return null;
        const tokenResponse = (await response.json()) as { access_token: string };

        const userId = this.getUserId(state);
        const { user } = (await (
            await fetch(`https://api.itch.io/profile`, {
                headers: {
                    Authorization: `Bearer ${tokenResponse.access_token}`,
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
}
