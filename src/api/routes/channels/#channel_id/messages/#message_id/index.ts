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

import {
    Attachment,
    Channel,
    Message,
    MessageCreateEvent,
    MessageDeleteEvent,
    MessageUpdateEvent,
    Snowflake,
    SpacebarApiErrors,
    emitEvent,
    getPermission,
    getRights,
    uploadFile,
    NewUrlUserSignatureData,
    Config,
} from "#harmony/util";
import { Request, Response, Router } from "express";
import { HTTPError } from "#lambert-server";
import multer from "multer";

import { handleMessage, postHandleMessage, route, uploadFiles } from "#harmony/api";
import { MessageCreateAttachment, MessageCreateCloudAttachment, MessageCreateSchema, MessageEditSchema, ChannelType } from "#harmony/schemas";

const router = Router({ mergeParams: true });
// TODO: message content/embed string length limit

const messageUpload = multer({
    limits: {
        fileSize: Config.get().limits.message.maxAttachmentSize,
        fields: 10,
        files: 1,
    },
    storage: multer.memoryStorage(),
}); // max upload 50 mb

router.patch(
    "/",
    route({
        requestBody: "MessageEditSchema",
        permission: "SEND_MESSAGES",
        right: "SEND_MESSAGES",
        responses: {
            200: {
                body: "Message",
            },
            400: {
                body: "APIErrorResponse",
            },
            403: {},
            404: {},
        },
    }),
    async (req: Request, res: Response) => {
        const { message_id, channel_id } = req.params as { [key: string]: string };
        let body = req.body as MessageEditSchema;

        const message = await Message.findOneOrFail({
            where: { id: message_id, channel_id },
            relations: { attachments: true },
        });

        const permissions = req.permission ?? (await getPermission(req.user_id, undefined, channel_id));

        const rights = req.rights ?? (await getRights(req.user_id));

        if (req.user_id !== message.author_id) {
            if (!rights.has("MANAGE_MESSAGES")) {
                permissions.hasThrow("MANAGE_MESSAGES");
                body = { flags: body.flags };
                // guild admins can only suppress embeds of other messages, no such restriction imposed to instance-wide admins
            }
        } else rights.hasThrow("SELF_EDIT_MESSAGES");

        // no longer necessary, somehow resolved by updating the type of `attachments`...?
        const new_message = await handleMessage({
            ...message,
            // TODO: should message_reference be overridable?
            message_reference: message.message_reference,
            ...body,
            author_id: message.author_id,
            channel_id,
            id: message_id,
            edited_timestamp: new Date(),
        });

        await new_message.save();
        await emitEvent({
            event: "MESSAGE_UPDATE",
            channel_id,
            data: {
                ...new_message.toJSON(),
                nonce: undefined,
            },
        } satisfies MessageUpdateEvent);

        postHandleMessage(new_message).catch((e) => console.error("[Message] post-message handler failed", e));

        // TODO: a DTO?
        return res.json(new_message.toJSON());
    },
);

router.get(
    "/",
    route({
        permission: "VIEW_CHANNEL",
        responses: {
            200: {
                body: "Message",
            },
            400: {
                body: "APIErrorResponse",
            },
            403: {},
            404: {},
        },
    }),
    async (req: Request, res: Response) => {
        const { message_id, channel_id } = req.params as { [key: string]: string };

        const message = await Message.findOneOrFail({
            where: { id: message_id, channel_id },
            relations: {
                attachments: true,
                author: true,
            },
        });

        const permissions = req.permission ?? (await getPermission(req.user_id, undefined, channel_id));

        if (message.author_id !== req.user_id) permissions.hasThrow("READ_MESSAGE_HISTORY");

        return res.json(message);
    },
);

router.delete(
    "/",
    route({
        responses: {
            204: {},
            400: {
                body: "APIErrorResponse",
            },
            404: {},
        },
        permission: "VIEW_CHANNEL",
    }),
    async (req: Request, res: Response) => {
        const { message_id, channel_id } = req.params as { [key: string]: string };

        const channel = await Channel.findOneOrFail({
            where: { id: channel_id },
        });
        if (channel.type === ChannelType.GUILD_PUBLIC_THREAD) {
            if (channel.message_count !== undefined) channel.message_count--;
            await channel.save();
        }
        const message = await Message.findOneOrFail({
            where: { id: message_id, channel_id },
        });

        const rights = req.rights ?? (await getRights(req.user_id));

        if (message.author_id !== req.user_id) {
            if (!rights.has("MANAGE_MESSAGES")) {
                const permission = req.permission ?? (await getPermission(req.user_id, channel.guild_id, channel_id));
                permission.hasThrow("MANAGE_MESSAGES");
            }
        } else rights.hasThrow("SELF_DELETE_MESSAGES");

        await Message.delete({ id: message_id });

        await emitEvent({
            event: "MESSAGE_DELETE",
            channel_id,
            data: {
                id: message_id,
                channel_id,
                guild_id: channel.guild_id,
            },
        } satisfies MessageDeleteEvent);

        res.sendStatus(204);
    },
);

export default router;
