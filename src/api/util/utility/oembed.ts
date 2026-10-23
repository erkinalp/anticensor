/*
	Harmony: A FOSS re-implementation and extension of the Discord.com backend.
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
import { makeEmbedImage } from "./EmbedHandlers.js";
import { Embed, EmbedType } from "#schemas/api";
import escape from "regexp.escape";
import { custom } from "./customOEmbed.js";
import { proxyFetch } from "../../../util/util/porxyFetch.js";
function convertUrl(url: string) {
    const domain = /^https?:\/\/(?<domain>(?:[a-zA-Z0-9*]*\.?)*)/gm.exec(url)?.groups?.domain;
    if (!domain) return null;
    const notsub = /[0-9a-zA-Z]*\.[0-9a-zA-Z]*$/gm.exec(domain)?.[0];
    if (!notsub) return null;
    return { domain, notsub };
}
class OEmbedMatcher {
    url: string;
    oembed_url: URL;
    constructor(url: string, oembed_url: URL) {
        this.url = url;
        this.oembed_url = oembed_url;
    }
    private makeRegex() {
        return new RegExp(
            this.url
                .split("*")
                .map((_) => escape(_))
                .join(".+"),
        );
    }
    private regex?: RegExp;
    match(url: string) {
        if (!this.regex) this.regex = this.makeRegex();
        return !!this.regex.exec(url);
    }
}
let providers: undefined | Promise<Map<string, OEmbedMatcher[]>> | Map<string, OEmbedMatcher[]> = undefined;
async function makeProviders(): Promise<Map<string, OEmbedMatcher[]>> {
    const j = (await (await fetch("https://oembed.com/providers.json")).json()) as {
        endpoints: {
            schemes?: string[];
            url: string;
        }[];
    }[];
    const provider = new Map<string, OEmbedMatcher[]>();

    for (const { schemes, url } of j.map((_) => _.endpoints).flat()) {
        if (!URL.canParse(url)) continue;
        const urlO = new URL(url);
        if (!schemes) continue;
        for (const scheme of schemes) {
            const c = convertUrl(scheme);
            if (!c) continue;
            const { notsub } = c;
            let a = provider.get(notsub);
            if (!a) provider.set(notsub, (a = []));
            a.push(new OEmbedMatcher(scheme, urlO));
        }
    }
    return provider;
}
async function returnProviders() {
    if (providers) return providers;
    const p = makeProviders();
    providers = p;
    return p;
}
function optNumber<X extends string>(obj: object, strs: X[]): Record<X, number | undefined> | null {
    const b = {} as Record<X, number | undefined>;
    for (const str of strs) {
        if (str in obj) {
            const r = obj[str as keyof typeof obj] as unknown;
            if (typeof r === "number" || r === undefined) b[str] = r;
            else if (typeof r === "string" && r.match(/[0-9]*/)) b[str] = +r;
            else return null;
        }
    }
    return b;
}
function requiredNumber<X extends string>(obj: object, strs: X[]): Record<X, number> | null {
    const b = {} as Record<X, number>;
    for (const str of strs) {
        if (str in obj) {
            const r = obj[str as keyof typeof obj] as unknown;
            if (typeof r === "number") b[str] = r;
            else if (typeof r === "string" && r.match(/[0-9]*/)) b[str] = +r;
            else return null;
        }
    }
    return b;
}
function optString<X extends string>(obj: object, strs: X[]): Record<X, string | undefined> | null {
    const b = {} as Record<X, string | undefined>;
    for (const str of strs) {
        if (str in obj) {
            const r = obj[str as keyof typeof obj] as unknown;
            if (typeof r === "string" || r === undefined) b[str] = r;
            else return null;
        }
    }
    return b;
}
function requiredString<X extends string>(obj: object, strs: X[]): Record<X, string> | null {
    const b = {} as Record<X, string>;
    for (const str of strs) {
        if (str in obj) {
            const r = obj[str as keyof typeof obj] as unknown;
            if (typeof r === "string") b[str] = r;
            else return null;
        }
    }
    return b;
}
function parseOEmbed(obj: unknown) {
    if (!(obj instanceof Object)) return null;
    const p = [
        requiredString(obj, ["type"] as const)!,
        optString(obj, ["version", "title", "author_name", "author_url", "provider_name", "provider_url", "cache_age", "thumbnail_url"] as const)!,
    ] as const;
    const n = optNumber(obj, ["thumbnail_width", "thumbnail_height"] as const);
    if (p.some((_) => _ === null) || !n) return null;
    const o = Object.assign(...p, n);
    switch (o.type) {
        case "photo": {
            const p = requiredString(obj, ["url"] as const);
            const n = requiredNumber(obj, ["width", "height"] as const);
            if (!p || !n) return null;
            return { ...Object.assign(o, p, n), type: "photo" as const };
        }
        case "rich":
        case "video": {
            const p = requiredString(obj, ["html"] as const);
            const n = requiredNumber(obj, ["width", "height"] as const);
            if (!p || !n) return null;
            return { ...Object.assign(o, p, n), type: o.type as "video" | "rich" };
        }
        case "link": {
            return { ...o, type: "link" as const };
        }
        default:
            return null;
    }
}

export type OEmbed = Exclude<ReturnType<typeof parseOEmbed>, null>;
export async function handleUrl(url: URL): Promise<Embed | null> {
    const urlstr = url.toString();
    const p = await returnProviders();
    const c = convertUrl(urlstr);
    if (!c) return null;
    const { notsub } = c;
    const m = p.get(notsub);
    if (!m) return null;
    let queryFor: undefined | URL;
    for (const matcher of m) {
        if (matcher.match(urlstr)) {
            queryFor = matcher.oembed_url;
        }
    }
    if (!queryFor) return null;
    queryFor = new URL(queryFor);
    queryFor.searchParams.set("url", urlstr);
    queryFor.searchParams.set("format", "json");
    const res = await proxyFetch(queryFor);
    if (!res.ok) return null;
    const json = await res.json();
    console.log(json);
    const e = parseOEmbed(json);
    if (!e) return null;
    const cust = custom(url, e);
    if (cust) return cust;
    switch (e.type) {
        case "rich":
        case "video":
        case "link":
            return {
                url: url.href,
                type: e.type === "link" ? EmbedType.link : EmbedType.article,
                title: e.title,
                thumbnail: makeEmbedImage(e.thumbnail_url, e.thumbnail_width, e.thumbnail_height),
                provider: e.provider_name
                    ? {
                          name: e.provider_name,
                          url: e.provider_url,
                      }
                    : undefined,
                author: e.author_name
                    ? {
                          name: e.author_name,
                          url: e.author_url,
                      }
                    : undefined,
            } satisfies Embed;
        case "photo":
            return {
                url: url.href,
                type: EmbedType.image,
                title: e.title,
                thumbnail: makeEmbedImage(e.url, e.width, e.height),
                video: {},
                provider: e.provider_name
                    ? {
                          name: e.provider_name,
                          url: e.provider_url,
                      }
                    : undefined,
                author: e.author_name
                    ? {
                          name: e.author_name,
                          url: e.author_url,
                      }
                    : undefined,
            } satisfies Embed;
    }
}
