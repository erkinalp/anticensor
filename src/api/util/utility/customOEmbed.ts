import { makeEmbedImage } from "./EmbedHandlers.js";
import { Embed, EmbedType } from "@spacebar/schemas";
import { OEmbed } from "./oembed.js";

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
export function custom(url: URL, e: OEmbed) {
    const hostname = url.hostname;
    try {
        switch (hostname) {
            case "youtu.be":
            case "youtube.com":
            case "music.youtube.com":
            case "m.youtube.com":
            case "www.youtube.com": {
                if (e.type !== "video") return null;
                const vurl = /src=(?<url>".*?")/gm.exec(e.html)?.groups?.url;
                if (!vurl) return null;
                const vurlClean = JSON.parse(vurl);
                return {
                    url: url.href,
                    type: EmbedType.video,
                    title: e.title,
                    thumbnail: makeEmbedImage(e.thumbnail_url, e.thumbnail_width, e.thumbnail_height),
                    video: makeEmbedImage(vurlClean, e.width, e.height),
                    color: 16711680,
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
            default:
                return null;
        }
    } catch {
        return null;
    }
}
