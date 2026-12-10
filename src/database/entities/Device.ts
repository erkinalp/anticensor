/*
	Harmony: A FOSS re-implementation and extension of the Discord.com backend.
	Copyright (C) 2023 Harmony and Harmony Contributors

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

import { Column, Entity, In, IsNull, JoinColumn, ManyToOne, Not, RelationId } from "typeorm";
import { BaseClass } from "./BaseClass";
import { User } from "./User";
import { Message } from "./Message";
import { Providers, PushNotification, subInfo } from "@spacebar/schemas";
import { loadOrGenerateKeypair, makeJWTToken, Config, loadOrGenerateVapidKeypair } from "@spacebar/util";
import jwt from "jsonwebtoken";
import { default as push } from "web-push";

@Entity({
    name: "device",
})
export class Device extends BaseClass {
    @Column({ type: "int8" })
    @RelationId((device: Device) => device.user)
    user_id: string;

    @JoinColumn({ name: "user_id", foreignKeyConstraintName: "FK_device_user_id" })
    @ManyToOne(() => User, { onDelete: "CASCADE" })
    user: User;

    @Column({ type: "varchar", nullable: true })
    providor: Providers | null;

    @Column({ type: "varchar", nullable: true })
    voip_provider: string | null;

    @Column({ type: "varchar", nullable: true })
    voip_token: string | null;

    @Column({ type: "boolean", nullable: true })
    bypass_server_throttling_supported: boolean | null;

    @Column({ type: "varchar", nullable: true })
    bundle_id: string | null;

    @Column({ type: "jsonb" })
    extra: { webpush?: subInfo } = {};

    static async makeDevice(user: User) {
        const device = Device.create({
            user,
        });
        await device.save();
        return { device, token: (await makeJWTToken(device.id))! };
    }

    static async getDevice(token: string, user_id?: string) {
        const keyPair = await loadOrGenerateKeypair();
        return new Promise<Device>((res, rej) => {
            jwt.verify(token, keyPair.publicKey, { algorithms: ["ES512"] }, (err, out) => {
                if (err) {
                    rej(err);
                    return;
                }
                const id = out as string;
                res(Device.findOneOrFail({ where: { id, user_id } }));
            });
        });
    }
    static tranformMessage(m: Message) {
        return {
            message: {
                author: m.author!.toJSON(),
                mentions: m.mentions,
                embeds: m.embeds,
                components: m.components,
                sticker_items: m.sticker_items,
                //Not gonna send the poll at least for now :P
            },
            message_id: m.id,
            message_type_: m.type,
            message_content: m.content || "",
            message_flags: m.flags,
            channel_id: m.channel_id,
            channel_type: m.channel.type,
            channel_name: m.channel.name,
            channel_icon: m.channel.icon,
            guild_id: m.guild_id || undefined,
            user_id: m.author_id,
            user_username: m.author?.username,
            user_discriminator: m.author?.discriminator,
            user_avatar: m.author?.avatar,
            user_guild_avatar: m.member?.avatar,
        };
    }
    async webSub(sub: subInfo) {
        this.extra.webpush = sub;
        this.providor = Providers.web;
        await this.save();
    }
    async sendNotification(content: PushNotification) {
        const conf = Config.get();
        const pair = await loadOrGenerateVapidKeypair();
        push.sendNotification(this.extra.webpush!, JSON.stringify({ ...content, receiving_user_id: this.user_id }), {
            vapidDetails: {
                ...pair,
                subject: conf.general.correspondenceEmail ? "mailto:" + conf.general.correspondenceEmail : "https://github.com/erkinalp/anticensor",
            },
        }).catch((_) => {
            if ("statusCode" in _ && _.statusCode === 410) {
                this.extra = {};
                this.providor = null;
                this.save();
            }
        });
    }
    static async push(content: PushNotification, users: string[]) {
        for (const device of await Device.find({ where: { user_id: In(users), providor: Not(IsNull()) } })) {
            device.sendNotification(content);
        }
    }
}
